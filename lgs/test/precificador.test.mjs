import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), P = req("../precificador.js"), { lerCartaTexto } = req("../precificador_coleta.js");

// Texto como a Liga mostra (visto em 24/12/2026), com números de exemplo.
const ANTES = `Carta Teste
Detalhes da Carta
Ver Mais
Raridade
Uncommon (LOR11)
Preço Médio de Venda no Marketplace
Ver Mais
N
Normal
R$ 1,75
R$ 4,00
R$ 1.010,80
F
Foil
R$ 10,00
R$ 21,21
R$ 31,50
Vendas nos Últimos 3 meses
Ver Mais
Mais de 250 unidades
R$ 0,90
R$ 4,83
R$ 16,51
Comprar no Marketplace
Lista de Compra (Buylist)
Filtros
Lojas
56
Quantidade
4 ou mais unidades
19
3 ou mais unidades
21
Extras
Normal / Sem Extras
38
Foil
18
Qualidades
?
Praticamente Nova (NM)
53
Estado (UF)
Mato Grosso
2
Minas Gerais
1
São Paulo
40
Média de Avaliações
?
5
56
Lojas Vendendo
R$

NM`;
const TAB = "Últimas Vendas\nExtras:\nTodos\nFoil\nPeríodo:\n12 meses\nDATA\tI\tCOND.\tQ\tPREÇO\n24/12/2026\tEN\tNM\t4\tR$ 4,50\n23/12/2026\tEN\tNM\t1\tR$ 2,90\n22/12/2026\tEN\tNM - Foil\t4\tR$ 13,00\n21/12/2026\tJP\tSP\t1\tR$ 3,90\nVer Mais\nComprar no Marketplace";
const DEPOIS = ANTES.replace(/Vendas nos Últimos[\s\S]*?Comprar no Marketplace/, TAB);

test("lê o texto da carta: preços, vendas com foil, estados e extras", () => {
  const x = lerCartaTexto(ANTES, DEPOIS);
  assert.deepEqual(x.p, { Normal: [175, 400, 101080], Foil: [1000, 2121, 3150] });
  assert.deepEqual(x.r, [250, 90, 483, 1651]);
  assert.deepEqual(x.v, [["24/12/2026", "EN", "NM", 0, 4, 450], ["23/12/2026", "EN", "NM", 0, 1, 290], ["22/12/2026", "EN", "NM", 1, 4, 1300], ["21/12/2026", "JP", "SP", 0, 1, 390]]);
  assert.deepEqual(x.uf, { "Mato Grosso": 2, "Minas Gerais": 1, "São Paulo": 40 });
  assert.deepEqual(x.ex, { "Normal / Sem Extras": 38, Foil: 18 });
  assert.equal(x.q4, 19);
  assert.ok(x.temPreco && x.temTabela);
  assert.ok(!lerCartaTexto("Itens encontrados").temPreco);
});

const CAB = '\uFEFF,,,,,,,,,,,,,,,,,,,,\n,,,,"- Aviso com ""aspas""\ne quebra, de linha",,,,,,,,,,,,,,,,\nTipo,"Edição ID","Edição Sigla","Carta ID",Número,Edição,Raridade,Cor,"Nome da Carta PT","Nome da Carta EN","Idioma\n(EN)",Qualidade,"Quantidade Existente","Quantidade Para Somar/Subtrair",Preço,"Foil\n(0 ou 1)",Promo,Alterada,Assinada,Misprint,Oversize\n';
const L1 = "9,17,LOR11,1,25,Winterspell,Uncommon,Sem Cor,,Angel - Siren Singer,EN,NM,,9,,,,,,,\n", L2 = '9,17,LOR11,2,26,Winterspell,Rare,Sem Cor,,"Belle, a Leitora",JP,NM,,1,,1,,,,,\n';
test("grava só o preço e devolve o resto igual, byte a byte", () => {
  const a = P.abrir("x.csv", CAB + L1 + L2);
  assert.equal(a.linhas.length, 2);
  assert.equal(a.linhas[1].nome, "Belle, a Leitora");
  assert.ok(a.linhas[1].foil && !a.linhas[0].foil);
  assert.equal(P.gravar(a, {}), CAB + L1 + L2);
  assert.equal(P.gravar(a, { [a.linhas[0].chave]: 349 }), CAB + L1.replace(",9,,", ',9,"3,49",') + L2);
  assert.equal(P.gravar(a, { [a.linhas[1].chave]: 123450 }, "."), CAB + L1 + L2.replace(",1,,1,", ",1,1234.50,1,"));
  const b = P.abrir("y.csv", P.gravar(a, { [a.linhas[0].chave]: 349 }));
  assert.equal(b.linhas[0].preco, 349);
  assert.equal(b.linhas[0].chave, a.linhas[0].chave);
  assert.equal(P.gravar(P.abrir("z", (CAB + L1).replace(/\n/g, "\r\n")), {}), (CAB + L1).replace(/\n/g, "\r\n"));
  assert.throws(() => P.abrir("z.csv", "a,b\n1,2\n"), /modelo de importação/);
});

const linha = { ed: "LOR11", num: "25", idioma: "EN", foil: false, qtd: 9 };
const leitura = { p: { Normal: [175, 400, 1080] }, ex: { "Normal / Sem Extras": 38 }, uf: { "Minas Gerais": 1 }, r: null, q4: 0,
  v: [["24/12/2026", "EN", "NM", 0, 4, 450], ["24/12/2026", "EN", "NM", 0, 1, 450], ["23/12/2026", "EN", "NM", 0, 1, 290], ["22/12/2026", "EN", "NM", 0, 4, 390], ["22/12/2026", "EN", "NM", 0, 1, 90], ["21/12/2026", "EN", "NM", 0, 4, 390], ["20/12/2026", "EN", "NM", 0, 4, 290]] };
test("sugestão: conta conferida à mão e fatores que desligam", () => {
  const o = { leitura, decks: [5, 4, 20.5], usd: 0.48 };
  // âncoras 390 e 175; média 282,5; BH 50×10/12,825 = 38,99% ÷2 (Minas) ÷2 (9 no estoque) = 9,75%; meta +10, estoque −5, tendência +5 = +19,75% -> 338,3 -> 349
  const s = P.sugerir(linha, o);
  assert.equal(s.bruto, 338); assert.equal(s.preco, 349); assert.ok(s.olhar); assert.equal(s.confianca, "média");
  assert.equal(P.sugerir(linha, { ...o, off: { conc: 1, bh: 1, meta: 1, estoque: 1 } }).preco, 399);
  assert.equal(P.sugerir(linha, { ...o, off: { vendas: 1, conc: 1 } }).preco, null);
  const d = P.sugerir(linha, { ...o, leitura: { ...leitura, p: { Normal: [350, 400, 500] } } });
  assert.ok(!d.olhar); assert.equal(d.confianca, "alta");
  assert.equal(P.sugerir({ ...linha, foil: true }, { menor: 0 }).preco, null);
  assert.equal(P.sugerir(linha, { menor: 250 }).confianca, "baixa");
});
test("carta só em foil e venda antiga (lidos na Liga em 24/12/2026)", () => {
  const x = { t: Date.UTC(2026, 11, 24), p: { Normal: [54900, 54900, 54900] }, r: null, q4: 0, uf: { "Paraná": 1 }, ex: { Foil: 1 }, v: [["01/07/2026", "EN", "NM", 1, 1, 50000], ["13/06/2026", "EN", "NM", 1, 1, 29000]] };
  const s = P.sugerir({ ...linha, foil: true, qtd: 1 }, { leitura: x });
  assert.deepEqual(s.avisos, []); assert.equal(s.confianca, "baixa");
  assert.equal(s.fatores.find((f) => f.id === "vendas").tem, false);
  assert.equal(s.bruto, 54900);  // 80% de 549 fica abaixo do único anúncio: vale o piso
});
test("comprar em BH pesa na carta barata e some na cara; estoque e raridade só reduzem", () => {
  const b = (menor, l = {}, o = {}) => P.sugerir({ ...linha, qtd: 1, raridade: "Rare", ...l }, { menor, ...o }).bruto;
  assert.deepEqual([200, 1000, 5000, 15000].map((m) => b(m)), [283, 1250, 5417, 15469]);
  assert.equal(b(200, {}, { off: { bh: 1 } }), 200);
  assert.equal(b(1000, { raridade: "Common" }), 1188);
  assert.equal(b(1000, { qtd: 8 }, { off: { estoque: 1 } }), 1125);
  assert.equal(b(1000, {}, { cfg: { bh: 0 } }), 1000);
});
test("foil sem venda recente: 80% do médio, sem porcentagens; o resto da conta não muda", () => {
  const x = { p: { Normal: [100, 200, 300], Foil: [1000, 2500, 4000] }, ex: { "Normal / Sem Extras": 9, Foil: 3 }, uf: {}, r: null, q4: 0, v: [] };
  const l = { ...linha, foil: true, raridade: "Rare" }, o = { leitura: x, decks: [5, 4, 20.5] }, s = P.sugerir(l, o);
  assert.equal(s.bruto, 2000); assert.equal(s.preco, 1999);
  assert.ok(s.fatores.filter((f) => ["bh", "meta", "estoque", "oferta"].includes(f.id)).every((f) => f.valor === "não entra"));
  assert.equal(P.sugerir(l, { ...o, cfg: { foilMedio: 90 } }).bruto, 2250);
  assert.equal(P.sugerir(l, { ...o, off: { conc: 1 } }).preco, null);
  // venda recente ou carta não foil seguem a conta de antes
  assert.notEqual(P.sugerir(l, { ...o, leitura: { ...x, v: [["24/12/2026", "EN", "NM", 1, 1, 1500]] } }).bruto, 2000);
  assert.ok(P.sugerir({ ...l, foil: false }, o).bruto > 100);
});
test("dinheiro e entrada não confiável", () => {
  assert.deepEqual(["1,99", "R$ 1.234,50", "3.5", ",99", "R$ ,5", ".99", "0", ",00", ",", "abc", "-1", ""].map(P.centavos), [199, 123450, 350, 99, 50, 99, null, null, null, null, null, null]);
  assert.deepEqual([30, 120, 225, 358, 1000].map((c) => P.arredondar(c)), [49, 99, 249, 349, 999]);
  assert.throws(() => P.validarLeituras({}), /incompletos/);
  const v = P.validarLeituras({ lidas: { "LOR1|1": { t: 1798151487878, p: { "Normal": [1, 2, 3], x: ["<b>", 1, 1] }, v: [["<img>", "EN", "NM", 0, 1, 1]], uf: { SP: "9" }, ex: {} }, "<x>|1": { t: 1 } } });
  assert.deepEqual(Object.keys(v.lidas), ["LOR1|1"]); assert.deepEqual(v.lidas["LOR1|1"].p, { Normal: [1, 2, 3] }); assert.deepEqual(v.lidas["LOR1|1"].v, []); assert.deepEqual(v.lidas["LOR1|1"].uf, {});
});

test("zip: abre csv e json, ignora o resto e avisa quando está ruim", async () => {
  const { deflateRawSync } = await import("node:zlib");
  const zip = (itens, flags = 0) => {
    const loc = [], cen = []; let pos = 0;
    for (const [nome, txt, metodo] of itens) {
      const n = Buffer.from(nome), c = metodo ? deflateRawSync(txt) : Buffer.from(txt), l = Buffer.alloc(30), h = Buffer.alloc(46);
      l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(n.length, 26);
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(flags, 8); h.writeUInt16LE(metodo, 10); h.writeUInt32LE(c.length, 20); h.writeUInt16LE(n.length, 28); h.writeUInt32LE(pos, 42);
      loc.push(l, n, c); cen.push(h, n); pos += 30 + n.length + c.length;
    }
    const f = Buffer.alloc(22); f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(itens.length, 10); f.writeUInt32LE(pos, 16);
    return new File([...loc, ...cen, f], "x.zip");
  };
  const r = await P.abrirZip(zip([["pasta/a.csv", "ação".repeat(500), 8], ["b.json", "{}", 0], ["__MACOSX/._a.csv", "lixo", 0], ["foto.png", "x", 0]]));
  assert.deepEqual(r.map((f) => f.name), ["a.csv", "b.json"]); assert.equal(await r[0].text(), "ação".repeat(500));
  await assert.rejects(P.abrirZip(new File(["nada"], "x.zip")), /não é um zip válido/);
  await assert.rejects(P.abrirZip(zip([["a.csv", "x", 0]], 1)), /senha/);
  await assert.rejects(P.abrirZip(zip([["foto.png", "x", 0]])), /não achei/);
  await assert.rejects(P.abrirZip(zip([["a.csv", "x", 0], ["p/a.csv", "y", 0]])), /dois arquivos/);
  await assert.rejects(P.abrirZip(zip([["a.csv", "z".repeat(999), 8]]), 100), /grande demais/);
});

test("lote só leva sugestão barata sem aviso, e o cronômetro soma só o tempo mexendo", () => {
  const s = { preco: 499, olhar: false, avisos: [] };
  assert.deepEqual([s, { ...s, preco: 549 }, { ...s, preco: null }, { ...s, olhar: true }, { ...s, avisos: ["x"] }].map(P.cabeLote), [true, false, false, false, false]);
  const T = P.abrirTempo({ u: "x", l: -5, h: { a: [1, 0], b: [2, 1], c: "lixo" } });
  assert.deepEqual(T, { u: 0, l: 0, h: { a: [1, 0], b: [2, 1] } }); assert.deepEqual(P.abrirTempo(null), { u: 0, l: 0, h: {} });
  P.somarTempo(T, "u", 60000); P.somarTempo(T, "u", P.PAUSA + 1); P.somarTempo(T, "u", -9); P.somarTempo(T, "l", 4000);
  assert.equal(T.u, 60000); assert.equal(T.l, 4000);
  assert.equal(P.resumoTempo(T, { a: 99, b: 99, z: 99 }), "Tempo mexendo: 1 min para 2 linhas, 32 s por linha. Uma a uma: 1, 60 s por linha. Em lote: 1, 4 s por linha. Pausa acima de 2 minutos não conta. 1 preço salvo antes do cronômetro, sem medição.");
});
test("com menos de 3 vendas recentes, segundo preço de 60% do médio, sem mudar a sugestão", () => {
  const l = { ...linha, foil: true }, v = (n) => Array.from({ length: n }, () => ["24/12/2026", "EN", "NM", 1, 1, 1500]);
  const x = (n) => P.sugerir(l, { leitura: { p: { Foil: [1000, 2500, 4000] }, ex: { Foil: 3 }, uf: {}, r: null, q4: 0, v: v(n) } });
  assert.deepEqual([0, 2, 3].map((n) => x(n).alt), [1499, 1499, null]);
  assert.equal(x(0).preco, 1999); assert.equal(P.sugerir(l, { menor: 250 }).alt, null);
});
test("foil com venda e médio de pelo menos o dobro da conta: nunca abaixo de 40% do médio", () => {
  const f = (foil, medio, cfg) => P.sugerir({ ...linha, foil }, { cfg, off: { bh: 1, meta: 1, estoque: 1, oferta: 1, tendencia: 1 }, leitura: { p: { [foil ? "Foil" : "Normal"]: [1000, medio, 9000] }, ex: {}, uf: {}, r: null, q4: 0, v: [["24/12/2026", "EN", "NM", foil ? 1 : 0, 1, 1000]] } });
  assert.deepEqual([1900, 2400, 5000].map((m) => f(true, m).bruto), [1000, 1000, 2000]); // 40% de 24,00 fica abaixo da conta: não baixa
  assert.equal(f(false, 5000).bruto, 1000); assert.equal(f(true, 5000, { foilPiso: 0 }).bruto, 1000);
});
