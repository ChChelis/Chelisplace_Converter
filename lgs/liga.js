"use strict";
// Relatório de coleção da LigaMagic: validação do JSON coletado e cálculo (regras do handoff, seção 4).
// Tudo em centavos inteiros (sem ponto flutuante). Funções puras, testadas em site/test/liga.test.mjs.

const CONFIG_PADRAO = {
  limite: 5,                 // acima = vale; abaixo = bulk; exatamente = alerta
  limiteBulkBaixo: 2,        // bulk até aqui leva descontoBulkBaixo; acima disso, descontoBulkAlto
  descontoResumo: 30,        // desconto da página 1 e da coluna "Com desconto" das cartas acima do limite
  descontos: [10, 15, 20, 30, 40],
  extras: [45, 70],          // "N% do valor sem básicos"
  descontoBulkAlto: 95,
  descontoBulkBaixo: 90,
  corCabecalho: "#dddddd",   // fundo do cabeçalho das tabelas do PDF
  logo: "",                  // data URL (png/jpg) opcional, no topo da página 1
};

const BASICA = /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes|plan[ií]cie|ilha|p[âa]ntano|montanha|floresta|ermos)(\s*$|\s*[(\-])/i;
const HOST_IMG = "https://repositorio.sbrauble.com/";
const MAX_LINHAS = 20000;

// Mescla a configuração salva com o padrão e descarta o que for inválido.
function configurar(salva) {
  const c = { ...CONFIG_PADRAO }, s = salva && typeof salva === "object" ? salva : {};
  const pct = (v) => Number.isInteger(v) && v >= 0 && v <= 100;
  const dinheiro = (v) => typeof v === "number" && isFinite(v) && v >= 0 && v < 100000;
  if (dinheiro(s.limite) && s.limite > 0) c.limite = s.limite;
  if (dinheiro(s.limiteBulkBaixo)) c.limiteBulkBaixo = s.limiteBulkBaixo;
  for (const k of ["descontoResumo", "descontoBulkAlto", "descontoBulkBaixo"]) if (pct(s[k])) c[k] = s[k];
  for (const k of ["descontos", "extras"]) if (Array.isArray(s[k]) && s[k].length && s[k].length <= 12 && s[k].every(pct)) c[k] = s[k].slice();
  if (/^#[0-9a-f]{6}$/i.test(s.corCabecalho)) c.corCabecalho = s.corCabecalho;
  if (typeof s.logo === "string" && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s.logo) && s.logo.length < 1.5e6) c.logo = s.logo;
  return c;
}

const centavos = (v) => Math.round(v * 100);
// c × (100 − p) / 100 arredondado meio para cima, em centavos (c e p inteiros, c ≥ 0)
const comDesconto = (c, p) => Math.floor((c * (100 - p) + 50) / 100);
const porcento = (c, p) => Math.floor((c * p + 50) / 100);

function brl(c) {
  const s = String(c), n = s.padStart(3, "0");
  return "R$ " + n.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + n.slice(-2);
}
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

const txt = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
function urlImagem(s) {
  if (typeof s !== "string") return "";
  const u = s.startsWith("//") ? "https:" + s : s;
  return u.startsWith(HOST_IMG) && u.length < 600 && !/[\s"'<>]/.test(u) ? u : "";
}

// Entrada não confiável (vem de uma página externa, via navegador do usuário): valida tipos e tamanhos e devolve cópia limpa.
function validar(d) {
  const erro = (m) => { throw new Error(m); };
  if (!d || typeof d !== "object") erro("Dados inválidos.");
  if (!Number.isInteger(d.pages) || d.pages < 1 || d.done !== d.pages || d.err) erro(`Coleta incompleta: ${d.done}/${d.pages} ${d.err || ""}`.trim());
  if (!Array.isArray(d.rows) || d.rows.length === 0) erro("Nenhuma carta foi coletada (a página da Liga pode ter mudado). Tente de novo.");
  if (d.rows.length > MAX_LINHAS) erro("Coleção grande demais.");
  const rows = d.rows.map((r, i) => {
    if (!r || typeof r !== "object") erro(`Linha ${i + 1} inválida.`);
    if (!Number.isInteger(r.q) || r.q < 1 || r.q > 9999) erro(`Quantidade inválida na linha ${i + 1}.`);
    if (r.v !== null && !(typeof r.v === "number" && isFinite(r.v) && r.v >= 0 && r.v < 100000)) erro(`Preço inválido na linha ${i + 1}.`);
    return { q: r.q, pt: txt(r.pt, 200), en: txt(r.en, 200), ed: txt(r.ed, 20), ex: txt(r.ex, 100), c: r.v === null ? null : centavos(r.v), img: urlImagem(r.img) };
  });
  const total = rows.reduce((s, r) => s + r.q, 0);
  if (d.total_cartas != null && total !== d.total_cartas) erro(`Cartas lidas (${total}) diferem do total da Liga (${d.total_cartas}).`);
  const soma = rows.reduce((s, r) => s + (r.c === null ? 0 : r.q * r.c), 0);
  if (d.total_valor != null && Math.abs(soma - centavos(d.total_valor)) >= 5) erro(`Soma dos preços (${brl(soma)}) difere do total da Liga (${brl(centavos(d.total_valor))}).`);
  const data = /^\d{2}\/\d{2}\/\d{4}$/.test(d.data) ? d.data : erro("Data inválida.");
  const id = txt(String(d.id ?? ""), 20).replace(/[^\w-]/g, "");
  return { id, jogo: d.jogo === "LigaLorcana" ? "LigaLorcana" : "LigaMagic", titulo: txt(d.titulo, 200), data, rows, conferido: d.total_cartas != null && d.total_valor != null };
}

const nome = (r) => r.en || r.pt;
const qtd = (a) => a.reduce((s, r) => s + r.q, 0);
const val = (a) => a.reduce((s, r) => s + r.q * r.c, 0);
const cmpNome = (a, b) => (nome(a) < nome(b) ? -1 : nome(a) > nome(b) ? 1 : 0);

function calcular(d, cfg) {
  cfg = configurar(cfg);
  const L = centavos(cfg.limite);
  const com = d.rows.filter((r) => r.c !== null);
  const acima = com.filter((r) => r.c > L);
  const basicas = acima.filter((r) => BASICA.test(nome(r))).sort((a, b) => b.c - a.c);
  const limpo = val(acima) - val(basicas);
  return {
    cfg, L, todas: com, acima, abaixo: com.filter((r) => r.c < L), iguais: com.filter((r) => r.c === L),
    basicas, sem_preco: d.rows.filter((r) => r.c === null), limpo,
  };
}

// Linhas do breakdown, por unidade: [nome, menor da liga, é bulk, com desconto]
function linhasColecao(d, c) {
  const { cfg, L } = c, B = centavos(cfg.limiteBulkBaixo);
  return [...d.rows].sort((a, b) => ((b.c ?? 0) - (a.c ?? 0)) || cmpNome(a, b)).map((r) => {
    const n = (r.q > 1 ? r.q + "x " : "") + nome(r);
    if (r.c === null) return [n, "sem preço", "-", "-"];
    const bulk = r.c <= L;
    const desc = !bulk ? cfg.descontoResumo : r.c <= B ? cfg.descontoBulkBaixo : cfg.descontoBulkAlto;
    return [n, brl(r.c), bulk ? "Sim" : "Não", brl(comDesconto(r.c, desc))];
  });
}

// Cartas abaixo do limite, por unidade: [nome, preço]
const linhasBaixas = (c) => [...c.abaixo].sort((a, b) => (b.c - a.c) || cmpNome(a, b)).map((r) => [(r.q > 1 ? r.q + "x " : "") + nome(r), brl(r.c)]);

function nomeArquivo(tipo, d) {
  const t = d.titulo.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").trim() || d.id;
  return `${tipo === "breakdown" ? "Breakdown" : "Relatorio"} ${t} ${d.data.replace(/\//g, "-")}.pdf`;
}

// Resumo em texto para a tela (mesmos números do PDF).
function resumo(d, c) {
  const { cfg, limpo } = c, L = brl(centavos(cfg.limite));
  return {
    faixas: [[`Acima de ${L}`, qtd(c.acima), val(c.acima)], [`Abaixo de ${L}`, qtd(c.abaixo), val(c.abaixo)],
      [`Exatamente ${L} (alerta)`, qtd(c.iguais), val(c.iguais)], ["Coleção inteira", qtd(c.todas), val(c.todas)]],
    limpo: [[`Terrenos básicos acima de ${L}`, qtd(c.basicas), val(c.basicas)], [`Acima de ${L} sem básicos`, qtd(c.acima) - qtd(c.basicas), limpo],
      ...cfg.extras.map((p) => [`${p}% do valor sem básicos`, null, porcento(limpo, p)])],
    descontos: cfg.descontos.map((p) => [`${p}%`, comDesconto(limpo, p)]),
    simples: [["Valor total", limpo], [`Valor com ${cfg.descontoResumo}% de desconto`, comDesconto(limpo, cfg.descontoResumo)]],
  };
}

{
  const api = { CONFIG_PADRAO, configurar, validar, calcular, linhasColecao, linhasBaixas, nomeArquivo, resumo, brl, num, qtd, val, comDesconto, porcento, nome, BASICA };
  if (typeof module !== "undefined") module.exports = api; else window.Liga = api;
}
