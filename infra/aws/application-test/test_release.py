import unittest
import json
from pathlib import Path
from check_release import verify_scan, verify_cloudfront_policies

class ReleaseGateTests(unittest.TestCase):
    def result(self, status="COMPLETE", counts=None, digest="sha256:"+"a"*64):
        return {"imageScanStatus":{"status":status},"imageId":{"imageDigest":digest},
                "imageScanFindings":{"imageScanCompletedAt":"2026-12-19T00:00:00Z",
                                     "findingSeverityCounts":counts or {}}}
    def test_verified_digest(self):
        self.assertTrue(verify_scan("repo",self.result(counts={"LOW":1}),"123456789012").endswith("a"*64))
    def test_block_high_and_critical(self):
        for counts in [{"HIGH":1},{"CRITICAL":1},{"HIGH":-1},{"HIGH":"0"}]:
            with self.subTest(counts=counts), self.assertRaises(ValueError):
                verify_scan("repo",self.result(counts=counts),"123456789012")
    def test_fail_closed_if_incomplete_or_invalid(self):
        for x in [self.result(status="IN_PROGRESS"),self.result(digest="tag"),{}]:
            with self.subTest(result=x), self.assertRaises(ValueError):
                verify_scan("repo",x,"123456789012")

class CloudFrontPolicyTests(unittest.TestCase):
    def policies(self):
        return ({"CachePolicy":{"CachePolicyConfig":{"Name":"Managed-CachingDisabled","MinTTL":0,"DefaultTTL":0,"MaxTTL":0}}},
                {"OriginRequestPolicy":{"OriginRequestPolicyConfig":{"Name":"Managed-AllViewerExceptHostHeader",
                   "HeadersConfig":{"HeaderBehavior":"allExcept","Headers":{"Items":["host"]}},
                   "CookiesConfig":{"CookieBehavior":"all"},"QueryStringsConfig":{"QueryStringBehavior":"all"}}}})
    def test_verified_policies(self):
        self.assertTrue(verify_cloudfront_policies(*self.policies()))
    def test_reject_caching(self):
        for field in ("MinTTL","DefaultTTL","MaxTTL"):
            c,o=self.policies()
            c["CachePolicy"]["CachePolicyConfig"][field]=1
            with self.subTest(field=field), self.assertRaises(ValueError):
                verify_cloudfront_policies(c,o)
    def test_reject_missing_auth_forwarding(self):
        c,o=self.policies()
        o["OriginRequestPolicy"]["OriginRequestPolicyConfig"]["HeadersConfig"]["Headers"]["Items"].append("authorization")
        with self.assertRaises(ValueError):
            verify_cloudfront_policies(c,o)

class TemporaryDomainTests(unittest.TestCase):
    def test_hybrid_listener_and_telemetry(self):
        r=json.loads(Path(__file__).with_name("runtime.json").read_text())["Resources"]
        self.assertEqual(r["Listener"]["Properties"]["SslPolicy"],"ELBSecurityPolicy-TLS13-1-2-PQ-2025-09")
        self.assertEqual(r["VpcOrigin"]["Properties"]["VpcOriginEndpointConfig"]["OriginProtocolPolicy"],"https-only")
        sample=r["Distribution"]["Properties"]["DistributionConfig"]["CacheBehaviors"][0]
        self.assertEqual(sample["PathPattern"],"/healthz")
        self.assertEqual(sample["OriginRequestPolicyId"],{"Ref":"TlsSamplePolicy"})
        self.assertEqual(r["TlsSamplePolicy"]["Properties"]["OriginRequestPolicyConfig"]["HeadersConfig"]["Headers"],["CloudFront-Viewer-TLS-Details"])

    def test_domain_is_isolated_and_cert_is_required(self):
        d=json.loads(Path(__file__).with_name("runtime.json").read_text())
        params=d["Parameters"]
        self.assertEqual(params["PreviewHostname"]["AllowedValues"],
                         ["","preview.commonwealthcollective.website"])
        self.assertEqual(params["OriginHostname"]["AllowedValues"],
                         ["origin.commonwealthcollective.website"])
        self.assertEqual(params["PreviewHostedZoneId"]["Default"],"")
        sentinel = params["PreviewCertificateArn"]["Default"]
        self.assertTrue(sentinel.startswith("arn:aws:acm:us-east-1:000000000000:"))
        rule=d["Rules"]["CustomPreviewRequirements"]["Assertions"][0]["Assert"]
        self.assertEqual(rule["Fn::Not"][0]["Fn::Equals"][1],sentinel)
        self.assertEqual(len(d["Rules"]["CustomPreviewRequirements"]["Assertions"]),2)
        distribution=d["Resources"]["Distribution"]["Properties"]["DistributionConfig"]
        actual=distribution["ViewerCertificate"]["Fn::If"]
        self.assertEqual(actual[0],"CustomPreview")
        self.assertEqual(actual[1]["MinimumProtocolVersion"],"TLSv1.3_2025")
        self.assertEqual(actual[1]["AcmCertificateArn"],{"Ref":"PreviewCertificateArn"})
        self.assertEqual(actual[2],{"CloudFrontDefaultCertificate":True})
        ingress=d["Resources"]["LoadBalancerGroup"]["Properties"]["SecurityGroupIngress"][0]["Fn::If"]
        self.assertEqual(ingress[0],"HasManagedOriginGroup")
        self.assertEqual(ingress[1]["SourceSecurityGroupId"],{"Ref":"CloudFrontOriginServiceGroup"})
        self.assertEqual(ingress[2]["SourcePrefixListId"],{"Ref":"CloudFrontPrefixList"})
        for name,typ in [("PreviewAliasV4","A"),("PreviewAliasV6","AAAA")]:
            record=d["Resources"][name]
            self.assertEqual(record["Condition"],"CustomPreview")
            self.assertEqual(record["Properties"]["Type"],typ)
            self.assertEqual(record["Properties"]["Name"],{"Ref":"PreviewHostname"})
            self.assertEqual(record["Properties"]["HostedZoneId"],{"Ref":"PreviewHostedZoneId"})
            self.assertEqual(record["Properties"]["AliasTarget"]["DNSName"],{"Fn::GetAtt":["Distribution","DomainName"]})

if __name__ == "__main__":
    unittest.main()
