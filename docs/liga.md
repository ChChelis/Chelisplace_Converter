# Relatório de coleção LigaMagic (`lgs/`, endereço `lgs.chelisplace.com`)

Portado do handoff `relatorio-liga` / `breakdown` (regras na seção 4 dele). Só para a equipe: o detalhado, o bulk e os descontos ficam visíveis. Sem histórico, sem servidor: tudo roda no navegador.

## Fluxo
1. Usuário arrasta o favorito **Coletar coleção Liga** (gerado em `/liga` a partir de `coletaLiga`, em `lgs/liga_coleta.js`).
2. Na LigaMagic, clica no favorito. Ele lê todas as páginas (menor preço, modo imagens), comprime o JSON (gzip + base64url) e mostra **Abrir relatório**.
3. `/liga#d=…` abre, valida, mostra o relatório e baixa o PDF (Relatório ou Breakdown). O fragmento nunca vai ao servidor e é apagado da barra de endereço.
Plano B: colar o JSON ou enviar `liga-<id>.json`.

**Por que não colar só o link:** a LigaMagic responde 403 com desafio da Cloudflare a qualquer acesso fora do navegador e traz `Cross-Origin-Resource-Policy: same-origin`, então nem o servidor nem outra página conseguem ler. Não contornar. Os termos de uso da Liga sobre coleta automatizada não foram verificados.

## Publicação (projeto separado do site de pedidos)
Pasta `lgs/` própria; não depende de `site/` além do `style.css`, copiado por `lgs/build.sh`.
Cloudflare (Workers com arquivos estáticos, projeto `chelisplace-lgstools`): repositório `ChChelis/Chelisplace_Converter`, branch de produção `claude/language-understanding-7egp47`. **Build command** `sh lgs/build.sh`; **Deploy command** `npx wrangler deploy --config lgs/wrangler.jsonc`; **Preview command** `npx wrangler versions upload --config lgs/wrangler.jsonc`. O build monta `lgs/public`.
Endereço próprio (`lgs.chelisplace.com`): o DNS está no Squarespace Domains, e domínio personalizado em Worker exige o domínio na Cloudflare. Com DNS externo, o caminho é um projeto **Pages** (CNAME `lgs` para `<projeto>.pages.dev`, build `sh lgs/build.sh`, saída `lgs/public`), como o `pedidos`; ou mover o DNS para a Cloudflare.
Enquanto o domínio novo não existir, `site/build.sh` ainda copia os arquivos para `pedidos.chelisplace.com/liga` (2 linhas marcadas com `shortcut:`; apague quando `lgs` estiver no ar).

## Arquivos
- `liga.js`: validação (entrada não confiável) e cálculo em centavos inteiros, meio para cima. Testes: `node --test lgs/test/liga.test.mjs` (inclui o caso real 651086 e o caso mínimo do handoff).
- `liga_pdf.js`: PDF com jsPDF (`jspdf.umd.min.js` 4.2.1, MIT, copiado de `npm pack jspdf@4.2.1`). Helvetica padrão: caracteres fora do Latin-1 perdem o acento.
- `liga_pag.js`, `liga.html`: página. `liga_config.js`, `liga-config.html`: configuração.
- Configuração (`localStorage` `liga_config`): limite (R$ 5), limite do bulk menor (R$ 2), descontos, 45/70%, descontos do bulk (95/90), cor do cabeçalho, logo. Valores de fábrica = handoff.

## Pontos de atenção
- Miniaturas: o PDF só embute a imagem se `repositorio.sbrauble.com` permitir CORS; senão sai "sem imagem" (a tela mostra a imagem normalmente). Não foi testado com o host real.
- Coleta com zero cartas ou com soma divergente é rejeitada (não mostra números).
- Coleção de uma página: a soma não é conferida; a tela avisa.
- O bookmarklet depende dos seletores da Liga (modo imagens). Se a Liga mudar o HTML, ele acusa erro ou zero cartas.
- Não foi testado contra a LigaMagic de verdade (só contra uma página simulada), porque daqui ela dá 403.
