# Precificador de Lorcana (`lgs/`, endereço `lgstools.chelisplace.com/precificador`)

Sugere preço carta a carta para o estoque da loja virtual. Sem servidor: arquivos, leituras e preços ficam no `localStorage` (`precificador_v1`) do navegador. Arquivos de estoque e a base não vão para o repositório (público).

## Fluxo
Uma tela por etapa, no endereço (`#favorito`, `#arquivo`, `#precificar`, `#exportar`). A do favorito só abre sozinha no primeiro uso: sem nenhuma leitura guardada e sem o "Já instalei" (`cfg.favorito`), porque a página não enxerga a barra de favoritos. **Próximo** só habilita com todas as linhas precificadas; antes disso, **Exportar no estado atual** abre a mesma tela de baixar. A conta do bot fica no botão discreto do topo.

1. Subir os CSV de importação da Loja Virtual (sem preço) e o `base_precificador.json` (decks do meta por nome normalizado: `[nº de listas, máx. por deck, % das partidas]`; menor preço em centavos por `edição|número|idioma|foil`).
2. **Abrir a Liga com o lote** leva a lista no fragmento `#lote=` (gzip + base64url). Se o fragmento se perder, o favorito pede para colar o lote.
3. O favorito **Ler preços na Liga** (`coletaPrecos`) abre uma carta por vez num quadro da própria Liga, a cada 24 s, e devolve em `#l=`. O progresso fica no `localStorage` da Liga (`precificador_lote`).
4. Aceitar ou trocar o preço e baixar o mesmo CSV com a coluna Preço preenchida (o resto sai igual, byte a byte).

## Em lote e cronômetro
- **Em lote** lista as pendentes já lidas com sugestão até R$ 5,00 (`TETO_LOTE`) e sem nenhum aviso (`cabeLote`). A desmarcada abre um campo de preço; sem preço, "Confirmar retirada" (ou aceitar o lote) a tira daqui e ela aparece em "Vale olhar" (`estado.lote`: 1 desmarcada, 2 retirada). Em grade ou lista (`cfg.lote`), com foto, últimas 5 vendas, anúncios, destaque de foil e link da Liga.
- O cronômetro soma o intervalo entre dois sinais de atividade (mouse, teclado, troca de aba) quando ele é de até 2 minutos, separado em uma a uma e em lote. Fica em `precificador_tempo`, fora do `precificador_v1`, e vai em `tempo` na cópia do trabalho. Preços salvos antes dele aparecem como não medidos.

## Janela flutuante e foil invertida
- "Abrir na Liga" usa a Document Picture-in-Picture (Chrome de computador): janela sempre por cima, que grava direto no precificador. O Chrome só abre uma janela por clique; por isso o primeiro clique abre a flutuante e o botão dela abre a Liga. Não dá para deixá-la transparente nem escolher a posição: o conteúdo esmaece sem o mouse, e a pessoa arrasta pela barra. Sem suporte, abre só a Liga.
- Foil mais barata que a normal da mesma carta, idioma e estado vira aviso (sai do lote e entra em "Vale olhar") e, com os dois preços salvos, aparece na seção de baixar.

## Limites decididos
- Só lê o que a Liga mostra em texto. Preço e quantidade de cada loja são desenhados fora do texto: não decifrar. Nas cartas sinalizadas, a pessoa olha na Liga e digita o preço final.
- Bloqueio (HTTP 4xx) para na hora. Verificação de segurança: só espera até 40 s, nunca clica. Ritmo fixo.
- Preço da carta só aparece depois que a página roda: `fetch` do HTML não serve.

## Mensagens de erro do favorito
| Código | Causa | Precisa de conserto? |
|---|---|---|
| PREC-01 | A Liga pediu verificação | Não |
| PREC-02 | A Liga recusou o acesso | Só se repetir no dia seguinte |
| PREC-03 | A Liga não respondeu (internet ou site fora do ar), mesmo após esperar 1 minuto e repetir a carta uma vez | Não |
| PREC-04 | A carta abriu sem os preços onde ficavam | Sim: seletores em `lerCartaTexto` |
| PREC-05 | Três cartas seguidas não achadas | Sim: endereço da carta em `lerUma` |
| PREC-06 | Vendas existem, mas a tabela não abriu | Sim: clique em "Ver Mais" em `lerUma` |
| PREC-07 | A Liga pede login para mostrar as vendas e o navegador não está logado | Não |
| PREC-99 | Outro | Sim |

## Conta (`sugerir`, em `lgs/precificador.js`)
Média entre o preço do meio das vendas da mesma versão e a concorrência; depois as porcentagens de compra em BH, meta, estoque, pouca oferta e tendência; arredonda para ,49 ou ,99, nunca abaixo da sugestão mínima (R$ 0,49, editável). O dólar só avisa. Compra em BH: `50 × 10 ÷ (10 + preço em R$)` %, porque o frete pesa muito na carta barata e pouco na cara; cai à metade com anúncio em Minas, à metade com estoque alto e a três quartos em carta comum. Foil sem venda recente usa 80% do preço médio dos anúncios, com o menor anúncio como piso, e não soma nenhuma porcentagem: nas 53 foils sem venda que Chelis precificou até 26/12/2026, a mediana de preço aceito ÷ médio foi 0,79. Foil com venda e médio de pelo menos o dobro da conta: nunca abaixo de 40% do médio (`foilPiso`). Com menos de 3 vendas recentes aparece um segundo botão com 60% do preço médio dos anúncios (`alt`), que não mexe na sugestão. Porcentagens são palpites iniciais, editáveis na página.

Testes: `node --test lgs/test/precificador.test.mjs`.

Cota da Liga (vista em 24/12/2026): a tabela de vendas responde "Você atingiu o limite de 200 consultas em 4 horas". O favorito mostra até quando vai esperar e continua sozinho; não é erro e não tem código PREC.
