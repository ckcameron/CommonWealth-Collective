#!/usr/bin/env bash
# Package only tracked public/API build inputs from a verified Git commit.
# This archive contains source code and SQL fixtures, never production data.
set -euo pipefail
ref="${1:-HEAD}"
out="${2:-./release}"
root="$(git rev-parse --show-toplevel)"
cd "$root"
commit="$(git rev-parse --verify --end-of-options "${ref}^{commit}")"
[[ "$commit" =~ ^[a-f0-9]{40}$|^[a-f0-9]{64}$ ]]
mkdir -p "$out"
out="$(cd "$out" && pwd)"
tag="test-${commit:0:12}"
archive="$out/$tag.zip"
[[ ! -e "$archive" ]] || { echo "Refusing to overwrite an immutable archive" >&2; exit 1; }
tmp="$(mktemp "$out/.preview-XXXXXX.zip")"
trap 'rm -f "$tmp"' EXIT
git archive --format=zip --output="$tmp" "$commit" -- \
  .dockerignore Dockerfile.web README.md index.html package.json package-lock.json \
  tsconfig.json vite.config.ts src test playwright.config.ts e2e \
  docs/proposed-founding-bylaws.md docs/website-terms-and-privacy.md docs/governance-legal-review.md \
  docs/insurance-risk-management-policy.md docs/risk-forms \
  apps/api/.dockerignore apps/api/Dockerfile apps/api/package.json \
  apps/api/package-lock.json apps/api/tsconfig.json apps/api/src apps/api/test scripts/verify-certificate.mjs scripts/package-preview-release.sh \
  database/aurora infra/nginx/container.conf infra/aws/application-test/buildspec.yml
python3 - "$tmp" <<'PY'
import pathlib, stat, sys, zipfile
required = {
 "README.md", "docs/proposed-founding-bylaws.md", "docs/website-terms-and-privacy.md", "docs/insurance-risk-management-policy.md", "docs/risk-forms/README.md", "package.json", "package-lock.json", "Dockerfile.web", "apps/api/Dockerfile",
 "apps/api/package-lock.json", "scripts/package-preview-release.sh", "database/aurora/000_roles.sql",
 "database/aurora/tests/workspace.sql", "database/aurora/tests/governance.sql",
 "infra/nginx/container.conf", "infra/aws/application-test/buildspec.yml",
}
with zipfile.ZipFile(sys.argv[1]) as archive:
    names = set(archive.namelist())
    if missing := required - names:
        raise SystemExit(f"Missing required release inputs: {sorted(missing)}")
    for member in archive.infolist():
        path = pathlib.PurePosixPath(member.filename)
        if (path.is_absolute() or ".." in path.parts or
                stat.S_ISLNK(member.external_attr >> 16) or
                any(p == ".git" or p.startswith(".env") or p == "node_modules" for p in path.parts) or
                path.suffix.lower() in {".pem", ".key", ".pfx", ".p12"}):
            raise SystemExit(f"Forbidden release input: {member.filename}")
    if archive.testzip() is not None:
        raise SystemExit("Archive integrity check failed")
PY
mv "$tmp" "$archive"
trap - EXIT
printf 'commit=%s\nrelease=%s\n' "$commit" "$archive"
sha256sum "$archive"
