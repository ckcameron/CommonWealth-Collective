import base64
import json
import re
import subprocess
import unittest
from pathlib import Path
from render import T

ROOT = Path(__file__).resolve().parent
R = T["Resources"]
class AdminHostTests(unittest.TestCase):
    def test_task_logs_access(self):
        self.assertEqual(R["LogsEndpoint"]["Properties"]["SecurityGroupIds"],
                         [{"Ref":"ServiceSg"}, {"Ref":"TaskLogsSg"}])
        for name in ("SsmEndpoint", "SsmMessagesEndpoint"):
            self.assertEqual(R[name]["Properties"]["SecurityGroupIds"], [{"Ref":"ServiceSg"}])
        rule, = R["TaskLogsSg"]["Properties"]["SecurityGroupIngress"]
        self.assertEqual(rule["SourceSecurityGroupId"], {"Ref":"PublicTaskSecurityGroup"})
        self.assertEqual((rule["IpProtocol"], rule["FromPort"], rule["ToPort"]), ("tcp",443,443))
    def test_reproducible(self):
        self.assertEqual(json.loads((ROOT/"host.json").read_text()), T)
    def test_isolated_network(self):
        self.assertFalse(R["Subnet"]["Properties"]["MapPublicIpOnLaunch"])
        self.assertFalse(any(r["Type"] == "AWS::EC2::Route" for r in R.values()))
        self.assertNotIn("SecurityGroupIngress", R["AdminSg"]["Properties"])
        for r in R.values():
            if r["Type"] == "AWS::EC2::SecurityGroupIngress":
                self.assertNotEqual(r["Properties"]["GroupId"], {"Ref":"AdminSg"})
                self.assertIn("SourceSecurityGroupId", r["Properties"])
        self.assertEqual(R["S3Endpoint"]["Properties"]["RouteTableIds"], [{"Ref":"Routes"}])
        self.assertEqual(R["PublicCognitoIngress"]["Properties"]["GroupId"], {"Ref":"CognitoSg"})
        self.assertEqual(R["DatabaseIngress"]["Properties"]["FromPort"],5432)
    def test_encrypted_no_ssh(self):
        lt=R["LaunchTemplate"]["Properties"]["LaunchTemplateData"]
        self.assertTrue(lt["BlockDeviceMappings"][0]["Ebs"]["Encrypted"])
        self.assertFalse(lt["NetworkInterfaces"][0]["AssociatePublicIpAddress"])
        self.assertNotIn("KeyName",lt)
        self.assertEqual(lt["MetadataOptions"]["HttpTokens"],"required")
        self.assertEqual(lt["MetadataOptions"]["HttpPutResponseHopLimit"],1)
    def test_bootstrap_private_fail_closed(self):
        s,bindings=R["LaunchTemplate"]["Properties"]["LaunchTemplateData"]["UserData"]["Fn::Base64"]["Fn::Sub"]
        self.assertIn("KmsDns",bindings)
        self.assertIn("AWS_ENDPOINT_URL_KMS=https://${KmsDns}",s)
        self.assertIn("/usr/bin/node-24",s)
        ep=R["PrivateKmsEndpoint"]["Properties"]
        self.assertFalse(ep["PrivateDnsEnabled"])
        self.assertEqual(ep["PolicyDocument"]["Statement"][0]["Action"],"kms:Decrypt")
        self.assertLess(len(s.encode()), 16384)
        self.assertEqual(s.count("sha256sum --check --strict"),2)
        self.assertEqual(s.count("--version-id"),2)
        for v in ("API_SURFACE=private","CERTIFICATION_ISSUANCE_ENABLED=false","HOST=127.0.0.1","DEPLOYMENT_ENVIRONMENT=test","DATABASE_AUTH_MODE=iam","setenforce 1"):
            self.assertIn(v,s)
        self.assertNotIn("DATABASE_PASSWORD",s)
        self.assertIn("restorecon -RF /var/log/commonwealth /opt/commonwealth /etc/commonwealth",s)
        self.assertLess(s.index("restorecon -RF /var/log/commonwealth"),s.index("systemctl enable --now commonwealth-api"))
        self.assertIn("--retry-delay 5",s)
        subprocess.run(["bash","-n"],input=s,text=True,check=True)
        config=(ROOT/"nginx-admin.conf").read_text()
        self.assertIn("listen 127.0.0.1:443 ssl", config)
        self.assertNotRegex(config,r"listen (\[::\]|443)")
        for name in ["nginx.conf","nginx-admin.conf"]:
            self.assertIn(base64.b64encode((ROOT/name).read_bytes()).decode(),s)
    def test_identity_and_retention(self):
        stmts=R["AdminRole"]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"]
        db=next(s for s in stmts if s["Action"]=="rds-db:connect")
        self.assertTrue(db["Resource"]["Fn::Sub"].endswith("/cw_api"))
        s3=next(s for s in stmts if s["Action"]=="s3:GetObjectVersion")
        self.assertEqual(len(s3["Resource"]),2)
        kms=next(s for s in stmts if s["Action"]=="kms:Decrypt")
        self.assertEqual(kms["Condition"]["StringEquals"]["kms:EncryptionContext:aws:s3:arn"],s3["Resource"])
        for r in R.values():
            if r["Type"]=="AWS::Logs::LogGroup":
                self.assertEqual(r["DeletionPolicy"],"Retain")
                self.assertEqual(r["Properties"]["RetentionInDays"],1827)
        self.assertEqual(R["AdminTunnel"]["Properties"]["Content"]["properties"],{"portNumber":"443","localPortNumber":"8443","type":"LocalPortForwarding"})
