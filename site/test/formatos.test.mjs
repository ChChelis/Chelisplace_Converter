import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { FORMATOS_FOLHA, normalizarMargens, slotsPorPagina } = createRequire(import.meta.url)("../formatos.js");

test("slots por página: A3 18, A4 8; formato desconhecido cai no A3", () => {
  assert.equal(slotsPorPagina("A3"), 18);
  assert.equal(slotsPorPagina("A4"), 8);
  assert.equal(slotsPorPagina("x"), 18);
});
test("margens: padrão do A4 é 10 mm nos 4 lados", () => {
  assert.deepEqual(FORMATOS_FOLHA.A4.margemPadrao, [10, 10, 10, 10]);
  assert.deepEqual(normalizarMargens([]), [10, 10, 10, 10]);
  assert.deepEqual(normalizarMargens(["", "", "", ""]), [10, 10, 10, 10]);
});
test("margens: aceita vírgula, limita a 0..30 e ignora lixo", () => {
  assert.deepEqual(normalizarMargens(["5,5", "abc", "-3", "99"]), [5.5, 10, 0, 30]);
  assert.deepEqual(normalizarMargens([0, 0, 0, 0]), [0, 0, 0, 0]);
});
