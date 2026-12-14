import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../scryfall_img.js");
const L = createRequire(import.meta.url)("../lista.js");

const uris = (n) => ({ small: `s/${n}`, normal: `n/${n}`, large: `l/${n}`, png: `p/${n}.png` });
const solRing = { name: "Sol Ring", set: "c21", collector_number: "263", games: ["paper", "mtgo"], image_uris: uris("sol"), prints_search_uri: "https://api.scryfall.com/cards/search?q=prints" };
const delver = { name: "Delver of Secrets // Insectile Aberration", set: "isd", collector_number: "51", games: ["paper"], card_faces: [{ name: "Delver of Secrets", image_uris: uris("d1") }, { name: "Insectile Aberration", image_uris: uris("d2") }] };

// Scryfall simulado: rotas -> resposta; registra o que foi pedido
function simular(rotas, estado = {}) {
  const pedidos = [];
  const buscar = async (url) => {
    pedidos.push(url);
    const r = rotas[url.replace("https://api.scryfall.com", "")];
    if (typeof r === "function") return r(estado);
    if (r === undefined) return { status: 404, ok: false, json: async () => ({}) };
    return { status: 200, ok: true, json: async () => r };
  };
  return { pedidos, cliente: S.criarCliente({ buscar, esperar: async () => {}, intervalo: 0 }) };
}

test("faces: uma imagem PNG por face; dupla-face traz frente e verso", () => {
  assert.deepEqual(S.facesDe(solRing).map((f) => [f.rotulo, f.url]), [["frente", "p/sol.png"]]);
  assert.deepEqual(S.facesDe(delver).map((f) => [f.rotulo, f.url]), [["frente", "p/d1.png"], ["verso", "p/d2.png"]]);
});

test("nome do arquivo: nome da carta + impressão; verso leva _back; a página liga os dois", () => {
  const f = S.nomeArquivo("Delver of Secrets // Insectile Aberration", delver, false), v = S.nomeArquivo("Delver of Secrets // Insectile Aberration", delver, true);
  assert.equal(f, "Delver of Secrets -- Insectile Aberration (ISD 51).png");
  assert.equal(v, "Delver of Secrets -- Insectile Aberration (ISD 51)_back.png");
  assert.equal(S.nomeArquivo("Sol Ring", solRing, false), "Sol Ring (C21 263).png");
  assert.equal(S.nomeArquivo('Who/What/When/Where/Why', { set: "ugl", collector_number: "1" }, false), "Who-What-When-Where-Why (UGL 1).png");
  // a regra que a página já tem reconhece pelo nome e liga o verso
  assert.ok(L.ehVerso(v) && !L.ehVerso(f));
  assert.equal(L.baseVerso(v), L.baseVerso(f));
  const itens = [{ nome: f }, { nome: v }, { nome: "Sol Ring (C21 263).png" }];
  const grupos = L.atribuir(itens, [{ nome: "Delver of Secrets", set: "isd", cn: "51" }, { nome: "Sol Ring", set: "c21", cn: "263" }]).grupos;
  assert.deepEqual(grupos.map((g) => g.faltam), [0, 0]);
});

test("resolver: set/número do XML; pede /cards/<set>/<numero>", async () => {
  const { cliente, pedidos } = simular({ "/cards/c21/263": solRing });
  const r = await cliente.resolver({ nome: "Sol Ring", set: "c21", cn: "263" });
  assert.equal(r.card.name, "Sol Ring"); assert.deepEqual(r.avisos, []); assert.deepEqual(pedidos, ["https://api.scryfall.com/cards/c21/263"]);
});

test("resolver: zeros à esquerda; face pedida pelo nome; nome diferente cai na primeira em papel", async () => {
  let s = simular({ "/cards/c21/263": solRing });
  let r = await s.cliente.resolver({ nome: "Sol Ring", set: "c21", cn: "0263" });
  assert.equal(r.card.name, "Sol Ring"); assert.match(r.avisos[0], /0263 → 263/);
  s = simular({ "/cards/isd/51": delver });
  r = await s.cliente.resolver({ nome: "Delver of Secrets", set: "isd", cn: "51" });
  assert.equal(r.card.set, "isd");
  const q = (nome, set) => "/cards/search?q=" + encodeURIComponent(`!"${nome}" game:paper` + (set ? ` set:${set}` : "")) + "&unique=prints&order=released&dir=asc";
  s = simular({ "/cards/c21/263": { ...solRing, name: "Outra Carta" }, [q("Sol Ring", "c21")]: { data: [] }, [q("Sol Ring")]: { data: [{ ...solRing, set: "lea", collector_number: "270" }] } });
  r = await s.cliente.resolver({ nome: "Sol Ring", set: "c21", cn: "263" });
  assert.equal(r.card.set, "lea"); assert.ok(r.avisos.some((a) => /Outra Carta/.test(a)) && r.avisos.some((a) => /primeira edição em papel: LEA 270/.test(a)));
});

test("resolver: edição só virtual cai na primeira em papel; sem set vai direto à busca; nada achado = null", async () => {
  const q = (nome, set) => "/cards/search?q=" + encodeURIComponent(`!"${nome}" game:paper` + (set ? ` set:${set}` : "")) + "&unique=prints&order=released&dir=asc";
  let s = simular({ "/cards/hbg/1": { ...solRing, games: ["arena"] }, [q("Sol Ring", "hbg")]: { data: [] }, [q("Sol Ring")]: { data: [solRing] } });
  let r = await s.cliente.resolver({ nome: "Sol Ring", set: "hbg", cn: "1" });
  assert.equal(r.card.set, "c21"); assert.match(r.avisos[0], /só virtual/);
  s = simular({ [q("Mountain")]: { data: [{ ...solRing, name: "Mountain", set: "lea", collector_number: "295" }] } });
  r = await s.cliente.resolver({ nome: "Mountain", set: "", cn: "" });
  assert.equal(r.card.set, "lea"); assert.equal(s.pedidos.length, 1);
  s = simular({});
  r = await s.cliente.resolver({ nome: "Nao Existe", set: "", cn: "" });
  assert.equal(r.card, null);
});

test("429: espera e repete; erro de verdade avisa", async () => {
  let n = 0; const esperas = [];
  const buscar = async () => (++n < 3 ? { status: 429, ok: false, json: async () => ({}) } : { status: 200, ok: true, json: async () => ({ ok: 1 }) });
  const c = S.criarCliente({ buscar, esperar: async (ms) => esperas.push(ms), intervalo: 0 });
  assert.deepEqual(await c.get("/cards/x/1"), { ok: 1 }); assert.equal(n, 3); assert.ok(esperas.filter((x) => x >= 1500).length === 2);
  const ruim = S.criarCliente({ buscar: async () => ({ status: 403, ok: false, json: async () => ({}) }), esperar: async () => {}, intervalo: 0 });
  await assert.rejects(() => ruim.get("/x"), /Scryfall 403/);
});

test("outras impressões: só as em papel, com rótulo", async () => {
  const { cliente } = simular({ "/cards/search?q=prints": { data: [solRing, { ...solRing, set: "mh1", collector_number: "9", games: ["mtgo"] }, { ...solRing, set: "lea", collector_number: "270", released_at: "1993-08-05", set_name: "Alpha" }] } });
  const r = await cliente.impressoes(solRing);
  assert.deepEqual(r.map((x) => x.card.set), ["c21", "lea"]); assert.match(r[1].rotulo, /LEA 270 · 1993 · Alpha/);
});
