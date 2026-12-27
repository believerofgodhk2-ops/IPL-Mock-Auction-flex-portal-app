#!/bin/bash
# Opens the built iOS app on a virtual iPhone and iPad and photographs it. Usage: bash e2e/ios-app.sh path/to/App.app
set -euo pipefail
mkdir -p shots
for kind in iPhone iPad; do
  id=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for r in sorted(d) if 'iOS' in r for x in d[r] if x['name'].startswith('$kind')][-1])")
  xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b >/dev/null
  xcrun simctl install "$id" "$1"
  xcrun simctl launch --stdout="$PWD/shots/$kind-out.txt" --stderr="$PWD/shots/$kind-err.txt" "$id" com.mockauction.app
  # A plain screen makes a small picture. Slow virtual devices can need minutes for the first page, so look every 15 seconds.
  for n in $(seq 1 24); do
    sleep 15; xcrun simctl io "$id" screenshot "shots/$kind-home.png" 2>/dev/null; size=$(stat -f%z "shots/$kind-home.png"); echo "$kind after $((n * 15)) s: $size bytes"
    [ "$size" -gt 500000 ] && [ "$n" -gt 1 ] && break
  done
  cat "shots/$kind-out.txt" "shots/$kind-err.txt" | tail -40 | cut -c1-300
  [ "$size" -gt 500000 ] || { echo "the app shows an empty screen on $kind"; exit 1; }
  xcrun simctl spawn "$id" launchctl list | grep com.mockauction.app || { echo "the app is no longer running on $kind"; exit 1; }
  xcrun simctl shutdown "$id"
done
