#!/bin/sh
# Monta lgs/public (o que a Cloudflare publica). Build: "sh lgs/build.sh"; saída: lgs/public.
# Usa o mesmo visual do site de pedidos. Rotas: / (seletor das LGS Tools), /relatorioliga e /relatorioliga-config.
set -e
cd "$(dirname "$0")"
rm -rf public && mkdir public
cp index.html relatorioliga.html relatorioliga-config.html liga.js liga_pdf.js liga_pag.js liga_coleta.js liga_config.js jspdf.umd.min.js _headers _redirects _worker.js public/
cp ../site/style.css public/
