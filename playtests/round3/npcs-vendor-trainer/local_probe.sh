#!/usr/bin/env bash
# Shake-out run for drive.cjs against MY OWN dist, locally: one headless Chromium,
# the served bundle asserted before anything is measured. This exists to catch DRIVER
# bugs; the shippable evidence is the Daytona run (standing Director order: no local
# SwiftShader for video). Artifacts land in /tmp/opencode, never in playtests/.
set -u
cd /root/orca/workspaces/wow-northshire-agentic/npcs-vendor-trainer
OUT=${OUT:-/tmp/opencode/l3-local-probe}
rm -rf "$OUT"; mkdir -p "$OUT"

PORT=$(node -e 'const n=require("net");const s=n.createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close();});')
echo "PORT=$PORT"
npx vite preview --host 127.0.0.1 --port "$PORT" >/tmp/opencode/preview.log 2>&1 &
PV=$!
trap 'kill $PV 2>/dev/null' EXIT
code=000
for i in $(seq 1 40); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" || echo 000)
  [ "$code" = "200" ] && break
  sleep 1
done
echo "HTTP=$code"
SERVED=$(curl -s "http://127.0.0.1:$PORT/" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1 | sed 's#^assets/##')
DIST=$(ls dist/assets | grep -E '^index-.*\.js$' | head -1)
echo "SERVED=$SERVED"
echo "DIST  =$DIST"
if [ -z "$SERVED" ] || [ "$SERVED" != "$DIST" ]; then echo "BUNDLE_MISMATCH — refusing to measure"; exit 2; fi
echo "BUNDLE_MATCH=yes"

QA_LOCAL_PREVIEW=1 REC_EVERY=${REC_EVERY:-12} DRIVER_BUDGET_S=${DRIVER_BUDGET_S:-420} \
CHROMIUM_BIN=/usr/bin/chromium NODE_PATH=/usr/local/lib/node_modules \
  node playtests/round3/npcs-vendor-trainer/drive.cjs "http://127.0.0.1:$PORT/?nosave=1" "$OUT"
echo "DRIVER_EXIT=$?"
