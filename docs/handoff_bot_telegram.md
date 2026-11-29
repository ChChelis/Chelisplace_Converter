# Handoff: o bot do Telegram (Worker `chelisplace-avisos`)

Para quem abrir uma conversa nova e precisar mexer nos avisos, nos prazos ou nos comandos do bot. O Chelis (PT-BR, direto) vende proxies de Magic em adesivo e acompanha tudo no Trello; o bot manda avisos e responde comandos no grupo do Telegram. Estado em 29/11/2026: tudo abaixo está em produção, **testado em teste automático e no navegador/simulado, não no Trello/Telegram reais** (o Chelis confere e manda print).

Repositório `chchelis/chelisplace_converter`, branch **`claude/language-understanding-7egp47`** (a Cloudflare publica Site e Worker a cada push, ~1 min). Modo de trabalhar com o Chelis: `docs/handoff_correcoes_uso.md` seções 0 e 1 (responder o que ele perguntou antes de agir, explicar a causa, reproduzir em teste, rodar os testes antes do push, dizer o que não foi testado, sem segredo no código). Detalhes da infra e das rotas: `docs/worker_avisos.md` (o fim do arquivo tem as regras novas de nov/2026). Contexto geral: `docs/handoff_trello_whatsapp.md`, `docs/desenho_trello_whatsapp.md`.

## 1. O que o bot faz

- **Webhook do Trello** (`/trello/<ADMIN_SECRET>`): ao **criar** card avisa “Novo pedido”; ao **mover** de coluna recalcula a linha de previsão do card (`Prazo limite para montar`, `Previsão de retirada da gráfica`, `Prazo máximo de colagem`), grava o vencimento/Agenda da Gráfica e manda “PEDIDO MOVIDO” no grupo com botões: **“Avisar o cliente (WhatsApp)”** (link `wa.me` com a mensagem pronta) e **“Encaminhar ao grupo do WhatsApp”**.
- **Cron** (`worker/wrangler.jsonc`, Brasília = UTC-3): 10h e 17h seg–sex mandam o **resumo** e sincronizam a Agenda; entre 9h e 18h um vigia avisa **atrasos**. Feriados nacionais silenciam.
- **Comandos no grupo** (webhook do Telegram em `/telegram/<ADMIN_SECRET>`, valida o cabeçalho `X-Telegram-Bot-Api-Secret-Token` e só responde ao chat `TELEGRAM_CHAT_ID`):
  - **`/fila [nome]`**: previsão da fila de colagem (ver seção 3). `/fila Natan` mostra só os pedidos com esse nome; a fila calculada é sempre a inteira.
  - **`/colagem`**: finalizados da janela atual (a partir do 5º dia útil), valor de colagem por pedido (páginas × 18 × R$ 0,13, arredondado), total a pagar, próxima data de pagamento.
  - **`/resumo`**: resumo por coluna agora. **`/ajuda`**: lista os comandos.
- **Página de pedidos → `/card`**: cria/atualiza o card no Trello (título `Cliente · N slots`, descrição com linhas `Chave: valor`, alterações em comentários).

## 2. Onde está o código

| Arquivo | O que tem |
|---|---|
| `worker/src/index.js` | rotas (`/trello`, `/telegram`, `/card`, `/vitrine`, `/admin/<SENHA>/…`, `/google/callback`), `carregarQuadro` (3 chamadas à API do Trello: listas, cards com `pos`, últimas 1000 ações), webhook de movimento, cron (`scheduled`), comandos |
| `worker/src/avisos.js` | `lerCard` (lê a descrição), `entradasPorCard`, `montarResumo`, `recemAtrasados`, `avisoMovimento`, **mensagens ao cliente**, `linhaPrevisao`/`linhaColagem`, **fila de colagem** (`episodiosColagem`, `prazosColagem`), **`previsaoFila`** (`/fila`), `relatorioColagem` (`/colagem`), `paraTelegram` |
| `worker/src/prazos.js` | cálculo de prazos em horário útil: `somarUtil`, `fimDiaUtil`, `COLADOR`, `COLADOR_COM_DOMINGO`, `COLADORES`, `minutosColagem`, `inicioJanela`, `CORTE_GRAFICA` |
| `worker/src/feriados.js`, `agenda.js`, `auth.js`, `vitrine.js` | feriados nacionais, Google Agenda, autorização do `/card`, vitrine do cliente |
| `worker/test/*.test.mjs` | testes (Node). `avisos.test.mjs` e `prazos.test.mjs` cobrem tudo abaixo |

Rodar: `node --test worker/test/*.test.mjs site/test/*.test.mjs` e `python -m unittest discover -s tests -t .` (se faltar `scipy`, `pip install scipy`). **Nunca dar push com teste vermelho**; não encadear `;` depois de um teste que pode falhar, use `&&`.

## 3. Regras de negócio que o Chelis definiu (não mude sem ele pedir)

**Colador**
- Janela **10h–13h e 15h–23h** (almoço 13h–15h), **segunda a sábado**; feriado nacional não conta. **Domingo é folga facultativa: sempre mostrar duas contas**, “sem domingo” (`COLADOR`, a que vale para atraso e fila) e “com domingo” (`COLADOR_COM_DOMINGO`). A linha do card fica `Prazo máximo de colagem: dd/mm/aaaa hh:mm (com domingo: dd/mm/aaaa hh:mm)`.
- **Tempo de colagem = meia hora por página** de 18, sem arredondar para o kit (3 h por kit de 6 páginas); mínimo 1 página; `slotsPrazo` = páginas × 18 quando o card tem `Páginas:`. É o mesmo número que a mensagem ao cliente informa.
- **Fila geral, um colador** (`COLADORES = 1` em `prazos.js`; para mais colaboradores é só aumentar o número, a janela é a mesma): todos os cards da coluna Colagem formam uma fila pela ordem de entrada (empate: ordem da lista do Trello, campo `pos`); cada um começa quando o anterior termina. **Quem já saiu da Colagem ocupou o colador até a hora em que saiu** (histórico das ações do quadro, `episodiosColagem`): o pedido que ficou lá pode ser o 3º de uma sequência de 3. Pedido da Colagem com prazo vencido que continua na coluna conta como terminando “agora” (só em `/fila`).

**`/fila`** (`previsaoFila`): uma linha do tempo só, pela ordem de entrada: pedidos na **Colagem** (entrada real), em **Retirada** (entram “agora”, e a **ordem da lista do Trello** decide entre eles) e na **Gráfica** (entram na **retirada prevista**, a linha `Previsão de retirada da gráfica`, 17h do 3º dia útil). Cada um começa quando o colador ficar livre; se a retirada for depois do fim da fila, começa na própria retirada. Pronto para entrega e Finalizado não entram. Formato: um bloco por pedido, linha em branco entre eles, nome em **negrito**, `_itálico_` para o secundário, horário final em negrito (é o que se diz ao cliente), `_com domingo: …_` (ou `igual`). Assumi que a entrada da Gráfica na colagem é a própria retirada prevista (sem deslocamento); se o Chelis só começa a colar no dia seguinte, ajustar em `previsaoFila`.

**Gráfica**: dia da entrada é o dia 1 **se a entrada for até 17h** (`CORTE_GRAFICA`); depois das 17h, ou fim de semana/feriado, o dia 1 é o próximo dia útil; a previsão é o 3º dia útil às 17h (o prazo de atraso é 18h do 3º dia útil).

**Mensagens ao cliente** (botão “Avisar o cliente” do aviso de movimento; `mensagemCliente`): saem ao mover para **Gráfica** (“ser recebido na gráfica” + previsão “por volta de <dia>”, coleta às 17h), **Retirada** (“ser retirado na gráfica e segue para finalização” + “entre 10h e 23h … precisa de X horas”, X = meia hora por página somada, sem arredondar; mover para Retirada só **dispara** o aviso, quem conta o tempo é a Colagem) e **Pronto para entrega** (texto de combinar a entrega). **Acumula todos os cards do mesmo cliente que estão na coluna de destino**, lista cada pedido (`Natan_2_Wolfir_Deck` vira “Wolfir Deck”: sem o prefixo e o número, `_` virando espaço) e ordena naturalmente (Natan_1 … Natan_10). **Nunca traz valor, Pix nem telefone.** A saudação usa o campo **“Nome do cliente”** (linha `Nome do cliente:` do card, preenchida pela página; se faltar, vale o que vem antes do primeiro `_` do `Cliente:`).

**Campos do card** (descrição, lidos por `lerCard`): `Cliente:` (nome do pedido no bot/Trello, ex.: `Natan_2_Wolfir_Deck`), `Nome do cliente:`, `Telefone:`, `Slots:`, `Páginas:`, `Valor cobrado:` (nunca vai ao Telegram), `Entrou na coluna:`, `Entrada confirmada em:`, `Prazo:` (manual, vale só enquanto o card está na coluna de origem), a linha de previsão da etapa e `Pasta do Drive:`.

## 4. Rotas de administração (`/admin/<SENHA>/…`; a senha é o segredo `ADMIN_SECRET`, o Claude não a tem)

`quadros`, `chat-id`, `teste`, `registrar-webhook` (Trello), `telegram-webhook` (liga os comandos; desliga o `getUpdates`), `resumo`, `lembretes?periodo=manha|tarde`, `vencimentos?refazer=1&usarDescricao=1`, `fixar-entradas`, `agenda`, `google-autorizar`, e **`colagem-fila`** (só mostra) / **`colagem-fila?aplicar=1`** (regrava a linha de prazo de colagem dos cards que já estão na coluna, com a fila, o histórico e as duas contas). **Depois de mudar a regra de colagem, o Chelis precisa abrir `colagem-fila?aplicar=1`**: os cards que já estavam na Colagem ficam com a linha antiga até lá.

## 5. Segredos e deploy

Segredos só no painel da Cloudflare (nunca no código, no chat nem no `wrangler.jsonc`): `TRELLO_KEY`, `TRELLO_TOKEN`, `TRELLO_BOARD_ID`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_SECRET`, `PAGINA_SECRET`, e os do Google (`GOOGLE_*`). O host do Worker é `chelisplace-avisos.shrill-mountain-e326.workers.dev` (o ambiente das sessões do Claude tem credencial injetada para ele, mas **não foi testado** se cobre as rotas `/admin/<SENHA>/…`, cuja senha vai na URL e o Claude não conhece: quem abre essas rotas é o Chelis). Trocar `ADMIN_SECRET` exige novo Deploy e `registrar-webhook`. Detalhes em `docs/worker_avisos.md` (“Publicar”).

## 6. Pendências e limites conhecidos

- **Nada foi conferido no Trello/Telegram reais depois destas mudanças.** Peça print do `/fila` e do aviso de movimento.
- O histórico usa as **últimas 1000 ações** do quadro; se alguém tira os cards da Colagem muito depois de terminados, a fila fica maior que a real.
- Com `COLADORES > 1`, o prazo calculado ao mover um card é uma aproximação (usa o N-ésimo maior prazo dos que já estão na coluna); o recálculo geral (resumo, `/fila`, `colagem-fila`) é exato.
- A janela do colador é a mesma para todos; horário individual por colaborador não existe.
- Pedidos sem `Páginas:` no card usam `slots / 18` arredondado para cima.
- Criar um card **direto** na Colagem não aplica a fila (só mover aplica).

## 7. Como diagnosticar

1. `/ajuda` ou `/fila` não respondem: o webhook do Telegram não está ligado (`telegram-webhook`) ou o chat não é o `TELEGRAM_CHAT_ID`.
2. Aviso de movimento não chega: `registrar-webhook` (o endereço leva o `ADMIN_SECRET`).
3. Prazo estranho no card: ver a data `Entrou na coluna`, `Entrada confirmada em`, e se há `Prazo:` manual; `entradasPorCard` só conta mudança de coluna (editar descrição/vencimento não reinicia o relógio).
4. Reproduza sempre em teste (`worker/test/avisos.test.mjs`, helper `br("2026-11-25T11:00:00")` = hora de Brasília) antes de dizer que corrigiu.
