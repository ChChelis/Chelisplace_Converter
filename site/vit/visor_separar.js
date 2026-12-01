"use strict";
// Visor do Separar pedido de grupo: o mesmo visor da vitrine do cliente (visor.js), com troca de monte (XML/lista) e ordem por cor ou A–Z.
// A página /separar carrega este documento num iframe e chama mostrar(montes, {voltar, comPasta}).
const CORES = { W: "#f3ecd0", U: "#4a90e2", B: "#8a7f9a", R: "#e8553d", G: "#3fae6a", M: "#f2b84b", I: "#aab2c0", T: "#a0714a", "?": "#ff7a7a" };
const miniDrive = (id, w) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w}`;
const marcadas = new Set();   // `${monte}|${uid}`: sobrevive à troca de ordem/monte e ao reabrir a janela
let estado = { montes: [], monte: 0, ordem: "cor", comPasta: false, visor: null, voltar: () => {} };

// Fontes de imagem de uma carta, na ordem: arquivo da pasta do pedido, miniatura do MPCFill (pelo ID do XML), Scryfall.
function fonteDeImagem(it) {
  const L = [];
  if (it.arquivo && it.arquivo.url) L.push((w) => (/=s\d+$/.test(it.arquivo.url) ? it.arquivo.url.replace(/=s\d+$/, "=s" + w) : it.arquivo.url));
  if (it.id) L.push((w) => miniDrive(it.id, w));
  if (it.img) L.push((w) => (w > 300 ? it.img.replace("/small/", "/normal/") : it.img));
  return (w, t) => (L.length ? L[Math.min(t, L.length - 1)](w) : "");
}
const chaveSel = (uid) => `${estado.montes[estado.monte].titulo}|${uid}`;
function contador() {
  const m = estado.montes[estado.monte];
  const itens = m.grupos.flatMap((g) => g.itens), feitas = itens.filter((i) => marcadas.has(chaveSel(i.uid)));
  const n = feitas.reduce((a, i) => a + i.qtd, 0), pct = m.total ? Math.round((100 * n) / m.total) : 0;
  const el = $("#sel"); el.textContent = `Separadas ${n} de ${m.total} · ${feitas.length} de ${itens.length} distintas`;
  el.style.setProperty("--pct", pct + "%"); el.classList.toggle("completo", m.total > 0 && n === m.total);
}
function itemVisor(it, g) {
  let leg = `${it.qtd > 1 ? it.qtd + "× " : ""}${it.nome}`;
  if (it.versos.length) leg += ` (verso: ${it.versos.join(", ")})`;
  if (it.pendente) leg += " · aguarda imagem";
  if (estado.comPasta && it.id && !it.arquivo) leg += " · sem arquivo na pasta";
  return { uid: it.uid, qtd: it.qtd, sel: marcadas.has(chaveSel(it.uid)), legenda: leg, cor: CORES[g.cor], corRotulo: g.rotulo, nome: it.nome, src: fonteDeImagem(it) };
}
function desenhar() {
  const m = estado.montes[estado.monte];
  if (estado.visor) estado.visor.destruir();
  let linhas = [], itens = [];
  if (estado.ordem === "cor") {
    for (const g of m.grupos) {
      linhas.push({ divisor: `${g.rotulo} · ${g.total} carta(s)`, cor: CORES[g.cor] });
      for (const it of g.itens) { const x = itemVisor(it, g); x.k = itens.length; itens.push(x); linhas.push(x); }
    }
  } else {
    const todos = m.grupos.flatMap((g) => g.itens.map((it) => itemVisor(it, g)));
    todos.sort((a, b) => Separar.sa(a.nome).localeCompare(Separar.sa(b.nome), "pt"));
    todos.forEach((x, k) => { x.k = k; });
    itens = todos; linhas = todos;
  }
  $("#titulo").textContent = m.titulo; contador();
  estado.visor = criarVisor({ itens, linhas, selecionavel: true, aoSelecionar: (it, sel) => { sel ? marcadas.add(chaveSel(it.uid)) : marcadas.delete(chaveSel(it.uid)); contador(); }, meta: (modo, idx, n, it) => (modo === "rolagem" ? `${idx + 1} / ${n}${it && it.corRotulo ? " · " + it.corRotulo : ""}` : `${m.total} slot(s) · ${itens.length} distinta(s)`) + ` · ${estado.ordem === "cor" ? "por cor" : "A–Z"}` });
}
window.mostrar = (montes, { voltar, comPasta }) => {
  estado = { ...estado, montes, monte: 0, comPasta: !!comPasta, voltar };
  $("#monte").innerHTML = montes.map((m, i) => `<option value="${i}">${i + 1}. ${esc(m.titulo)} (${m.total})</option>`).join("");
  $("#monte").hidden = montes.length < 2;
  desenhar();
};
$("#monte").onchange = () => { estado.monte = +$("#monte").value; desenhar(); };
document.querySelectorAll("#ordem button").forEach((b) => (b.onclick = () => { estado.ordem = b.dataset.ordem; document.querySelectorAll("#ordem button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); desenhar(); }));
$("#voltar").onclick = () => estado.voltar();
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector(".pop")) estado.voltar(); });
