"use strict";
// Regras do precificador: lê e grava o CSV da Loja Virtual da Liga e sugere o preço. Dinheiro em centavos inteiros. Navegador e Node.
(function (raiz) {
const CAMPO_PRECO = 14, COLUNAS = 21;
const PADRAO = { bh: 50, bhMeio: 10, foilMedio: 80, foilPiso: 40, meta: 10, metaMin: 5, estoque: 5, estoqueMin: 8, escassez: 10, escassezMax: 5, tendencia: 5, minimo: 0.49, dolar: 5.5, avisoDolar: 40, decimal: "," };

const brl = (c) => "R$ " + (c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
function centavos(t) {
  let s = String(t ?? "").replace(/[R$\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return /^\d*(\.\d{1,2})?$/.test(s) && +s > 0 ? Math.round(+s * 100) : null;
}
const norm = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const base = (s) => String(s).replace(/ \((Epic|Enchanted|Iconic|Alternate Art|Errata Version|Store Championship[^)]*|[^)]*Promo[^)]*)\)$/, "");

// CSV com a posição de cada campo no texto, para trocar só o preço e devolver o resto byte a byte.
function registros(t, sep = ",") {
  const out = []; let i = 0;
  while (i < t.length) {
    const r = [];
    for (;;) {
      const ini = i; let v = "";
      if (t[i] === '"') { i++; for (;;) { if (i >= t.length) throw new Error("O arquivo está cortado: há aspas sem fechar."); if (t[i] === '"') { if (t[i + 1] === '"') { v += '"'; i += 2; continue; } i++; break; } v += t[i++]; } }
      while (i < t.length && t[i] !== sep && t[i] !== "\n") v += t[i++];
      r.push({ v: v.replace(/\r$/, ""), ini, fim: t[i - 1] === "\r" && t[i] !== sep ? i - 1 : i });
      if (t[i] === sep) { i++; continue; }
      i++; break;
    }
    out.push(r);
  }
  return out;
}
function abrir(nome, texto) {
  const t = texto.replace(/^\uFEFF/, ""), rs = registros(t), cab = rs.findIndex((r) => r[0].v === "Tipo");
  if (cab < 0 || rs[cab].length !== COLUNAS || rs[cab][CAMPO_PRECO].v !== "Preço") throw new Error(`${nome}: não é o modelo de importação da Loja Virtual (não achei as colunas Tipo e Preço).`);
  const linhas = rs.slice(cab + 1).filter((r) => r.length === COLUNAS && r[2].v && r[4].v).map((r) => {
    const g = (n) => r[n].v.trim(), l = { ed: g(2), num: g(4), nome: g(9), raridade: g(6), idioma: g(10), qual: g(11), qtd: +g(13) || 0, foil: g(15) === "1", preco: centavos(g(14)), pos: [r[CAMPO_PRECO].ini, r[CAMPO_PRECO].fim] };
    l.carta = l.ed + "|" + l.num; l.chave = [l.ed, l.num, l.idioma, l.qual, ...r.slice(15).map((x) => x.v.trim() || "0")].join("|");
    return l;
  });
  if (!linhas.length) throw new Error(`${nome}: o arquivo não tem nenhuma carta.`);
  return { nome, texto: t, linhas };
}
function gravar(arq, precos, decimal = ",") {
  let s = "", p = 0;
  for (const l of arq.linhas) {
    const c = precos[l.chave]; if (!c) continue;
    const v = (c / 100).toFixed(2).replace(".", decimal);
    s += arq.texto.slice(p, l.pos[0]) + (decimal === "," ? `"${v}"` : v); p = l.pos[1];
  }
  return "\uFEFF" + s + arq.texto.slice(p);
}

// valor do meio, com cada unidade vendida contando uma vez
function meio(vs) { const u = vs.flatMap((v) => Array(Math.min(v[4], 100)).fill(v[5])).sort((a, b) => a - b); return u.length ? u[Math.floor((u.length - 1) / 2)] : null; }
const arredondar = (c, min = 49) => Math.max(min, Math.round((c + 1) / 50) * 50 - 1);

// Lote: sugestão barata, de carta lida e sem aviso nenhum, que dá para aceitar de uma vez.
const TETO_LOTE = 500, cabeLote = (s) => s.preco > 0 && s.preco <= TETO_LOTE && !s.olhar && !s.avisos.length;

// Cronômetro: u e l são ms mexendo uma a uma e em lote; h guarda, por linha, quando o preço foi salvo e se foi em lote.
const PAUSA = 120000;
const abrirTempo = (x) => ({ u: +x?.u >= 0 ? +x.u : 0, l: +x?.l >= 0 ? +x.l : 0, h: Object.fromEntries(Object.entries(x?.h || {}).filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite))) });
const somarTempo = (T, tipo, ms) => { if (ms > 0 && ms <= PAUSA) T[tipo] += ms; };
function resumoTempo(T, precos) {
  const ks = Object.keys(precos), com = ks.filter((k) => T.h[k]), lote = com.filter((k) => T.h[k][1]).length, uma = com.length - lote, antes = ks.length - com.length;
  const dur = (ms) => { const m = Math.floor(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : `${Math.round(ms / 1000)} s`; }, med = (ms, n) => (Math.round(ms / n / 100) / 10).toLocaleString("pt-BR") + " s por linha";
  return [`Tempo mexendo: ${dur(T.u + T.l)} para ${com.length} ${com.length === 1 ? "linha" : "linhas"}${com.length ? `, ${med(T.u + T.l, com.length)}` : ""}.`, uma && lote ? `Uma a uma: ${uma}, ${med(T.u, uma)}. Em lote: ${lote}, ${med(T.l, lote)}.` : "", "Pausa acima de 2 minutos não conta.", antes ? `${antes} ${antes === 1 ? "preço salvo" : "preços salvos"} antes do cronômetro, sem medição.` : ""].filter(Boolean).join(" ");
}

// Uma linha do estoque + o que se sabe da carta -> sugestão explicada. `off` são os fatores desligados.
function sugerir(l, { leitura = null, menor = null, decks = null, usd = null, cfg = {}, off = {} } = {}) {
  const c = { ...PADRAO, ...cfg }, f = [], avisos = [];
  const usar = (id, titulo, detalhe, valor, tem = true) => { f.push({ id, titulo, detalhe, valor, tem }); return tem && !off[id]; };
  const pct = (n) => !n ? "0%" : (n > 0 ? "+" : "−") + Math.abs(n) + "%";
  const P = leitura?.p || {}, cat = (l.foil ? (l.ed === "DLPC1" ? ["Promo", "Foil"] : ["Foil", "Promo"]) : ["Normal"]).find((x) => P[x]);
  let faixa = cat ? P[cat] : null;
  if (!faixa && Object.keys(P).length === 1) { faixa = Object.values(P)[0]; if (!l.foil || leitura.ex["Normal / Sem Extras"]) avisos.push(`A Liga só mostra preço de ${Object.keys(P)[0]} para esta carta. Confira se é a mesma versão.`); }
  // carta que só existe em foil: a Liga chama o preço de "Normal", mas os anúncios são todos foil
  const dia = (d) => Date.UTC(+d.slice(6), +d.slice(3, 5) - 1, +d.slice(0, 2)), corte = leitura?.t ? leitura.t - 91 * 864e5 : 0;
  const mesmas = (leitura?.v || []).filter((v) => !!v[3] === l.foil && dia(v[0]) >= corte), idi = mesmas.filter((v) => v[1] === l.idioma), vs = idi.length >= 3 ? idi : mesmas;
  const un = vs.reduce((s, v) => s + v[4], 0), mv = meio(vs), min = faixa ? faixa[0] : menor || null;
  const vezes = (n) => (n === 1 ? "1 unidade" : n + " unidades");
  const ancoras = [];
  if (usar("vendas", "Vendas recentes", !leitura ? "Ainda não lida na Liga" : vs.length ? `${vezes(un)} em ${vs.length} venda${vs.length > 1 ? "s" : ""}, de ${vs[vs.length - 1][0].slice(0, 5)} a ${vs[0][0].slice(0, 5)}${idi.length >= 3 ? ", " + l.idioma : ", todos os idiomas"}` : "Nenhuma venda desta versão nos últimos 3 meses", mv ? brl(mv) : "sem dado", mv !== null)) ancoras.push(mv);
  const anuncios = leitura ? (l.foil ? (leitura.ex.Foil || 0) + (l.ed === "DLPC1" ? leitura.ex.Promo || 0 : 0) : leitura.ex["Normal / Sem Extras"] || 0) : null;
  const noEstado = leitura ? leitura.uf["Minas Gerais"] || 0 : null;
  const usaConc = usar("conc", "Concorrência", (faixa ? `Menor, médio e maior: ${faixa.map(brl).join(", ")}` : menor ? "Menor preço do relatório da Liga" : "Sem oferta na Liga") + (anuncios !== null ? `; ${anuncios} anúncio${anuncios === 1 ? "" : "s"}` : ""), min ? brl(min) : "sem dado", !!min);
  // foil sem venda recente: partir do menor anúncio sugeria muito baixo, então parte do preço médio dos anúncios e não soma porcentagem nenhuma
  const soMedio = l.foil && mv === null && !!faixa && usaConc;
  const doMedio = soMedio ? (faixa[1] * c.foilMedio) / 100 : 0, piso = soMedio && doMedio < min; // nunca parte de menos que o menor anúncio
  if (soMedio) f[f.length - 1].valor = brl(Math.round(Math.max(doMedio, min)));
  if (usaConc) ancoras.push(soMedio ? Math.max(doMedio, min) : min);
  const partida = ancoras.length ? ancoras.reduce((a, b) => a + b, 0) / ancoras.length : 0;
  // quem compra de fora paga carta + frete: em carta barata o frete é quase tudo, em carta cara quase nada. Estoque e raridade só reduzem.
  const freia = [[noEstado, `${noEstado} anúncio${noEstado > 1 ? "s" : ""} em Minas: metade`, 0.5], [l.qtd >= c.estoqueMin, `${l.qtd} no estoque: metade`, 0.5], [l.raridade === "Common", "comum: três quartos", 0.75]].filter((x) => x[0]);
  const bh = freia.reduce((s, x) => s * x[2], (c.bh * c.bhMeio * 100) / Math.max(1, c.bhMeio * 100 + partida));
  let aj = 0;
  if (usar("bh", "Comprar em BH sem frete", partida ? ["Maior na carta barata, quase nada na cara", ...freia.map((x) => x[1])].join("; ") : "Sem preço de partida", partida ? pct(Math.round(bh)) : "sem dado", !!partida)) aj += bh;
  if (usar("meta", "Decks do meta", decks ? `Em ${decks[0]} das 41 listas, até ${decks[1]} por deck; ${String(decks[2]).replace(".", ",")}% das partidas` : "Fora das listas", decks && decks[2] >= c.metaMin ? pct(c.meta) : "0%", !!decks) && decks[2] >= c.metaMin) aj += c.meta;
  if (usar("estoque", "Nosso estoque", `${vezes(l.qtd)}${l.qtd >= c.estoqueMin ? ": vale girar" : ""}`, l.qtd >= c.estoqueMin ? pct(-c.estoque) : "0%") && l.qtd >= c.estoqueMin) aj -= c.estoque;
  const rara = anuncios !== null && anuncios <= c.escassezMax;
  if (usar("oferta", "Oferta nas outras lojas", leitura ? `${anuncios} anúncio${anuncios === 1 ? "" : "s"} desta versão${rara ? ": pouca oferta" : ""}` : "Ainda não lida na Liga", rara ? pct(c.escassez) : "0%", !!leitura) && rara) aj += c.escassez;
  let td = 0;
  if (vs.length >= 6) { const n = meio(vs.slice(0, 3)), v = meio(vs.slice(-3)); td = n >= v * 1.2 ? 1 : n <= v * 0.8 ? -1 : 0; }
  if (usar("tendencia", "Tendência", vs.length < 6 ? "Poucas vendas para dizer" : td > 0 ? "As 3 últimas vendas saíram mais caras" : td < 0 ? "As 3 últimas vendas saíram mais baratas" : "Estável", td ? pct(td * c.tendencia) : "0%", vs.length >= 6) && td) aj += td * c.tendencia;
  const reais = usd ? Math.round(usd * c.dolar * 100) : null;
  const usaUsd = usar("usd", "Dólar (TCGplayer)", usd ? `US$ ${usd.toFixed(2).replace(".", ",")}; só compara` : "Sem preço em dólar", reais ? brl(reais) : "sem dado", !!reais);

  if (soMedio) {
    aj = 0; f.find((x) => x.id === "conc").detalhe += `. Foil sem venda recente: ${piso ? `${c.foilMedio}% do médio fica abaixo do menor anúncio, então vale o menor` : `${c.foilMedio}% do médio`}`;
    for (const x of f) if (["bh", "meta", "estoque", "oferta", "tendencia"].includes(x.id)) { x.valor = "não entra"; x.tem = false; }
  }
  // com menos de 3 vendas recentes, um segundo preço só para escolher: 60% do médio dos anúncios. Não entra na conta.
  const chao = Math.max(1, Math.round(c.minimo * 100)), alt = faixa && faixa[1] && vs.length < 3 ? arredondar(faixa[1] * 0.6, chao) : null;
  if (!ancoras.length) return { preco: null, alt, fatores: f, avisos, confianca: "nenhuma", olhar: true };
  let bruto = partida * (1 + aj / 100);
  // foil com venda, mas anunciada bem mais caro: não sugere menos que uma parte do médio (nos 540 preços de Chelis ele subia para 40 a 50%)
  const pisoFoil = l.foil && mv && faixa && usaConc && faixa[1] >= 2 * bruto ? (faixa[1] * c.foilPiso) / 100 : 0;
  if (pisoFoil > bruto) { bruto = pisoFoil; f.find((x) => x.id === "conc").detalhe += `. Médio de pelo menos o dobro da conta: vale ${c.foilPiso}% do médio`; }
  const preco = arredondar(bruto, chao);
  let olhar = false;
  if (mv && min && Math.max(mv, min) >= 200 && Math.max(mv / min, min / mv) >= 1.8) { olhar = true; avisos.push(`As vendas saem perto de ${brl(mv)}, mas o menor anúncio é ${brl(min)}. Abra a carta na Liga, veja a partir de qual preço há estoque de verdade e digite o seu preço.`); }
  else if (faixa && !mv && faixa[1] >= 200 && faixa[1] / faixa[0] >= 1.8) { olhar = true; avisos.push(`O menor anúncio (${brl(faixa[0])}) está bem longe do médio (${brl(faixa[1])}) e não há vendas para comparar. Vale olhar a lista de lojas.`); }
  if (usaUsd && Math.max(preco / reais, reais / preco) - 1 > c.avisoDolar / 100 && Math.max(preco, reais) >= 200) avisos.push(`Longe do dólar convertido (${brl(reais)}).`);
  if (!leitura) avisos.push("Esta carta ainda não foi lida na Liga.");
  const confianca = !leitura || !vs.length || !mv ? "baixa" : olhar || vs.length < 3 || ancoras.length < 2 ? "média" : "alta";
  return { preco, alt: alt === preco ? null : alt, bruto: Math.round(bruto), fatores: f, avisos, confianca, olhar };
}

// Dados que chegam do favorito pelo endereço: só entra o que tem o formato esperado.
function validarLeituras(d) {
  const num = (x) => Number.isFinite(x) && x >= 0 && x < 1e9, obj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const pares = (o) => obj(o) ? Object.fromEntries(Object.entries(o).filter(([k, v]) => k.length < 60 && num(v)).slice(0, 60)) : {};
  if (!obj(d) || !obj(d.lidas)) throw new Error("Os dados do favorito vieram incompletos. Clique nele de novo na Liga.");
  const out = {};
  for (const [k, x] of Object.entries(d.lidas).slice(0, 5000)) {
    if (!/^[\w-]{1,12}\|[\w-]{1,12}$/.test(k) || !obj(x) || !num(x.t / 1e6)) continue;
    const p = {}; for (const [n, v] of Object.entries(obj(x.p) ? x.p : {}).slice(0, 12)) if (n.length < 30 && Array.isArray(v) && v.length === 3 && v.every(num)) p[n] = v;
    const v = (Array.isArray(x.v) ? x.v : []).slice(0, 60).filter((r) => Array.isArray(r) && r.length === 6 && /^\d\d\/\d\d\/\d{4}$/.test(r[0]) && /^[A-Z]{2,4}$/.test(r[1]) && num(r[4]) && num(r[5]));
    out[k] = { t: x.t, p, v, r: Array.isArray(x.r) && x.r.length === 4 && x.r.every(num) ? x.r : null, uf: pares(x.uf), ex: pares(x.ex), q4: num(x.q4) ? x.q4 : 0 };
  }
  return { lidas: out, falhas: (Array.isArray(d.falhas) ? d.falhas : []).filter((x) => obj(x) && typeof x.k === "string").map((x) => x.k.slice(0, 30)).slice(0, 5000) };
}
// Zip -> arquivos .csv e .json de dentro (o descompactador é o do navegador)
async function abrirZip(arq, MAX = 20e6) {
  const buf = await arq.arrayBuffer(), d = new DataView(buf), nao = (m) => new Error(`${arq.name}: ${m}`), out = [];
  let f = buf.byteLength - 22; while (f >= 0 && d.getUint32(f, true) !== 0x06054b50) f--;
  if (f < 0) throw nao("não é um zip válido ou veio incompleto.");
  try {
    for (let n = d.getUint16(f + 10, true), p = d.getUint32(f + 16, true); n--;) {
      if (d.getUint32(p, true) !== 0x02014b50) throw nao("zip danificado.");
      const flags = d.getUint16(p + 8, true), metodo = d.getUint16(p + 10, true), tam = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), ini = d.getUint32(p + 42, true);
      const cam = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)), nome = cam.split("/").pop();
      p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
      if (!/\.(csv|json)$/i.test(nome) || /^\._|^__MACOSX\//.test(cam) || nome.startsWith("._")) continue;
      if (flags & 1) throw nao("o zip tem senha.");
      if (metodo !== 0 && metodo !== 8) throw nao(`não sei abrir ${nome} deste zip. Extraia e suba os arquivos soltos.`);
      if (out.some((x) => x.name === nome)) throw nao(`tem dois arquivos chamados ${nome}.`);
      let s = new Blob([new Uint8Array(buf, ini + 30 + d.getUint16(ini + 26, true) + d.getUint16(ini + 28, true), tam)]).stream();
      if (metodo === 8) s = s.pipeThrough(new DecompressionStream("deflate-raw"));
      const partes = []; let soma = 0;
      for (const r = s.getReader(); ;) { const { done, value } = await r.read(); if (done) break; if ((soma += value.length) > MAX) throw nao(`${nome} é grande demais.`); partes.push(value); }
      out.push(new File(partes, nome));
    }
  } catch (e) { throw e.message.startsWith(arq.name) ? e : nao("zip danificado."); }
  if (!out.length) throw nao("não achei .csv nem .json dentro do zip.");
  return out;
}
const api = { registros, abrirZip, PADRAO, brl, centavos, norm, base, abrir, gravar, sugerir, arredondar, meio, validarLeituras, TETO_LOTE, cabeLote, PAUSA, abrirTempo, somarTempo, resumoTempo };
if (typeof module !== "undefined") module.exports = api; else raiz.Prec = api;
})(this);
