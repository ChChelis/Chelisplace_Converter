"use strict";
// Página avulsa "Separar pedido de grupo": XMLs e listas próprios, sem a pipeline de pedidos. Lógica pura em separar.js.
(() => {
  const miniUrl = (id) => `https://drive.google.com/thumbnail?id=${id}&sz=w200`;
  const cache = new Map();           // chave da carta -> {cor, img} (Scryfall); vale enquanto a aba estiver aberta
  const fontes = [];                 // {titulo, origem, frentes, versos}
  let pasta = null;                  // {nome, itens:[{nome, caminho, thumb, ler}]} ou null
  let urlsLocais = [], rodando = false;
  const CORES_CSS = { W: "#f3ecd0", U: "#4a90e2", B: "#8a7f9a", R: "#e8553d", G: "#3fae6a", M: "#f2b84b", I: "#aab2c0", T: "#a0714a", "?": "#ff7a7a" };
  const erro = (t) => { $("#s-erro").textContent = t || ""; };

  // ---------- entrada ----------
  function addFonte(f) {
    if (!f.frentes.length) { erro(`“${f.titulo}” não tem nenhuma carta.`); return; }
    fontes.push(f); erro(""); renderFontes();
  }
  function renderFontes() {
    $("#s-fontes").innerHTML = fontes.map((f, i) => `<div class="fonte"><b>${esc(f.titulo)}</b><span class="suave">${f.frentes.length} frente(s)${f.versos.length ? " + " + f.versos.length + " verso(s)" : ""}</span><button class="peq" data-rm="${i}">Remover</button></div>`).join("");
    $("#s-fontes").querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { fontes.splice(+b.dataset.rm, 1); renderFontes(); }));
  }
  $("#s-xml").onchange = async (e) => {
    for (const arq of e.target.files) {
      try { const r = lerXmlMpc(await arq.arrayBuffer()); addFonte({ titulo: arq.name, origem: "xml", frentes: r.frentes, versos: r.versos }); }
      catch (x) { erro(`${arq.name}: ${x.message}`); }
    }
    e.target.value = "";
  };
  $("#s-txt").onchange = async (e) => {
    for (const arq of e.target.files) addFonte({ titulo: "Decklist: " + arq.name, origem: "lista", frentes: lerLista(await arq.text()), versos: [] });
    e.target.value = "";
  };
  $("#s-lista-add").onclick = () => {
    const nome = $("#s-lista-nome").value.trim() || "Lista " + (fontes.filter((f) => f.origem === "lista").length + 1);
    addFonte({ titulo: nome, origem: "lista", frentes: lerLista($("#s-lista").value), versos: [] });
    if (fontes.length && fontes[fontes.length - 1].titulo === nome) { $("#s-lista").value = ""; $("#s-lista-nome").value = ""; }
  };

  // ---------- pasta do pedido (Drive ou computador), só leitura ----------
  const trocarOrigem = () => { const pc = document.querySelector("input[name=s-origem]:checked").value === "pc"; $("#s-drive").hidden = pc; $("#s-pc").hidden = !pc; pronta(); };
  document.querySelectorAll("input[name=s-origem]").forEach((r) => (r.onchange = trocarOrigem));
  let handlePc = null;
  const pronta = () => { const pc = document.querySelector("input[name=s-origem]:checked").value === "pc"; $("#s-pasta-ler").disabled = pc ? !handlePc : !$("#s-pedido").value; };
  $("#s-pedido").onchange = pronta;
  $("#s-ler-pedidos").onclick = async () => {
    const est = $("#s-pasta-estado"); est.textContent = "";
    if (!Drive.conectado()) { est.textContent = "Entre com o Google no alto da página."; return; }
    est.textContent = "Lendo a pasta de pedidos…";
    try {
      const l = await Drive.pedidos();
      $("#s-pedido").innerHTML = `<option value="">Escolha o pedido</option>` + l.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
      est.textContent = l.length ? "" : `Nenhuma pasta dentro de “${Drive.NOME_RAIZ}”.`; pronta();
    } catch (e) { est.textContent = e.message; }
  };
  $("#s-pasta-pc").onclick = async () => {
    if (!window.showDirectoryPicker) { $("#s-pasta-estado").textContent = "Este navegador não escolhe pasta: use Chrome ou Edge, ou o Google Drive."; return; }
    try { handlePc = await showDirectoryPicker(); $("#s-pasta-estado").textContent = handlePc.name; pronta(); } catch {}
  };
  $("#s-pasta-ler").onclick = async () => {
    const est = $("#s-pasta-estado"), pc = document.querySelector("input[name=s-origem]:checked").value === "pc";
    est.textContent = "Lendo a pasta…"; $("#s-pasta-ler").disabled = true;
    try {
      const itens = [];
      if (pc) {
        const varrer = async (dir, caminho, nivel) => { for await (const [n, h] of dir.entries()) { if (h.kind === "file" && IMG.test(n)) itens.push({ nome: n, caminho, ler: () => h.getFile() }); else if (h.kind === "directory" && nivel < 4) await varrer(h, caminho ? caminho + "/" + n : n, nivel + 1); } };
        await varrer(handlePc, "", 1); pasta = { nome: handlePc.name, itens };
      } else {
        const id = $("#s-pedido").value, nome = $("#s-pedido").selectedOptions[0].textContent;
        const varrer = async (pai, caminho, nivel) => { for (const f of await Drive.listar(pai)) { if (f.mimeType === Drive.PASTA) { if (nivel < 4) await varrer(f.id, caminho ? caminho + "/" + f.name : f.name, nivel + 1); } else if (f.mimeType.startsWith("image/") || IMG.test(f.name)) itens.push({ nome: f.name, caminho, thumb: f.thumbnailLink || "" }); } };
        await varrer(id, "", 1); pasta = { nome, itens };
      }
      est.innerHTML = `<span class="ok">${esc(pasta.nome)}: ${itens.length} imagem(ns)</span>`;
    } catch (e) { pasta = null; est.textContent = e.message; }
    pronta();
  };

  async function indicePasta() {
    urlsLocais.forEach((u) => URL.revokeObjectURL(u)); urlsLocais = [];
    if (!pasta) return null;
    const ids = new Set(fontes.flatMap((f) => f.frentes.map((c) => c.id).filter(Boolean)));
    const m = new Map();
    for (const it of pasta.itens) {
      const id = idDoNomeArquivo(it.nome);
      if (!id || !ids.has(id) || m.has(id)) continue;
      let url = it.thumb ? it.thumb.replace(/=s\d+$/, "=s220") : "";
      if (!url && it.ler) { try { url = URL.createObjectURL(await it.ler()); urlsLocais.push(url); } catch { url = ""; } }
      m.set(id, { nome: it.nome, em: it.caminho || "raiz", url });
    }
    return m;
  }

  // ---------- tela ----------
  let arquivosPasta = null;
  const rotuloVerso = (v) => (v.length ? `<span class="suave"> · verso: ${v.map(esc).join(", ")}</span>` : "");
  const miniatura = (it) => {
    const principal = (it.arquivo && it.arquivo.url) || (it.id ? miniUrl(it.id) : it.img);
    const reservas = [it.id && it.arquivo && it.arquivo.url ? miniUrl(it.id) : "", it.img].filter((u) => u && u !== principal);
    return principal ? `<img loading="lazy" src="${esc(principal)}" ${reservas.length ? `data-fb="${esc(reservas.join(" "))}"` : ""} alt="">` : `<span class="sep-sem">sem imagem</span>`;
  };
  const nomeArq = (it) => (it.arquivo ? `<span class="sep-arq">${esc(it.arquivo.nome)}${it.arquivo.em !== "raiz" ? ` · ${esc(it.arquivo.em)}` : ""}</span>` : it.id && arquivosPasta ? `<span class="sep-falta">sem arquivo na pasta</span>` : "");
  function desenhar() {
    const corpo = $("#sep-corpo"), comMini = $("#sep-mini").checked;
    const montes = Separar.montar(fontes, cache, undefined, arquivosPasta);
    if (!montes.length) { corpo.innerHTML = `<p class="suave">Traga ao menos um XML ou uma lista.</p>`; return; }
    corpo.innerHTML = montes.map((m, n) => `<section class="sep-monte"><h3>${n + 1}. ${esc(m.titulo)} <span class="suave">· ${m.total} slot(s)</span>${arquivosPasta && m.semArquivo ? ` <span class="sep-falta">· ${m.semArquivo} sem arquivo na pasta</span>` : ""}</h3>` +
      m.grupos.map((g) => `<details class="sep-cor" open><summary><i style="background:${CORES_CSS[g.cor]}"></i><b>${esc(g.rotulo)}</b> <span class="suave">· ${g.total} carta(s), ${g.itens.length} distinta(s)</span></summary>` +
        (comMini ? `<div class="sep-grade">${g.itens.map((it) => `<figure>${miniatura(it)}<figcaption>${it.qtd > 1 ? `<b>${it.qtd}×</b> ` : ""}${esc(it.nome)}${it.pendente ? ` <span class="suave">(aguarda imagem)</span>` : ""}${rotuloVerso(it.versos)}${nomeArq(it)}</figcaption></figure>`).join("")}</div>`
          : `<ul class="sep-lista">${g.itens.map((it) => `<li>${it.qtd > 1 ? `<b>${it.qtd}×</b> ` : ""}${esc(it.nome)}${rotuloVerso(it.versos)}${nomeArq(it)}</li>`).join("")}</ul>`) + `</details>`).join("") + `</section>`).join("");
    corpo.querySelectorAll("img[data-fb]").forEach((im) => im.addEventListener("error", function again() { const f = (im.dataset.fb || "").split(" ").filter(Boolean); if (!f.length) return; im.src = f.shift(); im.dataset.fb = f.join(" "); if (f.length) im.addEventListener("error", again, { once: true }); }, { once: true }));
  }
  async function separar() {
    if (rodando) return;
    if (!fontes.length) { $("#sep-estado").innerHTML = `<span class="aviso">Traga ao menos um XML ou uma lista.</span>`; return; }
    rodando = true; $("#sep-ler").disabled = true; $("#sep-estado").textContent = "";
    try {
      arquivosPasta = await indicePasta();
      $("#sep-pasta").innerHTML = arquivosPasta ? `<span class="ok">Pasta: ${esc(pasta.nome)}</span>` : `<span class="suave">Sem pasta: miniaturas do MPCFill e sem nome de arquivo.</span>`;
      desenhar();
      const lista = Separar.pedidos(fontes).filter((p) => !cache.has(p.chave));
      if (lista.length) await Separar.buscar(lista, { cache, progresso: (a, b) => { $("#sep-estado").textContent = `Buscando cores no Scryfall: ${a} de ${b}…`; } });
      desenhar();
      const sem = Separar.pedidos(fontes).filter((p) => !cache.get(p.chave) || cache.get(p.chave).cor === "?").length;
      $("#sep-estado").innerHTML = sem ? `<span class="aviso">${sem} carta(s) não achadas no Scryfall: ficam em “Cor não encontrada”.</span>` : `<span class="ok">Cores conferidas no Scryfall.</span>`;
    } catch (e) { $("#sep-estado").innerHTML = `<span class="alerta">${esc(e.message || e)}</span> As cartas aparecem sem cor até funcionar.`; }
    finally { rodando = false; $("#sep-ler").disabled = false; }
  }
  $("#sep-ler").onclick = separar;
  $("#sep-mini").onchange = () => { if (fontes.length) desenhar(); };
})();
