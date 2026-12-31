#!/bin/sh
# Monta lgs/public (o que a Cloudflare publica). Build: "sh lgs/build.sh"; saída: lgs/public.
# Usa o mesmo visual do site de pedidos. Rotas: / (seletor das LGS Tools), /relatorioliga, /relatorioliga-config, /precificador, /etiquetas, /conversor e /novidades.
set -e
cd "$(dirname "$0")"
rm -rf public && mkdir public
cp index.html relatorioliga.html relatorioliga-config.html liga.js liga_pdf.js liga_pag.js liga_coleta.js liga_config.js jspdf.umd.min.js precificador.html precificador.js precificador_coleta.js precificador_pag.js etiquetas.html etiquetas.js etiquetas_coleta.js etiquetas_pag.js conversor.html conversor.js conversor_pag.js conversor_codigos.txt conversor_magic.txt versao.js novidades.html novidades.js _headers _redirects _worker.js public/
cp ../site/style.css public/
cp ../CHANGELOG.md public/novidades.md
