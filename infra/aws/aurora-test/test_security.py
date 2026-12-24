"""Regression tests for the test-stack CloudFormation Guard policy."""
import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent
TEMPLATE = json.loads((ROOT / "template.json").read_text(encoding="utf-8"))
RULES = ROOT / "security.guard"


def validate(template):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "template.json"
        path.write_text(json.dumps(template), encoding="utf-8")
        return subprocess.run(
            ["cfn-guard", "validate", "--rules", str(RULES), "--data",
             str(path), "--output-format", "json"],
            capture_output=True, text=True, check=False,
        )


class TestSecurityPolicy(unittest.TestCase):
    def test_baseline_passes(self):
        result = validate(TEMPLATE)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertEqual(json.loads(result.stdout)["status"], "PASS")

    def rejects(self, resource, properties, expected_rule):
        template = copy.deepcopy(TEMPLATE)
        template["Resources"][resource]["Properties"].update(properties)
        result = validate(template)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(expected_rule, result.stdout)

    def test_same_zone_rejected(self):
        self.rejects("Standby", {"AvailabilityZone": {"Fn::GetAtt": ["SubnetA", "AvailabilityZone"]}},
                     "warm_standby")

    def test_cold_standby_rejected(self):
        self.rejects("Database", {"ServerlessV2ScalingConfiguration": {
            "MinCapacity": 0, "MaxCapacity": 2
        }}, "test_cluster_encrypted_managed_credentials")

    def test_public_writer_rejected(self):
        self.rejects("Writer", {"PubliclyAccessible": True}, "instances_private")

    def test_unencrypted_storage_rejected(self):
        self.rejects("Database", {"StorageEncrypted": False},
                     "test_cluster_encrypted_managed_credentials")

    def test_public_subnet_rejected(self):
        self.rejects("SubnetA", {"MapPublicIpOnLaunch": True},
                     "test_network_isolated")

    def test_unencrypted_sql_rejected(self):
        self.rejects("DatabaseParameters", {"Parameters": {"rds.force_ssl": "0"}},
                     "test_database_tls")

    def test_unrestricted_ingress_rejected(self):
        self.rejects("DatabaseSecurityGroup", {"SecurityGroupIngress": [
            {"IpProtocol": "tcp", "FromPort": 5432, "ToPort": 5432, "CidrIp": "0.0.0.0/0"}
        ]}, "test_network_isolated")

    def test_inline_master_password_rejected(self):
        # Deliberately synthetic test value, never real credentials.
        self.rejects("Database", {"MasterUserPassword": "synthetic-invalid-test"},
                     "test_cluster_encrypted_managed_credentials")

    def test_unbounded_compute_rejected(self):
        self.rejects("Database", {"ServerlessV2ScalingConfiguration": {
            "MinCapacity": 0.5, "MaxCapacity": 32
        }}, "test_cluster_encrypted_managed_credentials")


if __name__ == "__main__":
    unittest.main()
