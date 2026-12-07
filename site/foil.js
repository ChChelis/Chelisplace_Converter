"use strict";
// Pedido misto: algumas cartas em foil (folha A4, 8 por folha) e o resto normal (folha A3, 18 por página).
// A marcação é por ID da arte do MPCFill (só cartas de XML têm ID): pedido.foil = { [id]: quantas cópias são foil }.
// Funções puras (testadas em site/test/foil.test.mjs); a página (pedido.js, app.js) só chama.

// Cartas distintas (frentes de XML, com ID) na ordem em que aparecem: [{id, nome, qtd}]
function cartasParaFoil(fontes) {
  const m = new Map();
  for (const f of fontes) for (const c of f.frentes || []) {
    if (c.pendente || !c.id) continue;
    const e = m.get(c.id) || { id: c.id, nome: c.nome, qtd: 0 };
    e.qtd++; m.set(c.id, e);
  }
  return [...m.values()];
}
// Tudo em foil: todas as cópias de todas as cartas com ID
function foilTudo(fontes) { return Object.fromEntries(cartasParaFoil(fontes).map((c) => [c.id, c.qtd])); }
// Limita a marcação à quantidade que o pedido tem de cada carta e descarta zeros.
function foilValido(fontes, foil) {
  const qtd = new Map(cartasParaFoil(fontes).map((c) => [c.id, c.qtd])), r = {};
  for (const [id, n] of Object.entries(foil || {})) { const v = Math.min(Math.max(Math.round(+n) || 0, 0), qtd.get(id) || 0); if (v) r[id] = v; }
  return r;
}
// Quais slots são foil: as primeiras N cópias de cada carta marcada, na ordem do pedido. O verso de dupla-face (mesmo slot) acompanha a frente.
// Devolve { frentes, versos, porFonte: [Set de slots foil de cada fonte] }
function contarFoil(fontes, foil) {
  const resto = { ...foilValido(fontes, foil) }, porFonte = [];
  let frentes = 0, versos = 0;
  for (const f of fontes) {
    const slots = new Set();
    for (const c of f.frentes || []) if (c.id && resto[c.id] > 0) { resto[c.id]--; slots.add(c.slot); frentes++; }
    for (const v of f.versos || []) if (slots.has(v.slot)) versos++;
    porFonte.push(slots);
  }
  return { frentes, versos, porFonte };
}
// Nomes das frentes de uma fonte para a ficha do cliente, com " (foil)" nas marcadas
function nomesComFoil(fonte, slotsFoil, nomeDe = (c) => c.nome) {
  return (fonte.frentes || []).map((c) => nomeDe(c) + (slotsFoil && slotsFoil.has(c.slot) && c.id ? " (foil)" : ""));
}
// Divide os arquivos da montagem em dois grupos. `idDoArq(nome)` devolve o ID do nome do arquivo.
// raiz: as primeiras N cópias (em ordem de nome) de cada ID marcado vão para o foil; pares: o par inteiro vai para o foil se a frente (ou o verso, ligado à frente
// pelo XML) é de carta marcada; extras e imagens adicionadas vão para `destinoExtras` ("normal" ou "foil").
function dividirFoil({ raiz, pares, extras }, fontes, foil, idDoArq, destinoExtras = "normal") {
  const valido = foilValido(fontes, foil);
  if (!Object.keys(valido).length) return null;
  const frenteDoVerso = new Map();
  for (const f of fontes) for (const v of f.versos || []) { const fr = (f.frentes || []).find((c) => c.slot === v.slot && c.id); if (fr && v.id) frenteDoVerso.set(v.id, fr.id); }
  const resto = { ...valido }, nR = [], fR = [];
  for (const a of raiz) { const id = idDoArq(a.nome); if (id && resto[id] > 0) { resto[id]--; fR.push(a); } else nR.push(a); }
  const nP = [], fP = [];
  for (const a of pares) {
    const id = idDoArq(a.nome);
    if (valido[id] || valido[frenteDoVerso.get(id)]) { fP.push(a); if (resto[id] > 0) resto[id]--; } else nP.push(a);   // a frente do par cobre uma cópia marcada
  }
  const faltam = Object.values(resto).reduce((s, n) => s + n, 0);   // cópias marcadas sem arquivo na pasta
  const ex = extras || [], foilEx = destinoExtras === "foil";
  return { normal: { raiz: nR, pares: nP, extras: foilEx ? [] : ex }, foil: { raiz: fR, pares: fP, extras: foilEx ? ex : [] }, faltam, destinoExtras: foilEx ? "foil" : "normal" };
}
if (typeof module !== "undefined") module.exports = { foilTudo, cartasParaFoil, foilValido, contarFoil, nomesComFoil, dividirFoil };
