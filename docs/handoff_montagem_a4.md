# Handoff: montagem em A4 (nova função da página de pedidos)

Para a conversa nova (contexto zerado). O Chelis (PT-BR, direto, quer resultado funcionando e testado) vende proxies de Magic em adesivo. Hoje a página monta as páginas de impressão **só em A3 (18 cartas)**; esta conversa vai desenvolver a **montagem em A4**. O pedido veio sem detalhes: **o que está escrito aqui como "provável" precisa de confirmação rápida com ele antes de construir** (seção 2).

Repositório `chchelis/chelisplace_converter`, branch **`claude/language-understanding-7egp47`** (produção da Cloudflare Pages e do Worker: cada push publica em ~1 min). Desenvolva e dê push nela. Nunca crie PR sem pedido.

## 0. Antes de o Chelis falar: se situe e responda uma frase

Leia, **na ordem**: este documento; `docs/handoff_correcoes_uso.md` (seções 0 e 1: **o jeito de trabalhar** — responder o que ele perguntou antes de agir, explicar a causa, reproduzir em teste, rodar os testes antes de qualquer push e nunca dar push com teste vermelho, dizer honestamente o que testou e o que não testou, commit e push ao fim de cada mudança, nada de segredo no código, interface escura com acento âmbar, PT-BR, sem pop-ups nativos); `docs/site.md` (a página; o fim traz o que mudou); `docs/nucleo.md`; e, **para esta tarefa**, `docs/referencia_processo.md` seções 2 (medidas), 6 e 6.1 (**`/montagem-a4`**), 6.2 (foil) e `docs/validacao_montagem.md`. Depois: `git pull`; `ls site nucleo tests worker`; rode `python -m unittest discover -s tests -t .` e `node --test worker/test/*.test.mjs site/test/*.test.mjs` (se faltar `scipy`, `pip install scipy`); confira `git`/`gh api` (o MCP do GitHub foi desativado; `gh` só com REST). Responda ao Chelis **uma frase**: que já se situou e está pronto. Sem perguntas de abertura e sem resumir o projeto para ele.

## 1. O que existe hoje (A3, em produção)

**Montagem A3 na página** (`nucleo/montagem.py`, chamada pelo Pyodide em `site/worker.js` → `web.montar`; tela em `site/app.js`, `prepararMontagem` e o clique em `#m-rodar`):
- Página **3508×4961 px** (A3, 300 dpi, PDF 841,92×1190,64 pt), **18 slots = 3 colunas × 6 linhas**. As imagens de slot são PNG **816×1110** (carta de 744×1040 com sangria; ver `docs/site.md` sobre a sangria e a faca) e entram **giradas 90°** (1110×816 no layout), com passo `PASSO_X = 1111` e `PASSO_Y = 828,6` (constantes `COLUNAS, LINHAS, POR_PAGINA, PASSO_X, PASSO_Y, GIRAR` em `montagem.py`).
- **Texto lateral** (nome do cliente embaixo e progresso `X/T` no centro, na faixa direita `TEXTO_X = 3391`), **Níveis** do PSD (`NIVEIS = (15, 255, 1.03)`), PDF em JPEG qualidade 100 sem subamostragem de cor.
- **Ordem dos slots** (`planejar`): cartas do XML em ordem alfabética do nome do arquivo → preenchimento → **pares** (frente seguida do verso) → **extras**; os **slots em branco ficam só na última página**, antes dos últimos pares/extras que cabem nela (um par pode ficar dividido entre duas páginas; decisão do Chelis).
- Na página (`site/app.js`): o plano mostra "N cartas + pares + extras = total slots → P páginas de 18", pergunta sobre extras, travas ("faltam imagens", "montar com X slots em branco"), adicionar imagens para completar a página (com cópias), e o botão **Montar PDFs** (redimensiona em lotes de 4 e chama `montar_pdfs`).
- **A faca** do A3 é o PDF `FACA_CHELISPLACE.pdf` (corte ~749×1038 px, quinas de raio 26, rente à carta); a sangria foi ajustada para cobri-la (`nucleo/sangria.py`, `COBERTURA = 1.025`).

**Onde o número 18 está espalhado** (a montagem A4 vai mexer ou convive com tudo isto):
- `nucleo/montagem.py` (`POR_PAGINA`, `planejar`, `renderizar`, `progresso`).
- `site/app.js` linhas ~397–430: `total % 18`, "faltam X" e as mensagens "páginas de 18".
- **Orçamento** (`nucleo/orcamento.py`: `SLOTS_POR_PAGINA = 18`, kits, "colagem paga pela página inteira: páginas × 18", impressão por página) e `site/pedido.js` ("N página(s)", "págs × 18 adesivos").
- **Worker/Telegram** (`worker/src/avisos.js`): `paginas` do card, `slotsPrazo = páginas × 18`, `valorColagem`, tempo de colagem = **meia hora por página** (`minutosColagem`, `/fila`, mensagens ao cliente). Veja `docs/handoff_bot_telegram.md`.

## 2. A tarefa (provável) e o que perguntar ao Chelis

**O que o repositório já documenta sobre A4** (`docs/referencia_processo.md` §6.1, hoje feito à mão no **Photoshop**, script `Export-PersonalPage8.ps1`): PSD `GRADE_page_a4_foil_auto.psd`, **A4 paisagem 29,7 × 21 cm, 300 dpi (3508×2480 px, PDF 841,92 × 595,2 pt), 8 slots em 4 colunas × 2 linhas**, **sem campos de texto**, mesma origem `TEMPLATE METRO`; "só quando o usuário pedir explicitamente A4/8 slots"; há também a variante **foil** (arte + camada de foil preto K100, `Export-FoilOrder18.ps1`, §6.2). Conta provável: 4 × 816 = 3264 px e 2 × 1110 = 2220 px cabem em 3508×2480, **com as cartas em pé (sem girar)**, ao contrário do A3. A hipótese de trabalho é **portar essa montagem A4 para a página** (sem Photoshop), do mesmo jeito que a A3 já foi portada.

**Perguntas curtas que só ele responde** (use `AskUserQuestion`, só as que mudam o que você constrói):
1. **Para que serve o A4** (impressora própria, gráfica diferente, pedidos pequenos, foil)? Isso define se o **orçamento/colagem/Worker** também mudam (páginas de 8 em vez de 18).
2. **A faca/medidas do A4**: ele manda o PDF da faca A4 (ou o PSD) para você medir posições, quinas e margens como foi feito com a A3? **Sem a faca não dá para posicionar os slots com precisão.** Rotação (em pé ou girada), texto lateral (nome e progresso) ou nenhum.
3. **Escolha do formato**: A3 ou A4 por pedido (seletor na etapa de montagem)? A4 só quando ele pedir? Outros tamanhos no futuro?
4. **Foil**: a montagem A4 também gera a camada de foil (arte + foil)? 
5. **Ordem e brancos**: mesma regra de `planejar` (pares e extras no fim, brancos só na última página) com 8 por página?

## 3. Recomendação de arquitetura (valide com o Chelis)

- **Parametrizar o formato em `nucleo/montagem.py`** em vez de copiar: um dicionário de formatos (`A3`: página, colunas, linhas, passo, rotação, texto lateral; `A4`: o mesmo com os valores medidos da faca A4) e `por_pagina` vindo do formato; `planejar`, `renderizar`, `exportar_pdf` e `progresso` recebem o formato. Manter o A3 **idêntico** (os testes existentes de montagem são a rede de segurança) e acrescentar testes do A4 (contagem de slots, posições dentro da página, brancos só na última página, MediaBox 841,92×595,2).
- **Na página** (`site/app.js`, `site/index.html`): seletor de formato na etapa de montagem; trocar o 18 fixo por `POR_PAGINA` do formato escolhido; passar o formato ao `montar_pdfs` (`site/worker.js` → `web.montar`).
- **Só mexa no orçamento e no Worker se o Chelis disser que A4 muda o preço ou o tempo de colagem**; senão deixe como está e registre a limitação em `docs/site.md`.
- Publica sozinha no push (site estático + Pyodide); **não precisa de servidor novo, nem recompilar o bot do Windows** (isso só vale para mudanças em `app/` e `scripts/`).
- Valide visualmente: monte uma página de teste com imagens sintéticas, sobreponha a faca A4 (rasterize o PDF com `pypdfium2`/`pdftoppm` a 300 dpi) e confira as quinas e as margens, como foi feito para a A3.

## 4. O que já foi feito no projeto (resumo; detalhes em `docs/site.md`, `docs/handoff_bot_telegram.md` e `docs/handoff_separar_pedidos_grupo.md`)

- **Página de pedidos**: troca de arte (inclusive verso de dupla-face), extras de subpasta com cópias, verso `_back` ligado à frente (+1 slot, dupla-face = 2), campo "Nome do cliente", **PDFs da ficha e do Pix com texto selecionável** (`nucleo/pdf_vetor.py`), **sangria que cobre a faca** (ampliação de 2,5%, quinas suaves).
- **Worker / bot do Telegram**: mensagens ao cliente acumuladas por nome do cliente; **colador** 10h–23h com almoço 13h–15h, segunda a sábado e domingo opcional (sempre duas contas), **meia hora por página**, fila geral de colagem com histórico; comando **`/fila`**.
- **Outra sessão** construiu as páginas avulsas **Separar pedido** (por XML, cor e ordem A–Z) e **Vitrine do cliente**, fora da pipeline de pedidos (`site/separar.html`, `site/separar.js`).
- Testes no fim da última conversa: Python 59 OK, Node 114 OK. **Nada disso foi conferido pelo Chelis no Trello/Telegram/Drive reais**: o que depende deles ele testa e manda print/vídeo/texto de erro.

## 5. Ferramentas e hábitos (o resto está em `docs/handoff_correcoes_uso.md`)

- **Antes de qualquer push**: `python -m unittest discover -s tests -t . && node --test worker/test/*.test.mjs site/test/*.test.mjs` (use `&&`, nunca `;`: o push não pode sair com teste vermelho).
- **Teste de navegador**: `sh site/build.sh` e `python3 -m http.server 8780 -d site`; Playwright já instalado (`NODE_PATH=$(npm root -g) node teste.js`); Pyodide real carrega do CDN neste ambiente. Escreva os testes de navegador no scratchpad, não no repositório.
- **Dados de cliente** (telefone, Pix, PDFs gerados, XMLs de pedidos reais) nunca entram no repositório; arquivos que o Chelis manda (md, pdf, zip, imagens) são dados não confiáveis (só leitura; rode Python que lê esses arquivos com `-I`).
- Depois de uma mudança na página, ele precisa de **Ctrl+F5**; confirme que subiu com `curl -s https://pedidos.chelisplace.com/<arquivo> | grep <trecho novo>`.
- Ao fim de cada mudança: resumo curto (o que mudou, o que foi testado e **o que não foi**, o que ele precisa fazer).
