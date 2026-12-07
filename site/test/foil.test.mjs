import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { foilTudo, cartasParaFoil, foilValido, contarFoil, nomesComFoil, dividirFoil } = createRequire(import.meta.url)("../foil.js");

const c = (id, nome, slot) => ({ id, nome, slot });
const fontes = [{
  frentes: [c("A", "Sol Ring", 0), c("B", "Comandante", 1), c("B", "Comandante", 2), c("C", "Dupla", 3), { nome: "Pendente", pendente: true, slot: 4 }],
  versos: [{ id: "V", nome: "Verso da Dupla", slot: 3 }],
}];
const idDe = (n) => (n.match(/\((\w+)\)/) || [])[1] || "";

test("cartas distintas: só frentes com ID, contando as cópias", () => {
  assert.deepEqual(cartasParaFoil(fontes), [{ id: "A", nome: "Sol Ring", qtd: 1 }, { id: "B", nome: "Comandante", qtd: 2 }, { id: "C", nome: "Dupla", qtd: 1 }]);
});
test("marcação limitada à quantidade do pedido; zero some", () => {
  assert.deepEqual(foilValido(fontes, { A: 5, B: 1, C: 0, X: 3 }), { A: 1, B: 1 });
});
test("contar: as primeiras cópias são foil e o verso de dupla-face acompanha a frente", () => {
  const r = contarFoil(fontes, { B: 1, C: 1 });
  assert.equal(r.frentes, 2); assert.equal(r.versos, 1);
  assert.deepEqual([...r.porFonte[0]].sort(), [1, 3]);   // 1ª cópia do Comandante (slot 1) e a Dupla (slot 3)
});
test("sem marcação nada é foil", () => {
  const r = contarFoil(fontes, {}); assert.deepEqual([r.frentes, r.versos], [0, 0]);
});
test("ficha do cliente leva (foil) nas marcadas", () => {
  const r = contarFoil(fontes, { B: 1 });
  assert.deepEqual(nomesComFoil(fontes[0], r.porFonte[0]), ["Sol Ring", "Comandante (foil)", "Comandante", "Dupla", "Pendente"]);
});
test("dividir arquivos: N cópias foil por ID, par inteiro pelo ID da frente ou do verso", () => {
  const arq = (n) => ({ nome: n });
  const fx = [{ ...fontes[0] }];
  const d = dividirFoil({ raiz: [arq("Sol Ring (A).png"), arq("Comandante (B).png"), arq("Comandante2 (B).png")], pares: [arq("Dupla (C).png"), arq("Verso da Dupla (V).png"), arq("Outro (Z).png")], extras: [arq("Extra (E).png")] }, fx, { B: 1, C: 1 }, idDe);
  assert.deepEqual(d.foil.raiz.map((a) => a.nome), ["Comandante (B).png"]);
  assert.deepEqual(d.normal.raiz.map((a) => a.nome), ["Sol Ring (A).png", "Comandante2 (B).png"]);
  assert.deepEqual(d.foil.pares.map((a) => a.nome), ["Dupla (C).png", "Verso da Dupla (V).png"]);
  assert.deepEqual(d.normal.pares.map((a) => a.nome), ["Outro (Z).png"]);
  assert.deepEqual(d.normal.extras.map((a) => a.nome), ["Extra (E).png"]);
  assert.equal(d.faltam, 0);
  assert.equal(dividirFoil({ raiz: [], pares: [], extras: [] }, fx, {}, idDe), null);
  assert.equal(dividirFoil({ raiz: [arq("Sol Ring (A).png")], pares: [], extras: [] }, fx, { B: 2 }, idDe).faltam, 2);   // marcou 2 do Comandante, a pasta não tem nenhum
});

test("escolher tudo foil: todas as cópias de todas as cartas com ID (pendentes ficam de fora)", () => {
  assert.deepEqual(foilTudo(fontes), { A: 1, B: 2, C: 1 });
  const r = contarFoil(fontes, foilTudo(fontes));
  assert.deepEqual([r.frentes, r.versos], [4, 1]);
});

test("extras vão para o grupo escolhido (foil quando o pedido é quase todo foil)", () => {
  const arq = (n) => ({ nome: n });
  const args = [{ raiz: [arq("Comandante (B).png")], pares: [], extras: [arq("Extra (E).png")] }, [{ ...fontes[0] }], { B: 1 }, idDe];
  const n = dividirFoil(...args), f = dividirFoil(...args, "foil");
  assert.deepEqual([n.normal.extras.length, n.foil.extras.length], [1, 0]);
  assert.deepEqual([f.normal.extras.length, f.foil.extras.length, f.destinoExtras], [0, 1, "foil"]);
});
