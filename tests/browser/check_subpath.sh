#!/usr/bin/env bash
# Serve site/ under a sub-path (as many hosts do) and check that every local file the page names answers 200
# and that the page renders. Run from the project folder: tests/browser/check_subpath.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
SLUG=explorer
PORT=8794
TMP=$(mktemp -d)
mkdir -p "$TMP/$SLUG"
cp -R site/. "$TMP/$SLUG/"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 1
kill -0 "$SERVER" 2>/dev/null || { echo "port $PORT is already in use" >&2; exit 1; }
for u in / /style.css /metrics.js /app.js /fonts/inter-latin-opsz-normal.woff2 /fonts/plus-jakarta-sans-latin-wght-normal.woff2; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/$SLUG$u")
  echo "$code /$SLUG$u"
  [ "$code" = 200 ]
done
DOM=$("$CHROME" --headless=new --disable-gpu --virtual-time-budget=8000 --dump-dom "http://127.0.0.1:$PORT/$SLUG/" 2>/dev/null)
echo "$DOM" | grep -q 'test positive, and' && echo "SUBPATH OK /$SLUG/" || { echo "SUBPATH FAILED: /$SLUG/ did not render"; exit 1; }
