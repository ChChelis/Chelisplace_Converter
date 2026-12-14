"use strict";
// Separar pedido de grupo: para cada fonte (XML, lista, decklist) do pedido, as cartas agrupadas por cor (WUBRG, multicolor,
// incolor, terreno) e em ordem alfabética. A cor vem do Scryfall (chamado pelo navegador), por nome ou set/número.
// Só mostra na tela: não gera arquivo, não mexe no Drive nem na montagem. Funciona no navegador e no Node (testes).
const Separar = (() => {
  // Lorcana: uma tinta por carta (Amber, Amethyst, Emerald, Ruby, Sapphire, Steel), duas tintas juntas, ou sem tinta. A tinta vem do Lorcast (sem consulta extra).
  const TINTAS = { Amber: "AMB", Amethyst: "AMT", Emerald: "EME", Ruby: "RUB", Sapphire: "SAP", Steel: "STL" };
  const COR_ORDEM = ["W", "U", "B", "R", "G", "M", "I", "T", "AMB", "AMT", "EME", "RUB", "SAP", "STL", "L2", "LN", "?"];
  const COR_ROTULO = { W: "Branco", U: "Azul", B: "Preto", R: "Vermelho", G: "Verde", M: "Multicolor", I: "Incolor (artefatos etc.)", T: "Terrenos", AMB: "Âmbar (Amber)", AMT: "Ametista (Amethyst)", EME: "Esmeralda (Emerald)", RUB: "Rubi (Ruby)", SAP: "Safira (Sapphire)", STL: "Aço (Steel)", L2: "Duas tintas", LN: "Sem tinta", "?": "Cor não encontrada" };
  const tintaDe = (tintas) => { const l = (tintas || []).filter(Boolean); return !l.length ? "LN" : l.length > 1 ? "L2" : TINTAS[l[0]] || "?"; };
  const infoLorcana = (frente) => ({ cor: tintaDe(frente.tintas && frente.tintas.length ? frente.tintas : frente.tinta ? [frente.tinta] : []), img: frente.miniatura || "", nome: frente.nome });
  const sa = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, " ").trim();
  const limparNome = (n) => String(n || "").replace(/\s*[(\[][^)\]]*[)\]]\s*$/, "").replace(/\s*\*$/, "").trim();
  const chaveCarta = (c) => (c.set && (c.numero || c.cn) ? `${String(c.set).toLowerCase()}/${c.numero || c.cn}` : "n:" + sa(limparNome(c.nome)));

  // Cor da carta física: terreno (pela frente) > incolor > uma cor > multicolor.
  function corDe(card) {
    const f0 = (card.card_faces || [])[0] || card;
    const tipo = f0.type_line || card.type_line || "";
    if (/\bLand\b/.test(tipo)) return "T";
    const cores = card.colors || f0.colors || [];
    if (!cores.length) return "I";
    return cores.length === 1 ? cores[0] : "M";
  }
  const imgDe = (card) => ((card.image_uris || ((card.card_faces || [])[0] || {}).image_uris) || {}).small || "";
  const info = (card) => ({ cor: corDe(card), img: imgDe(card), nome: card.name });

  // Agrupa as cartas de cada fonte. `infos`: Map chaveCarta -> {cor, img}. Cartas sem info vão para "?" (cor não encontrada).
  function montar(fontes, infos, cmp, arquivos) {
    const ordem = cmp || ((a, b) => a.localeCompare(b, "pt"));
    const montes = [];
    for (const f of fontes) {
      const frentes = f.frentes || [];
      if (!frentes.length) continue;
      const porSlot = new Map();
      for (const v of f.versos || []) if (v.slot !== undefined) { const l = porSlot.get(v.slot) || []; l.push(limparNome(v.nome)); porSlot.set(v.slot, l); }
      const itens = new Map(); let semArquivo = 0;
      for (const c of frentes) {
        const chave = c.id ? "id:" + c.id : chaveCarta(c);
        const e = itens.get(chave) || { uid: chave, nome: limparNome(c.nome), id: c.id || "", chave: chaveCarta(c), qtd: 0, versos: new Set(), pendente: !!c.pendente };
        e.qtd++;
        for (const v of porSlot.get(c.slot) || []) e.versos.add(v);
        itens.set(chave, e);
      }
      const grupos = new Map();
      for (const e of itens.values()) {
        const i = (infos && infos.get(e.chave)) || {};
        const cor = i.cor || "?";
        const g = grupos.get(cor) || { cor, rotulo: COR_ROTULO[cor], itens: [], total: 0 };
        const arq = arquivos && e.id ? arquivos.get(e.id) || null : null;
        if (arquivos && e.id && !arq) semArquivo += e.qtd;
        g.itens.push({ uid: e.uid, nome: e.nome, id: e.id, qtd: e.qtd, img: i.img || "", versos: [...e.versos], pendente: e.pendente, arquivo: arq });
        g.total += e.qtd;
        grupos.set(cor, g);
      }
      const lista = COR_ORDEM.filter((c) => grupos.has(c)).map((c) => grupos.get(c));
      for (const g of lista) g.itens.sort((a, b) => ordem(sa(a.nome), sa(b.nome)) || ordem(a.id, b.id));
      montes.push({ titulo: f.titulo, origem: f.origem, total: frentes.length, semArquivo, grupos: lista });
    }
    return montes;
  }

  // Chaves distintas a pesquisar no Scryfall, a partir das fontes.
  function pedidos(fontes) {
    const m = new Map();
    for (const f of fontes) for (const c of f.frentes || []) {
      const k = chaveCarta(c);
      if (!m.has(k)) m.set(k, c.set && (c.numero || c.cn) ? { chave: k, set: String(c.set).toLowerCase(), numero: String(c.numero || c.cn), nome: limparNome(c.nome) } : { chave: k, nome: limparNome(c.nome) });
    }
    return [...m.values()];
  }

  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // Pesquisa no Scryfall: /cards/collection (75 por vez) e, para o que não acertou (ex.: "Fire // Ice", nome com sufixo), /cards/named?fuzzy.
  async function buscar(lista, { fetchFn = fetch, cache = new Map(), progresso = () => {}, pausa = 110 } = {}) {
    const falta = lista.filter((p) => !cache.has(p.chave));
    const ler = async (url, opc) => {
      for (let t = 0; t < 3; t++) {
        const r = await fetchFn(url, opc);
        if (r.status === 429) { await espera(1500 * (t + 1)); continue; }
        return r;
      }
      throw new Error("O Scryfall pediu para esperar (muitas consultas). Tente de novo em instantes.");
    };
    let feitos = 0;
    for (let i = 0; i < falta.length; i += 75) {
      const lote = falta.slice(i, i + 75);
      const corpo = { identifiers: lote.map((p) => (p.set ? { set: p.set, collector_number: p.numero } : { name: p.nome })) };
      const r = await ler("https://api.scryfall.com/cards/collection", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(corpo) });
      if (!r.ok) throw new Error(`Scryfall respondeu ${r.status}.`);
      const d = await r.json();
      const porNome = new Map(), porImp = new Map();
      for (const c of d.data || []) {
        porNome.set(sa(c.name), c);
        for (const fc of c.card_faces || []) if (!porNome.has(sa(fc.name))) porNome.set(sa(fc.name), c);
        porImp.set(`${c.set}/${c.collector_number}`, c);
      }
      for (const p of lote) {
        const c = p.set ? porImp.get(`${p.set}/${p.numero}`) || porNome.get(sa(p.nome)) : porNome.get(sa(p.nome));
        if (c) cache.set(p.chave, info(c));
      }
      feitos += lote.length; progresso(feitos, falta.length);
      await espera(pausa);
    }
    for (const p of falta.filter((x) => !cache.has(x.chave))) {  // segunda chance, uma a uma
      const r = await ler("https://api.scryfall.com/cards/named?fuzzy=" + encodeURIComponent(p.nome), { headers: { Accept: "application/json" } });
      if (r.ok) cache.set(p.chave, info(await r.json()));
      else cache.set(p.chave, { cor: "?", img: "" });
      await espera(pausa);
    }
    return cache;
  }
  return { montar, pedidos, buscar, tintaDe, infoLorcana, corDe, limparNome, chaveCarta, sa, COR_ORDEM, COR_ROTULO };
})();
if (typeof module !== "undefined") module.exports = Separar;
