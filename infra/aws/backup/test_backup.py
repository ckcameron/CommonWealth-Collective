import json
from pathlib import Path
import tempfile
import unittest

from logical_backup import parse_config, execute, digest_file


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        directory = Path(self.tmp.name)
        ca = directory / "ca.pem"
        ca.write_text("mock")
        self.env = {
            "BACKUP_DATABASE_HOST":"test.cluster-abc123.us-west-2.rds.amazonaws.com",
            "BACKUP_DATABASE_REGION":"us-west-2", "BACKUP_DATABASE_NAME":"commonwealth",
            "BACKUP_DATABASE_USER":"cw_backup", "BACKUP_RDS_CA":str(ca),
            "BACKUP_ENCRYPTED_SCRATCH":str(directory),
            "BACKUP_BUCKET_A":"archive-a", "BACKUP_REGION_A":"us-west-2",
            "BACKUP_KMS_KEY_A":"arn:aws:kms:us-west-2:123456789012:key/"+"a"*36,
            "BACKUP_BUCKET_B":"archive-b", "BACKUP_REGION_B":"us-east-1",
            "BACKUP_KMS_KEY_B":"arn:aws:kms:us-east-1:234567890123:key/"+"b"*36,
        }

    def test_disallow_unsafe_database_and_same_destination(self):
        for replacement in (
            {"BACKUP_DATABASE_HOST":"example.com"},
            {"BACKUP_DATABASE_HOST":"test.cluster-ro-abc.us-west-2.rds.amazonaws.com"},
            {"BACKUP_DATABASE_USER":"cw_api"},
            {"BACKUP_BUCKET_B":"archive-a"},
            {"BACKUP_KMS_KEY_B":self.env["BACKUP_KMS_KEY_A"]},
        ):
            with self.subTest(replacement=replacement), self.assertRaises(ValueError):
                parse_config({**self.env, **replacement})

    def run_mocked(self, fail_second_dump=False):
        uploads = []
        def runner(args, *, env=None, capture=False):
            if args[0:3] == ["aws","rds","generate-db-auth-token"]:
                return "ephemeral-token"
            if args[0] == "pg_dump":
                self.assertNotIn("ephemeral-token", args)
                self.assertNotIn("--enable-row-security", args)
                self.assertEqual(env["PGSSLMODE"], "verify-full")
                self.assertEqual(env["PGPASSWORD"], "ephemeral-token")
                Path(args[args.index("--file")+1]).write_bytes(b"mock logical database snapshot")
            if args[0] == "pg_restore":
                self.assertTrue(Path(args[-1]).exists())
            if args[0:3] == ["aws","s3","cp"]:
                self.assertEqual(args[args.index("--sse")+1], "aws:kms")
                self.assertNotIn("ephemeral-token", args)
                if fail_second_dump and args[4].startswith("s3://archive-b/") and args[4].endswith(".dump"):
                    raise RuntimeError("simulated provider failure")
                uploads.append((args[4], Path(args[3]).read_bytes()))
        if fail_second_dump:
            with self.assertRaises(RuntimeError):
                execute(parse_config(self.env), runner)
        else:
            self.assertEqual(execute(parse_config(self.env), runner)["status"], "uploaded_both")
        return uploads

    def test_both_copies_before_manifest(self):
        uploads = self.run_mocked()
        self.assertEqual(len(uploads),4)
        self.assertTrue(all(path.endswith(".dump") for path,_ in uploads[:2]))
        for _, contents in uploads[2:]:
            manifest = json.loads(contents)
            self.assertEqual(manifest["bytes"], len(uploads[0][1]))
            self.assertEqual(manifest["sha256"], __import__("hashlib").sha256(uploads[0][1]).hexdigest())

    def test_partial_copy_has_no_completion_manifest(self):
        self.assertEqual(len(self.run_mocked(fail_second_dump=True)),1)

    def test_archives_and_schedule(self):
        here = Path(__file__).parent
        plan = json.loads((here/"recovery-plan.json").read_text())
        rule = plan["Resources"]["Plan"]["Properties"]["BackupPlan"]["BackupPlanRule"][0]
        self.assertEqual(rule["ScheduleExpression"],"cron(0 0,12 * * ? *)")
        self.assertEqual(rule["CopyActions"][0]["DestinationBackupVaultArn"],{"Ref":"DestinationVaultArn"})
        bucket = json.loads((here/"archive-bucket.json").read_text())["Resources"]["Archive"]["Properties"]
        self.assertTrue(all(bucket["PublicAccessBlockConfiguration"].values()))
        self.assertEqual(bucket["LifecycleConfiguration"]["Rules"][0]["Transitions"][0],{"TransitionInDays":30,"StorageClass":"GLACIER"})
        schedule = json.loads((here/"logical-schedule.json").read_text())
        self.assertEqual(schedule["Parameters"]["ScheduleState"]["Default"],"DISABLED")
        self.assertEqual(schedule["Resources"]["Schedule"]["Properties"]["Target"]["EcsParameters"]["NetworkConfiguration"]["AwsvpcConfiguration"]["AssignPublicIp"],"DISABLED")


if __name__ == "__main__":
    unittest.main()
