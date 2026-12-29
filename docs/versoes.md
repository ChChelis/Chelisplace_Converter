# Versões e novidades (pedido do Chelis em 29/12/2026)

Vale para toda ferramenta: ao publicar uma mudança que o usuário percebe, escreva no `CHANGELOG.md` da raiz, no mesmo push. O arquivo fica no GitHub e a página `/novidades` mostra o mesmo texto.

- **Escreva para leigo.** Título `## <Ferramenta>: favorito vX.Y (dd/mm/aaaa)` ou `## <Ferramenta>: <assunto> (dd/mm/aaaa)`, e itens `- ` sem formatação (a página não interpreta negrito nem link).
- **Favorito é cópia:** fica congelado no navegador da pessoa. A página é sempre a atual. Só mudança no código de dentro do favorito (`*_coleta.js`) sobe a versão e obriga a trocar.
- Versões em `lgs/versao.js`. Correção sobe o segundo número; mudança grande sobe o primeiro.
- `lgs/test/versoes.test.mjs` guarda uma impressão digital do código de cada favorito. Mudou o código sem subir a versão, ou sem nota no `CHANGELOG.md`, o teste falha. Ele mostra a impressão nova para anotar.
- Favorito novo: registre em `FAVORITOS` e chame `prontoFavorito` e `siteFavorito`, como as outras páginas.
