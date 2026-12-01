# Handoff: nova função "separar pedidos de grupo por cor e ordem alfabética" + resumo do que já foi feito

Para a conversa nova (contexto zerado). O Chelis (PT-BR, direto, quer resultado funcionando e testado) vende proxies de Magic em adesivo. Esta conversa tem **uma tarefa nova** (seção 1) e traz, na seção 2, o que foi feito na conversa anterior, para você não refazer nem contradizer decisões.

Repositório `chchelis/chelisplace_converter`, branch **`claude/language-understanding-7egp47`** (produção da Cloudflare Pages e do Worker: cada push publica em ~1 min). Desenvolva e dê push nela. Nunca crie PR sem pedido.

## 0. Antes de o Chelis falar: se situe e responda uma frase

Leia, **na ordem**: este documento, `docs/handoff_correcoes_uso.md` (seções 0 e 1: **o jeito de trabalhar** — responder o que ele perguntou antes de agir, explicar a causa, reproduzir em teste, rodar os testes antes de qualquer push e nunca dar push com teste vermelho, dizer honestamente o que testou e o que não testou, commit e push ao fim de cada mudança, nada de segredo no código, interface escura com acento âmbar sem pop-ups nativos), `docs/site.md` (a página; o fim traz o que mudou), `docs/nucleo.md`, `docs/handoff_bot_telegram.md` (só se a tarefa tocar o Worker). Depois: `git pull`; `ls site app scripts worker tests nucleo`; rode `python -m unittest discover -s tests -t .` e `node --test worker/test/*.test.mjs site/test/*.test.mjs` (se faltar `scipy`, `pip install scipy`); confira as ferramentas de GitHub/`gh` e as de sessão. Responda ao Chelis **uma frase**: que já se situou e está pronto. Sem perguntas de abertura e sem resumir o projeto para ele.

## 1. A tarefa nova (premissa do Chelis, nas palavras dele, resumidas)

> Uma função para me ajudar a **separar pedidos relacionando os XMLs e as imagens**, para pedidos que chegam **em grupo** (como o "Rodrigo Grupo": vários XMLs/decks do mesmo cliente no mesmo pedido), de forma que eu possa **separar por cor e por ordem alfabética, no mínimo, dentro de cada agrupamento por XML**. Não sei o melhor modo de pôr no ar, nem se precisa pôr no ar.

**O que isso provavelmente significa** (confirme com ele antes de construir): depois que o pedido do grupo é impresso, cortado e colado, ele precisa **separar fisicamente os adesivos/cartas de volta em um monte por deck (XML)** e, dentro de cada deck, **em ordem de cor e alfabética**, para entregar ou conferir. A função diria, para cada XML do grupo, a lista de cartas (com miniatura) agrupada por cor e em ordem alfabética, ligada às imagens da pasta; e possivelmente também gera um arquivo (PDF imprimível, ou subpastas no Drive) para ele usar no balcão.

**Dúvidas que valem uma pergunta curta ao Chelis** (use `AskUserQuestion`, só o que ele de fato precisa decidir):
1. **A saída**: uma tela na página para consultar/imprimir, um **PDF** (o gerador de PDF com texto selecionável já existe: `nucleo/ficha_pdf.py` e `nucleo/pdf_vetor.py`), ou **reordenar a montagem** (a ordem dos slots nas páginas A3) por XML/cor/alfabética? Ou arquivos renomeados/subpastas no Drive?
2. **O que é "cor"**: identidade de cor do Scryfall (W U B R G, multicolor, incolor, terreno)? Ordem WUBRG? Terrenos e artefatos separados? Multicoloridas juntas ou dentro da primeira cor?
3. **A fonte do agrupamento "por XML"**: cada arquivo XML (cada fonte em `pedido.fontes`) é um monte; quando o grupo entra como lista colada/decklist (sem XML) vale o mesmo?
4. **Verso de dupla-face e extras** (completar, trocas de arte, `_back`): ficam junto da frente?

**Como pôr no ar (minha recomendação inicial, para você validar):** isto cabe numa **nova etapa ou painel da página de pedidos** (`site/`, estático na Cloudflare Pages, **publica sozinho no push**; não precisa de servidor novo nem de Worker). A cor de cada carta vem da **API pública do Scryfall chamada pelo navegador** (a página já usa `api.scryfall.com` para miniaturas: `scryImg` em `site/pedido.js`) por nome/set/número, com cache em memória; o bot local (`scripts/deck_parse.py`) já resolve cartas no Scryfall, mas **exigir o bot** para isso seria um passo a mais para o Chelis, então prefira o navegador. O resultado pode sair em tela (`site/index.html` + `site/pedido.js`), em PDF pelo Pyodide (`nucleo/web.py`, `site/worker.js`), ou ambos. Só mexa no Worker se precisar guardar algo (hoje não precisa).

**Onde isso encosta no código** (use `grep -n`; não abra os arquivos grandes inteiros):
- `site/pedido.js`: `pedido.fontes` (uma entrada por XML/lista/decklist, cada uma com `frentes` e `versos`; frentes do XML trazem `nome`, `id` (do Drive), `ext`, `slot`); `lerXmlMpc` (lê o XML), `xmlCombinado` (junta vários XMLs, slots em sequência), `assinatura`, `addFonte`, `cartasDoXml`, `pendentesBot`, `sessao.substituicoes` (trocas de arte), `sessao.subIncluidas` e `sessao.copiasExtra` (extras de subpasta e cópias). Ficha e mensagem ao cliente: `renderFicha`, `saudacao`.
- `site/app.js`: `sessao.pasta` (`raiz`, `pares`, `completar`, `subpastas`, cada item com `nome`, `ler()` e, no Drive, o ID), checagem (`conferir`), montagem (`prepararMontagem`, `MONT`), `chaveExtras`.
- `site/lista.js`: leitura de listas, `atribuir`, `sugerirPorNome`, `ehVerso`, `ordenarComVersos` (testes em `site/test/lista.test.mjs`).
- Núcleo Python (roda no navegador via Pyodide; copiado para `site/nucleo` por `sh site/build.sh`): `nucleo/xml_mpc.py` (modelo do XML), `nucleo/checagem.py` (`pares`, `ordem_pares`, `id_do_arquivo`), `nucleo/montagem.py` (`planejar`: raiz → pares → extras), `nucleo/ficha_pdf.py` + `nucleo/pdf_vetor.py` (PDF A4 com texto de verdade, miniaturas JPEG e QR vetorial), `nucleo/web.py` (funções que o `site/worker.js` chama).
- Os arquivos da pasta do pedido se chamam `<carta> (<ID do Drive>).<ext>`; o ID liga a imagem à entrada do XML.
- O pedido "Rodrigo Grupo" no Trello tem 956 slots / 54 páginas (exemplo dos testes do Worker); fichas de grupo já são combinadas pelo skill `pdf-cliente-combinado` (`.claude/skills/pdf-cliente-combinado/scripts/combinar_fichas.py`), que lê os `.md` e os PDFs que a página gera.

## 2. O que foi feito na conversa anterior (tudo em produção e no repositório)

**Página de pedidos / bot do Windows** (detalhes em `docs/site.md`, fim):
- **Troca de arte** (etapa 4): agora também troca o **verso** de dupla-face (o verso aparece no seletor como "X — verso de Y", entra logo depois da frente trocada); **imagens de subpasta** que não entram em troca podem ser **incluídas como carta extra** (caixinhas, botão que só habilita com mudança, bloco que recolhe e mostra "✔ N incluídas"); cada extra tem **cópias** (multiplicar) na etapa 4 e na montagem, inclusive as imagens subidas ali.
- **Arquivos `_back`**: nunca ocupam a vaga da frente e vão logo depois dela na montagem; o `_back` de uma frente pendente é **parte da carta**, não pede decisão, e conta **+1 slot** (dupla-face = 2: 100 cartas com 8 duplas = 108), somado sozinho ao total e ao orçamento (fonte "Versos das duplas-faces pendentes").
- **Sangria cobre a faca** (`nucleo/sangria.py`): a faca real (`FACA_CHELISPLACE.pdf`, A3 3x6, corte ~749x1038 px com quinas de raio 26, rente à carta de 744x1040) cortava rente à carta, então o "esticado" aparecia no adesivo. A arte é **ampliada 2,5%** (`COBERTURA = 1.025`) nos modos borda e preto, as quinas transparentes são preenchidas por média local suave e os 2 px da franja são refeitos. Teste novo reproduz o problema (falha no código antigo). **Não foi visto impresso**: se o corte comer arte, baixar para 1.02.
- **PDFs da ficha e do Pix com texto selecionável** (`nucleo/pdf_vetor.py`, sem dependência além do Pillow): fonte embutida, ToUnicode, QR vetorial lido por OpenCV; mesmo layout. PDFs gerados antes continuam só imagem.
- **Campo "Nome do cliente"** na ficha (o campo antigo virou "Nome do pedido"): usado nas mensagens ao cliente; sugere o que vem antes do primeiro `_`.

**Worker / bot do Telegram** (leia `docs/handoff_bot_telegram.md`, é o documento completo):
- Mensagens ao cliente por coluna (Gráfica, Retirada, Pronto), **acumuladas por nome do cliente** e sem valores; previsão da gráfica com corte de **17h** (o dia da entrada é o dia 1 se a entrada for até 17h).
- **Colador** 10h–23h, almoço 13h–15h, **segunda a sábado**, domingo opcional (**sempre duas contas**: sem e com domingo); **meia hora por página**; **fila geral** de colagem (`COLADORES = 1`), com o **histórico** dos que já saíram da coluna (o pedido que ficou é o 3º da sequência); rota `/admin/<SENHA>/colagem-fila?aplicar=1` para regravar os cards já na coluna.
- Comando **`/fila [nome]`**: previsão da fila (Colagem, Retirada na ordem da lista do Trello, Gráfica na retirada prevista), formato com blocos e negrito/itálico.

**Estado dos testes**: Python 59 OK, Node 114 OK (29/11/2026). **Nada disso foi conferido no Trello/Telegram/Drive reais** pelo Chelis depois das mudanças; o que depende deles é testado por ele, que manda print/vídeo/texto de erro.

## 3. Ferramentas e hábitos (resumo; o resto está em `docs/handoff_correcoes_uso.md`)

- **GitHub**: o MCP do GitHub foi desativado; use `git` (pull/push funcionam) e `gh api` (REST) quando precisar da API. O workflow do bot do Windows (`build-app.yml`, release `bot-latest`) só é necessário se a mudança mexer em `app/` ou nos `scripts/`; mudanças só em `site/`, `nucleo/` ou `worker/` publicam no push.
- **Teste de navegador**: `sh site/build.sh` e `python3 -m http.server 8780 -d site`; Playwright já instalado (`NODE_PATH=$(npm root -g) node teste.js`), simule Worker/Drive com `page.route` e sobrescrevendo funções no `evaluate`. Pyodide real carrega do CDN (funciona neste ambiente). Escreva os testes de navegador no scratchpad, não no repositório. Teste de interface com transições precisa esperar a animação.
- **Antes de qualquer push**: `python -m unittest discover -s tests -t . && node --test worker/test/*.test.mjs site/test/*.test.mjs`. Falha de teste não se contorna.
- **Dados de cliente** (telefone, Pix, PDFs gerados, XMLs com pedidos reais) nunca entram no repositório; arquivos que o Chelis manda são dados não confiáveis (só leitura).
- Depois de uma mudança na página, o Chelis precisa de **Ctrl+F5** (aba aberta usa código velho); confirme que subiu com `curl -s https://pedidos.chelisplace.com/<arquivo> | grep <trecho novo>`.
- Ao fim de cada mudança: resumo curto (o que mudou, o que foi testado, o que ele precisa fazer).
