import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../separar.js");

const card = (name, colors, tipo = "Creature", extra = {}) => ({ name, colors, type_line: tipo, image_uris: { small: "http://img/" + name }, ...extra });

test("cor: terreno, incolor, mono, multi; dupla-face pela frente", () => {
  assert.equal(S.corDe(card("Island", [], "Basic Land — Island")), "T");
  assert.equal(S.corDe(card("Sol Ring", [], "Artifact")), "I");
  assert.equal(S.corDe(card("Bolt", ["R"], "Instant")), "R");
  assert.equal(S.corDe(card("Lorehold", ["R", "W"], "Creature")), "M");
  assert.equal(S.corDe({ name: "Delver // Aberration", card_faces: [{ colors: ["U"], type_line: "Creature" }, { colors: ["U"], type_line: "Creature" }] }), "U");
  assert.equal(S.corDe({ name: "Valki // Tibalt", card_faces: [{ colors: ["B"], type_line: "Creature" }, { colors: ["R"], type_line: "Creature" }], colors: undefined }), "B");
  assert.equal(S.corDe({ name: "Agadeem // Agadeem", card_faces: [{ colors: [], type_line: "Land" }, { colors: [], type_line: "Land" }] }), "T");
});

const infos = new Map([
  ["n:sol ring", { cor: "I", img: "" }], ["n:island", { cor: "T", img: "" }], ["n:bolt", { cor: "R", img: "" }],
  ["n:angel", { cor: "W", img: "" }], ["n:elfo", { cor: "G", img: "" }], ["n:zebra", { cor: "W", img: "" }], ["n:aguia", { cor: "W", img: "" }],
]);
const k = (nome, slot, extra = {}) => ({ nome, slot, id: "id" + nome, ...extra });

test("cada fonte é um monte; dentro, ordem WUBRG/multi/incolor/terreno e alfabética sem acento", () => {
  const fontes = [
    { titulo: "a.xml", origem: "xml", frentes: [k("Island", 0), k("Zebra", 1), k("Sol Ring", 2), k("Bolt", 3), k("Águia", 4), k("Angel", 5), k("Zebra", 6, { id: "outraArte" }), k("Zebra", 8)], versos: [] },
    { titulo: "Lista", origem: "lista", frentes: [{ nome: "Elfo" }, { nome: "Elfo" }, { nome: "Carta Misteriosa" }], versos: [] },
    { titulo: "vazio", frentes: [], versos: [{ nome: "x", slot: 1 }] },
  ];
  const m = S.montar(fontes, infos);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0].grupos.map((g) => g.cor), ["W", "R", "I", "T"]);
  assert.deepEqual(m[0].grupos[0].itens.map((i) => i.nome), ["Águia", "Angel", "Zebra", "Zebra"]);
  assert.deepEqual(m[0].grupos[0].itens.map((i) => i.qtd), [1, 1, 2, 1]);  // Águia antes de Angel (sem acento: aguia < angel)
  assert.equal(m[0].grupos[0].total, 5);
  assert.deepEqual(m[1].grupos.map((g) => [g.cor, g.total]), [["G", 2], ["?", 1]]);
  assert.equal(m[1].grupos[0].itens[0].qtd, 2);
});

test("verso de dupla-face fica junto da frente (mesmo slot); versos da lista sem slot não quebram", () => {
  const fontes = [{ titulo: "d.xml", frentes: [k("Angel", 7)], versos: [{ nome: "Demônio (abc)", slot: 7 }, { nome: "Outro", slot: 9 }] }];
  const m = S.montar(fontes, infos);
  assert.deepEqual(m[0].grupos[0].itens[0].versos, ["Demônio"]);
});

test("pedidos(): chaves distintas, set/número têm prioridade, sufixo de arte sai do nome", () => {
  const l = S.pedidos([{ frentes: [{ nome: "Sol Ring (Jeremy)", id: "x" }, { nome: "Sol Ring" }, { nome: "Sol Ring", set: "C21", numero: "263" }, { nome: "Bolt", set: "m10", cn: "146" }] }]);
  assert.deepEqual(l.map((p) => p.chave), ["n:sol ring", "c21/263", "m10/146"]);
  assert.deepEqual(l[1], { chave: "c21/263", set: "c21", numero: "263", nome: "Sol Ring" });
});

test("buscar(): lote por collection, fuzzy para o que não achou, cache evita repetir", async () => {
  const chamadas = [];
  const fetchFn = async (url, opc) => {
    chamadas.push(url);
    if (url.endsWith("/cards/collection")) {
      const ids = JSON.parse(opc.body).identifiers;
      const data = ids.filter((i) => i.name === "Bolt" || i.set).map((i) => i.set ? { name: "Sol Ring", set: i.set, collector_number: i.collector_number, colors: [], type_line: "Artifact" } : card("Bolt", ["R"], "Instant"));
      return { ok: true, status: 200, json: async () => ({ data, not_found: [] }) };
    }
    return { ok: true, status: 200, json: async () => ({ name: "Fire // Ice", card_faces: [{ name: "Fire", colors: ["R"], type_line: "Instant" }, { name: "Ice", colors: ["U"], type_line: "Instant" }], colors: ["R", "U"], type_line: "Instant // Instant" }) };
  };
  const lista = S.pedidos([{ frentes: [{ nome: "Bolt" }, { nome: "Fire // Ice" }, { nome: "Sol Ring", set: "c21", numero: "263" }] }]);
  const cache = await S.buscar(lista, { fetchFn, pausa: 0 });
  assert.equal(cache.get("n:bolt").cor, "R");
  assert.equal(cache.get("n:fire // ice").cor, "M");
  assert.equal(cache.get("c21/263").cor, "I");
  const n = chamadas.length;
  await S.buscar(lista, { fetchFn, cache, pausa: 0 });
  assert.equal(chamadas.length, n);  // tudo em cache: nada novo
});

test("buscar(): 429 espera e tenta de novo; carta não achada vira '?'", async () => {
  let n = 0;
  const fetchFn = async (url) => {
    if (url.endsWith("/cards/collection")) return ++n === 1 ? { ok: false, status: 429 } : { ok: true, status: 200, json: async () => ({ data: [], not_found: [] }) };
    return { ok: false, status: 404 };
  };
  const t0 = Date.now();
  const cache = await S.buscar(S.pedidos([{ frentes: [{ nome: "Nada" }] }]), { fetchFn, pausa: 0 });
  assert.equal(cache.get("n:nada").cor, "?");
  assert.ok(Date.now() - t0 >= 1400);
});

test("pasta do pedido: liga o ID ao arquivo e conta o que está sem arquivo", () => {
  const fontes = [{ titulo: "a.xml", frentes: [k("Angel", 0), k("Angel", 1), k("Zebra", 2)], versos: [] }];
  const arquivos = new Map([["idAngel", { nome: "Angel (idAngel).png", em: "raiz", url: "blob:x" }]]);
  const m = S.montar(fontes, infos, undefined, arquivos);
  const it = m[0].grupos[0].itens;
  assert.equal(it.find((i) => i.nome === "Angel").arquivo.nome, "Angel (idAngel).png");
  assert.equal(it.find((i) => i.nome === "Zebra").arquivo, null);
  assert.equal(m[0].semArquivo, 1);
  assert.equal(S.montar(fontes, infos)[0].semArquivo, 0);  // sem pasta escolhida: não acusa falta
});

test("Lorcana: tinta por carta (uma, duas, nenhuma), grupos na ordem das tintas e sem consulta ao Scryfall", () => {
  assert.equal(S.tintaDe(["Amber"]), "AMB"); assert.equal(S.tintaDe(["Ruby", "Steel"]), "L2"); assert.equal(S.tintaDe([]), "LN"); assert.equal(S.tintaDe(["Xyz"]), "?");
  const f = (nome, set, cn, tintas, slot) => ({ nome, id: "crd_" + nome, set, cn, tintas, tinta: tintas[0] || null, miniatura: "http://img/" + nome, slot, jogo: "lorcana" });
  const frentes = [f("Tod", "13", "81", ["Emerald"], 0), f("Tod", "13", "81", ["Emerald"], 1), f("Ariel", "10", "17", ["Amber"], 2), f("Dual", "5", "9", ["Ruby", "Steel"], 3), f("Item", "4", "1", [], 4), { nome: "Fantasma", pendente: true, slot: 5, set: "x", cn: "1" }];
  const infos = new Map(frentes.filter((c) => !c.pendente).map((c) => [S.chaveCarta(c), S.infoLorcana(c)]));
  assert.deepEqual(S.pedidos([{ frentes }]).filter((p) => !infos.has(p.chave)).map((p) => p.nome), ["Fantasma"]);   // só o que o Lorcast não achou ainda precisaria de busca
  const m = S.montar([{ titulo: "deck", origem: "lorcana", frentes, versos: [] }], infos);
  assert.deepEqual(m[0].grupos.map((g) => [g.cor, g.total]), [["AMB", 1], ["EME", 2], ["L2", 1], ["LN", 1], ["?", 1]]);
  assert.equal(m[0].grupos[0].rotulo, "Âmbar (Amber)");
  assert.equal(m[0].grupos[1].itens[0].qtd, 2);
  assert.equal(m[0].grupos[1].itens[0].img, "http://img/Tod");
});
