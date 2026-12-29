import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), E = req("../etiquetas.js"), { jsPDF } = req("../jspdf.umd.min.js");
const ped = (n) => Array.from({ length: n }, (_, i) => ({ num: String(i + 1), texto: `Cliente ${i + 1}\nRua Exemplo, 10\n00000-000  Cidade - UF` }));
const desenho = (n) => E.folhas(ped(n)).map((f) => f.map((e) => (e.num ? e.t : "x")).join(""));

test("folhas: 1 e 2 juntos, 3 ou mais com destinatários antes, sobra vira remetente extra", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8].map((n) => desenho(n).join(" ")), ["drxx", "drdr", "dddr rrxx", "dddd rrrr", "dddd drrr rrxx", "dddd ddrr rrrr", "dddd dddd rrrr rrrr"]);
  assert.deepEqual(E.folhas([]), []);
  for (let n = 1; n < 12; n++) { const t = E.folhas(ped(n)).flat(); for (const p of ped(n)) assert.equal(t.filter((e) => e.num === p.num).length, 2); }
});
test("abrir: arruma nome em maiúsculas e separa o complemento", () => {
  assert.equal(E.abrir({ num: "12", nome: "FULANO DE TAL DA SILVA", end: ["Rua Exemplo, 10 - Bloco A Apto 2", "Centro", "Cidade - UF"], cep: "00000-000" }).texto,
    "Fulano de Tal da Silva\nRua Exemplo, 10\nBloco A Apto 2\nCentro\n00000-000  Cidade - UF");
  assert.equal(E.abrir({ num: "12", nome: "Ana McTeste", end: ["Rua Um-Dois, 10", "Centro", "Cidade - UF"], cep: "00000-000" }).texto, "Ana McTeste\nRua Um-Dois, 10\nCentro\n00000-000  Cidade - UF");
  for (const ruim of [null, {}, { num: "1<b>", nome: "A", end: ["a", "b"], cep: "1" }, { num: "1", nome: "A", end: [], cep: "1" }]) assert.throws(() => E.abrir(ruim), /incompleto/);
});
test("abrirRemetente: exige nome e endereço, limpa linhas vazias", () => {
  assert.deepEqual(E.abrirRemetente({ nome: "  Loja  Um ", texto: "Loja\n\n Rua A, 1 \n0  C - UF" }), { nome: "Loja Um", texto: "Loja\nRua A, 1\n0  C - UF" });
  for (const ruim of [null, {}, { nome: "A", texto: " \n" }, { nome: "", texto: "x" }]) assert.throws(() => E.abrirRemetente(ruim), /nome e do endereço/);
});
test("gerar: PDF com o número certo de folhas", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8].map((n) => E.gerar(jsPDF, ped(n), "Loja\nRua B, 1\nCidade - UF").getNumberOfPages()), [1, 1, 2, 2, 3, 4]);
});
