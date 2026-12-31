import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), C = req("../conversor.js"), P = req("../precificador.js");
const TXT = readFileSync(new URL("../conversor_codigos.txt", import.meta.url), "utf8"), COD = C.lerCodigos(TXT);
const LIGA = '"Edicao (PTBR)","Edicao (EN)","Edicao (Sigla)","Card (PT)","Card (EN)",Quantidade,"Qualidade (M NM SP MP HP D)","Idioma (BR EN DE ES FR IT JP KO RU TW)",Raridade,"Cor (C D O E Y F R G L M P W)",Extras,"Card #",Comentario,"# Cards na Edicao"\n';
const conv = (t) => C.converter(t, COD), dados = (r) => r.partes.flatMap((p) => P.registros(p.slice(1)).filter((l) => l[0].v === "9").map((l) => l.map((c) => c.v)));

test("tabela de códigos: sem repetição e só com edições conhecidas", () => {
  assert.equal(COD.size, TXT.trim().split("\n").length);
  const ids = new Set(C.EDICOES.map((e) => String(e[0])));
  for (const [k, c] of COD) assert.ok(ids.has(k.split("|")[0]) && /^\d+$/.test(c.id) && c.nome, k);
});
test("CSV da Liga vira o modelo, com foil, português e nome como a loja guarda", () => {
  const r = conv(LIGA + ',"Archazia\'s Island",LOR7,,"Akela - Wolf Pack Elder",2,NM,EN,C,T,,182,,\n,"Wilds Unknown",LOR12,,"Wind&#8208;Up Frog - Sid\'s Toy",1,SP,BR,C,T,Foil,112,,\n,Fabled,LOR9,,"I Find &rsquo;Em, I Flatten &rsquo;Em",3,NM,JP,U,T,"Foil, Promo",199,,\n');
  assert.deepEqual(r.fora, []);
  assert.deepEqual(dados(r), [
    ["9", "12", "LOR7", "1577", "182", "Archazia's Island", "Common", "Sem Cor", "", "Akela - Wolf Pack Elder", "EN", "NM", "", "2", "", "", "", "", "", "", ""],
    ["9", "18", "LOR12", "2808", "112", "Wilds Unknown", "Common", "Sem Cor", "", "Wind&#8208;Up Frog - Sid's Toy", "PT", "SP", "", "1", "", "1", "", "", "", "", ""],
    ["9", "15", "LOR9", "1951", "199", "Fabled", "Uncommon", "Sem Cor", "", "I Find &rsquo;Em, I Flatten &rsquo;Em", "JP", "NM", "", "3", "", "1", "1", "", "", "", ""],
  ]);
  assert.equal(P.abrir("x.csv", r.partes[0]).linhas.length, 3); // o precificador abre
});
test("outro CSV: ponto e vírgula, colunas em inglês, número com total, preço e repetidas somadas", () => {
  const r = conv("Name;Set;Card Number;Quantity;Foil;Preço\r\nAkela - Wolf Pack Elder;7;182/204;1;false;1,49\r\nAkela - Wolf Pack Elder;007;0182;2;;1,49\r\n");
  assert.deepEqual([r.linhas, r.cartas, r.entrada, r.supostos], [1, 3, 3, { idioma: 3, qual: 3 }]);
  assert.equal(dados(r)[0][14], "1,49");
});
test("o que não reconhece fica de fora com o motivo", () => {
  const l = (o) => { const x = { ed: "LOR7", nome: "Akela - Wolf Pack Elder", q: 1, qual: "NM", id: "EN", ex: "", n: 182, ...o }; return `,,${x.ed},,"${x.nome}",${x.q},${x.qual},${x.id},C,T,${x.ex},${x.n},,\n`; };
  const r = conv(LIGA + l({ ed: "MH3" }) + l({ n: 9999 }) + l({ nome: "Elsa" }) + l({ q: 0 }) + l({ id: "XX" }) + l({ qual: "ZZ" }) + l({ ex: "Etched" }) + "a,b\n");
  assert.equal(r.linhas, 0);
  assert.deepEqual(r.fora.map((x) => x.linha), [2, 3, 4, 5, 6, 7, 8, 9]);
  ["Edição", "número nesta", "outra carta: Akela", "Quantidade", "Idioma", "Qualidade", "Extra", "colunas"].forEach((m, i) => assert.ok(r.fora[i].motivo.includes(m.replace("número nesta", "Não há carta")), r.fora[i].motivo));
});
test("arquivo sem as colunas, ou já convertido, avisa", () => {
  assert.throws(() => conv("a,b\n1,2\n"), /edição, número da carta, nome, quantidade/);
  assert.throws(() => conv(conv(LIGA + ",,LOR7,,Akela - Wolf Pack Elder,1,NM,EN,C,T,,182,,\n").partes[0]), /já está no formato/);
});
test("divide em partes de até 1000 linhas do arquivo", () => {
  const ed = Object.fromEntries(C.EDICOES.map((e) => [e[0], e[1]]));
  const r = conv("set,number,name,qty\n" + [...COD].map(([k, c]) => `${ed[k.split("|")[0]]},${c.num},"${c.nome}",1`).join("\n"));
  assert.deepEqual([r.cartas, r.fora.length, r.partes.length], [COD.size, 0, Math.ceil(COD.size / 980)]);
  for (const p of r.partes) assert.ok(p.split("\n").length <= 1001 && Buffer.byteLength(p) < 500e3);
});
test("acento de arquivo salvo pelo Excel", () => assert.equal(C.decodificarArquivo(Buffer.from("H\xe9ctor", "latin1")), "Héctor"));
