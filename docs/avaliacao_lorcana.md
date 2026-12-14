# Avaliação: proxies adesivos de Lorcana (dez/2026)

Pesquisa e proposta, **sem código**. Testado aqui (14/12/2026): API do Lorcast ao vivo, o deck do link do duels.ink que o Chelis mandou (18 linhas, 60 cartas, todas resolvidas), tamanho real das imagens, CORS da API e do CDN e a conta do orçamento no `nucleo/orcamento.py` atual. **Não verificado:** LigaLorcana (responde 403 a automação), exportação de texto do duels.ink, códigos de promos no duels.ink, raio da quina da carta real, impressão.

## 1. Resumo

| Tema | Conclusão | Recomendação |
|---|---|---|
| Fonte de dados | O Lorcast tem API aberta (sem chave), CORS liberado e **busca direta por set/número**: `GET /v0/cards/{set}/{número}` | Usar o Lorcast como o Scryfall do Lorcana |
| Lista do cliente | O link do **duels.ink** ("Sim") traz a lista em base64 no formato `4 (11-29)` = quantidade (set-número). É a **versão exata** | Aceitar o link do duels.ink colado como entrada principal |
| Imagens | A imagem **full** do Lorcast tem **1468x2048 JPG ≈ 587 dpi** no tamanho da carta. É o dobro do necessário | **Sem upscaling.** Reduzir com Lanczos para 300 dpi, como hoje. Upscale só como plano B |
| Tamanho físico | A carta é do tamanho padrão do Magic (63 x 88 mm, "standard") | Provável reuso da **mesma faca e da mesma grade de 18**, mas **confirmar** com uma carta real e uma impressão de teste |
| Bot do Windows | Não precisa no Lorcana: não há MPCFill, comparador nem conferência de candidatos | O Lorcana roda **só no site**; o bot fica para o Magic |
| Orçamento | O motor atual já resolve: um kit de **72 slots (4 folhas) a R$ 90** cobre o deck de 60 a R$ 1,50 | Kit Lorcana 72 slots / R$ 90; avulso R$ 2,00 |
| URLs | `chelisplace.com` está no **Squarespace** (o `/tools` ali não é da Cloudflare) | `tools.chelisplace.com` como seletor; `pedidos.` e `lgstools.` continuam |

## 2. Lorcast: o que dá para pegar direto

- API REST `https://api.lorcast.com/v0`, beta mas "segura para produção", **sem chave**. Pede **50 a 100 ms entre chamadas** (~10/s) e cache de pelo menos 24 h; 429 se abusar. O CDN de imagens (`cards.lorcast.io`) **não tem limite**.
- Rotas úteis: `/sets`, `/sets/{código}/cards` (o set inteiro num JSON só: 216 cartas no set 1), `/cards/{set}/{número}` (uma impressão exata), `/cards/search?q=...` (a mesma sintaxe do site; `unique=prints` traz todas as impressões, ex.: Elsa Spirit of Winter 1-42, **1-207 Enchanted** e 9-43).
- Cada carta traz: `name`, `version` (ex.: "Spirit of Winter"; o nome completo é "Elsa - Spirit of Winter"), `set.code`, `collector_number`, `rarity` (Common…Legendary, **Enchanted**, Promo), `ink` e `inks` (cartas de duas tintas), `type`, `layout` (`normal` ou `landscape` para Locations), `illustrators`, preços em USD e `image_uris`.
- **Imagens** (doc oficial): `small` 146x204, `normal` 488x681, `large` 674x940 (AVIF) e **`full` 1468x2048 (JPG)**. A API **não devolve** a URL do `full`; ela sai trocando `/large/…avif` por `/full/…jpg`. Testei 8 cartas de sets 1, 3, 4, 11, 12 e 14: todas 200, 280 a 570 KB. A doc avisa para **não confiar** na estrutura da URL. Por isso: tentar o `full` e, se falhar, cair no `large` com aviso.
- **CORS:** a API responde `Access-Control-Allow-Origin: *` (o navegador chama direto, como o Scryfall). O **CDN de imagens não** manda esse cabeçalho: dá para **mostrar** a imagem (`<img>`, vitrine, miniaturas), mas não para **ler os pixels** no navegador (Pyodide, PDF). Isso exige um intermediário: o Worker, que já existe.
- Com o `User-Agent` padrão do Python, a API responde **403** (Cloudflare). Com um User-Agent próprio, funciona. No navegador não há esse problema.
- Termos: o Lorcast usa a IP sob a *Community Code Policy* da Ravensburger e não pode cobrar pelo acesso. É o mesmo cenário de zona cinzenta do Magic. Só registro.

## 3. Listas dos clientes

**duels.ink (o "Sim")**: o link `https://duels.ink/decks/new?import=<base64>` decodifica para:
```
4 (11-29)
2 (13-85)
...
```
São 18 linhas e 60 cartas. Resolvi todas no Lorcast (Akood et Emuti 11-29, Aladdin - Doing His Part 13-85, …, Ursula - Vanessa 4-25). É **melhor que o caso do Magic**: a versão vem exata, sem adivinhar edição.
- Entrada proposta: o Chelis (ou o cliente) cola o **link inteiro**. A página decodifica, chama `/cards/{set}/{n}` com 100 ms entre chamadas e mostra nome, versão, tinta e miniatura.
- Aceitar também texto: `4 (11-29)`, `4 Elsa - Spirit of Winter` (o padrão dreamborn/Lorcast) e `4 Elsa - Spirit of Winter (1) 207`. Sem número, usar a busca por nome e versão e escolher a impressão padrão (não Enchanted), com aviso.
- **Não verificado:** como o duels.ink codifica promos (P1, cp, D23…) e se ele tem botão de exportar texto. Peça um link de deck com promo ou Enchanted.

**LigaLorcana**: responde **403** a qualquer acesso automático, como a LigaMagic. A regra é a mesma: não contornar. Caminhos possíveis:
- o cliente copia a lista em texto;
- o Chelis salva o HTML da página do deck e a página lê o arquivo, como a LigaMagic no bot;
- um favorito no navegador do Chelis, como o "Coletar coleção Liga" do `lgstools`.

**HTML salvo da LigaLorcana (testado com o deck 12900, "teste circle"):** cada linha traz quantidade, nome e o link da carta com **edição e número**: `<div class="deck-qty">4</div> … data-lc-name="Tod - Clever Fox" … href="…&ed=LOR13&num=81"`. A edição `LORnn` é o set `nn` do Lorcast. As **18 linhas (60 cartas) resolveram todas**, inclusive Enchanted (`(Enchanted)` no nome, número 2xx) e Iconic (Ariel 10-241, raridade "Iconic", que a doc do Lorcast ainda não lista). Leitura proposta: o Chelis salva a página do deck (Ctrl+S) e solta o `.html` no passo 1. Só o primeiro bloco da página (`dk-val-1-…`) conta, porque as outras abas repetem as linhas. Promos (edição fora do padrão `LORnn`) **ainda não vistas**.
- As imagens que a Liga mostra têm **350x489 (~140 dpi)**. A página "imprimir proxies" da Liga não abriu aqui (desafio da Cloudflare); se usar as mesmas imagens, fica com metade da resolução necessária e **não vale a pena**. Para ter certeza: salvar essa página e ver o tamanho das imagens.

## 4. Imagens: qualidade, 300 dpi, upscaling e pretos

- O `full` tem 1468 px de largura para 63,5 mm, ou seja **587 dpi**. Para 744x1040 (a carta a 300 dpi do `sangria.py`), a imagem é **reduzida pela metade**. Reduzir esconde os artefatos do JPG (323 KB é compressão média). **Upscaling não faz sentido aqui**: só aumentaria o tempo e o risco de inventar detalhe em texto e ícones.
- Proposta de tratamento (o núcleo já faz quase tudo):
  1. Baixar o `full` pelo Worker.
  2. Reduzir com **Lanczos** para 744x1040.
  3. Gerar a sangria com o `nucleo/sangria.py`: carta comum (borda preta) no modo **preto**, Enchanted e full-art no modo **borda**. As imagens do Lorcast têm **quina reta e preta, sem sangria nem transparência**, então a sangria é toda gerada.
  4. Montar com os **Níveis** de hoje (saída 15–255, gama 1,03), como no Magic.
- **Nitidez (opcional):** um *unsharp mask* leve (raio 0,6 a 1 px, 40 a 60%) depois da redução recupera o contraste fino do texto. Proponho deixar **opcional e desligado**, decidir numa folha de teste e ligar só se ficar melhor no papel.
- **Pretos:** a borda preta do Lorcana vem como RGB (1,1,1). O Níveis de hoje a sobe para ~15, igual ao Magic. Se no papel o preto ficar lavado, a alternativa é aplicar o Níveis sem tocar no preto puro. Isso **só se decide vendo impresso**.
- **Plano B (sem `full`, comum em spoiler recém-saído):** o `large` 674x940 dá ~270 dpi. Ampliar 1,1x com Lanczos e *unsharp* leve basta. Upscaler de IA (Real-ESRGAN etc.) não roda bem no navegador nem no Pyodide e não compensa para 10%. Se um dia for preciso, fica no bot do Windows.
- **Teste de comparação proposto:** uma folha A3 com as mesmas 6 cartas em 3 versões (Lanczos puro, Lanczos + unsharp, Níveis sem tocar o preto). Ele imprime, corta e escolhe.

## 5. Formato físico: faca, grade, sangria

- Fontes públicas dão o tamanho padrão do Magic: 63 x 88 mm (alguns dizem 63,5 x 88,9). A proporção da imagem do Lorcast (0,717) bate com isso. **Locations** vêm na imagem já em pé (674x940, giradas), então entram no slot sem tratamento.
- Se confirmado, **não muda nada** em `imagem.py`, `montagem.py`, `formatos.py`, `faca.py` nem `sangria.py`: 18 por A3, 8 por A4 e a mesma faca.
- **Não confirmado:** o **raio da quina** (não achei fonte). Peça ao Chelis para medir uma carta real e comparar com uma de Magic (sobrepor as duas contra a luz basta). Se for igual, a faca atual serve. A impressão de teste do item 4 também confere isso.

## 6. O bot e o fluxo: o que sai, o que fica, onde entra o jogo

| Etapa (Magic) | Lorcana |
|---|---|
| Entrada (lista, XML do MPCFill, decklist) | **Nova:** link do duels.ink ou texto, resolvido no Lorcast (sem XML) |
| Orçamento | **Igual** (só a tabela de preço do jogo) |
| Conferência (bot: candidatos do MPCFill, comparador, decisão) | **Sai.** A versão vem exata; no máximo uma grade de miniaturas para o Chelis olhar |
| Imagens: XML para o Drive / Helium | **Nova:** "Baixar imagens do Lorcast para o Drive" (navegador → Worker → tratamento → Drive) com o nome `<Nome - Versão> (<set>-<n>).png` |
| Checagem (pasta × lista) | **Igual na ideia**: a chave deixa de ser o ID do Drive e passa a ser `set-número` no nome do arquivo |
| Dupla-face, `pares/`, verso por carta | **Sai** (Lorcana não tem dupla-face; o verso é sempre o padrão) |
| Trocas de arte, alterações, pendentes | **Fica** (ex.: o cliente quer a Enchanted) |
| Ficha, Pix, PDF da ficha, Trello/Telegram, prazos | **Igual** (o cartão ganha o jogo no título) |
| Montagem A3/A4, foil | **Igual**, se a faca se confirmar |
| `/separar` (cor WUBRG pelo Scryfall) | **Versão nova:** separar por **tinta** (Amber, Amethyst, Emerald, Ruby, Sapphire, Steel, duas tintas) pelo Lorcast |
| `/vitrine-cliente` | **Igual** (não depende do jogo) |

- **O bot do Windows não entra no Lorcana.** Ele existe por causa do MPCFill (sem CORS) e do comparador; aqui a API é aberta e a versão é exata. A única peça de servidor nova é uma rota no **Worker** que busca a imagem em `cards.lorcast.io` (só esse host, só das origens da página) e a devolve com CORS. É barata e testável com os padrões que já existem em `worker/test/`.
- **Onde entra o jogo:** um seletor **Magic | Lorcana** no passo 1 (Entrada), lembrado no navegador e gravado no pedido. Ele também se detecta sozinho: link do duels.ink → Lorcana; XML do MPCFill → Magic. O jogo decide o leitor da lista, a fonte de imagens, a tabela de preço, se a Conferência aparece e o título do cartão no Trello. No `/separar`, o mesmo seletor. Na vitrine, nada.

## 7. Orçamento: kit de 60

Hoje o kit do Leitoso é **cobrado como lote de 100 a R$ 1,50 (R$ 150), mas cobre 108 slots** (6 folhas cheias). A mesma lógica no Lorcana:

| Opção | Slots / folhas | Preço | R$/carta (60) | Custo* (60 cartas) | Lucro (60) | Lucro por folha |
|---|---|---|---|---|---|---|
| **A (recomendada)**: kit de 60 a R$ 1,50 | 72 / 4 | **R$ 90** | 1,50 | 70,40 | **19,60** | 4,90 |
| B: mesma margem por folha do kit Magic | 72 / 4 | R$ 100 | 1,67 | 70,40 | 29,60 | 7,40 |
| Avulso (60 × R$ 2,00) | 72 / 4 | R$ 120 → limitado ao kit | — | — | — | — |
| Referência: kit Magic (100 cartas) | 108 / 6 | R$ 150 | 1,50 | 107,00 | 39,00 | 6,50 |

\* Custo pelo `nucleo/orcamento.py` atual: impressão R$ 14/folha, colagem 0,13 × slots da folha inteira, caixa 0,04 e bulk 0,05 por carta.

- 3 folhas (54 slots) **não** cabem um deck de 60. O kit tem que ser de 4 folhas (72). Os **12 slots que sobram** são do cliente, como os 8 extras do kit de 108 no Magic: cartas de troca, um segundo exemplar, artes alternativas.
- O motor atual já faz isso **sem mudar código**: com `kits=[{72, 90}]` e avulso 2,00, um pedido de 60 cai no kit (o avulso de 120 é limitado ao preço do kit) e dá lucro de R$ 19,60. Dois decks (120) = 1 kit + 48 slots limitados a outro kit = R$ 180.
- A opção A mantém a regra que o cliente entende ("R$ 1,50 no kit, R$ 2 avulso"), mas a margem por folha cai de R$ 6,50 para R$ 4,90, porque 12 slots ficam de brinde. A opção B mantém a margem e cobra R$ 1,67 por carta. **A decisão é sua.**

## 8. URLs e páginas

Fatos: `chelisplace.com` é servido pelo **Squarespace** (o cabeçalho diz `Server: Squarespace`). `pedidos.chelisplace.com` e `lgstools.chelisplace.com` são Cloudflare Pages com CNAME. O Relatório da Liga já mora em **`lgstools.chelisplace.com/relatorioliga`** (o `/` é só uma cópia dele), e o favorito "Coletar coleção Liga" aponta para esse caminho.

**Seletor geral: `tools.chelisplace.com` (recomendado) × `chelisplace.com/tools`**
- `chelisplace.com/tools` exigiria ou uma página feita no Squarespace (só links, outro editor, outro visual) ou tirar o domínio inteiro do Squarespace para a Cloudflare (mexe na loja e no e-mail). Não vale.
- **Melhor dos dois:** `tools.chelisplace.com` na Cloudflare e, no Squarespace, um *URL Mapping* `/tools -> https://tools.chelisplace.com 301`. Quem digitar `chelisplace.com/tools` cai no seletor, e a loja não muda.
- Diferença prática: subdomínio = CNAME em 5 min, código versionado e testado aqui, publica no push, isolado da loja. Caminho (`/tools`) = página no editor do Squarespace (só links, mantida à mão, fora do repositório) ou passar o domínio inteiro pela Cloudflare (risco para a loja e o e-mail). Perde-se pouco com o subdomínio: cada subdomínio guarda o próprio `localStorage` e a própria origem no login Google, o que já é assim hoje entre `pedidos.` e `lgstools.` (o seletor só tem links e não guarda nada).
- `tools.chelisplace.com` é um CNAME a mais, como os outros dois, com uma página estática do mesmo visual: **Proxy** (→ `pedidos.`) e **LGS Tools** (→ `lgstools.`). Se quiser, a loja no Squarespace ganha um link "Ferramentas" para ele.

**Proxy: tarefa primeiro, jogo depois (recomendado)**
- `pedidos.chelisplace.com` continua sendo o Proxy. Ganha uma **barra de navegação no topo, igual em todas as páginas: Pedido | Vitrine | Separar**. Quem já tem o pedido e só quer a vitrine ou separar vai direto, em um clique, sem passar pelo pedido.
- O **jogo se escolhe dentro da tarefa**, só onde importa (Pedido e Separar; a Vitrine não pergunta) e com detecção automática pela entrada. Escolher o jogo antes da tarefa obrigaria a vitrine a perguntar algo que ela não usa, e duplicaria endereços (`/magic/vitrine`, `/lorcana/vitrine`).
- Opção descartada: `lorcana.chelisplace.com` separado. Duplicaria o site, o Drive e o Worker para um fluxo que é 80% igual.

**LGS Tools**
- `lgstools.chelisplace.com/` vira o seletor das LGS Tools. O Relatório **fica em `/relatorioliga`**, onde já está: o favorito dos usuários e os links continuam funcionando. Basta o build parar de copiar o relatório para `index.html` e pôr o seletor no lugar. Não precisa de outra URL.
- Se quiser um nome mais curto, `/liga` já redireciona (301) para `/relatorioliga`. Um redirecionamento preserva o `#d=…` do favorito, mas é melhor não depender disso.

**Links que nunca podem quebrar:** `pedidos.chelisplace.com/conferencia/<código>` (vitrines enviadas a clientes), `/separar`, `/vitrine-cliente`, `lgstools…/relatorioliga`. Nenhuma das propostas mexe neles.

## 9. Ordem sugerida (depois da aprovação)

1. **Folha de teste** (antes de qualquer tela): baixo as imagens `full` do deck do link e gero uma página A3 com o núcleo atual, nas 3 variantes do item 4. O Chelis imprime e confere faca, quina, preto e nitidez.
2. Rota de imagem no Worker + leitor do duels.ink/Lorcast (`site/lorcana.js`, com testes em `site/test/`).
3. Seletor de jogo no passo 1, Conferência escondida no Lorcana, "Baixar imagens do Lorcast para o Drive", checagem por `set-número`, tabela de preço do Lorcana.
4. `/separar` por tinta.
5. `tools.chelisplace.com`, a barra Pedido | Vitrine | Separar e o seletor em `lgstools`.

## 10. Decidido pelo Chelis (14/12/2026)
- **Faca:** a carta é do mesmo tamanho; usar **as mesmas facas** (A3 e A4) do Magic.
- **Kit:** opção A, **72 slots (4 folhas) a R$ 90**; **avulso R$ 2,00**, com a mesma lógica do Magic (o avulso nunca passa do preço do kit).
- **Plano B das imagens:** sem `full`, usar o `large` ampliado com Lanczos.

## 11. Ainda em aberto

1. Um deck com **promo** (duels.ink e Liga), para ver como cada um escreve a edição.
2. Aprovar a estrutura de URLs: `tools.` + barra no `pedidos.` + seletor no `lgstools.`.
3. Criar o CNAME `tools` no Squarespace Domains quando chegar a etapa 5 (eu passo o valor).

## 12. Construção: andamento (14/12/2026)
**Feito, testado e no ar (push na branch de produção):**
- Worker: `GET /lorcana/img/<tamanho>/<id>` (conferida em produção). Núcleo: `nucleo/lorcana.py` (sangria por raridade, nitidez média, XML da lista), modo de orçamento `lorcana` (72 slots / R$ 90 / avulso R$ 2,00), montagem sem Níveis.
- Página: entrada Lorcana (duels.ink, texto, LigaLorcana), orçamento automático, passo 4 "Baixar as imagens do Lorcast para o Drive", conferência e montagem; `/separar` por tinta; barra Pedido · Vitrine · Separar; `tools/` (seletor) e `lgs/index.html` (seletor das LGS Tools). Ver `docs/site.md` (Lorcana) e `docs/urls_tools.md`.
- **Teste de navegador** (Chromium, Lorcast real, Worker e Drive simulados, scratchpad): 18 cartas distintas baixadas (a 1ª com a `full` recusada para testar a reserva `large` AVIF), PNG 816x1110 gravados, Conferir pede as cópias, cria, "tudo certo" com 60 arquivos, montagem 60 cartas = 4 páginas A3 (última com 6 de 18; os 12 livres são os do kit de 72), 4 PDFs; no PDF baixado o preto da borda é 0/1 (sem Níveis; com Níveis seria ≥ 14). `/separar`: 60 cartas = Âmbar 22 + Esmeralda 38, 0 chamadas ao Scryfall.
- **Achados corrigidos no caminho:** `lorcana.js` redeclarava `semAcento` de `lista.js` e derrubava a página (agora fechado numa função, com teste); o Lorcast não acha nomes entre aspas; `fonteDe` perdia o aviso de promo ao somar linhas repetidas.

**Não testado:** Drive real, Trello/Telegram com um pedido Lorcana, impressão (faca, quina, nitidez no papel), promos do duels.ink e da Liga, imagens `full` que o Lorcast não tenha, páginas `tools.` e `lgstools.` publicadas (criar o projeto/CNAME, ver `docs/urls_tools.md`), cartas Location (deitadas) na montagem.

> **Correção (14/12/2026):** `chelisplace.com` não tem loja nem site no Squarespace (só o domínio, com a página "Em breve"); o `Server: Squarespace` era dessa página padrão. Por isso não existe `chelisplace.com/tools` nem o redirecionamento sugerido na seção 8: o seletor ficou só em `tools.chelisplace.com` (no ar).
