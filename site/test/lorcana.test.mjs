import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const L = createRequire(import.meta.url)("../lorcana.js");

const LINK = "https://duels.ink/decks/new?import=NCAoMTEtMjkpCjIgKDEzLTg1KQo0ICgxMS0yNSkKMiAoMTAtMTcpCjQgKDktMjYpCjMgKDE0LTg4KQoyICgxNC03MCkKMiAoMTItNzkpCjQgKDEwLTk3KQozICg5LTc3KQozICgxNC04OSkKNCAoMTMtMTYpCjQgKDEyLTgyKQo0ICg0LTg3KQo0ICgzLTk2KQozICgxMy0xMDEpCjQgKDEzLTgxKQo0ICg0LTI1KQ%3D%3D";
const soma = (ls) => ls.reduce((s, l) => s + l.qtd, 0);

test("duels.ink: link completo vira 18 linhas e 60 cartas (set-número exatos)", () => {
  const r = L.detectar(LINK);
  assert.equal(r.tipo, "duels");
  assert.equal(r.linhas.length, 18);
  assert.equal(soma(r.linhas), 60);
  assert.deepEqual(r.linhas[0], { qtd: 4, set: "11", numero: "29" });
  assert.deepEqual(r.linhas[17], { qtd: 4, set: "4", numero: "25" });
});

test("duels.ink: só o base64, sem o link, também funciona; lixo não vira lista", () => {
  const b64 = decodeURIComponent(LINK.split("import=")[1]);
  assert.equal(L.detectar(b64).linhas.length, 18);
  assert.equal(L.detectar("").tipo, "vazio");
  assert.equal(L.detectar("https://duels.ink/decks/new?import=AAAAAAAAAAAAAAAAAAAA").tipo, "vazio");
});

test("texto: nome-versão, com set e número, e marcador de foil", () => {
  const r = L.lerTexto("Deck\n4 Aladdin - Street Rat\n2 Elsa - Spirit of Winter (1) 207\n1 Mickey Mouse - True Friend *F*\n3 (9-26)\n");
  assert.deepEqual(r, [
    { qtd: 4, nome: "Aladdin - Street Rat" },
    { qtd: 2, nome: "Elsa - Spirit of Winter", set: "1", numero: "207" },
    { qtd: 1, nome: "Mickey Mouse - True Friend" },
    { qtd: 3, set: "9", numero: "26" },
  ]);
});

// Trecho com a estrutura real da página de deck da LigaLorcana (HTML salvo); a aba "Visual" repete as linhas depois.
const linhaLiga = (q, nome, ed, num) => `<div class="deck-line"><div class="deck-box-left"><div class="deck-qty">${q}&nbsp;&nbsp;</div><div class="deck-card">
  <a class="sticky_lazy dk-link-mobile" data-lc-id="3368" data-ld-sn="${num}" data-ld-ed="9" data-lc-name="${nome}" href="https://www.ligalorcana.com.br/?view=cards/card&amp;card=X&amp;ed=${ed}&amp;num=${num}">${nome} (${num})</a></div><div class="deck-edi"></div></div></div>`;
const HTML = `<html><div class="tab">outra coisa <div class="deck-qty">9</div></div><div waiting="0" id="dk-val-1-12900" style="display:none;">` +
  linhaLiga(3, "Max Goof - Karaoke Star (Enchanted)", "LOR14", 229) + linhaLiga(4, "Tod - Clever Fox", "LOR13", 81) + linhaLiga(2, "Ariel - Ethereal Voice (Iconic)", "LOR10", 241) +
  linhaLiga(1, "Maleficent &amp; Co", "P1", "12") + `</div><div id="dk-val-5-12900">` + linhaLiga(3, "Max Goof - Karaoke Star (Enchanted)", "LOR14", 229) + `</div></html>`;

test("LigaLorcana: edição LORnn vira set nn, só o primeiro bloco conta, promo fica com a edição crua", () => {
  const r = L.detectar(HTML);
  assert.equal(r.tipo, "liga");
  assert.deepEqual(r.linhas, [
    { qtd: 3, nome: "Max Goof - Karaoke Star", numero: "229", set: "14" },
    { qtd: 4, nome: "Tod - Clever Fox", numero: "81", set: "13" },
    { qtd: 2, nome: "Ariel - Ethereal Voice", numero: "241", set: "10" },
    { qtd: 1, nome: "Maleficent & Co", numero: "12", edicao: "P1" },
  ]);
});

const carta = (id, nome, version, set, num, rar = "Common", extra = {}) => ({ id, name: nome, version, set: { code: set }, collector_number: num, rarity: rar, ink: "Amber", inks: ["Amber"], layout: "normal", type: ["Character"], released_at: "2024-01-01",
  image_uris: { digital: { large: `https://cards.lorcast.io/card/digital/large/crd_${"a".repeat(31)}${id}.avif?1`, small: "x" } }, ...extra });

test("resolver: set+número exato, falha por carta sem derrubar as outras, progresso e espera", async () => {
  const urls = [];
  const buscar = async (u) => { urls.push(u); if (u.endsWith("/13/999")) { const e = new Error("x"); e.status = 404; throw e; } return carta("1", "Tod", "Clever Fox", "13", "81", "Uncommon"); };
  const prog = [];
  const r = await L.resolver([{ qtd: 4, set: "13", numero: "81" }, { qtd: 1, set: "13", numero: "999" }], buscar, { espera: 0, aoProgredir: (a, b) => prog.push([a, b]) });
  assert.equal(urls[0], "https://api.lorcast.com/v0/cards/13/81");
  assert.equal(r[0].carta.nome, "Tod - Clever Fox");
  assert.equal(r[0].carta.id_imagem, "crd_" + "a".repeat(31) + "1");
  assert.equal(r[1].carta, null); assert.match(r[1].erro, /não existe/);
  assert.deepEqual(prog, [[1, 2], [2, 2]]);
});

test("resolver: só o nome escolhe a impressão mais antiga que não é Enchanted e marca como adivinhada", async () => {
  const urls = [];
  const buscar = async (u) => (urls.push(u), { results: [
    carta("1", "Elsa", "Spirit of Winter", "1", "207", "Enchanted", { released_at: "2023-08-18" }),
    carta("2", "Elsa", "Spirit of Winter", "9", "43", "Legendary", { released_at: "2025-08-01" }),
    carta("3", "Elsa", "Spirit of Winter", "1", "42", "Legendary", { released_at: "2023-08-18" }),
    carta("4", "Elsa", "Ice Maker", "7", "69", "Super_rare") ] });
  const [r] = await L.resolver([{ qtd: 2, nome: "Elsa - Spirit of Winter" }], buscar, { espera: 0 });
  assert.equal(r.carta.set + "-" + r.carta.numero, "1-42");
  assert.equal(r.adivinhada, true);
  assert.match(urls[0], /[?&]q=Elsa%20Spirit%20of%20Winter&/);  // sem aspas: o Lorcast não acha o nome completo entre aspas
  const [n] = await L.resolver([{ qtd: 1, nome: "Inexistente - X" }], buscar, { espera: 0 });
  assert.equal(n.carta, null); assert.equal(n.erro, "não achei no Lorcast");
});

test("imagem: endereços pelo Worker (full primeiro, large de reserva) e nome do arquivo com set-número", () => {
  const c = L.resumo(carta("5", "Elsa", "Spirit of Winter", "1", "42"));
  assert.deepEqual(L.urlsImagem(c, "https://w.exemplo.dev/"), [`https://w.exemplo.dev/lorcana/img/full/${c.id_imagem}`, `https://w.exemplo.dev/lorcana/img/large/${c.id_imagem}`]);
  assert.deepEqual(L.urlsImagem(null, "x"), []);
  assert.equal(L.nomeArquivo({ nome: "Don Karnage - Khan's Courier", set: "14", numero: "70" }), "Don Karnage - Khan's Courier (14-70).png");
  assert.equal(L.nomeArquivo({ nome: 'A/B: "C"', set: "1", numero: "2" }, "jpg"), "AB C (1-2).jpg");
});

test("carregado na página junto com lista.js (mesmo escopo global) não dá conflito de nomes e expõe só window.Lorcana", async () => {
  const vm = await import("node:vm");
  const fs = await import("node:fs");
  const ctx = vm.createContext({ window: {}, TextDecoder, atob, decodeURIComponent });
  for (const f of ["lista.js", "lorcana.js"]) vm.runInContext(fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"), ctx, { filename: f });   // lança se redeclarar (ex.: semAcento)
  assert.equal(typeof ctx.window.Lorcana.detectar, "function");
  assert.equal(vm.runInContext('typeof Lorcana', ctx), "undefined");   // nenhuma global solta além do window.Lorcana
});

test("fonteDe: cópias na ordem, cartas repetidas somam, pendentes no fim, grupos na mesma ordem dos slots", () => {
  const a = L.resumo(carta("1", "Elsa", "Spirit of Winter", "1", "42", "Legendary")), b = L.resumo(carta("2", "Tod", "Clever Fox", "13", "81", "Uncommon", { ink: "Emerald", inks: ["Emerald"] }));
  const f = L.fonteDe([{ qtd: 2, carta: a }, { qtd: 1, carta: b, adivinhada: true }, { qtd: 1, carta: a }, { qtd: 2, carta: null, erro: "x", nome: "Fantasma - X" }, { qtd: 1, carta: b, edicao: "P1" }]);
  assert.deepEqual(f.grupos, [{ id: a.id, nome: "Elsa - Spirit of Winter", qtd: 3 }, { id: b.id, nome: "Tod - Clever Fox", qtd: 2 }]);
  assert.deepEqual(f.frentes.map((c) => [c.nome, c.slot, !!c.pendente]), [["Elsa - Spirit of Winter", 0, false], ["Elsa - Spirit of Winter", 1, false], ["Elsa - Spirit of Winter", 2, false], ["Tod - Clever Fox", 3, false], ["Tod - Clever Fox", 4, false], ["Fantasma - X", 5, true], ["Fantasma - X", 6, true]]);
  assert.equal(f.frentes[0].ext, ".png"); assert.equal(f.frentes[0].raridade, "Legendary"); assert.equal(f.frentes[3].tinta, "Emerald"); assert.equal(f.frentes[3].jogo, "lorcana");
  assert.deepEqual(f.adivinhadas, ["Tod - Clever Fox"]);
  assert.deepEqual(f.foraDoPadrao, ["Tod - Clever Fox [P1]"]);
  assert.equal(f.ruins.length, 1);
});
