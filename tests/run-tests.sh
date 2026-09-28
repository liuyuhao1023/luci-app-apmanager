#!/bin/sh
set -eu

BASE=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/apmanager-test.XXXXXX")
PORT=19090
PID=""

cleanup() {
	[ -z "$PID" ] || kill "$PID" 2>/dev/null || true
	rm -rf "$TMP_DIR"
}
trap cleanup EXIT HUP INT TERM

"$BASE/build/apmanagerd" --foreground --port "$PORT" --state "$TMP_DIR/state.json" --offline-timeout 2 >"$TMP_DIR/stdout" 2>"$TMP_DIR/stderr" &
PID=$!
sleep 1
python3 "$BASE/tests/send_discovery.py" --port "$PORT"
sleep 1
python3 - "$TMP_DIR/state.json" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
assert data["service"] == "running"
assert data["mode"] == "passive"
assert data["total"] == 1
assert data["online"] == 1
ap = data["devices"][0]
assert ap["mac"] == "18:40:A4:AE:F8:F7"
assert ap["model"] == "XD9500Q"
assert ap["requested_ip"] == "192.168.188.253"
assert ap["client"] == "udhcp 1.19.4"
assert ap["discoveries"] == 1
PY
sleep 2
python3 - "$TMP_DIR/state.json" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
assert data["online"] == 0
assert data["offline"] == 1
assert data["devices"][0]["status"] == "offline"
PY
python3 "$BASE/tests/test_offer_lab.py"
if "$BASE/build/apmanagerd" --mode active --port 19091 --state "$TMP_DIR/invalid.json" >/dev/null 2>&1; then
	echo 'active mode unexpectedly accepted' >&2
	exit 1
fi
printf 'All apmanager tests passed.\n'
