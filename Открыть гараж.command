#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ ! -x node_modules/.bin/vite ]; then ./tools/npm-local ci; fi
./tools/npm-local run dev -- --open
