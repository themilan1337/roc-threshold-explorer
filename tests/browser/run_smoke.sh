#!/usr/bin/env bash
# Headless-Chrome smoke test of the real page. Run from the project folder: tests/browser/run_smoke.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT=8793
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
OUT=$("$CHROME" --headless=new --disable-gpu --virtual-time-budget=15000 --dump-dom "http://127.0.0.1:$PORT/tests/browser/smoke.html" 2>/dev/null)
echo "$OUT" | sed -n '/<pre id="out">/,/<\/pre>/p' | sed 's/<[^>]*>//g'
echo "$OUT" | grep -q "SMOKE OK"
OUT=$("$CHROME" --headless=new --disable-gpu --virtual-time-budget=20000 --dump-dom "http://127.0.0.1:$PORT/tests/browser/layout.html" 2>/dev/null)
echo "$OUT" | sed -n '/<pre id="out">/,/<\/pre>/p' | sed 's/<[^>]*>//g'
echo "$OUT" | grep -q "LAYOUT OK"
