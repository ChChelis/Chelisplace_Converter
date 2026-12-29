# Etiquetas de envio (`lgs/`, endereço `lgstools.chelisplace.com/etiquetas`)

Gera o PDF de destinatários e remetentes a partir dos pedidos da loja na LigaLorcana ou na LigaMagic. Sem servidor.

**Privacidade:** o repositório é público. PDF gerado, print de pedido, endereço de cliente e o remetente da loja nunca entram aqui. Testes só com dados inventados.

## Fluxo
1. O favorito **Etiqueta de envio** (`lgs/etiquetas_coleta.js`) roda no pedido aberto (`view=ecom/admin/compra`) e lê número, nome, endereço e CEP de `#box-endereco-original`. Telefone, CPF e e-mail não são levados. Pedido de retirada não tem endereço: o favorito avisa e não enfileira.
2. Abre `/etiquetas#p=…`. O fragmento não vai ao servidor e é apagado da barra. A fila (`etiquetas_v1`) e o remetente (`etiquetas_remetente`) ficam no `localStorage`.
3. Remetentes salvos com nome ficam em `etiquetas_remetentes`. Um link `/etiquetas#r=` seguido de `{"nome","texto"}` em JSON codificado para URL cadastra um remetente no navegador de quem abre; se o nome já existe com outro endereço, pergunta antes. O endereço de loja vai só no link, nunca no repositório.
4. A página deixa corrigir cada endereço e gera o PDF.

## Folha
- Destinatário 150 × 62 mm (letra 17); remetente 150 × 46 mm (letra 14). Até 4 etiquetas por A4. Texto que não cabe quebra a linha e diminui.
- 1 ou 2 pedidos: frente e verso na mesma folha. 3 ou mais: todos os destinatários, depois os remetentes. Sobra na última folha vira remetente extra.

Testes: `node --test lgs/test/etiquetas.test.mjs`.
