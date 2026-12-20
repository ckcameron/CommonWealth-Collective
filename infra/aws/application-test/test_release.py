import unittest
from check_release import verify_scan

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

if __name__ == "__main__":
    unittest.main()
