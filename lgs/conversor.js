"use strict";
// Converte um CSV de estoque de Magic ou de Lorcana no modelo de importação da Loja Virtual da Liga. Navegador e Node. Usa Prec (precificador.js).
(function (raiz) {
const Prec = typeof module !== "undefined" ? require("./precificador.js") : raiz.Prec;
// Cabeçalho do modelo da Liga, igual ao que ela gera. O de Magic é outro, com mais colunas.
const CAB_LORCANA = `,,,,,,,,,,,,,,,,,,,,
,,,,"- A coluna de ""Quantidade Existente "" é meramente informativa.
- A Coluna ""Quantidade Para Somar/Subtrair"" é para ser preenchida com a quantidade a ser somada.",,,,,,,,,,,,,,,,
,,,,,,,,,,,,,,,,,,,,
,,,,"- Somente itens possuindo ""Quantidade Para Somar/Subtrair "" e ""Preço"" preenchidos serão inseridos. 
- Para adicionar variações de um item, copie e cole a linha do item desejado.
- Ao selecionar a opção 'Subtrair do Estoque', caso o campo 'Preço' seja deixado em branco, o valor permanecerá inalterado.",,,,,,,,,,,,,,,,
,,,,,,,,,,,,,,,xls1,xls7,xls5,xls4,xls44,xls6
Tipo,"Edição ID","Edição Sigla","Carta ID",Número,Edição,Raridade,Cor,"Nome da Carta PT","Nome da Carta EN","Idioma
(DE, TW, ES, FR, EN, IT, JP, KO, PT, PTEN, RU)","Qualidade
(M, NM, SP, MP, HP, D)","Quantidade Existente","Quantidade Para Somar/Subtrair",Preço,"Foil
(0 ou 1)","Promo
(0 ou 1)","Alterada
(0 ou 1)","Assinada
(0 ou 1)","Misprint
(0 ou 1)","Oversize
(0 ou 1)"
`;
const CAB_MAGIC = `

,,,"- Você deve preencher somente as células destacadas na cor verde. 
- A coluna de Quantidade Existente é meramente informativa. 
- A Coluna Quantidade Para Somar/Subtrair é para ser preenchida com a quantidade a ser somada."

,,,"- Somente itens possuindo Quantidade Para Somar/Subtrair  e Preço preenchidos serão inseridos. 
- Para adicionar variações de um item, copie e cole a linha do item desejado. 
- Ao selecionar a opção 'Subtrair do Estoque', caso o campo 'Preço' seja deixado em branco, o valor permanecerá inalterado."
,,,,,,,,,,,,,,,xls1,xls39,xls5,xls4,xls10,xls11,xls12,xls6,xls9,xls7,xls8,xls44,xls50
Tipo,"Edição ID","Edição Sigla","Carta ID",Número,Edição,Raridade,Cor,"Nome da Carta","Nome da Carta EN","Idioma
(DE, TW, TK, ES, FR, EN, IT, JP, KO, PT, PTEN, RU, PH)","Qualidade
(M, NM, SP, MP, HP, D)","Quantidade Existente","Quantidade Para Somar/Subtrair",Preço,"Foil
(0 ou 1)","Foil Especial / Foil Etched
(0 ou 1)","Alterada
(0 ou 1)","Assinada
(0 ou 1)","Buy A Box
(0 ou 1)","DCI
(0 ou 1)","FNM
(0 ou 1)","Oversize
(0 ou 1)","Pre Release
(0 ou 1)","Promo
(0 ou 1)","Textless
(0 ou 1)","Misprint
(0 ou 1)","Miscut
(0 ou 1)"
`;
// ID da edição na Loja Virtual, sigla e nome. Edição nova: acrescente aqui e em conversor_codigos.txt (docs/conversor.md).
const EDICOES = [[1, "LOR1", "The First Chapter"], [2, "LOR2", "Rise of the Floodborn"], [3, "LOR3", "Into the Inklands"], [5, "LOR4", "Ursula's Return"], [8, "LOR5", "Shimmering Skies"], [11, "LOR6", "Azurite Sea"], [12, "LOR7", "Archazia's Island"], [13, "LOR8", "Reign of Jafar"], [15, "LOR9", "Fabled"], [16, "LOR10", "Whispers in the Well"], [17, "LOR11", "Winterspell"], [18, "LOR12", "Wilds Unknown"], [19, "LOR13", "Attack of the Vine!"], [9, "LOR14", "Hyperia City"], [7, "DLPC1", "Disney Lorcana Promo Cards"]];
const RARIDADES_MAGIC = { M: "Mítica", R: "Rara", U: "Incomum", C: "Comum", S: "Especial", T: "Token" };
const CORES_MAGIC = { W: "Branco", U: "Azul", B: "Preto", R: "Vermelho", G: "Verde", M: "Multi Colorida", A: "Incolor", C: "Incolor", L: "Terreno" };
const RARIDADES = { C: "Common", U: "Uncommon", R: "Rare", SR: "Super Rare", L: "Legendary", EP: "Epic", E: "Enchanted", P: "Promo" };
const IDIOMAS = { DE: "german alemao", TW: "chinese chines", ES: "spanish espanhol", FR: "french frances", EN: "english ingles", IT: "italian italiano", JP: "ja japanese japones", KO: "korean coreano", PT: "br ptbr portuguese portugues", PTEN: "", RU: "russian russo", TK: "chinessimplificado", PH: "phyrexian phyrexiano" };
const QUALIDADES = { M: "mint", NM: "nearmint", SP: "slightlyplayed lightlyplayed lp", MP: "moderatelyplayed", HP: "heavilyplayed", D: "damaged dmg" };
// Extras de cada modelo, na ordem das colunas dele.
const FOIL = "holo holofoil coldfoil sim yes true 1";
const EXTRAS = { Foil: FOIL, Promo: "", Alterada: "altered", Assinada: "signed", Misprint: "", Oversize: "oversized" };
const EXTRAS_MAGIC = { Foil: FOIL, "Foil Especial": "foiletched etched", Alterada: "altered", Assinada: "signed", "Buy A Box": "", DCI: "", FNM: "", Oversize: "oversized", "Pre Release": "", Promo: "", Textless: "", Misprint: "", Miscut: "" };
const NORMAL = new Set(["", "normal", "nonfoil", "semextras", "normalsemextras", "nao", "no", "false", "0"]);
// Nomes de coluna aceitos, o preferido primeiro.
const COLUNAS = {
  ed: ["edicaosigla", "setcode", "sigla", "set", "edicaoen", "setname", "edicao", "edition"],
  num: ["cardnum", "cardnumber", "collectornumber", "numero", "number", "num"],
  nome: ["carden", "nomedacartaen", "cardname", "name", "nome", "carta", "card"],
  qtd: ["quantidade", "quantity", "qtd", "qty", "count"],
  idioma: ["idioma", "language", "lang"], qual: ["qualidade", "condition", "condicao"], raridade: ["raridade", "rarity"], cor: ["cor", "color"],
  edPt: ["edicaoptbr"], edEn: ["edicaoen"], nomePt: ["cardpt"],
  extras: ["extras", "foil", "finish", "printing", "variant"], preco: ["preco"],
};
const norm = Prec.norm, inverter = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => [[norm(k), k], ...v.split(" ").filter(Boolean).map((x) => [x, k])]));
const deIdioma = inverter(IDIOMAS), deQual = inverter(QUALIDADES), deRar = inverter(Object.fromEntries(Object.entries(RARIDADES).map(([k, v]) => [k, norm(v)])));
const deEdicaoLorcana = Object.fromEntries(EDICOES.flatMap((e) => [e[1], e[2], e[1].replace(/^LOR/, "")].map((x) => [norm(x), e])));

const NOMEADAS = { amp: "&", quot: '"', apos: "'", rsquo: "\u2019", lsquo: "\u2018" }, MARCAS = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327" };
const decodificar = (s) => s.replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(+n)).replace(/&([a-z])(acute|grave|circ|tilde|uml|cedil);/gi, (_, l, m) => (l + MARCAS[m.toLowerCase()]).normalize("NFC")).replace(/&(amp|quot|apos|rsquo|lsquo);/g, (_, n) => NOMEADAS[n]);
// A loja só casa o nome se estes dois vierem como ela guarda: o hífen foi testado na importação (26/12/2026); o apóstrofo vem do CSV que a Liga exporta.
const codificar = (s) => s.replace(/\u2010/g, "&#8208;").replace(/\u2019/g, "&rsquo;");
const semSufixo = (s) => s.replace(/( \([^()]*\))+$/, "");
const numero = (s) => s.toUpperCase().replace(/\/\d+$/, "").replace(/^0+(?=\d)/, "");
// Nome só sem maiúscula, acento e Æ: em Magic a pontuação distingue cartas. O painel da Liga troca aspas duplas por simples.
const chaveNome = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/"/g, "'").normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
const campo = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v));

function lerCodigos(texto) {
  return new Map(texto.trim().split("\n").map((l) => { const [ed, num, id, nome] = l.split("|"); return [ed + "|" + num.toUpperCase(), { num, id, nome }]; }));
}
// Magic: linhas "e|sigla|ID da edição" e "c|ID da carta|nome". O código da carta é o mesmo em todas as edições; as exceções vão em "x|sigla|ID da carta|nome".
function lerCodigosMagic(texto) {
  const eds = new Map(), cartas = new Map();
  for (const l of texto.trim().split("\n")) { const [t, a, b, n] = l.split("|"); if (t === "e") eds.set(a.toLowerCase(), b); else if (t === "x") cartas.set(a + "|" + chaveNome(n), { id: b, nome: n }); else cartas.set(chaveNome(b), { id: a, nome: b }); }
  return { eds, cartas };
}
// Bytes do arquivo -> texto. O Excel em português salva em Windows-1252.
function decodificarArquivo(buf) { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } }

// Cada jogo: cabeçalho, linhas por arquivo (o arquivo inteiro fica abaixo das 1000 que a loja aceita), extras e como achar a carta.
// `achar` devolve o motivo (texto) quando não acha, ou os dez primeiros campos da linha.
const JOGOS = {
  lorcana: { cab: CAB_LORCANA, porParte: 980, extras: EXTRAS, decimal: ",", achar(g, nome, bruto, codigos) {
    const ed = deEdicaoLorcana[norm(g("ed")).replace(/^0+(?=\d)/, "")];
    if (!ed) return "Edição que o conversor não conhece.";
    const c = codigos.lorcana.get(ed[0] + "|" + numero(g("num")));
    if (!c) return "Não há carta com esse número nesta edição.";
    if (norm(semSufixo(c.nome)) !== norm(semSufixo(nome))) return `O número é de outra carta: ${c.nome}.`;
    return ["9", ed[0], ed[1], c.id, c.num, ed[2], RARIDADES[deRar[norm(g("raridade"))]] || "", "Sem Cor", "", codificar(nome === c.nome ? bruto : c.nome)];
  } },
  magic: { cab: CAB_MAGIC, porParte: 960, extras: EXTRAS_MAGIC, decimal: ".", achar(g, nome, bruto, codigos) {
    const sigla = g("ed").toLowerCase(), ed = codigos.magic.eds.get(sigla), k = chaveNome(nome), c = codigos.magic.cartas.get(sigla + "|" + k) || codigos.magic.cartas.get(k), num = g("num").replace(/^="?|"$/g, "");
    if (!ed) return "Edição que o conversor não conhece. Ele usa as siglas da Liga.";
    if (!c) return "Carta que não está na lista de códigos do conversor.";
    if (!num) return "Sem o número da carta.";
    return ["1", ed, sigla, c.id, `="${num}"`, decodificar(g("edPt") || g("edEn")), RARIDADES_MAGIC[g("raridade").toUpperCase()] || "", CORES_MAGIC[g("cor").toUpperCase()] || "", decodificar(g("nomePt")), c.nome];
  } },
};

function converter(texto, codigos) {
  const t = texto.replace(/^\uFEFF/, ""), l1 = t.split("\n", 1)[0], sep = [",", ";", "\t"].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
  const rs = Prec.registros(t, sep).map((r) => r.map((c) => c.v.trim()));
  if (rs.some((r) => r[0] === "Tipo" && r.includes("Carta ID"))) throw new Error("Este arquivo já está no formato da Loja Virtual. Pode importar direto.");
  const cab = (rs[0] || []).map((h) => h.replace(/#/g, "num")), cheio = cab.map(norm), curto = cab.map((h) => norm(h.replace(/\(.*/s, "")));
  const col = {};
  for (const [k, nomes] of Object.entries(COLUNAS)) { const i = nomes.map((n) => cheio.indexOf(n)).concat(nomes.map((n) => curto.indexOf(n))).find((x) => x >= 0); if (i !== undefined) col[k] = i; }
  const falta = [["ed", "edição"], ["num", "número da carta"], ["nome", "nome"], ["qtd", "quantidade"]].filter(([k]) => !(k in col)).map((x) => x[1]);
  if (falta.length) throw new Error(`Não achei no arquivo: ${falta.join(", ")}. A primeira linha precisa ter os nomes das colunas.`);

  const siglas = rs.slice(1).map((r) => r[col.ed] || ""), votos = (f) => siglas.filter(f).length;
  const jogo = votos((x) => deEdicaoLorcana[norm(x)]) > votos((x) => codigos.magic.eds.has(x.toLowerCase())) ? "lorcana" : "magic", J = JOGOS[jogo], deExtra = inverter(J.extras);
  const saida = new Map(), fora = [], supostos = { idioma: 0, qual: 0 }; let entrada = 0;
  rs.slice(1).forEach((r, i) => {
    if (r.every((v) => !v)) return;
    const g = (k) => (k in col ? r[col[k]] || "" : ""), bruto = g("nome"), nome = decodificar(bruto), qtd = /^\d{1,6}$/.test(g("qtd")) ? +g("qtd") : 0;
    entrada += qtd;
    const recusar = (motivo) => fora.push({ linha: i + 2, nome, ed: g("ed"), num: g("num"), qtd: g("qtd"), motivo });
    if (r.length !== rs[0].length) return recusar("A linha tem um número de colunas diferente do cabeçalho.");
    if (!qtd) return recusar("Quantidade vazia, zero ou inválida.");
    const inicio = J.achar(g, nome, bruto, codigos);
    if (typeof inicio === "string") return recusar(inicio);
    const idioma = g("idioma") ? deIdioma[norm(g("idioma"))] : "EN", qual = g("qual") ? deQual[norm(g("qual"))] : "NM";
    if (!idioma) return recusar(`Idioma não reconhecido: ${g("idioma")}.`);
    if (!qual) return recusar(`Qualidade não reconhecida: ${g("qual")}.`);
    const ex = g("extras").split(/[,;/|+]/).map(norm).filter((x) => !NORMAL.has(x)), ruim = ex.find((x) => !deExtra[x]);
    if (ruim) return recusar(`Extra não reconhecido: ${g("extras")}.`);
    const p = g("preco"), preco = Prec.centavos(p);
    if (p && !preco) return recusar(`Preço inválido: ${p}.`);
    if (!g("idioma")) supostos.idioma += qtd;
    if (!g("qual")) supostos.qual += qtd;
    const tem = new Set(ex.map((x) => deExtra[x]));
    const linha = [...inicio, idioma, qual, "", 0, preco ? (preco / 100).toFixed(2).replace(".", J.decimal) : "", ...Object.keys(J.extras).map((x) => (tem.has(x) ? "1" : ""))];
    const chave = [...inicio.slice(1, 5), idioma, qual, ...linha.slice(14)].join("|"), ja = saida.get(chave);
    if (ja) ja[13] += qtd; else { linha[13] = qtd; saida.set(chave, linha); }
  });
  const linhas = [...saida.values()], partes = [];
  for (let i = 0; i < linhas.length; i += J.porParte) partes.push("\uFEFF" + J.cab + linhas.slice(i, i + J.porParte).map((l) => l.map((v) => (/^="/.test(v) ? v : campo(v))).join(",") + "\n").join(""));
  return { jogo, partes, fora, supostos, entrada, linhas: linhas.length, cartas: linhas.reduce((s, l) => s + l[13], 0) };
}
const api = { converter, lerCodigos, lerCodigosMagic, decodificarArquivo, EDICOES };
if (typeof module !== "undefined") module.exports = api; else raiz.Conv = api;
})(this);
