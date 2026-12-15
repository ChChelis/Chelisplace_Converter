import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const L = createRequire(import.meta.url)("../liga.js");
const real = JSON.parse(readFileSync(new URL("./liga-651086.json", import.meta.url), "utf8"));

const r = (q, en, v) => ({ q, pt: en, en, ed: "x", ex: "", v, img: "" });
const mini = (extra) => ({ id: "1", titulo: "Teste: <a/b>", data: "01/01/2026", pages: 1, done: 1, err: null, total_cartas: 9, total_valor: 51,
  rows: [r(2, "Island (#1)", 10), r(1, "Karplusan Forest", 20), r(1, "Rancor", 5), r(4, "Opt", 1.5), r(1, "Swamp", null)], ...extra });

test("dinheiro: meio para cima sem float", () => {
  assert.equal(L.brl(L.porcento(25, 10)), "R$ 0,03");
  assert.equal(L.brl(L.porcento(35, 10)), "R$ 0,04");
  assert.equal(L.brl(251214), "R$ 2.512,14");
  assert.equal(L.brl(5), "R$ 0,05");
});
test("dados mínimos (handoff 9.1)", () => {
  const d = L.validar(mini()), c = L.calcular(d);
  assert.deepEqual([L.qtd(c.acima), L.qtd(c.basicas), L.qtd(c.iguais), L.qtd(c.abaixo), c.limpo], [3, 2, 1, 4, 2000]);
  assert.equal(L.comDesconto(c.limpo, 30), 1400);
  const b = Object.fromEntries(L.linhasColecao(d, c).map((l) => [l[0], l.slice(2)]));
  assert.deepEqual(b["4x Opt"], ["Sim", "R$ 0,15"]);
  assert.deepEqual(b["Rancor"], ["Sim", "R$ 0,25"]);
  assert.deepEqual(b["Karplusan Forest"], ["Não", "R$ 14,00"]);
  assert.deepEqual(b["Swamp"], ["-", "-"]);
});
test("total divergente aborta", () => {
  assert.throws(() => L.validar(mini({ total_cartas: 10 })), /total da Liga/);
  assert.throws(() => L.validar(mini({ total_valor: 52 })), /total da Liga/);
  assert.throws(() => L.validar(mini({ done: 0 })), /incompleta/);
  assert.throws(() => L.validar(mini({ rows: [] })), /Nenhuma carta/);
  assert.throws(() => L.validar(mini({ err: "HTTP 500" })), /incompleta/);
});
test("básicas: casa Island e Snow-Covered, não Karplusan Forest", () => {
  for (const n of ["Island", "Island (#1)", "Snow-Covered Forest", "Planície"]) assert.ok(L.BASICA.test(n), n);
  assert.ok(!L.BASICA.test("Karplusan Forest"));
});
test("caso real 651086 (handoff 9.2)", () => {
  const d = L.validar(real), c = L.calcular(d), s = L.resumo(d, c);
  assert.deepEqual(s.faixas.map((f) => [f[1], f[2]]), [[60, 251214], [40, 6490], [0, 0], [100, 257704]]);
  assert.deepEqual(s.descontos.map((x) => x[1]), [226093, 213532, 200971, 175850, 150728]);
  assert.deepEqual(s.limpo.slice(2).map((x) => x[2]), [113046, 175850]);
  assert.equal(c.sem_preco.length + c.iguais.length + c.basicas.length, 0);
  const b = Object.fromEntries(L.linhasColecao(d, c).map((l) => [l[0], l.slice(1)]));
  assert.deepEqual(b["Phyrexian Altar"], ["R$ 298,90", "Não", "R$ 209,23"]);
  assert.deepEqual(b["Hymn to Tourach"], ["R$ 4,75", "Sim", "R$ 0,24"]);
  assert.deepEqual(b["Mana Flare"], ["R$ 2,10", "Sim", "R$ 0,11"]);
  assert.deepEqual(b["Talrand, Sky Summoner"], ["R$ 1,99", "Sim", "R$ 0,20"]);
  assert.deepEqual(b["2x Trinket Mage"], ["R$ 0,25", "Sim", "R$ 0,03"]);
  assert.deepEqual(b["Fireball"], ["R$ 0,00", "Sim", "R$ 0,00"]);
});
test("nome do arquivo", () => {
  const d = L.validar(mini());
  assert.equal(L.nomeArquivo("relatorio", d), "Relatorio Teste   a b 01-01-2026.pdf");
  assert.equal(L.nomeArquivo("breakdown", { ...d, titulo: "" }), "Breakdown 1 01-01-2026.pdf");
});
test("imagem só do host permitido; config inválida volta ao padrão", () => {
  const d = L.validar(mini({ rows: [{ ...r(9, "A", 1), img: "//repositorio.sbrauble.com/x.jpg" }, { ...r(0 + 1, "B", null), img: "https://evil.com/x.jpg" }], total_cartas: 10, total_valor: 9 }));
  assert.deepEqual(d.rows.map((x) => x.img), ["https://repositorio.sbrauble.com/x.jpg", ""]);
  assert.deepEqual(L.configurar({ limite: -1, descontos: [200], logo: "javascript:x" }), L.CONFIG_PADRAO);
});
test("jogo: só LigaMagic ou LigaLorcana; o resto vira LigaMagic", () => {
  assert.equal(L.validar(mini({ jogo: "LigaLorcana" })).jogo, "LigaLorcana");
  assert.equal(L.validar(mini({ jogo: "<b>x</b>" })).jogo, "LigaMagic");
  assert.equal(L.validar(mini()).jogo, "LigaMagic");
});
