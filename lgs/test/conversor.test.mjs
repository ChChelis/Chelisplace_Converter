import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), C = req("../conversor.js"), P = req("../precificador.js");
const TXT = readFileSync(new URL("../conversor_codigos.txt", import.meta.url), "utf8"), COD = C.lerCodigos(TXT);
const MAGIC = C.lerCodigosMagic("e|WAR|479759\ne|2X2|479945\ne|BEFRA|481052\ne|MH3|480445\nc|53527|Finale of Devastation\nc|2355|Devoted Druid\nc|83329|Vraska, Soul of Stone\nc|26169|Ætherize\n");
const LIGA = '"Edicao (PTBR)","Edicao (EN)","Edicao (Sigla)","Card (PT)","Card (EN)",Quantidade,"Qualidade (M NM SP MP HP D)","Idioma (BR EN DE ES FR IT JP KO RU TW)",Raridade,"Cor (C D O E Y F R G L M P W)",Extras,"Card #",Comentario,"# Cards na Edicao"\n';
const conv = (t) => C.converter(t, { lorcana: COD, magic: MAGIC }), dadosMagic = (r) => P.registros(r.partes[0].slice(1)).filter((l) => l[0].v === "1").map((l) => [l[2].v, l[3].v]), dados = (r) => r.partes.flatMap((p) => P.registros(p.slice(1)).filter((l) => l[0].v === "9").map((l) => l.map((c) => c.v)));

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
  const r = conv(LIGA + l({ ed: "ZZZ" }) + l({ n: 9999 }) + l({ nome: "Elsa" }) + l({ q: 0 }) + l({ id: "XX" }) + l({ qual: "ZZ" }) + l({ ex: "Etched" }) + "a,b\n");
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
test("Magic: coleção da Liga vira o modelo de Magic", () => {
  const cab = '"Edicao (PTBR)","Edicao (EN)","Edicao (Sigla)","Card (PT)","Card (EN)",Quantidade,"Qualidade (M NM SP MP HP D)","Idioma (BR EN DE ES FR IT JP KO RU TW)","Raridade (M R U C)","Cor (W U B R G M A L)",Extras,"Card #",Comentario\n';
  const r = conv(cab + '"A Guerra da Centelha","War of the Spark",war,"Final de Devastacao","Finale of Devastation",1,NM,PT,M,G,,160,\n,"Double Masters 2022",2x2,"Druida Devotado","Devoted Druid",1,SP,EN,U,G,"Foil, Pre Release",143,\n,"RF",befra,,"Vraska, Soul of Stone",2,NM,EN,R,M,,318,\n,"MH3",mh3,,"Aetherize",1,NM,EN,U,U,,"1a",\n,"MH3",mh3,,"Nao Existe",1,NM,EN,U,U,,1,\n,"X",naotem,,"Devoted Druid",1,NM,EN,U,U,,1,\n');
  assert.equal(r.jogo, "magic");
  assert.deepEqual(r.fora.map((x) => [x.linha, x.motivo.split(" ")[0]]), [[6, "Carta"], [7, "Edição"]]);
  const v = r.partes[0].trim().split("\n").slice(-4);
  assert.equal(v[0], '1,479759,war,53527,="160",A Guerra da Centelha,Mítica,Verde,Final de Devastacao,Finale of Devastation,PT,NM,,1,,,,,,,,,,,,,,');
  assert.equal(v[1], '1,479945,2x2,2355,="143",Double Masters 2022,Incomum,Verde,Druida Devotado,Devoted Druid,EN,SP,,1,,1,,,,,,,,1,,,,');
  assert.equal(v[2], '1,481052,befra,83329,="318",RF,Rara,Multi Colorida,,"Vraska, Soul of Stone",EN,NM,,2,,,,,,,,,,,,,,');
  assert.ok(v[3].includes(',26169,="1a",') && v[3].includes(",Ætherize,"));
  assert.equal(P.registros(r.partes[0].slice(1)).find((l) => l[0].v === "Tipo").length, v[0].split(",").length);
});
test("tabela de Magic: nomes parecidos não se misturam e a exceção por edição vale", () => {
  const t = readFileSync(new URL("../conversor_magic.txt", import.meta.url), "utf8"), m = C.lerCodigosMagic(t);
  assert.equal(m.eds.size + m.cartas.size, t.trim().split("\n").length);
  const r = C.converter("set,number,name,qty\ndgm,152,Maze's End,1\npio,399,Maze's End,1\nWAR,160,FINALE OF DEVASTATION,1\nncc,1,\"Henzie \"\"Toolbox\"\" Torre\",1", { lorcana: COD, magic: m });
  assert.deepEqual(dadosMagic(r), [["dgm", "26900"], ["pio", "76581"], ["war", "53527"], ["ncc", m.cartas.get("henzie 'toolbox' torre").id]]);
});
test("acento de arquivo salvo pelo Excel", () => assert.equal(C.decodificarArquivo(Buffer.from("H\xe9ctor", "latin1")), "Héctor"));
