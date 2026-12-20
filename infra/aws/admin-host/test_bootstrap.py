"""Regression checks for private-admin host bootstrap without AWS access."""
import hashlib
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).parent
TEMPLATE = (ROOT / "bootstrap.sh.tftpl").read_text()


class BootstrapTests(unittest.TestCase):
    def test_shell_syntax(self):
        rendered = re.sub(r"\$\{[A-Za-z_][A-Za-z0-9_]*\}", "test-value", TEMPLATE)
        subprocess.run(["bash", "-n"], input=rendered, text=True, check=True)

    def test_release_integrity_before_extraction(self):
        check = next(line for line in TEMPLATE.splitlines() if "| sha256sum" in line)
        extract = next(line for line in TEMPLATE.splitlines() if line.startswith("tar "))
        self.assertLess(TEMPLATE.index(check), TEMPLATE.index(extract))
        self.assertIn("${deployment_bundle_sha256}", check)
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "admin.tar.gz"
            archive.write_bytes(b"approved release")
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            cmd = check.replace("${deployment_bundle_sha256}", digest)
            env = {"release_dir": directory}
            subprocess.run(["bash", "-e", "-c", cmd], env=env, capture_output=True, check=True)
            archive.write_bytes(b"tampered release")
            failure = subprocess.run(["bash", "-e", "-c", cmd], env=env, capture_output=True)
            self.assertNotEqual(failure.returncode, 0)

    def test_permission_normalization(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            nested = root / "nested"
            nested.mkdir(mode=0o700)
            index = nested / "index.html"
            index.write_text("test")
            index.chmod(0o600)
            for line in TEMPLATE.splitlines():
                if line.startswith("find /srv/commonwealth/admin "):
                    subprocess.run(line.replace("/srv/commonwealth/admin", directory),
                                   shell=True, executable="/bin/bash", check=True)
            self.assertEqual(stat.S_IMODE(nested.stat().st_mode), 0o755)
            self.assertEqual(stat.S_IMODE(index.stat().st_mode), 0o644)


if __name__ == "__main__":
    unittest.main()
