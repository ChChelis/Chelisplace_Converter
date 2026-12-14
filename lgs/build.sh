#!/bin/sh
# Monta a pasta lgs/ para publicar (Cloudflare Pages: build "sh lgs/build.sh", saída "lgs"). Usa o mesmo visual do site de pedidos.
set -e
cd "$(dirname "$0")"
cp ../site/style.css style.css
cp liga.html index.html
