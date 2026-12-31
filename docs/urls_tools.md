# URLs e ferramentas (decisão de 14/12/2026)

| Endereço | O que é | Onde vive |
|---|---|---|
| `tools.chelisplace.com` | Seletor geral: **Proxy** e **LGS Tools** | `tools/` (projeto Cloudflare `chelisplace-tools`) |
| `pedidos.chelisplace.com` | Proxy: `/` (Pedido), `/vitrine-cliente`, `/separar`; `/conferencia/<código>` é a vitrine que o cliente abre | `site/` (projeto `chelisplace-converter`) |
| `lgstools.chelisplace.com` | `/` = seletor das LGS Tools; `/relatorioliga` e `/relatorioliga-config` = Relatório da Liga (**continua onde estava**: o favorito "Coletar coleção Liga" e os links não quebram); `/precificador`; `/etiquetas` = etiquetas de envio (`docs/etiquetas.md`); `/conversor` = CSV para a Loja Virtual (`docs/conversor.md`) | `lgs/` (projeto `chelisplace-lgstools`) |

- **Barra do Proxy** (`site/index.html`, `separar.html`, `vitrine-cliente.html`): Pedido · Vitrine · Separar · Todas as ferramentas. Quem já tem o pedido e quer só a vitrine ou separar entra direto, sem passar pelo pedido.
- **O jogo** (Magic ou Lorcana) se escolhe **dentro da tarefa**, só onde importa: no Pedido (passo 1, pela entrada: link do duels.ink ou página da LigaLorcana é Lorcana) e no Separar (cartão "Lorcana"). A Vitrine não pergunta.
- Os links já enviados a clientes (`/conferencia/<código>`) e `/separar`, `/vitrine-cliente`, `/relatorioliga` **não mudaram**.

> `chelisplace.com` não tem site: no Squarespace há só o domínio (página "Em breve"), então **não existe `chelisplace.com/tools`**; o endereço do seletor é `tools.chelisplace.com`.

## O que o Chelis precisou fazer (feito em 14/12/2026 e conferido: `tools.` e `lgstools.` no ar)
1. **Cloudflare (Pages, igual ao `chelisplace-lgstools`, ver docs/liga.md):** Workers e Pages › Criar › **Pages** › conectar ao Git › repositório `ChChelis/Chelisplace_Converter`, projeto `chelisplace-tools`, branch de produção `claude/language-understanding-7egp47`, **Build command** `sh tools/build.sh`, **Build output directory** `tools/public`, root em branco (sem deploy command). Depois, em *Custom domains*, `tools.chelisplace.com`.
2. **Squarespace Domains:** CNAME `tools` apontando para o endereço que a Cloudflare mostrar (como o `lgstools`).
3. O `lgstools.chelisplace.com/` passa a mostrar o seletor das LGS Tools assim que a próxima publicação do `lgs/` sair (push na branch de produção).
