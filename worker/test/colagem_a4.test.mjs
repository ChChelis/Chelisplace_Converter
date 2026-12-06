import test from "node:test";
import assert from "node:assert/strict";
import { lerCard, montarCard, valorColagem } from "../src/avisos.js";
import { minutosColagem, minutosColagemAdesivos, prazoFinal } from "../src/prazos.js";

const card = (desc, nome = "Ana · 100 slots") => lerCard({ id: "1", name: nome, desc });

test("A3 sem o campo novo: tempo e valor de colagem como sempre (meia hora e 18 adesivos por página)", () => {
  const i = card("Slots: 100\nPáginas: 6");
  assert.equal(i.slotsPrazo, 108);
  assert.equal(i.colagemMin, null);
  assert.equal(minutosColagem(i.slotsPrazo), 180);
  assert.equal(valorColagem(i), Math.round(108 * 0.13));
});

test("pedido misto: 2 folhas A3 + 1 A4 = 44 adesivos, tempo proporcional (meia hora a cada 18)", () => {
  const i = card("Slots: 41\nPáginas: 3\nAdesivos a colar: 44");
  assert.equal(i.adesivos, 44);
  assert.equal(i.slotsPrazo, 44);
  assert.equal(i.colagemMin, Math.round(44 * 30 / 18));   // 73 min
  assert.equal(valorColagem(i), Math.round(44 * 0.13));
});

test("1 folha A4 = 8 adesivos = 13 min e R$ 1; 9 folhas A4 = 72 adesivos = 2h, igual a 4 folhas A3", () => {
  assert.equal(minutosColagemAdesivos(8), 13);
  assert.equal(minutosColagemAdesivos(72), 120);
  assert.equal(minutosColagemAdesivos(72), minutosColagem(4 * 18));
  const i = card("Slots: 8\nPáginas: 1\nAdesivos a colar: 8", "Bia · 8 slots");
  assert.equal(valorColagem(i), 1);
});

test("prazoFinal da Colagem usa os minutos do card quando existem", () => {
  const entrada = Date.parse("2026-12-07T13:00:00-03:00");   // segunda 13h
  const a = prazoFinal("Colagem", entrada, 18, null), b = prazoFinal("Colagem", entrada, 8, 13);
  assert.ok(b < a, "13 min termina antes de 30 min");
  assert.equal(prazoFinal("Colagem", entrada, 8), prazoFinal("Colagem", entrada, 18));   // sem minColagem, regra antiga (página inteira)
});

test("montarCard grava 'Adesivos a colar' só quando vem; lerCard lê de volta", () => {
  const { desc } = montarCard({ cliente: "Ana", slots: 41, paginas: 3, adesivos: 44, valor: 100 });
  assert.match(desc, /^Adesivos a colar: 44$/m);
  assert.equal(lerCard({ id: "1", name: "x", desc }).adesivos, 44);
  assert.doesNotMatch(montarCard({ cliente: "Ana", slots: 18, paginas: 1, valor: 10 }).desc, /Adesivos a colar/);
});

test("card leva uma linha 'Material:' para cada parte do pedido", () => {
  const { desc } = montarCard({ cliente: "Ana", slots: 41, paginas: 3, adesivos: 44, valor: 100,
    materiais: [{ nome: "Vinil Adesivo Leitoso (não foil, A3)", folhas: 2, unidade: "página" }, { nome: "Vinil Adesivo Holográfico (foil, A4)", folhas: 1, unidade: "folha" }] });
  assert.match(desc, /^Material: Vinil Adesivo Leitoso \(não foil, A3\): 2 páginas$/m);
  assert.match(desc, /^Material: Vinil Adesivo Holográfico \(foil, A4\): 1 folha$/m);
  assert.doesNotMatch(montarCard({ cliente: "Ana", slots: 18, paginas: 1, valor: 10 }).desc, /Material:/);   // sem o campo (página antiga): nada muda
  assert.doesNotMatch(montarCard({ cliente: "Ana", slots: 18, paginas: 1, valor: 10, materiais: [{ nome: "x", folhas: 0 }] }).desc, /Material:/);
});
