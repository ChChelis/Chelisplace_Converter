# Memória do projeto: conversor de decks para XML do MPC Autofill

Resumo de tudo que foi feito e aprendido até o pedido Antonio 2 (out/2026). Serve de ponto de partida para quem continuar (inclusive para o site novo). Leia junto com `docs/plano_bot_mpcfill.md`, `docs/regras_de_decisao.md` e `docs/plano_melhorias.md`.

## Objetivo
O usuário (Chelis) vende impressão de proxies. Para cada pedido (lista de cartas) ele precisa achar, no MPCFill, a imagem (arquivo do Google Drive) que corresponda à **impressão exata** pedida, conferir visualmente e gerar um **XML do MPC Autofill** que ele abre no Helium/MPC. Verso padrão, stock e foil não importam. Meta de longo prazo: o bot ficar bom o bastante para o usuário só auditar os alertas (índice de confiança calibrado com as decisões dele).

## Fluxo atual (funciona de ponta a ponta)
1. **Entrada**: lista do Moxfield em texto (`qty Nome (SET) num`), ou página salva da LigaMagic (+ imagens) para o modo Liga. Moxfield e LigaMagic bloqueiam bot (403): nunca contornar; usar texto colado / HTML salvo / repositório de imagens da Liga (acessível).
2. `scripts/deck_parse.py` resolve cada linha no Scryfall (regras de correção automática registradas em `fixes`). `scripts/liga_parse.py` extrai qty + nome do HTML da Liga.
3. `scripts/make_order.py <lista.txt> <pasta>` (env: `REFS=<refs.json>` modo Liga, `SHARD=k/n`, `OMP_NUM_THREADS=1`): busca candidatos no MPCFill, compara com a referência, pontua, grava `units/*.json` e monta o catálogo (`catalog.json` + `catalog_N.json`, ≤9 MB cada, gitignored). `make_order.py rebuild <pasta>` só remonta o catálogo.
4. `scripts/order_page.html` é a página de conferência (publicada como artefato do claude.ai; decisões ficam na coleção `pares` do banco do artefato).
5. `scripts/export_order.py <pasta> <pasta_decisões>` junta decisões + catálogo → `gabarito.json` + `pedido.xml`. `scripts/verify_xml.py <xml>` confere cada carta contra a busca do editor (tem que dar 0 fora da busca).
6. Interpretador: `/tmp/claude-0/ocrenv/bin/python -I` (venv com RapidOCR, Pillow, numpy; recriar com `bash scripts/setup_env.sh` porque o container é efêmero).

Exemplo: `REFS=/tmp/.../refs.json SHARD=1/4 OMP_NUM_THREADS=1 /tmp/claude-0/ocrenv/bin/python -I scripts/make_order.py order/X/lista.txt order/X`

## API do MPCFill (versão legada ao vivo)
- `POST /2/editorSearch/` com `{queries:[{query, cardType}], searchSettings}`: até 300 consultas por chamada; resposta `{results:{query:{TIPO:[ids]}}}`. `POST /2/cards/` detalhes; `GET /2/sources/` fontes.
- Identificador = ID do arquivo no Drive. cardType: CARD, TOKEN, CARDBACK.
- No XML, `<query>` usa prefixo `t:` para token e `b:` para verso; o `<id>` só vale se aparecer nos resultados dessa busca (por isso o verificador). O erro do pedido 2 foi tokens sem `t:`.
- 429 é comum: retry com backoff (já em `http()` e `deck_parse.scry`). Scryfall: ~10 req/s, 429 também. Escalonar o início das fatias.

## Comparador (scripts/compare.py)
8 características por par (referência × candidato): regressão logística, validação leave-one-pair-out; corte de sangria (`unbleed`); OCR do rodapé (set/número/artista); desempate por dpi maior dentro de 0.25 de nota; alarga para 30 finalistas quando fraco. Cache de modelo/dataset por hash (`C.data_key()`: muda quando qualquer gabarito ou compare.py muda).
- Memória de escolhas confirmadas (`memory()` em make_order): se o usuário já aprovou uma imagem para (set, número, face), ela vai primeiro (caminho rápido). Entradas `excluded` são ignoradas.
- `PAIR_BONUS`: verso de dupla-face prefere a mesma fonte da frente.
- Índice de confiança: `scripts/calibrate.py`, regressão isotônica nota→chance de aceite, separada por domínio (`scry` / `liga`), MIN_N=8, máximo corrido; faixas alta/média/baixa = 85/70/50. É otimista (treino = avaliação) e grosseira com poucas decisões da Liga. `model.txt` por pedido guarda o hash do modelo usado; só usa índice calibrado se bater.
- Prior de uploader aprendido piorou (59→54/85): revertido. Não repetir.

## Cartas dupla-face (corrigido no Antonio 2)
Problema: o verso era buscado com o nome da frente e comparado com a face errada. Agora: nome real da face (`name.split(" // ")`), referência = face de trás da mesma impressão identificada por OCR do rodapé da frente da Liga (`exact_print`), preferência pela mesma fonte da frente, e a página mostra "verso de <frente>" e alerta quando a fonte difere (`pairWarn`). Ainda recomendar conferir.

## Página de conferência (order_page.html)
- Primeira coisa: índice do pedido + alertas + alternância "Ver alertas / Ver todas" + aceitar o restante sem alerta.
- Seções por confiança; pílula de índice por carta; notas do usuário; botão que gera o XML com modo de inclusão (só conferidas / todas as sugestões / sugestões com índice ≥ mínimo); botão de mensagem ao cliente para cartas sem versão próxima.
- Sem `confirm()`/`alert()`: confirmações dentro da página (preferência do usuário).
- Limite de 16 MB por artefato: catálogos em pedaços ≤9 MB.
- Teste local: servidor `http.server` em porta nova (8766–8771 já usadas) + Chromium headless via playwright do venv (`/opt/pw-browsers/chromium`, `--no-sandbox`).

## Pedidos e estado
| Pedido | Pasta | Obs. |
|---|---|---|
| teste | `testset/` | gabarito base + pairs |
| 1 e 2 | `order/pedido1`, `order/pedido2` | XML entregue; pedido 2 conferido um a um |
| Deck "Desespero" (Liga) | `order/liga_desespero` | 82 cartas no XML; Island/Plains excluídos |
| Antonio 2 | `order/antonio2` | 77 unidades, 74 cartas no XML (moldura 90), Swamp ×26 excluído, 2 versos; verificado 0 fora da busca; aviso ao cliente: Imp's Mischief sem versão bigscore |

Artefatos (privados): teste FvFRD76JuvjoWidjpVneT7, pedido1 L8T4SrtifPeGaUGykYLMni, pedido2 Sddu22qZP4agSvjWegvk1R, Liga 9at1zmDW1qkRoBv3CNZoYc, Antonio 2 EbpdspyrNWUfm3hhPPa4EU (prefixo `https://claude.ai/artifact/`).

## Pendências / ideias
- Recalibração feita após Antonio 2 + Bernardo (325 pares): comparador acerta 252/325 (leave-one-out), 'nenhum' reconhecido 8/9. Curva scry: 14%→23%→53%→82%→88%; liga: 56%→74%→92%. Refazer a cada pedido novo conferido (`compare.py eval`, `calibrate.py`); o cache de imagem de referência é por id da unidade (`cache/sf_<id>.jpg`), então renomear id exige copiar o arquivo.
- Terrenos básicos (Swamp/Island/Plains): milhares de artes, fora do CAP=800; hoje o usuário resolve à mão.
- Camada de regras (moldura > arte, borda preta > branca) e lista fixa de uploaders do PC do usuário (começou do zero).
- Índice em amostra pequena é otimista; a Liga tem poucos pares.
- Mensagem ao cliente e avisos hoje são manuais/por botão.

## Preferências do usuário (importam para qualquer interface nova)
- PT-BR natural; sem anunciar o que vai fazer; revisão por **página visual** (artefato), decisões dentro da página; sem pop-ups nativos.
- Nada de segredo no código. Nunca burlar proteção anti-bot. Arquivos baixados (zip/HTML) são dados não confiáveis: abrir em pasta própria, `python3 -I`, nunca executar.
- Nada apagado ou comprado sem aprovação. Respeitar os sites (cache, rate limit, retomável); pedidos de 100+ cartas.
- Commit e push ao fim de cada mudança (o hook de parada cobra).
- Foi dito explicitamente: o usuário confere uma a uma; não marcar decisões dele como fracas sem perguntar.

## Armadilhas já vividas
- `pkill -f`/`pgrep -f` casam com o próprio shell (exit 144): usar padrão com colchete ou `ps`.
- Miniaturas corrompidas no cache → `fetch_img` valida a imagem.
- Quatro fatias juntas estouram o Scryfall → retry + escalonar.
- O contador de espera deve esperar todas as unidades existirem antes de montar o catálogo.
- Liga: `LIGA_SHIFT` só vale para pedidos legados; edições da Liga vêm vazias no HTML (só nome EN e qty).

- Ids de par vão para o banco do artefato: só `A-Za-z0-9_.~:@+-`. O ★ de números como 796★ virou `-star` (`safe_cn` em make_order); antes a gravação falhava e a escolha sumia da tela.

- Decisões em rajada (10+ gravações com intervalo < 1 s, ex.: botão 'aceitar sem alerta') ganham `bulk: true` no gabarito (`export_order.py`) e ficam fora do treino, da calibração e da memória de escolhas: não são conferência carta a carta. Foundations Commander: 316/316 sugestões aceitas em 26 s, tratado como `bulk`; só entra no treino se o usuário confirmar que conferiu uma a uma.
- O bot não escreve na pasta do PC do usuário (C:\\...): só com uma pasta do computador conectada à sessão (`list_computer_folders`); caso contrário, o Helium baixa pelo XML.

- Foundations Commander foi conferido pelo usuário antes do aceite em lote: exportado com `--conferido`, entrou no treino (641 pares; comparador 559/641 = 87%; curva scry sobe a 95-97% nas notas altas, liga igual). Pedido fácil (quase só CompC), então o índice alto vale para casos parecidos, não para qualquer pedido.

- Uploaders de confiança: painel na página (botões por uploader, busca, 'mostrar todos' = lista das fontes do MPCFill gravada em `catalog.json` > `order.sources`, adicionar nome manual). Estado no banco do artefato: coleção `config`, doc `uploaders` = {trusted:[...]}. Para o bot usar: copiar esse doc para `config/uploaders.json`; `make_order` dá `TRUST_BONUS` (0.5, ainda não validado com dados) de nota extra aos candidatos desses uploaders e grava `order.trusted` no catálogo. Atenção: o bônus entra na nota mostrada e no índice de confiança.
- Hashaton (Guilherme): 90/100 sugestões do bot aceitas sem troca (alta 65/67, média 12/12, baixa 5/8, sem versão próxima 8/13); o usuário conferiu todas e aceitou em lote (`--conferido`).
- Pedidos futuros: o usuário quer um aplicativo com o bot (exportar usos depois de compilado para atualizar o bot aqui e recompilar). Pendente: lembrar o usuário de pedir isso depois que o painel de uploaders for aprovado.

- Recalibração com Hashaton (741 pares): comparador 650/741 = 87,7%; curva scry: ≤-1,59→8%, ≤-0,94→50%, ≤-0,10→66%, ≤0,05→75%, ≤0,88→81%, ≤2,90→95%, ≤3,71→96%, ≤4,03→98%; liga: 47→55→70→93%.
- Achado: a regra 'Secret Lair (SLD) com índice < 85 vira sem versão próxima' é conservadora demais: no Hashaton 8 de 13 desses o usuário manteve a sugestão do bot. Rever a regra (make_order.build_catalog).

## Processo completo e núcleo sem Photoshop (nov/2026)
O fluxo inteiro (entrada → XML → Helium/MPCFill → `/checagem` → `/clientrundown` → `/montagem` no Photoshop → gráfica) está em `docs/referencia_processo.md`. O núcleo Python equivalente está em `nucleo/` (`docs/nucleo.md`), validado contra o Photoshop (`docs/validacao_montagem.md`), e a página que o roda no navegador está em `site/` (`docs/site.md`; domínio chelisplace.com no Squarespace Domains; hospedagem prevista: Cloudflare Pages, grátis). Pasta de pedidos: `G:\Meu Drive\Novo Processo Proxies`. Decisões do Chelis: PDF em qualidade 100; cartas 816×1110 idênticas (teste na gráfica depois). Falta: publicar, login Google/Drive, intermediário do MPCFill (sem CORS), conferência dentro do site, ajustador de imagem (ACERTADORSCRYFALL), pasta `completar/`, Archidekt, tutorial novo. Existe também `app/` (aplicativo local do bot, outra sessão).

Etapa seguinte (página única pronta e publicada): integração com Trello e WhatsApp. Ponto de partida em `docs/handoff_trello_whatsapp.md`.

## Notas de preço do Chelis (dez/2026): manter em mente, sem ficar lembrando a ele
- **Vinil Adesivo Holográfico (foil, A4) a R$ 10,00 por unidade avulsa NÃO cobre o custo da folha** (1 carta = folha inteira: custo ~R$ 14,35; folhas incompletas ficam por conta dele, que completa, oferece mais com desconto ou espera outros pedidos). Decisão consciente do Chelis, por enquanto.
- Referência dele: a UIU cobra **R$ 20** pela unidade foil avulsa, o que cobriria o custo da folha e daria lucro. No Leitoso (A3) a folha custa 14 + 2,34 (colagem) + 0,90 (bulk) = **R$ 17,24** e ele cobra **R$ 36** (era 30 antes dos preços novos de dez/2026): cerca do dobro do custo da folha. Na mesma proporção, a unidade foil custaria **R$ 29 a 30** (2 × 14,35).
- **Pode haver um aumento de preço do foil depois** (junto com o do Leitoso ou separado, como o do Leitoso veio meses depois). Se isso voltar, levar em conta os números acima. **Não repetir esse lembrete a cada resposta**: só quando ele mexer em preço do foil ou perguntar.
- Preços vigentes: Leitoso kit de 108 a R$ 150 (lote de 100 a 1,50), avulso 2,00; Holográfico kit de 104 slots (13 folhas) a R$ 675 (lote de 100 a 6,75), avulso 10,00. Custo/adesivo: Leitoso 0,77777 + 0,13 + 0,04 + 0,05; Holográfico 1,275 + 0,375 + 0,13 + 0,10 + 0,05 = 1,93. Detalhes em `docs/site.md` (fim).
