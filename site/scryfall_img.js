"use strict";
// Imagens do Scryfall para as cartas pendentes do bot ("nenhum serve" / "vou pegar o Scryfall").
// Mesmo critério do bot (scripts/deck_parse.py `resolve`): set/número do XML; número com zeros à esquerda; edição só virtual ou nome diferente
// caem na primeira edição em papel (dentro do set pedido ou em qualquer set). Funciona no navegador e no Node (testes, com `ler` simulado).
const SCRY = "https://api.scryfall.com";
const semAcentoS = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const emPapel = (c) => !c.games || c.games.includes("paper");
// Mesmo nome: igual, ou o nome pedido é uma das faces ("Delver of Secrets" x "Delver of Secrets // Insectile Aberration"), ou nome alternativo (flavor_name)
function mesmoNome(card, nome) {
  const alvo = semAcentoS(nome), nomes = [card.name, card.flavor_name, ...(card.card_faces || []).map((f) => f.name)].filter(Boolean).map(semAcentoS);
  return nomes.includes(alvo);
}
// Uma imagem PNG (745x1040) por face: carta de uma face (ou split/aventura) = 1; dupla-face (transform, modal, token) = 1 por face
function facesDe(card) {
  const faces = card.image_uris ? [{ rotulo: "frente", uris: card.image_uris }] : (card.card_faces || []).filter((f) => f.image_uris).map((f, i) => ({ rotulo: i === 0 ? "frente" : "verso", uris: f.image_uris }));
  return faces.map((f) => ({ rotulo: f.rotulo, url: f.uris.png || f.uris.large, mini: f.uris.normal || f.uris.small || f.uris.large }));
}
// Nome de arquivo: o nome da carta vai inteiro (a página reconhece a carta pelo nome no arquivo) + impressão, para duas impressões da mesma carta não colidirem.
// O verso leva "_back" (regra que a página já usa para ligar o verso à frente). Sem caracteres que o Windows recusa.
function nomeArquivo(nome, card, verso) {
  const limpo = String(nome).replace(/\s*\/\/\s*/g, " -- ").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
  return `${limpo} (${String(card.set).toUpperCase()} ${String(card.collector_number).replace(/[\\/:*?"<>|]+/g, "-")})${verso ? "_back" : ""}.png`;
}
// Cliente com fila (limite do Scryfall ~10 req/s) e repetição em 429/5xx. `buscar(url, opts)` = fetch; `esperar(ms)`.
function criarCliente({ buscar = (u, o) => fetch(u, o), esperar = (ms) => new Promise((r) => setTimeout(r, ms)), intervalo = 120 } = {}) {
  let fila = Promise.resolve();
  async function get(caminho) {
    const url = caminho.startsWith("http") ? caminho : SCRY + caminho;
    const vez = fila.then(() => esperar(intervalo)); fila = vez.catch(() => {});
    await vez;
    for (let t = 0; ; t++) {
      const r = await buscar(url, { headers: { Accept: "application/json" } });
      if (r.status === 404) return null;
      if ((r.status === 429 || r.status >= 500) && t < 4) { await esperar(1500 * (t + 1)); continue; }
      if (!r.ok) throw new Error(`Scryfall ${r.status}`);
      return r.json();
    }
  }
  const primeiraEmPapel = async (nome, set) => {
    const q = `!"${nome}" game:paper` + (set ? ` set:${set}` : "");
    const r = await get("/cards/search?q=" + encodeURIComponent(q) + "&unique=prints&order=released&dir=asc");
    return r && r.data && r.data[0] || null;
  };
  // g = { nome, set, cn } (do <pendentes> do XML). Devolve { card, avisos } ou { card: null, avisos }.
  async function resolver(g) {
    const avisos = [];
    let card = g.set ? await get(`/cards/${encodeURIComponent(g.set)}/${encodeURIComponent(g.cn)}`) : null;
    if (!card && g.set) {
      const cn = String(g.cn).replace(/^0+/, "") || "0";
      if (cn !== g.cn) { card = await get(`/cards/${encodeURIComponent(g.set)}/${encodeURIComponent(cn)}`); if (card) avisos.push(`número ${g.cn} → ${cn}`); }
    }
    if (card && !emPapel(card)) { avisos.push(`edição só virtual (${g.set} ${g.cn}): primeira em papel`); card = null; }
    if (card && !mesmoNome(card, g.nome)) { avisos.push(`set/número davam “${card.name}”`); card = null; }
    if (!card) {
      card = (g.set && await primeiraEmPapel(g.nome, g.set)) || await primeiraEmPapel(g.nome);
      if (card) avisos.push(`primeira edição em papel: ${card.set.toUpperCase()} ${card.collector_number}`);
    }
    return { card, avisos };
  }
  // Outras impressões em papel da mesma carta (para trocar a impressão na tela)
  async function impressoes(card) {
    if (!card.prints_search_uri) return [];
    const r = await get(card.prints_search_uri);
    return ((r && r.data) || []).filter(emPapel).map((c) => ({ card: c, rotulo: `${c.set.toUpperCase()} ${c.collector_number} · ${(c.released_at || "").slice(0, 4)}${c.set_name ? " · " + c.set_name : ""}` }));
  }
  return { get, resolver, impressoes };
}
if (typeof module !== "undefined") module.exports = { facesDe, nomeArquivo, criarCliente, mesmoNome, emPapel };
