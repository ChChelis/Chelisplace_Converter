#!/bin/sh
# Monta lgs/public (o que a Cloudflare publica). Build: "sh lgs/build.sh"; deploy: "npx wrangler deploy --config lgs/wrangler.jsonc".
# Usa o mesmo visual do site de pedidos.
set -e
cd "$(dirname "$0")"
rm -rf public && mkdir public
cp liga.html liga-config.html liga.js liga_pdf.js liga_pag.js liga_coleta.js liga_config.js jspdf.umd.min.js _headers public/
cp liga.html public/index.html
cp ../site/style.css public/
