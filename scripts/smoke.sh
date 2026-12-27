#!/usr/bin/env bash
# Smoke test. Usage: scripts/smoke.sh [base-url] (default: wrangler dev on :8787)
set -euo pipefail
BASE="${1:-http://localhost:8787}"
fail=0
for path in / /endpoint /cloud /ot-iot; do
  out="$(curl -s --suppress-connect-headers --max-time 20 -o /dev/null -D - "$BASE$path" | tr -d '\r' || true)"
  got="$(head -1 <<<"$out" | awk '{print $2}')"
  if [[ "$got" != 200 ]]; then echo "FAIL $path: status ${got:-none}, want 200"; fail=1; continue; fi
  for h in "strict-transport-security: " "content-security-policy: default-src 'none'" "x-frame-options: DENY" "x-content-type-options: nosniff"; do
    grep -qi "^$h" <<<"$out" || { echo "FAIL $path: missing header $h"; fail=1; }
  done
  echo "checked $path"
done
got="$(curl -s --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/no-such-page" || true)"
[[ "$got" == 404 ]] || { echo "FAIL /no-such-page: status $got, want 404"; fail=1; }
curl -s --max-time 20 "$BASE/no/such-page" | grep -q 'We could not find that page' || { echo "FAIL /no/such-page: the 404 page is missing"; fail=1; }
for path in /sitemap.xml /robots.txt /share.png /.well-known/security.txt; do
  got="$(curl -s --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$path" || true)"
  [[ "$got" == 200 ]] || { echo "FAIL $path: status $got, want 200"; fail=1; }
done
exit $fail
