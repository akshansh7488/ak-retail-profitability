#!/bin/bash
set -e
cd -- "$(dirname -- "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo 'Python 3 is required. Install it once before running offline.'
  exit 1
fi
echo 'Open http://127.0.0.1:8041 in your browser. Press Ctrl+C to stop.'
exec python3 -m http.server 8041 --bind 127.0.0.1 --directory dist
