#!/usr/bin/env python3
"""Fail closed before deploying the test image pair. Requires AWS CLI v2 and
credentials for the explicitly selected test account; never starts a deployment.
"""
import argparse
import json
import re
import subprocess
import sys

REGION = "us-west-2"
REPOSITORIES = ("commonwealth-test-application-api", "commonwealth-test-application-publicweb")


def aws(*args):
    return json.loads(subprocess.check_output(
        ["aws", "--region", REGION, "--output", "json", *args], text=True
    ))


def verify_scan(repository, result, account):
    """Accept only completed scans, well-formed immutable digests and zero high/critical."""
    if result.get("imageScanStatus", {}).get("status") != "COMPLETE":
        raise ValueError(f"{repository}: ECR scan has not completed")
    digest = result.get("imageId", {}).get("imageDigest", "")
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        raise ValueError(f"{repository}: missing or invalid image digest")
    findings = result.get("imageScanFindings")
    if not isinstance(findings, dict) or not findings.get("imageScanCompletedAt"):
        raise ValueError(f"{repository}: scan findings not available")
    counts = findings.get("findingSeverityCounts") or {}
    if not isinstance(counts, dict) or any(
        not isinstance(n, int) or isinstance(n, bool) or n < 0 for n in counts.values()
    ):
        raise ValueError(f"{repository}: invalid scan finding counts")
    if counts.get("HIGH", 0) or counts.get("CRITICAL", 0):
        raise ValueError(f"{repository}: image is blocked by high/critical ECR findings: {counts}")
    return f"{account}.dkr.ecr.{REGION}.amazonaws.com/{repository}@{digest}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account", required=True)
    parser.add_argument("--tag", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]{12}", args.account) or not re.fullmatch(r"test-[a-f0-9]{12,64}", args.tag):
        parser.error("Supply an explicit 12-digit account and test release tag")
    if aws("sts", "get-caller-identity")["Account"] != args.account:
        raise ValueError("AWS credential account mismatch")
    images = {}
    for repository in REPOSITORIES:
        result = aws("ecr", "describe-image-scan-findings", "--repository-name", repository,
                     "--image-id", f"imageTag={args.tag}")
        images[repository] = verify_scan(repository, result, args.account)
    print(json.dumps(images, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, subprocess.CalledProcessError, KeyError) as exc:
        print(f"Deployment refused: {exc}", file=sys.stderr)
        sys.exit(1)
