# Conversor para a Loja Virtual (`lgs/`, endereço `lgstools.chelisplace.com/conversor`)

Pega um CSV de estoque de Lorcana e gera o modelo de importação da Loja Virtual da Liga, em partes de até 1000 linhas. Roda todo no navegador; nada é guardado nem enviado.

- **Entrada:** o CSV que a Liga exporta de uma coleção, ou outro com edição, número, nome e quantidade no cabeçalho (nomes aceitos em `COLUNAS`). Vírgula, ponto e vírgula ou tabulação; UTF-8 ou Windows-1252 (Excel).
- **Casamento:** edição + número, com o nome como conferência. O que não casa fica de fora e aparece na página com o motivo. Linhas iguais (carta, idioma, qualidade, extras e preço) são somadas.
- **Sem idioma ou qualidade:** entram como inglês e NM, e a página avisa quantas foram.
- **Preço:** só vai se o arquivo tiver uma coluna "Preço". Sem ela, a coluna sai vazia e o precificador preenche.
- **Nome da carta:** a loja recusa a linha se o nome não for idêntico ao dela. O hífen U+2010 precisa ir como `&#8208;` (testado na importação em 26/12/2026) e o apóstrofo U+2019 vai como `&rsquo;` (é assim no CSV que a Liga exporta; falta testar na importação). Letras acentuadas também não foram testadas.

## Edição nova ou carta que falta
A loja exige o ID da edição e o da carta, que só existem no painel. Ficam em `lgs/conversor_codigos.txt` (`ID da edição|número|ID da carta|nome`), lidos no cadastro de cards do painel em 24/12/2026 (campos `h_ide_edicao` e `h_ide_carta`). Para edição nova, leia os códigos dela, acrescente as linhas e registre a edição em `EDICOES`, em `lgs/conversor.js`. Magic não está na tabela.

Testes: `node --test lgs/test/conversor.test.mjs`.
