"""Static regression assertions for the control-plane audit stack."""
import json
import unittest
from pathlib import Path

TEMPLATE = json.loads(Path(__file__).with_name("template.json").read_text())
RESOURCES = TEMPLATE["Resources"]


class TestAudit(unittest.TestCase):
    def test_trail_is_account_wide_and_validated(self):
        trail = RESOURCES["ManagementTrail"]["Properties"]
        for key in ("IsLogging", "IsMultiRegionTrail", "IncludeGlobalServiceEvents", "EnableLogFileValidation"):
            self.assertIs(trail[key], True)
        self.assertEqual(trail["EventSelectors"], [{"IncludeManagementEvents": True, "ReadWriteType": "All"}])
        self.assertEqual(trail["KMSKeyId"], {"Fn::GetAtt": ["AuditKey", "Arn"]})

    def test_bucket_is_encrypted_private_and_retained(self):
        bucket = RESOURCES["TrailBucket"]
        self.assertEqual(bucket["DeletionPolicy"], "Retain")
        self.assertEqual(bucket["UpdateReplacePolicy"], "Retain")
        props = bucket["Properties"]
        self.assertTrue(all(props["PublicAccessBlockConfiguration"].values()))
        self.assertEqual(props["OwnershipControls"]["Rules"][0]["ObjectOwnership"], "BucketOwnerEnforced")
        self.assertEqual(props["VersioningConfiguration"]["Status"], "Enabled")
        encryption = props["BucketEncryption"]["ServerSideEncryptionConfiguration"][0]
        self.assertEqual(encryption["ServerSideEncryptionByDefault"]["SSEAlgorithm"], "aws:kms")
        self.assertEqual(props["LifecycleConfiguration"]["TransitionDefaultMinimumObjectSize"], "varies_by_storage_class")
        lifecycle = props["LifecycleConfiguration"]["Rules"][0]
        self.assertEqual(lifecycle["Transitions"], [{"StorageClass": "GLACIER", "TransitionInDays": 30}])
        self.assertGreaterEqual(lifecycle["ExpirationInDays"], 1825)

    def test_delivery_scoped_to_trail(self):
        statements = RESOURCES["TrailBucketPolicy"]["Properties"]["PolicyDocument"]["Statement"]
        tls, acl, write = statements
        self.assertEqual(tls["Condition"]["Bool"]["aws:SecureTransport"], "false")
        self.assertEqual(tls["Effect"], "Deny")
        for grant in (acl, write):
            self.assertEqual(grant["Principal"], {"Service": "cloudtrail.amazonaws.com"})
            self.assertIn("commonwealth-control-plane", grant["Condition"]["StringEquals"]["aws:SourceArn"]["Fn::Sub"])
        self.assertIn("/AWSLogs/${AWS::AccountId}/*", write["Resource"]["Fn::Sub"])

    def test_dns_logging_has_no_zone_mutation(self):
        self.assertFalse(any(r["Type"] == "AWS::Route53::HostedZone" for r in RESOURCES.values()))
        log = RESOURCES["DNSLogGroup"]
        self.assertEqual(log["Properties"]["KmsKeyId"], {"Fn::GetAtt": ["AuditKey", "Arn"]})
        policy = json.loads(RESOURCES["DNSLogDeliveryPolicy"]["Properties"]["PolicyDocument"]["Fn::Sub"])
        grant = policy["Statement"][0]
        self.assertEqual(grant["Principal"], {"Service": "route53.amazonaws.com"})
        self.assertEqual(grant["Condition"]["StringEquals"]["aws:SourceAccount"], "${AWS::AccountId}")
        self.assertIn("${PublicHostedZoneId}", grant["Condition"]["ArnLike"]["aws:SourceArn"])


if __name__ == "__main__":
    unittest.main()
