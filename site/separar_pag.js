"use strict";
// Página avulsa "Separar pedido de grupo": XMLs e listas próprios, sem a pipeline de pedidos. Lógica pura em separar.js.
(() => {
  const cache = new Map();           // chave da carta -> {cor, img} (Scryfall); vale enquanto a aba estiver aberta
  const fontes = [];                 // {titulo, origem, frentes, versos}
  let pasta = null;                  // {nome, itens:[{nome, caminho, thumb, ler}]} ou null
  let urlsLocais = [], rodando = false;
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

  // Lorcana: as cartas e a tinta vêm do Lorcast; a tinta já entra no cache (nenhuma consulta ao Scryfall)
  async function addLorcana(entrada, titulo) {
    const est = $("#s-lorcana-estado"); est.textContent = ""; erro("");
    const det = Lorcana.detectar(entrada);
    if (!det.linhas.length) { erro("Não achei cartas: cole o link do duels.ink, uma lista (“4 Elsa - Spirit of Winter”) ou escolha a página da LigaLorcana salva."); return false; }
    const buscar = async (u) => { const x = await fetch(u); if (!x.ok) { const e = new Error("Lorcast " + x.status); e.status = x.status; throw e; } return x.json(); };
    let res;
    try { res = await Lorcana.resolver(det.linhas, buscar, { aoProgredir: (a, b) => { est.textContent = `Consultando o Lorcast: ${a} de ${b}…`; } }); }
    catch (e) { est.textContent = ""; erro("Não consegui consultar o Lorcast: " + e.message); return false; }
    const f = Lorcana.fonteDe(res);
    for (const c of f.frentes) if (!c.pendente) cache.set(Separar.chaveCarta(c), Separar.infoLorcana(c));
    addFonte({ titulo, origem: "lorcana", jogo: "lorcana", frentes: f.frentes, versos: [] });
    est.innerHTML = f.ruins.length ? `<span class="aviso">${f.ruins.length} linha(s) o Lorcast não achou: ficam em “Cor não encontrada”.</span>` : `<span class="ok">${f.frentes.length} carta(s).</span>`;
    return true;
  }
  const nomeLorcana = () => $("#s-lorcana-nome").value.trim() || "Lorcana " + (fontes.filter((f) => f.origem === "lorcana").length + 1);
  $("#s-lorcana-add").onclick = async () => { if (await addLorcana($("#s-lorcana").value, nomeLorcana())) { $("#s-lorcana").value = ""; $("#s-lorcana-nome").value = ""; } };
  $("#s-lorcana-arq").onchange = async (e) => {
    const arqs = Array.from(e.target.files); e.target.value = "";
    for (const arq of arqs) await addLorcana(await arq.text(), arq.name.replace(/\.html?$/i, ""));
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

  // ---------- visualização (iframe com o mesmo visor da vitrine do cliente) ----------
  let montes = [], comPasta = false;
  async function abrirVisor() {
    let f = $("#visor");
    if (!f) {
      f = Object.assign(document.createElement("iframe"), { id: "visor", src: "/vit/visor.html", title: "Visualização" });
      f.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:50;background:#08090c";
      document.body.append(f);
      await new Promise((r) => f.addEventListener("load", r, { once: true }));
    }
    f.hidden = false; document.documentElement.style.overflow = "hidden";
    f.contentWindow.mostrar(montes, { comPasta, voltar: () => { f.hidden = true; document.documentElement.style.overflow = ""; $("#sep-ler").focus(); } });
    f.contentWindow.focus();
  }
  async function separar() {
    if (rodando) return;
    if (!fontes.length) { $("#sep-estado").innerHTML = `<span class="aviso">Traga ao menos um XML ou uma lista.</span>`; return; }
    rodando = true; $("#sep-ler").disabled = true; $("#sep-estado").textContent = "";
    try {
      const arquivosPasta = await indicePasta();
      comPasta = !!arquivosPasta;
      $("#sep-pasta").innerHTML = arquivosPasta ? `<span class="ok">Pasta: ${esc(pasta.nome)}</span>` : `<span class="suave">Sem pasta: miniaturas do MPCFill e sem nome de arquivo.</span>`;
      const lista = Separar.pedidos(fontes).filter((p) => !cache.has(p.chave));
      let aviso = "";
      if (lista.length) {
        try { await Separar.buscar(lista, { cache, progresso: (a, b) => { $("#sep-estado").textContent = `Buscando cores no Scryfall: ${a} de ${b}…`; } }); }
        catch (e) { aviso = `${e.message || e} As cartas sem cor ficam em “Cor não encontrada”.`; }
      }
      montes = Separar.montar(fontes, cache, undefined, arquivosPasta);
      const sem = Separar.pedidos(fontes).filter((p) => !cache.get(p.chave) || cache.get(p.chave).cor === "?").length;
      $("#sep-estado").innerHTML = aviso ? `<span class="alerta">${esc(aviso)}</span>` : sem ? `<span class="aviso">${sem} carta(s) sem cor: ficam em “Cor não encontrada”.</span>` : `<span class="ok">${fontes.every((f) => f.jogo === "lorcana") ? "Tintas conferidas no Lorcast." : "Cores conferidas no Scryfall."}</span>`;
      $("#sep-abrir").hidden = false;
      await abrirVisor();
    } catch (e) { $("#sep-estado").innerHTML = `<span class="alerta">${esc(e.message || e)}</span>`; }
    finally { rodando = false; $("#sep-ler").disabled = false; }
  }
  $("#sep-ler").onclick = separar;
  $("#sep-abrir").onclick = abrirVisor;
})();
