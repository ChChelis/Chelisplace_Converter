"use strict";
(function () {   // fechado numa função: nada do arquivo vira global (lista.js já declara semAcento; só window.Lorcana fica exposto)
// Lorcana: lê a lista do cliente (link do duels.ink, texto ou HTML salvo da LigaLorcana) e resolve cada carta no Lorcast
// (https://api.lorcast.com/v0: aberto, com CORS, pede ~100 ms entre chamadas). Funciona no navegador e no Node (testes).
// duels.ink: o link traz a lista em base64 ("4 (11-29)" = quantidade (set-número)), a versão exata.
// LigaLorcana: o HTML salvo traz quantidade, nome e o link da carta com edição e número (…&ed=LOR13&num=81); LOR13 = set 13.
const API = "https://api.lorcast.com/v0";
const LINHA_DUELS = /^\s*(\d+)\s*x?\s*\(\s*([A-Za-z0-9]+)\s*-\s*([A-Za-z0-9★*]+)\s*\)\s*$/;
const LINHA_TEXTO = /^\s*(\d+)\s*x?\s+(.+?)\s*$/i;
const ED_LIGA = /^LOR(\d+)$/i;

function base64Texto(b64) {
  const limpo = decodeURIComponent(String(b64)).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = typeof atob === "function" ? atob(limpo) : Buffer.from(limpo, "base64").toString("binary");
  return typeof TextDecoder === "function" ? new TextDecoder("utf-8").decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))) : bin;
}

// Link do duels.ink (…/decks/new?import=<base64>) ou o próprio base64 -> texto da lista, ou null.
function textoDoLinkDuels(entrada) {
  const s = String(entrada).trim();
  let b64 = null;
  const m = s.match(/[?&]import=([^&\s#]+)/);
  if (m) b64 = m[1];
  else if (/^[A-Za-z0-9+/_=%-]{16,}$/.test(s) && !/\s/.test(s)) b64 = s;
  if (!b64) return null;
  try { const t = base64Texto(b64); return /\(\s*[A-Za-z0-9]+\s*-\s*[A-Za-z0-9★*]+\s*\)/.test(t) ? t : null; } catch { return null; }
}

// Texto: "4 (11-29)" (duels.ink), "4 Elsa - Spirit of Winter" (Dreamborn e outros) ou "4 Elsa - Spirit of Winter (1) 207".
function lerTexto(texto) {
  const linhas = [];
  for (const bruta of String(texto).split(/\r?\n/)) {
    const d = bruta.match(LINHA_DUELS);
    if (d) { linhas.push({ qtd: +d[1], set: d[2].toLowerCase(), numero: d[3] }); continue; }
    const m = bruta.match(LINHA_TEXTO);
    if (!m) continue;  // cabeçalhos e linhas em branco
    let nome = m[2].replace(/\s+\*[A-Za-z]\*\s*$/, "");  // marcador de foil
    const imp = nome.match(/^(.*?)\s+\(([A-Za-z0-9]+)\)\s+(\S+)$/);
    if (imp) { linhas.push({ qtd: +m[1], nome: imp[1].trim(), set: imp[2].toLowerCase(), numero: imp[3] }); continue; }
    if (nome) linhas.push({ qtd: +m[1], nome: nome.trim() });
  }
  return linhas;
}

const desescapar = (s) => String(s).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");

// HTML salvo de um deck da LigaLorcana. Só o primeiro bloco de cartas conta: as outras abas da página repetem as mesmas linhas.
function lerLiga(html) {
  const t = String(html);
  const ini = t.indexOf('id="dk-val-1-');
  const bloco = ini >= 0 ? t.slice(ini) : t;
  const re = /<div class="deck-qty">\s*(\d+)(?:&nbsp;|\s)*<\/div>[\s\S]*?data-lc-name="([^"]*)"[\s\S]*?[?&;]ed=([A-Za-z0-9]+)&(?:amp;)?num=([^"&]+)"/g;
  const linhas = [], vistas = new Set();
  let m;
  while ((m = re.exec(bloco))) {
    const chave = m[1] + "|" + m[2] + "|" + m[3] + "|" + m[4];
    if (vistas.has(chave)) break;  // voltou ao começo = começou a repetição da outra aba
    vistas.add(chave);
    const nome = desescapar(m[2]).replace(/\s*\((?:Enchanted|Iconic|Epic|Promo|Foil)\)\s*$/i, "").trim();
    const ed = m[3].toUpperCase(), n = ed.match(ED_LIGA);
    linhas.push({ qtd: +m[1], nome, numero: decodeURIComponent(m[4]), ...(n ? { set: String(+n[1]) } : { edicao: ed }) });
  }
  return linhas;
}

// Entrada qualquer -> {tipo, linhas}. tipo: "duels" | "liga" | "texto" | "vazio".
function detectar(entrada) {
  const s = String(entrada || "");
  if (/deck-qty/.test(s) && /data-lc-name=/.test(s)) return { tipo: "liga", linhas: lerLiga(s) };
  const t = textoDoLinkDuels(s);
  if (t) return { tipo: "duels", linhas: lerTexto(t) };
  const linhas = lerTexto(s);
  return { tipo: linhas.length ? "texto" : "vazio", linhas };
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const nomeCompleto = (c) => c.version ? `${c.name} - ${c.version}` : c.name;
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function resumo(c) {
  const dig = (c.image_uris && c.image_uris.digital) || {};
  return { id: c.id, nome: nomeCompleto(c), set: c.set.code, numero: c.collector_number, raridade: c.rarity, tinta: c.ink || null, tintas: c.inks || (c.ink ? [c.ink] : []),
    layout: c.layout, tipos: c.type || [], imagens: dig, id_imagem: ((dig.large || dig.normal || dig.small || "").match(/(crd_[a-f0-9]{32})/) || [])[1] || null };
}

// Resolve as linhas no Lorcast: set+número = busca exata; só nome = busca por nome e escolhe a impressão não encantada mais antiga (marcada "adivinhada").
// buscar(url) -> objeto JSON (ou lança erro com .status). Devolve [{qtd, carta|null, erro?, adivinhada?}].
async function resolver(linhas, buscar, { espera = 100, aoProgredir = null } = {}) {
  const saida = [];
  let i = 0;
  for (const l of linhas) {
    let r;
    try {
      if (l.set && l.numero) {
        r = { qtd: l.qtd, carta: resumo(await buscar(`${API}/cards/${encodeURIComponent(l.set)}/${encodeURIComponent(l.numero)}`)) };
      } else if (l.nome) {
        // o Lorcast não acha o nome completo entre aspas ("Elsa - Spirit of Winter" dá 0 resultados): busca pelas palavras e confere o nome exato depois
        const q = encodeURIComponent(l.nome.replace(/\s+-\s+/g, " ").replace(/[",!?]/g, " ").replace(/\s+/g, " ").trim());
        const d = await buscar(`${API}/cards/search?q=${q}&unique=prints`);
        const alvo = semAcento(l.nome);
        const certas = (d.results || []).filter((c) => semAcento(nomeCompleto(c)) === alvo || semAcento(c.name) === alvo);
        const comuns = certas.filter((c) => c.rarity !== "Enchanted" && c.rarity !== "Promo");
        const lista = (comuns.length ? comuns : certas).sort((a, b) => String(a.released_at).localeCompare(String(b.released_at)));
        r = lista.length ? { qtd: l.qtd, carta: resumo(lista[0]), adivinhada: true } : { qtd: l.qtd, carta: null, erro: "não achei no Lorcast", nome: l.nome };
      } else r = { qtd: l.qtd, carta: null, erro: "linha sem nome nem set e número" };
    } catch (e) {
      r = { qtd: l.qtd, carta: null, erro: e && e.status === 404 ? "não existe no Lorcast" : "falha ao consultar o Lorcast", nome: l.nome, set: l.set, numero: l.numero };
    }
    if (l.edicao) r.edicao = l.edicao;
    saida.push(r);
    if (aoProgredir) aoProgredir(++i, linhas.length);
    if (i < linhas.length && espera) await pausa(espera);
  }
  return saida;
}

// Resolvidas -> o "pedido" no formato que a página usa (o mesmo do XML do MPC): cada carta distinta vira {id, nome, ext, slot, ...} repetida pelas cópias,
// na ordem do pedido; o que o Lorcast não achou vira pendente (conta como slot, sem imagem). `grupos` é o que o núcleo transforma em XML (mesma ordem dos slots).
function fonteDe(resolvidas) {
  const porId = new Map();
  for (const x of resolvidas) if (x.carta) { const e = porId.get(x.carta.id) || { carta: x.carta, qtd: 0, adivinhada: !!x.adivinhada, edicao: x.edicao || "" }; e.qtd += x.qtd; e.adivinhada = e.adivinhada || !!x.adivinhada; e.edicao = e.edicao || x.edicao || ""; porId.set(x.carta.id, e); }
  const grupos = [...porId.values()], frentes = [];
  let slot = 0;
  for (const g of grupos) for (let i = 0; i < g.qtd; i++) {
    const m = g.carta;
    frentes.push({ nome: m.nome, id: m.id, ext: ".png", slot: slot++, set: m.set, cn: m.numero, raridade: m.raridade, tinta: m.tinta, tintas: m.tintas, imagem: m.id_imagem, miniatura: (m.imagens || {}).small || "", layout: m.layout, adivinhada: g.adivinhada, jogo: "lorcana" });
  }
  const ruins = resolvidas.filter((x) => !x.carta);
  for (const x of ruins) for (let i = 0; i < x.qtd; i++) frentes.push({ nome: x.nome || (x.set ? `${x.set}-${x.numero}` : "?"), id: "", pendente: true, set: x.set || x.edicao || "", cn: x.numero || "", slot: slot++, jogo: "lorcana" });
  return { frentes, grupos: grupos.map((g) => ({ id: g.carta.id, nome: g.carta.nome, qtd: g.qtd })), ruins, adivinhadas: grupos.filter((g) => g.adivinhada).map((g) => g.carta.nome), foraDoPadrao: grupos.filter((g) => g.edicao).map((g) => `${g.carta.nome} [${g.edicao}]`) };
}

// Endereços da imagem pelo Worker (com CORS): primeiro a "full" (1468x2048, ~590 dpi), depois a "large" (674x940) como reserva.
function urlsImagem(carta, worker) {
  if (!carta || !carta.id_imagem) return [];
  const base = String(worker).replace(/\/+$/, "");
  return ["full", "large"].map((t) => `${base}/lorcana/img/${t}/${carta.id_imagem}`);
}

// Nome do arquivo no Drive: o par set-número identifica a impressão (a checagem usa o que está entre parênteses).
function nomeArquivo(carta, ext = "png") {
  const limpo = String(carta.nome).replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim();
  return `${limpo} (${carta.set}-${carta.numero}).${ext}`;
}

if (typeof module !== "undefined") module.exports = { fonteDe, textoDoLinkDuels, lerTexto, lerLiga, detectar, resolver, urlsImagem, nomeArquivo, resumo, API };
if (typeof window !== "undefined") window.Lorcana = { fonteDe, textoDoLinkDuels, lerTexto, lerLiga, detectar, resolver, urlsImagem, nomeArquivo, resumo, API };
})();
