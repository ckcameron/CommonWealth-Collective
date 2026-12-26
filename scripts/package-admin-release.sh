#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${1:-${ROOT}/dist/releases}"
: "${VITE_COGNITO_USER_POOL_ID:?Set the target Cognito user pool ID}"
: "${VITE_COGNITO_CLIENT_ID:?Set the target Cognito app client ID}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/docs/risk-forms" "$WORK/apps/admin" "$WORK/api-src" "$WORK/release/admin" "$WORK/release/api" "$OUT_DIR"

cp -a "$ROOT/apps/admin/index.html" "$ROOT/apps/admin/src" "$ROOT/apps/admin/package.json" "$ROOT/apps/admin/package-lock.json" "$ROOT/apps/admin/tsconfig.json" "$ROOT/apps/admin/vite.config.ts" "$WORK/apps/admin/"
# Stage precisely the ten canonical blank draft materials needed by raw imports.
# Do not copy a whole docs tree or private operational records.
risk_policy="$ROOT/docs/insurance-risk-management-policy.md"
test -f "$risk_policy"
test ! -L "$risk_policy"
cp -- "$risk_policy" "$WORK/docs/"
for name in 01-volunteer-participation 02-media-consent 03-driver-verification 04-task-boundaries 05-partner-host-mou 06-event-participant 07-incident-report 08-equipment-inventory 09-broker-quote-checklist; do
  source="$ROOT/docs/risk-forms/$name.md"
  test -f "$source"
  test ! -L "$source"
  cp -- "$source" "$WORK/docs/risk-forms/"
done
cp -a "$ROOT/apps/api/src" "$ROOT/apps/api/package.json" "$ROOT/apps/api/package-lock.json" "$ROOT/apps/api/tsconfig.json" "$WORK/api-src/"

npm --prefix "$WORK/apps/admin" ci --no-audit --no-fund
npm --prefix "$WORK/apps/admin" run build
npm --prefix "$WORK/api-src" ci --no-audit --no-fund
npm --prefix "$WORK/api-src" run build
npm --prefix "$WORK/api-src" ci --omit=dev --no-audit --no-fund

cp -a "$WORK/apps/admin/dist/." "$WORK/release/admin/"
cp -a "$WORK/api-src/dist" "$WORK/release/api/"
cp -a "$WORK/api-src/node_modules" "$WORK/release/api/"
cp -a "$WORK/api-src/package.json" "$WORK/release/api/"

find "$WORK/release" -type f \( -name '*.map' -o -name '.env' -o -name '.env.*' \) -delete
if find "$WORK/release" -type f \( -name '.env' -o -name '.env.*' -o -name '*.pem' -o -name '*.key' -o -name '*.p12' -o -name '*.pfx' \) | grep -q .; then
  echo "Refusing to package environment or private-key material." >&2
  exit 1
fi

COMMIT="${GITHUB_SHA:-$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)}"
BUILD_EPOCH="${SOURCE_DATE_EPOCH:-$(date +%s)}"
BUILT_AT_UTC="$(date -u -d "@$BUILD_EPOCH" +%Y-%m-%dT%H:%M:%SZ)"
cat > "$WORK/release/release-manifest.json" <<EOF
{
  "application": "CommonWealth Collective private admin",
  "commit": "$COMMIT",
  "admin_user_pool_id": "$VITE_COGNITO_USER_POOL_ID",
  "built_at_utc": "$BUILT_AT_UTC",
  "contents": ["admin static SPA", "API dist and production node_modules"]
}
EOF

test -s "$WORK/release/admin/index.html"
test -s "$WORK/release/api/dist/server.js"
test -d "$WORK/release/api/node_modules/aws-jwt-verify"

NAME="commonwealth-admin-${COMMIT:0:12}.tar.gz"
tar --sort=name --mtime="@$BUILD_EPOCH" --owner=0 --group=0 --numeric-owner -I 'gzip -n' \
  -cf "$OUT_DIR/$NAME" -C "$WORK/release" admin api release-manifest.json
(
  cd "$OUT_DIR"
  sha256sum "$NAME" > "$NAME.sha256"
)
echo "Created $OUT_DIR/$NAME"
echo "Checksum: $OUT_DIR/$NAME.sha256"
