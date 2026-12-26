"""Offline structural checks for the preview-only recording stack."""
import json
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
T = json.loads((HERE / "meeting-archive.json").read_text())
R = T["Resources"]
H = json.loads((HERE.parent / "admin-test" / "host.json").read_text())
Runtime = json.loads((HERE / "runtime.json").read_text())

class MeetingArchiveInfrastructure(unittest.TestCase):
    def test_storage_privacy(self):
        b = R["ArchiveBucket"]["Properties"]
        self.assertTrue(all(b["PublicAccessBlockConfiguration"].values()))
        self.assertEqual(b["VersioningConfiguration"]["Status"], "Enabled")
        self.assertEqual(b["OwnershipControls"]["Rules"], [{"ObjectOwnership": "BucketOwnerEnforced"}])
        enc, = b["BucketEncryption"]["ServerSideEncryptionConfiguration"]
        self.assertFalse(enc["BucketKeyEnabled"])
        key = {"Fn::GetAtt": ["ArchiveKey", "Arn"]}
        self.assertEqual(enc["ServerSideEncryptionByDefault"],
                         {"SSEAlgorithm": "aws:kms", "KMSMasterKeyID": key})
        self.assertEqual(b["CorsConfiguration"]["CorsRules"], [{
            "AllowedOrigins":["https://localhost:8443"], "AllowedMethods":["POST"],
            "AllowedHeaders":["Content-Type"], "MaxAge":300}])
        for name in ("ArchiveBucket", "ArchiveKey", "ArchiveBucketPolicy"):
            self.assertEqual(R[name]["DeletionPolicy"], "Retain")
            self.assertEqual(R[name]["UpdateReplacePolicy"], "Retain")
        stmts = {s["Sid"]:s for s in R["ArchiveBucketPolicy"]["Properties"]["PolicyDocument"]["Statement"]}
        self.assertTrue(all(s["Effect"] == "Deny" for s in stmts.values()))
        self.assertEqual(stmts["DenyInsecureTransport"]["Condition"], {"Bool":{"aws:SecureTransport":"false"}})
        self.assertEqual(stmts["DenyWrongKey"]["Condition"], {"StringNotEquals":{"s3:x-amz-server-side-encryption-aws-kms-key-id":key}})
        self.assertEqual(stmts["DenyWrongEncryptionAlgorithm"]["Condition"], {"StringNotEquals":{"s3:x-amz-server-side-encryption":"aws:kms"}})

    def test_roles(self):
        for name, role, s3, kms in (
            ("PublicRead", "PublicTaskRoleName", ["s3:GetObjectVersion"], ["kms:Decrypt"]),
            ("PrivateUploadAndReview", "PrivateAdminRoleName",
             ["s3:PutObject","s3:GetObject","s3:GetObjectVersion"], ["kms:GenerateDataKey","kms:Decrypt"]),
        ):
            props=R[name]["Properties"]
            self.assertEqual(props["Roles"], [{"Ref":role}])
            object_stmt,key_stmt=props["PolicyDocument"]["Statement"]
            self.assertEqual(object_stmt["Action"],s3)
            self.assertEqual(key_stmt["Action"],kms)
            self.assertEqual(object_stmt["Resource"],{"Fn::Sub":"arn:${AWS::Partition}:s3:::${ArchiveBucket}/meeting-archive/test/*"})
            self.assertEqual(key_stmt["Condition"]["StringLike"]["kms:EncryptionContext:aws:s3:arn"],object_stmt["Resource"])
            self.assertEqual(key_stmt["Condition"]["StringEquals"]["kms:ViaService"],{"Fn::Sub":"s3.${AWS::Region}.amazonaws.com"})
            self.assertEqual(key_stmt["Condition"]["StringEquals"]["kms:CallerAccount"],{"Ref":"AWS::AccountId"})

    def test_public_runtime_and_isolated_admin_endpoint(self):
        api,web = Runtime["Resources"]["Task"]["Properties"]["ContainerDefinitions"]
        env = {e["Name"]:e["Value"] for e in api["Environment"]}
        self.assertEqual(env["MEETING_ARCHIVE_BUCKET"],{"Ref":"MeetingArchiveBucket"})
        self.assertEqual(env["MEETING_ARCHIVE_KMS_KEY_ARN"],{"Ref":"MeetingArchiveKmsKeyArn"})
        self.assertEqual(env["MEETING_ARCHIVE_REGION"],{"Ref":"AWS::Region"})
        self.assertFalse(any(e["Name"].startswith("MEETING_ARCHIVE_") for e in web.get("Environment",[])))
        statements=H["Resources"]["S3Endpoint"]["Properties"]["PolicyDocument"]["Statement"]
        optional={s["Fn::If"][0]:s["Fn::If"][1:] for s in statements if "Fn::If" in s}
        archive,otherwise=optional["HasMeetingArchive"]
        self.assertEqual(otherwise,{"Ref":"AWS::NoValue"})
        self.assertEqual(archive["Action"],["s3:GetObject","s3:GetObjectVersion"])
        self.assertTrue(archive["Resource"]["Fn::Sub"].endswith("/meeting-archive/test/*"))
        self.assertEqual(archive["Condition"]["ArnEquals"]["aws:PrincipalArn"],{"Fn::GetAtt":["AdminRole","Arn"]})
        staged,_=optional["HasStagedBundle"]
        self.assertEqual(staged["Action"],"s3:GetObjectVersion")
        self.assertEqual(staged["Condition"]["StringEquals"]["s3:VersionId"],{"Ref":"StagedBundleVersion"})
        self.assertEqual(staged["Resource"],{"Fn::Sub":"arn:${AWS::Partition}:s3:::${SourceBucket}/${StagedBundleKey}"})
        admin_stmts=H["Resources"]["AdminRole"]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"]
        staged_iam=[s["Fn::If"][1] for s in admin_stmts if "Fn::If" in s]
        self.assertEqual(staged_iam[0]["Resource"],staged["Resource"])
        self.assertEqual(staged_iam[1]["Condition"]["StringEquals"]["kms:EncryptionContext:aws:s3:arn"],staged["Resource"])
        # In-place grant must not modify the launch-template artifact or bootstrap.
        lt=json.dumps(H["Resources"]["LaunchTemplate"])
        self.assertNotIn("StagedBundle",lt)
        self.assertNotIn("MeetingArchive",lt)
        self.assertIn("${BundleKey}",lt)
