#!/usr/bin/env bash
# Run axe-core and the keyboard, chart-contrast and Content-Security-Policy checks (tests/a11y/axe_run.mjs) on the page,
# in headless Chrome. The tools come from node_modules (npm ci), so the versions are the locked ones.
# Run from the project folder: tests/a11y/run_axe.sh   (set CHROME for a Chrome that is not the macOS one)
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -d node_modules/axe-core ] || { echo "run npm ci first" >&2; exit 1; }
PORT=8795
TMP=$(mktemp -d)
cp -R site/. "$TMP/"
rm -f "$TMP/_headers"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 1
kill -0 "$SERVER" 2>/dev/null || { echo "port $PORT is already in use" >&2; exit 1; }
node tests/a11y/axe_run.mjs "$PWD/node_modules" "http://127.0.0.1:$PORT" "/" "/#mode=s&seed=3&k=1&thr=12" | tee "${A11Y_JSON:-/dev/null}" | python3 -c '
import json, sys
d = json.load(sys.stdin)
print("axe-core", d["axe"])
for p, rec in d["pages"].items():
    for scheme, s in rec.items():
        extra = ""
        if "chartText" in s:
            extra = " chart text min ratio %s (%d texts), %d tab stops, %d console errors, %d policy violations" % (
                s["chartText"]["minRatio"], s["chartText"]["checked"], len(s.get("tabStops", [])), len(s["consoleErrors"]), len(s["cspViolations"]))
        print("%-40s %-5s violations %d, passes %d%s" % (p, scheme, len(s["violations"]), s["passes"], extra))
for t in d.get("topics", []):
    print("%s explanation, %s (%s)" % ("PASS" if t["ok"] else "FAIL", t["name"], t["got"]))
for t in d.get("touch", []):
    print("%s touch, %s (scrolled %d px, threshold %.2f to %.2f)" % ("PASS" if t["ok"] else "FAIL", t["name"], t["scrolled"], t["from"], t["to"]))
'
