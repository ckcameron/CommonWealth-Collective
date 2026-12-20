#!/usr/bin/env python3
"""Dedicated private backup task. No passwords or volunteer data in logs.

Requires a correctly scoped IAM workload identity, separately approved read-only
backup DB principal, pg_dump/pg_restore and AWS CLI v2. Run only on encrypted
ephemeral storage and in a private network. The recovery-point manifest is
published only after both independent archive copies are uploaded.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import uuid


@dataclass(frozen=True)
class Target:
    bucket: str
    region: str
    key: str


@dataclass(frozen=True)
class Config:
    host: str
    region: str
    database: str
    user: str
    ca: str
    scratch: str
    targets: tuple[Target, Target]


def parse_config(env):
    host, region, database, user, ca, scratch = (
        env.get(k, "") for k in ("BACKUP_DATABASE_HOST", "BACKUP_DATABASE_REGION",
                               "BACKUP_DATABASE_NAME", "BACKUP_DATABASE_USER",
                               "BACKUP_RDS_CA", "BACKUP_ENCRYPTED_SCRATCH")
    )
    region_pattern = r"[a-z]{2}-[a-z0-9-]+-\d"
    if (not re.fullmatch(region_pattern, region)
            or not re.fullmatch(r"[a-z0-9-]+\.cluster-[a-z0-9]+\." + re.escape(region) + r"\.rds\.amazonaws\.com", host)
            or not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]{0,62}", database)
            or user != "cw_backup"
            or not ca or not Path(ca).is_file()
            or not scratch or not Path(scratch).is_dir()):
        raise ValueError("Invalid approved backup database, CA or encrypted scratch configuration")
    targets = []
    for suffix in ("A", "B"):
        bucket, target_region, key = (env.get(f"BACKUP_{name}_{suffix}", "") for name in ("BUCKET", "REGION", "KMS_KEY"))
        if (not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket)
                or not re.fullmatch(region_pattern, target_region)
                or not re.fullmatch(r"arn:aws:kms:" + re.escape(target_region) + r":[0-9]{12}:key/[a-f0-9-]{36}", key)):
            raise ValueError("Invalid backup destination")
        targets.append(Target(bucket, target_region, key))
    if targets[0].bucket == targets[1].bucket or targets[0].key == targets[1].key:
        raise ValueError("Two distinct independently encrypted archive destinations are required")
    return Config(host, region, database, user, ca, scratch, tuple(targets))


def checked_run(args, *, env=None, capture=False):
    # Suppress provider/DB diagnostic content; command argument vectors do not
    # contain the IAM token. Operations staff review protected task status.
    result = subprocess.run(args, env=env, stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, check=False)
    if result.returncode:
        raise RuntimeError(f"Backup operation failed: {args[0]}")
    return result.stdout.decode().strip() if capture else None


def digest_file(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def upload(path, target, key, runner):
    runner(["aws", "s3", "cp", str(path), f"s3://{target.bucket}/{key}",
            "--region", target.region, "--sse", "aws:kms", "--sse-kms-key-id", target.key,
            "--checksum-algorithm", "SHA256", "--only-show-errors"])


def execute(config, runner=checked_run):
    created_at = datetime.now(timezone.utc)
    identifier = created_at.strftime("%Y/%m/%d/%H%M%S-") + uuid.uuid4().hex
    prefix = "logical-backups/" + identifier
    # The encrypted volume is supplied by the reviewed task definition, not
    # inferred from a path or an environment flag.
    with tempfile.TemporaryDirectory(dir=config.scratch, prefix="cw-backup-") as folder:
        dump = Path(folder) / "aurora.dump"
        manifest = Path(folder) / "manifest.json"
        token = runner(["aws", "rds", "generate-db-auth-token", "--hostname", config.host,
                        "--port", "5432", "--region", config.region, "--username", config.user],
                       capture=True)
        if not token:
            raise RuntimeError("Database authentication token was not returned")
        # pg_dump defaults to row_security=off and fails if RLS would silently
        # omit rows. No --enable-row-security option is permitted.
        pg_env = {k:v for k,v in os.environ.items() if not k.startswith("PG")}
        pg_env.update({"PGHOST":config.host, "PGPORT":"5432", "PGDATABASE":config.database,
                       "PGUSER":config.user, "PGSSLMODE":"verify-full", "PGSSLROOTCERT":config.ca,
                       "PGPASSWORD":token})
        try:
            runner(["pg_dump", "--no-password", "--format=custom", "--file", str(dump)], env=pg_env)
        finally:
            pg_env.pop("PGPASSWORD", None)
            del token
        if not dump.is_file() or dump.stat().st_size < 1:
            raise RuntimeError("Missing logical backup")
        # Validate the archive catalog before upload; this does NOT substitute
        # for a complete isolated restore rehearsal.
        runner(["pg_restore", "--list", str(dump)])
        manifest.write_text(json.dumps({
            "format": "postgresql-custom", "database": config.database,
            "created_at": created_at.isoformat(), "object": prefix + "/aurora.dump",
            "sha256": digest_file(dump), "bytes": dump.stat().st_size,
            "restore_test_required": True,
        }, sort_keys=True) + "\n")
        for destination in config.targets:
            upload(dump, destination, prefix + "/aurora.dump", runner)
        # Never mark a partial data upload as a completed backup. A failed
        # manifest replication is itself a failed job and must alert operators.
        for destination in config.targets:
            upload(manifest, destination, prefix + "/manifest.json", runner)
    return {"status": "uploaded_both", "backup_id": identifier}


def main():
    os.umask(0o077)
    try:
        print(json.dumps(execute(parse_config(os.environ))))
    except (ValueError, RuntimeError, OSError):
        print("Logical backup failed; review protected task status and retry through the recovery runbook.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
