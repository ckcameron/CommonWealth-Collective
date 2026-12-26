"""Offline checks of the private synthetic profile media storage boundary."""
import json
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
T = json.loads((HERE / "profile-media.json").read_text())
R = T["Resources"]
Runtime = json.loads((HERE / "runtime.json").read_text())


class ProfileMediaInfrastructure(unittest.TestCase):
    def test_storage_and_exact_origins(self):
        b = R["ArchiveBucket"]["Properties"]
        self.assertTrue(all(b["PublicAccessBlockConfiguration"].values()))
        self.assertEqual(b["VersioningConfiguration"]["Status"], "Enabled")
        self.assertEqual(b["OwnershipControls"]["Rules"], [{"ObjectOwnership": "BucketOwnerEnforced"}])
        enc, = b["BucketEncryption"]["ServerSideEncryptionConfiguration"]
        key = {"Fn::GetAtt": ["ArchiveKey", "Arn"]}
        self.assertEqual(enc["ServerSideEncryptionByDefault"], {"SSEAlgorithm": "aws:kms", "KMSMasterKeyID": key})
        self.assertFalse(enc["BucketKeyEnabled"])
        cors, = b["CorsConfiguration"]["CorsRules"]
        self.assertEqual(cors["AllowedOrigins"], {"Ref":"PreviewOrigins"})
        self.assertEqual(T["Parameters"]["PreviewOrigins"]["Type"], "CommaDelimitedList")
        self.assertNotIn("*", cors["AllowedMethods"] + cors["AllowedHeaders"])
        self.assertRegex("https://commonwealthcollective.website", T["Parameters"]["PreviewOrigins"]["AllowedPattern"])
        self.assertNotRegex("https://*.example.com", T["Parameters"]["PreviewOrigins"]["AllowedPattern"])
        for name in ("ArchiveBucket", "ArchiveKey", "ArchiveBucketPolicy"):
            self.assertEqual(R[name]["DeletionPolicy"], "Retain")
            self.assertEqual(R[name]["UpdateReplacePolicy"], "Retain")
        s = {x["Sid"]:x for x in R["ArchiveBucketPolicy"]["Properties"]["PolicyDocument"]["Statement"]}
        self.assertTrue(all(x["Effect"] == "Deny" for x in s.values()))
        self.assertEqual(s["DenyInsecureTransport"]["Condition"], {"Bool":{"aws:SecureTransport":"false"}})
        self.assertEqual(s["DenyWrongKey"]["Condition"], {"StringNotEquals":{"s3:x-amz-server-side-encryption-aws-kms-key-id":key}})
        self.assertEqual(s["DenyWrongEncryptionAlgorithm"]["Condition"], {"StringNotEquals":{"s3:x-amz-server-side-encryption":"aws:kms"}})
        rules = {x["Id"]:x for x in b["LifecycleConfiguration"]["Rules"]}
        self.assertEqual(rules["ExpireStaging"]["ExpirationInDays"], 1)
        self.assertNotIn("ExpirationInDays", rules["RetireUnpinnedVersions"])

    def test_scoped_public_api_role(self):
        props = R["PublicApiMedia"]["Properties"]
        self.assertEqual(props["Roles"], [{"Ref":"PublicTaskRoleName"}])
        objects, key = props["PolicyDocument"]["Statement"]
        self.assertEqual(set(objects["Action"]), {"s3:PutObject","s3:GetObject","s3:GetObjectVersion","s3:DeleteObjectVersion"})
        self.assertEqual(objects["Resource"], {"Fn::Sub":"arn:${AWS::Partition}:s3:::${ArchiveBucket}/profile-media/test/*"})
        self.assertEqual(set(key["Action"]), {"kms:GenerateDataKey","kms:Decrypt"})
        self.assertEqual(key["Condition"]["StringLike"]["kms:EncryptionContext:aws:s3:arn"], objects["Resource"])
        self.assertEqual(key["Condition"]["StringEquals"]["kms:ViaService"], {"Fn::Sub":"s3.${AWS::Region}.amazonaws.com"})
        self.assertEqual(key["Condition"]["StringEquals"]["kms:CallerAccount"], {"Ref":"AWS::AccountId"})

    def test_disabled_by_default_and_runtime_only(self):
        api, web = Runtime["Resources"]["Task"]["Properties"]["ContainerDefinitions"]
        env = {e["Name"]:e["Value"] for e in api["Environment"]}
        for name, param in (("PROFILE_MEDIA_BUCKET","ProfileMediaBucket"), ("PROFILE_MEDIA_KMS_KEY_ARN","ProfileMediaKmsKeyArn")):
            self.assertEqual(env[name], {"Ref":param})
            self.assertEqual(Runtime["Parameters"][param]["Default"], "")
        self.assertEqual(env["PROFILE_MEDIA_REGION"], {"Ref":"AWS::Region"})
        self.assertFalse(any(e["Name"].startswith("PROFILE_MEDIA_") for e in web.get("Environment",[])))
        self.assertIn("ProfileMediaConfiguration", Runtime["Rules"])
