import unittest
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


if __name__ == "__main__":
    unittest.main()
