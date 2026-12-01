"use strict";
// Visor de cartas compartilhado: grade e roleta com inclinação 3D, brilho, fundo desfocado e popup. Usado pela subpágina do cliente (/conferencia)
// e pelo Separar pedido de grupo. Cada item: {legenda, src(largura, tentativa), cor?}; "linhas" pode ter separadores {divisor, cor} (só na grade).
// Espera no documento: #bgart, #bgart2, #main, #meta e #modos. Devolve {destruir, meta}.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function criarVisor(opts) {
  const itens = opts.itens, linhas = opts.linhas || itens.map((it, k) => ({ ...it, k }));
  if (!opts.linhas) itens.forEach((it, k) => (it.k = k));
  const limpar = [];
  document.documentElement.classList.toggle("selecionavel", !!opts.selecionavel);
  const ouvir = (alvo, ev, fn, o) => { alvo.addEventListener(ev, fn, o); limpar.push(() => alvo.removeEventListener(ev, fn, o)); };
  const velho = $("#main"), main = velho.cloneNode(false); velho.replaceWith(main);   // sem os ouvintes de um visor anterior
  document.documentElement.classList.remove("rolagem", "travado");
  document.querySelectorAll("#modos button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === "grade")));
let modo = "grade";
const largura = () => (modo === "rolagem" ? 800 : 480);   // a carta grande precisa de mais pixels que a miniatura da grade
// fundo desfocado com a arte em foco (duas camadas, troca com fade)
let camada = 0, fundoId = "";
function fundo(figura) {
  const img = figura.querySelector("img"), id = img.dataset.k;
  if (id === fundoId) return;
  fundoId = id;
  const url = img.classList.contains("ok") && img.currentSrc ? img.currentSrc : itens[+id].src(200, 0);
  const novo = new Image();
  novo.onload = () => { if (fundoId !== id) return; const a = $(camada ? "#bgart" : "#bgart2"), b = $(camada ? "#bgart2" : "#bgart"); a.style.backgroundImage = `url(${url})`; a.classList.add("on"); b.classList.remove("on"); camada = 1 - camada; };
  novo.src = url;
}
function imagem(el) {
  if (el.dataset.ini) return; el.dataset.ini = "1";
  const img = el.querySelector("img"), id = img.dataset.k;
  let tent = 0;
  const carregar = () => { img.dataset.t = tent; img.src = itens[+id].src(tent === 1 ? Math.round(largura() * 0.75) : largura(), tent); };
  img.onload = () => { img.classList.add("ok"); const ar = img.naturalWidth / img.naturalHeight; if (ar > 0.5 && ar < 1.1) el.closest(".gc").style.setProperty("--ar", ar.toFixed(4)); };   // a moldura segue a proporção real da imagem (com sangria é ~0,735): nada é cortado
  img.onerror = () => { if (++tent < 3) setTimeout(carregar, 1200 * tent); else el.classList.add("falhou"); };
  carregar();
}


  let idx = 0;   // carta atual da roleta
  const meta = () => { $("#meta").textContent = opts.meta(modo, idx, itens.length, itens[idx] || {}); };
  meta();
  let k = 0;
  $("#main").innerHTML = `<div class="grid" id="grade">${linhas.map((i) => i.divisor ? `<div class="sep-div" data-cor="${esc(i.cor || "")}"><i style="background:${esc(i.cor || "#888")}"></i>${esc(i.divisor)}</div>` : (k = i.k, `<figure class="gc${i.sel ? " sel" : ""}"><div class="hit" tabindex="0" role="button"${opts.selecionavel ? ` aria-pressed="${i.sel ? "true" : "false"}"` : ""} aria-label="${esc(i.legenda || "Ver carta")}"><div class="tilt"><div class="img"><img alt="${esc(i.legenda)}" data-k="${k}" decoding="async" draggable="false"><div class="shine"></div><div class="glare"></div>${opts.selecionavel ? `<div class="chk" aria-hidden="true">✓</div>` : ""}</div></div></div>${i.legenda ? `<figcaption>${i.cor ? `<i class="dot" style="background:${esc(i.cor)}"></i>` : ""}${esc(i.legenda)}</figcaption>` : ""}</figure>`)).join("")}</div>`;
  // carrega só o que está perto da tela (centenas de imagens sem travar o Drive)
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); imagem(e.target); } }), { rootMargin: "600px" }) : null;
  document.querySelectorAll(".img").forEach((el) => { if (io) io.observe(el); else imagem(el); });
  const figuras = [...document.querySelectorAll(".gc")];
  fundo(figuras[0]);
  // entrada suave (escalonada) das cartas da grade
  let lote = 0;
  const ioVis = "IntersectionObserver" in window ? new IntersectionObserver((es) => { lote = 0; es.forEach((e) => { if (e.isIntersecting) { e.target.style.setProperty("--i", Math.min(lote++, 8)); e.target.classList.add("vis"); ioVis.unobserve(e.target); } }); }, { rootMargin: "0px 0px -4% 0px" }) : null;
  figuras.forEach((f) => (ioVis ? ioVis.observe(f) : f.classList.add("vis")));
  // inclinar a carta com o ponteiro (mouse, ou o dedo enquanto toca), com brilho; a de baixo do ponteiro também vira o fundo
  let ativa = null;
  const soltar = () => { if (!ativa) return; const t = ativa.querySelector(".tilt"); t.classList.remove("mov"); t.style.setProperty("--rx", "0deg"); t.style.setProperty("--ry", "0deg"); const g = ativa.closest(".gc"); if (g) g.classList.remove("fora"); ativa = null; };
  const mover = (e) => {
    const hit = e.target.closest && e.target.closest(".hit");
    if (!hit) return soltar();
    if (modo === "rolagem" && !hit.closest(".gc.cur") && !hit.closest(".pop")) return soltar();   // na roleta só a carta atual inclina
    if (hit !== ativa) { soltar(); ativa = hit; const g = hit.closest(".gc"); if (g) { g.classList.add("fora"); if (modo === "grade") fundo(g); } }
    const t = hit.querySelector(".tilt"), r = hit.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    t.classList.add("mov"); t.style.setProperty("--ry", (x * 16) + "deg"); t.style.setProperty("--rx", (-y * 14) + "deg");
    const im = hit.querySelector(".img"); im.style.setProperty("--sx", (100 - (x + 0.5) * 100) + "%"); im.style.setProperty("--gx", ((x + 0.5) * 100) + "%"); im.style.setProperty("--gy", ((y + 0.5) * 100) + "%");
  };
  const ligar = (el) => { el.addEventListener("pointermove", mover); el.addEventListener("pointerleave", soltar); el.addEventListener("pointercancel", soltar); el.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") soltar(); }); };
  ligar(main);
  ouvir(window, "scroll", () => { if (ativa && !matchMedia("(hover:hover)").matches) soltar(); }, { passive: true });

  // clicar numa carta abre ela sozinha, inteira e no tamanho da rolagem, sobre um véu preto leve; clicar fora, no X ou Esc fecha
  let aberta = null, voltarFoco = null;
  const fechar = () => {
    if (!aberta) return; const p = aberta; aberta = null; soltar();
    p.classList.remove("on"); setTimeout(() => p.remove(), 260);
    document.documentElement.classList.remove("travado"); document.removeEventListener("keydown", teclas);
    if (voltarFoco && voltarFoco.focus) voltarFoco.focus({ preventScroll: true });
  };
  const teclas = (e) => { if (e.key === "Escape") fechar(); else if (e.key === "Tab") { e.preventDefault(); const x = aberta && aberta.querySelector(".pop-x"); if (x) x.focus(); } };
  const abrir = (fig) => {
    if (aberta) return;
    const img = fig.querySelector("img"), im = fig.querySelector(".img"); if (!img.classList.contains("ok") || fig.querySelector(".img.falhou")) return;
    soltar(); voltarFoco = fig.querySelector(".hit");
    const p = document.createElement("div"); p.className = "pop"; p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-label", img.alt || "Carta");
    p.style.setProperty("--ar", fig.style.getPropertyValue("--ar") || ".716");
    p.innerHTML = `<div class="hit"><div class="tilt"><div class="img"><img alt="${esc(img.alt)}" draggable="false"><div class="shine"></div><div class="glare"></div></div></div></div>${img.alt ? `<div class="pop-leg">${esc(img.alt)}</div>` : ""}<button class="pop-x" aria-label="Fechar">✕</button>`;
    const grande = p.querySelector("img"); grande.src = img.currentSrc || img.src; grande.classList.add("ok");    // já mostra a versão carregada e troca pela grande quando chegar
    const nova = new Image(); nova.onload = () => { if (aberta === p) grande.src = nova.src; }; nova.src = itens[+img.dataset.k].src(1000, 0);
    p.addEventListener("click", (e) => { if (!e.target.closest(".hit")) fechar(); });   // qualquer clique fora da imagem (inclusive o X) fecha
    ligar(p);
    document.body.append(p); document.documentElement.classList.add("travado"); aberta = p;
    document.addEventListener("keydown", teclas);
    requestAnimationFrame(() => { p.classList.add("on"); p.querySelector(".pop-x").focus({ preventScroll: true }); });
    fundo(fig);
  };
  // ---------- roleta (modo Rolagem), como a do bot: a página não rola; cada giro do mouse anda UMA carta e a atual fica travada no centro ----------
  const N = figuras.length;
  const pintar = (f, i) => {
    const dd = i - idx, ad = Math.abs(dd);
    f.style.setProperty("--d", dd); f.style.setProperty("--s", dd === 0 ? 1 : dd > 0 ? (0.93 - 0.02 * dd).toFixed(2) : 0.9); f.style.setProperty("--o", dd === 0 ? 1 : dd === 1 ? 0.55 : 0);
    f.style.zIndex = 10 - Math.min(ad, 9);
    f.classList.toggle("cur", dd === 0); f.classList.toggle("perto", ad <= 1); f.classList.toggle("longe", ad > 3);
    if (ad <= 4) imagem(f.querySelector(".img"));
  };
  const camadas = (de = 0, ate = N - 1) => { for (let i = Math.max(0, de); i <= Math.min(N - 1, ate); i++) pintar(figuras[i], i); };
  const ir = (n) => {
    const novo = Math.min(N - 1, Math.max(0, idx + n)); if (novo === idx) return;
    const ant = idx; idx = novo; soltar(); camadas(Math.min(ant, novo) - 5, Math.max(ant, novo) + 5); fundo(figuras[idx]); meta();
  };
  let ultimaRoda = 0;
  ouvir(window, "wheel", (e) => {
    if (modo !== "rolagem") return; e.preventDefault();   // nada de rolar a página: só a roleta anda
    if (aberta || !e.deltaY) return; const agora = Date.now(); if (agora - ultimaRoda < 260) return; ultimaRoda = agora;
    ir(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  let ty = null;
  main.addEventListener("touchstart", (e) => { ty = e.touches[0].clientY; }, { passive: true });
  main.addEventListener("touchend", (e) => { if (ty == null || modo !== "rolagem" || aberta) { ty = null; return; } const dy = e.changedTouches[0].clientY - ty; ty = null; if (Math.abs(dy) > 40) ir(dy < 0 ? 1 : -1); }, { passive: true });
  ouvir(document, "keydown", (e) => {
    if (modo !== "rolagem" || aberta || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key; if (k === "ArrowDown" || k === "PageDown" || k === "ArrowRight") ir(1); else if (k === "ArrowUp" || k === "PageUp" || k === "ArrowLeft") ir(-1);
    else if (k === "Home") ir(-N); else if (k === "End") ir(N);
    else if (opts.selecionavel && (k === "Enter" || k === " ")) marcar(figuras[idx]); else return;
    e.preventDefault();
  });
  main.addEventListener("click", (e) => {
    const h = e.target.closest(".hit"); if (!h) return; const f = h.closest(".gc");
    if (modo === "rolagem") { if (!f.classList.contains("cur")) ir(figuras.indexOf(f) - idx); else if (opts.selecionavel) marcar(f); }   // na roleta a carta já está no tamanho cheio: sem popup; clicar na vizinha só a traz para o centro
    else if (opts.selecionavel) marcar(f); else abrir(f);
  });
  // seleção (Separar pedido de grupo): clicar, Enter ou Espaço marca/desmarca em vez de ampliar
  function marcar(f) {
    const it = itens[+f.querySelector("img").dataset.k];
    it.sel = !it.sel; f.classList.toggle("sel", it.sel);
    f.querySelector(".hit").setAttribute("aria-pressed", String(it.sel));
    if (opts.aoSelecionar) opts.aoSelecionar(it, it.sel);
  }
  main.addEventListener("keydown", (e) => { if (modo === "grade" && (e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("hit")) { e.preventDefault(); const f = e.target.closest(".gc"); if (opts.selecionavel) marcar(f); else abrir(f); } });
  const trocar = (m) => {
    if (m === modo) return; soltar();
    if (m === "rolagem") {   // começa pela carta da fileira mais perto do centro da tela (a mais à esquerda, em empate)
      const cy = innerHeight / 2, ds = figuras.map((f) => { f.classList.add("vis"); const r = f.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - cy); });
      const menor = Math.min(...ds); idx = ds.findIndex((x) => x <= menor + 12);   // a 1ª da fileira mais perto do centro (12 px de folga para o empate da mesma fileira)
    }
    modo = m; document.documentElement.classList.toggle("rolagem", m === "rolagem");
    document.querySelectorAll("#modos button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === m)));
    document.querySelectorAll(".img img[src]").forEach((im) => { im.src = itens[+im.dataset.k].src(largura(), +im.dataset.t || 0); });   // já carregadas: pede a versão do tamanho novo
    if (m === "rolagem") camadas();
    else { figuras.forEach((f) => { ["--d", "--s", "--o"].forEach((k) => f.style.removeProperty(k)); f.style.zIndex = ""; f.classList.remove("cur", "perto", "longe"); }); figuras[idx].scrollIntoView({ block: "center" }); }
    fundoId = ""; fundo(figuras[idx]); meta();
  };
  $("#modos").hidden = false;
  document.querySelectorAll("#modos button").forEach((b) => { b.onclick = () => trocar(b.dataset.modo); });
  ouvir(document, "contextmenu", (e) => e.preventDefault());

  return { meta, destruir() { limpar.forEach((f) => f()); if (aberta) fechar(); io && io.disconnect(); ioVis && ioVis.disconnect(); document.documentElement.classList.remove("rolagem", "travado"); } };
}
