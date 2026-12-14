#!/bin/sh
# Monta tools/public (o que a Cloudflare publica em tools.chelisplace.com). Build: "sh tools/build.sh"; saída: tools/public.
set -e
cd "$(dirname "$0")"
rm -rf public && mkdir public
cp index.html _headers public/
cp ../site/style.css public/
