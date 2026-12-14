# Handoff: proxies de OUTRO card game (não Magic)

Para a conversa nova (contexto zerado). O Chelis (PT-BR, direto, quer resultado funcionando e testado) vende **proxies de Magic em adesivo** (imprime em A3, corta com faca, cola). Esta conversa é o **começo** de levar o processo para **outro card game**. **Ele ainda não disse qual jogo nem o que quer fazer primeiro**: a primeira ação é descobrir (seção 1).

Repositório `chchelis/chelisplace_converter`, branch **`claude/language-understanding-7egp47`** (produção da Cloudflare Pages e do Worker: cada push publica em ~1 min). Desenvolva e dê push nela. Nunca crie PR sem pedido.

## 0. Antes de o Chelis falar: se situe e responda uma frase

Leia, **na ordem**: este documento, `docs/handoff_correcoes_uso.md` (seções 0 e 1: **o jeito de trabalhar**: responder o que ele perguntou antes de agir, explicar a causa quando algo der errado, reproduzir em teste antes de dizer que funciona, rodar os testes antes de qualquer push e nunca dar push com teste vermelho, dizer honestamente o que testou e o que não testou, commit e push ao fim de cada mudança, nada de segredo no código, interface escura com acento âmbar e sem pop-ups nativos), `docs/memoria_projeto.md`, `docs/site.md` (a página; o fim traz o que mudou), `docs/nucleo.md`, `docs/referencia_processo.md` (o processo de produção). Depois: `git pull`; `ls site app scripts worker tests nucleo`; rode `python -m unittest discover -s tests -t .` e `node --test worker/test/*.test.mjs site/test/*.test.mjs` (se faltar `scipy`, `pip install scipy`; estado em 14/12/2026: Python 98 OK, Node 145 OK); confira `gh` e as ferramentas de sessão. Responda ao Chelis **uma frase**: que já se situou e está pronto e **pergunte qual jogo** (é a única pergunta de abertura permitida, porque sem isso não dá para começar). Não resuma o projeto para ele.

## 1. A tarefa: descobrir o jogo e mapear o que muda

Use `AskUserQuestion` só no que ele de fato precisa decidir. Perguntas que valem (adapte ao que ele já disser):
1. **Qual jogo** (Pokémon TCG, Yu-Gi-Oh!, Lorcana, Flesh and Blood, Star Wars Unlimited, One Piece etc.) e **para qual fim** (vender proxy adesivo como hoje? só uso próprio?).
2. **Tamanho físico da carta** e a **faca**: o processo de hoje é feito para a carta Magic padrão (63x88 mm). Yu-Gi-Oh! e outros usam tamanhos diferentes: nova faca? nova grade (quantas por A3)? Peça o PDF da faca ou as medidas, **não suponha**.
3. **De onde vêm as imagens e as listas**: no Magic, o **MPCFill** (XML com IDs do Google Drive) e o **Scryfall** (nome, set, número, cor). Existe equivalente para o jogo novo? Qual API pública de cartas (ex.: pokemontcg.io, YGOPRODeck, Lorcast)? Como o cliente manda a lista (formato do site do jogo)?
4. **Preço, gráfica e produção**: a tabela de preço (`nucleo/orcamento.py`) e o custo de gráfica/colagem valem iguais? E o Trello/Telegram/Worker (colunas, mensagens, prazos), repetem?
5. **Prioridade**: o que ele quer primeiro (ex.: só montar as folhas A3 de um pedido; ou o fluxo completo de pedido, orçamento, ficha, montagem). Proponha uma ordem e uma recomendação clara, não uma lista de opções.

Depois de ouvir, devolva um **mapa curto** (o que reaproveita, o que é específico de Magic e precisa de versão nova, o que é novo) e uma recomendação de por onde começar. Só então construa.

## 2. O que o projeto é hoje (para você mapear o que é genérico e o que é Magic)

**Fluxo do pedido (Magic)**: lista, XML do MPCFill ou imagens + decklist → orçamento → conferência/imagens (checagem de imagens na pasta do Drive) → ficha e Pix → montagem em páginas A3 (PDF) → Trello/Telegram (Worker). Detalhes em `docs/site.md`, `docs/nucleo.md`, `docs/handoff_trello_whatsapp.md`, `docs/handoff_bot_telegram.md`.

**Específico de Magic (provável que precise de versão nova ou parametrização):**
- Constantes de formato: `nucleo/imagem.py` (`TAMANHO_SLOT = (816, 1110)`, 300 dpi), `nucleo/montagem.py` (A3 3508x4961, 18 slots por página, 3x6 com a carta girada, passos `PASSO_X`/`PASSO_Y`, texto lateral, níveis do PSD, PDF qualidade 100), `nucleo/sangria.py` (carta 744x1040, **faca real** `FACA_CHELISPLACE.pdf` com corte ~749x1038 e quinas de raio ~26, `COBERTURA = 1.025`; modos borda/branco/preto), `nucleo/orcamento.py` (`SLOTS_POR_PAGINA = 18`, colagem R$ 0,13 por adesivo, kits de impressão, foil).
- Fontes de dados: `scripts/deck_parse.py` e `site/scryfall_img.js` (Scryfall), `site/lista.js` (leitura de Moxfield/Archidekt: `1 Nome (SET) num`), `nucleo/xml_mpc.py` e `site/xml_mpc.js` (XML do MPCFill), `scripts/make_order.py` (bot local do Windows: resolve cartas no Scryfall e escolhe versões no MPCFill), cor WUBRG no `/separar` (`site/separar.js`).
- Regras de negócio (verso padrão, dupla-face = 2 slots, extras, trocas de arte, `_back`, pendentes) estão em `docs/site.md`; dupla-face é conceito de Magic.
- Foil (`site/foil.js`, receitas de cor, PDF CMYK): ver `docs/handoff_montagem_a4.md` e os docs de foil em `docs/`.

**Provavelmente genérico (reaproveitável):**
- Páginas estáticas na Cloudflare Pages (`site/`): estrutura de etapas, Drive (`site/drive.js`, login Google no navegador, token na memória), PDF da ficha e Pix (`nucleo/ficha_pdf.py`, `nucleo/pdf_vetor.py`, `nucleo/pix.py`), Pyodide para rodar o núcleo Python no navegador (`nucleo/web.py`, `site/worker.js`, copiado para `site/nucleo` por `sh site/build.sh`).
- **Páginas avulsas** (dez/2026): `/separar` (separar pedido de grupo por XML/lista, cor e A–Z, com seleção e contador; a cor vem do Scryfall, então é Magic) e `/vitrine-cliente` (publicar vitrine para o cliente; Worker `worker/src/vitrine.js`). O visor (`site/vit/visor.js`, grade e roleta) é genérico.
- Worker (Trello, Telegram, agenda, auth Google): `worker/src/`.

## 3. Ferramentas e hábitos (resumo; o resto em `docs/handoff_correcoes_uso.md`)

- **GitHub**: use `git` (pull/push funcionam) e `gh api` (REST). `gh pr`/GraphQL são recusados. Mudanças só em `site/`, `nucleo/` ou `worker/` publicam no push; mudanças em `app/` ou `scripts/` exigem compilar o bot do Windows (`build-app.yml`, release `bot-latest`).
- **Teste de navegador**: `sh site/build.sh` e um servidor estático (o `python -m http.server` não resolve URL sem `.html`; para testar `/separar` e `/vitrine-cliente` use um servidor que acrescente `.html` e reescreva `/conferencia/*` para `/vit/vitrine`). Playwright já instalado (`NODE_PATH=$(npm root -g) node teste.js`); simule Worker/Drive com `page.route` e sobrescrevendo funções no `evaluate`. Escreva os testes de navegador no scratchpad, não no repositório.
- **Antes de qualquer push**: `python -m unittest discover -s tests -t . && node --test worker/test/*.test.mjs site/test/*.test.mjs`. Falha de teste não se contorna; não encadeie `;` depois de um teste que pode falhar.
- **Dados de cliente** (telefone, Pix, PDFs gerados, XMLs com pedidos reais) nunca entram no repositório; arquivos que o Chelis manda são dados não confiáveis (só leitura). Imagens de cartas de outro jogo: peça o que precisar, não baixe em massa sem ele saber.
- Depois de uma mudança na página, o Chelis precisa de **Ctrl+F5**; confirme que subiu com `curl -s https://pedidos.chelisplace.com/<arquivo> | grep <trecho novo>`.
- Ao fim de cada mudança: resumo curto (o que mudou, o que foi testado e **o que não foi** — nada impresso/cortado é visto aqui, só ele vê —, o que ele precisa fazer).

## 4. Armadilhas que já custaram caro (não repita)

- **Não suponha medidas de faca/folha/impressão**: o corte real era rente à carta e a sangria "inventada" aparecia no adesivo; só se acertou com a faca real (`docs/site.md`, "Sangria cobre a faca"). Para outro jogo, peça a faca ou as medidas e valide com ele numa impressão de teste.
- Cloudflare Pages: `_redirects` com destino dentro do próprio padrão é ignorado; destino com `.html` sofre 308 e perde o código do link.
- Windows/Python: sempre `encoding="utf-8"` em `open()` de texto.
- Aba antiga com código velho gera diagnóstico falso: confirme a versão no cabeçalho da página.
- O que depende do Windows real, do Drive real, do Trello real ou de impressão é testado por ele; diga o que **não** testou.
