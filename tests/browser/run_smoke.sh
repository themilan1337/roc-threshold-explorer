#!/usr/bin/env bash
# Headless-Chrome smoke test of the real page. Run from the project folder: tests/browser/run_smoke.sh
# Only site/ and tests/browser/ are served (a temporary copy, on 127.0.0.1), never the project root.
set -euo pipefail
cd "$(dirname "$0")/../.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT=8793
TMP=$(mktemp -d)
mkdir -p "$TMP/site" "$TMP/tests/browser"
cp -R site/. "$TMP/site/"
cp tests/browser/smoke.html tests/browser/layout.html "$TMP/tests/browser/"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 1
kill -0 "$SERVER" 2>/dev/null || { echo "port $PORT is already in use" >&2; exit 1; }
# The verdict is read from the result block only: the source of the test page also contains the words "SMOKE OK".
FAIL=0
for t in smoke:SMOKE layout:LAYOUT; do
  IFS=: read -r page word <<<"$t"
  # scroll bars take 15 px of the window on Linux and none on a Mac or a phone: without them the sizes below mean the same everywhere
  RES=$("$CHROME" --headless=new --hide-scrollbars --disable-gpu --virtual-time-budget=60000 --dump-dom "http://127.0.0.1:$PORT/tests/browser/$page.html" 2>/dev/null |
    sed -n '/<pre id="out">/,/<\/pre>/p' | sed 's/<[^>]*>//g')
  printf '%s\n' "$RES"
  grep -qx "$word OK" <<<"$RES" || FAIL=1
done
exit $FAIL
