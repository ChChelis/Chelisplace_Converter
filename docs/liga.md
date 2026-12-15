# Relatório de coleção LigaMagic (`lgs/`, endereço `lgstools.chelisplace.com/relatorioliga`)

> Desde 14/12/2026 `lgstools.chelisplace.com/` é o **seletor das LGS Tools** (`lgs/index.html`); o relatório continua em `/relatorioliga`. Ver `docs/urls_tools.md`.

Portado do handoff `relatorio-liga` / `breakdown` (regras na seção 4 dele). Só para a equipe: o detalhado, o bulk e os descontos ficam visíveis. Sem histórico, sem servidor: tudo roda no navegador.

## Fluxo
1. Usuário arrasta o favorito **Coletar coleção Liga** (gerado em `/relatorioliga` a partir de `coletaLiga`, em `lgs/liga_coleta.js`).
2. Na LigaMagic, clica no favorito. Ele lê todas as páginas (menor preço, modo imagens), comprime o JSON (gzip + base64url) e mostra **Abrir relatório**.
3. `/relatorioliga#d=…` abre, valida, mostra o relatório e baixa o PDF (Relatório ou Breakdown). O fragmento nunca vai ao servidor e é apagado da barra de endereço.
Plano B: colar o JSON ou enviar `liga-<id>.json`.

**Por que não colar só o link:** a LigaMagic responde 403 com desafio da Cloudflare a qualquer acesso fora do navegador e traz `Cross-Origin-Resource-Policy: same-origin`, então nem o servidor nem outra página conseguem ler. Não contornar. Os termos de uso da Liga sobre coleta automatizada não foram verificados.

## Publicação (projeto separado do site de pedidos)
Pasta `lgs/` própria; não depende de `site/` além do `style.css`, copiado por `lgs/build.sh`.
Cloudflare **Pages**, projeto `chelisplace-lgstools` (`chelisplace-lgstools.pages.dev`), repositório `ChChelis/Chelisplace_Converter`, branch de produção `claude/language-understanding-7egp47`. **Build command** `sh lgs/build.sh`; **output directory** `lgs/public`; root em branco. Domínio personalizado `lgstools.chelisplace.com`; no Squarespace Domains, CNAME `lgstools` para `chelisplace-lgstools.pages.dev`. Cada push na branch de produção publica em cerca de 1 min.
`lgs/wrangler.jsonc` (deploy como Worker) é só plano B: Worker não aceita domínio próprio com o DNS fora da Cloudflare.

## Arquivos
- `liga.js`: validação (entrada não confiável) e cálculo em centavos inteiros, meio para cima. Testes: `node --test lgs/test/liga.test.mjs` (inclui o caso real 651086 e o caso mínimo do handoff).
- `liga_pdf.js`: PDF com jsPDF (`jspdf.umd.min.js` 4.2.1, MIT, copiado de `npm pack jspdf@4.2.1`). Helvetica padrão: caracteres fora do Latin-1 perdem o acento.
- `liga_pag.js`, `liga.html`: página. `liga_config.js`, `liga-config.html`: configuração.
- Configuração (`localStorage` `liga_config`): limite (R$ 5), limite do bulk menor (R$ 2), descontos, 45/70%, descontos do bulk (95/90), cor do cabeçalho, logo. Valores de fábrica = handoff.

## Pontos de atenção
- Miniaturas: `repositorio.sbrauble.com` não manda CORS, então o PDF busca as imagens pela ponte `/imagem?u=<url>` (`lgs/_worker.js`, Pages modo avançado; só aceita esse host, sem redirecionar, até 3 MB). Sem a ponte (ex.: `http.server` local) o PDF sai com "sem imagem"; a tela mostra as imagens direto. Testado local com `npx wrangler pages dev lgs/public`.
- Coleta com zero cartas ou com soma divergente é rejeitada (não mostra números).
- Coleção de uma página: a soma não é conferida; a tela avisa.
- O bookmarklet depende dos seletores da Liga (modo imagens). Se a Liga mudar o HTML, ele acusa erro ou zero cartas.
- Não foi testado contra a LigaMagic de verdade (só contra uma página simulada), porque daqui ela dá 403.
- Celular: favorito com código não roda no Brave do Android, e `view-source:` também não abre lá (vira pesquisa). Foi tentado e removido um fluxo de colar o código-fonte. Decisão do Chelis (15/12/2026): no celular, usar a skill do Claude, não o site.
