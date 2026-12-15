#!/bin/sh
# Bundles each edge function into supabase/dist/<name>.js (readable, not minified), ready to deploy.
# Needs esbuild (npm i -g esbuild).
set -e
cd "$(dirname "$0")"
mkdir -p dist
for f in process-inbox capture; do
  esbuild functions/$f/index.ts --bundle --format=esm --platform=neutral --external:'jsr:*' --outfile=dist/$f.js --log-level=warning
done
