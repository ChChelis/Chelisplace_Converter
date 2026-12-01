"use strict";
// Separar pedido de grupo: para cada fonte (XML, lista, decklist) do pedido, as cartas agrupadas por cor (WUBRG, multicolor,
// incolor, terreno) e em ordem alfabética. A cor vem do Scryfall (chamado pelo navegador), por nome ou set/número.
// Só mostra na tela: não gera arquivo, não mexe no Drive nem na montagem. Funciona no navegador e no Node (testes).
const Separar = (() => {
  const COR_ORDEM = ["W", "U", "B", "R", "G", "M", "I", "T", "?"];
  const COR_ROTULO = { W: "Branco", U: "Azul", B: "Preto", R: "Vermelho", G: "Verde", M: "Multicolor", I: "Incolor (artefatos etc.)", T: "Terrenos", "?": "Cor não encontrada" };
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
        const e = itens.get(chave) || { nome: limparNome(c.nome), id: c.id || "", chave: chaveCarta(c), qtd: 0, versos: new Set(), pendente: !!c.pendente };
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
        g.itens.push({ nome: e.nome, id: e.id, qtd: e.qtd, img: i.img || "", versos: [...e.versos], pendente: e.pendente, arquivo: arq });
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
  return { montar, pedidos, buscar, corDe, limparNome, chaveCarta, COR_ORDEM, COR_ROTULO };
})();
if (typeof module !== "undefined") module.exports = Separar;

// ---------- Painel na página ----------
if (typeof document !== "undefined") (() => {
  const cache = new Map();  // chave da carta -> {cor, img}; vale enquanto a aba estiver aberta
  const det = document.querySelector("#sep-det"), corpo = document.querySelector("#sep-corpo"), estado = document.querySelector("#sep-estado");
  if (!det) return;
  const CORES_CSS = { W: "#f3ecd0", U: "#4a90e2", B: "#8a7f9a", R: "#e8553d", G: "#3fae6a", M: "#f2b84b", I: "#aab2c0", T: "#a0714a", "?": "#ff7a7a" };
  let rodando = false, arquivosPasta = null;
  const rotuloVerso = (v) => (v.length ? `<span class="suave"> · verso: ${v.map(esc).join(", ")}</span>` : "");
  // Pasta do pedido (etapa 4): liga o ID do XML ao arquivo "<carta> (<ID>).<ext>" (raiz, pares, completar, subpastas).
  let urlsLocais = [];
  async function indicePasta() {
    urlsLocais.forEach((u) => URL.revokeObjectURL(u)); urlsLocais = [];
    const p = sessao.pasta;
    if (!p) return null;
    const ids = new Set(pedido.fontes.flatMap((f) => f.frentes.map((c) => c.id).filter(Boolean)));
    const m = new Map();
    for (const it of [...(p.raiz || []), ...(p.pares || []), ...(p.completar || []), ...(p.subpastas || [])]) {
      const id = idDoNomeArquivo(it.nome);
      if (!id || !ids.has(id) || m.has(id)) continue;
      let url = it.thumb ? it.thumb.replace(/=s\d+$/, "=s220") : "";
      if (!url && !it.id && it.ler) { try { url = URL.createObjectURL(await it.ler()); urlsLocais.push(url); } catch (e) { url = ""; } }
      m.set(id, { nome: it.nome, em: it.em, url });
    }
    return m;
  }
  const miniatura = (it) => {
    const principal = (it.arquivo && it.arquivo.url) || (it.id ? miniUrl(it.id) : it.img);
    const reservas = [it.id && it.arquivo && it.arquivo.url ? miniUrl(it.id) : "", it.img].filter((u) => u && u !== principal);
    return principal ? `<img loading="lazy" src="${esc(principal)}" ${reservas.length ? `data-fb="${esc(reservas.join(" "))}"` : ""} alt="">` : `<span class="sep-sem">sem imagem</span>`;
  };
  const nomeArq = (it) => (it.arquivo ? `<span class="sep-arq">${esc(it.arquivo.nome)}${it.arquivo.em !== "raiz" ? ` · ${esc(it.arquivo.em)}` : ""}</span>` : it.id && arquivosPasta ? `<span class="sep-falta">sem arquivo na pasta</span>` : "");
  function desenhar() {
    const comMini = document.querySelector("#sep-mini").checked;
    const montes = Separar.montar(pedido.fontes, cache, undefined, arquivosPasta);
    if (!montes.length) { corpo.innerHTML = `<p class="suave">Sem pedido carregado: traga o pedido na etapa 1.</p>`; return; }
    corpo.innerHTML = montes.map((m, n) => `<section class="sep-monte"><h3>${n + 1}. ${esc(m.titulo)} <span class="suave">· ${m.total} slot(s)</span>${arquivosPasta && m.semArquivo ? ` <span class="sep-falta">· ${m.semArquivo} sem arquivo na pasta</span>` : ""}</h3>` +
      m.grupos.map((g) => `<details class="sep-cor" open><summary><i style="background:${CORES_CSS[g.cor]}"></i><b>${esc(g.rotulo)}</b> <span class="suave">· ${g.total} carta(s), ${g.itens.length} distinta(s)</span></summary>` +
        (comMini ? `<div class="sep-grade">${g.itens.map((it) => `<figure>${miniatura(it)}<figcaption>${it.qtd > 1 ? `<b>${it.qtd}×</b> ` : ""}${esc(it.nome)}${it.pendente ? ` <span class="suave">(aguarda imagem)</span>` : ""}${rotuloVerso(it.versos)}${nomeArq(it)}</figcaption></figure>`).join("")}</div>`
          : `<ul class="sep-lista">${g.itens.map((it) => `<li>${it.qtd > 1 ? `<b>${it.qtd}×</b> ` : ""}${esc(it.nome)}${rotuloVerso(it.versos)}${nomeArq(it)}</li>`).join("")}</ul>`) + `</details>`).join("") + `</section>`).join("");
    corpo.querySelectorAll("img[data-fb]").forEach((im) => im.addEventListener("error", function again() { const f = (im.dataset.fb || "").split(" ").filter(Boolean); if (!f.length) return; im.src = f.shift(); im.dataset.fb = f.join(" "); if (f.length) im.addEventListener("error", again, { once: true }); }, { once: true }));
  }
  const aviso = () => { document.querySelector("#sep-pasta").innerHTML = arquivosPasta ? `<span class="ok">Pasta do pedido: ${esc(sessao.pasta.nome)}</span>` : `<span class="suave">Sem pasta do pedido escolhida (etapa 4): as miniaturas vêm do MPCFill e não aparece o nome do arquivo.</span>`; };
  async function ler() {
    if (rodando) return;
    rodando = true;
    const btn = document.querySelector("#sep-ler");
    btn.disabled = true;
    estado.textContent = "";
    try {
      arquivosPasta = await indicePasta();
      aviso();
      desenhar();
      const lista = Separar.pedidos(pedido.fontes).filter((p) => !cache.has(p.chave));
      if (lista.length) {
        estado.textContent = `Buscando a cor de ${lista.length} carta(s) no Scryfall…`;
        await Separar.buscar(lista, { cache, progresso: (a, b) => { estado.textContent = `Buscando cores no Scryfall: ${a} de ${b}…`; } });
      }
      desenhar();
      const sem = Separar.pedidos(pedido.fontes).filter((p) => !cache.get(p.chave) || cache.get(p.chave).cor === "?").length;
      estado.innerHTML = sem ? `<span class="aviso">${sem} carta(s) não achadas no Scryfall: ficam em “Cor não encontrada”.</span>` : `<span class="ok">Cores conferidas no Scryfall.</span>`;
    } catch (e) { estado.innerHTML = `<span class="alerta">${esc(e.message || e)}</span> As cartas aparecem sem cor até funcionar.`; }
    finally { rodando = false; btn.disabled = false; }
  }
  document.querySelector("#sep-ler").onclick = ler;
  document.querySelector("#sep-mini").onchange = desenhar;
  det.addEventListener("toggle", () => { if (det.open) ler(); });
})();
