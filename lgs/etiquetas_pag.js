"use strict";
// Página /etiquetas: a fila e o remetente ficam só no localStorage deste navegador.
const $ = (s) => document.querySelector(s), CH = "etiquetas_v1", CHR = "etiquetas_remetente", CHS = "etiquetas_remetentes";
let fila = [], salvos = [];
function carregar() { try { const f = JSON.parse(localStorage.getItem(CH)); fila = Array.isArray(f) ? f : []; } catch { fila = []; } }
function carregarSalvos() { try { const s = JSON.parse(localStorage.getItem(CHS)); salvos = Array.isArray(s) ? s : []; } catch { salvos = []; } }
const salvar = () => localStorage.setItem(CH, JSON.stringify(fila));
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

function estado() {
  const n = fila.length, sem = !Etq.linhas($("#remetente").value).length, vazia = fila.some((p) => !Etq.linhas(p.texto).length);
  const f = Etq.folhas(fila), extra = f.flat().filter((e) => !e.num).length;
  $("#gerar").disabled = !n || sem || vazia; $("#esvaziar").disabled = !n;
  $("#estado-fila").textContent = !n ? "Nenhum pedido na fila. Clique no favorito com um pedido aberto na Liga." : sem ? "Preencha o remetente para gerar o PDF."
    : vazia ? "Há um destinatário em branco." : `${plural(n, "pedido", "pedidos")}: ${plural(f.length, "folha", "folhas")}${extra ? `, com ${plural(extra, "remetente extra", "remetentes extras")}` : ""}.`;
}
function mostrar() {
  $("#fila").replaceChildren(...fila.map((p) => {
    const li = document.createElement("li"), cab = document.createElement("div"), b = document.createElement("b"), x = document.createElement("button"), t = document.createElement("textarea");
    b.textContent = "Pedido #" + p.num; x.className = "peq"; x.textContent = "Tirar"; x.setAttribute("aria-label", "Tirar o pedido " + p.num);
    x.onclick = () => { carregar(); fila = fila.filter((q) => q.num !== p.num); salvar(); mostrar(); };
    t.rows = 6; t.value = p.texto; t.setAttribute("aria-label", "Destinatário do pedido " + p.num);
    t.oninput = () => { p.texto = t.value; salvar(); estado(); };
    cab.append(b, x); li.append(cab, t); return li;
  }));
  estado();
}
function receber() {
  if (!location.hash.startsWith("#p=")) return;
  const h = location.hash.slice(3); history.replaceState(null, "", location.pathname); // tira o endereço do cliente da barra
  try {
    const p = Etq.abrir(JSON.parse(decodeURIComponent(h)));
    if (fila.some((q) => q.num === p.num)) $("#aviso").textContent = `O pedido #${p.num} já estava na fila.`;
    else { fila.push(p); salvar(); $("#aviso").textContent = `Pedido #${p.num} entrou na fila. Pode fechar esta aba e abrir o próximo.`; }
  } catch (e) { $("#erro").textContent = e instanceof SyntaxError || e instanceof URIError ? "Não consegui ler o pedido. Volte à Liga e clique no favorito de novo." : e.message; }
}
prontoFavorito("/etiquetas", `${lerPedido.toString()};(${enviarPedido.toString()})(${JSON.stringify(siteFavorito("/etiquetas"))})`);
$("#marcador").onclick = (e) => { e.preventDefault(); $("#aviso").textContent = "Arraste o botão para a barra de favoritos. Clicar aqui não lê nada."; };
// ---- remetentes salvos
const igual = (a, b) => Etq.linhas(a).join("\n") === Etq.linhas(b).join("\n");
const mesmoNome = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function mostrarSalvos() {
  const t = $("#remetente").value, i = salvos.findIndex((r) => igual(r.texto, t));
  $("#r-lista").replaceChildren(new Option(!salvos.length ? "Nenhum remetente salvo" : "Escolha um remetente", ""), ...salvos.map((r, k) => new Option(r.nome, k)));
  $("#r-lista").value = i < 0 ? "" : String(i); $("#r-lista").disabled = !salvos.length;
  $("#r-tirar").disabled = i < 0; $("#r-salvar").hidden = i >= 0 || !Etq.linhas(t).length;
}
function usar(texto) { $("#remetente").value = texto; localStorage.setItem(CHR, texto); mostrarSalvos(); estado(); }
function guardar(r) {
  carregarSalvos(); const i = salvos.findIndex((x) => mesmoNome(x.nome, r.nome));
  i < 0 ? salvos.push(r) : (salvos[i] = r);
  localStorage.setItem(CHS, JSON.stringify(salvos)); usar(r.texto); $("#r-aviso").textContent = `Remetente "${r.nome}" salvo neste navegador.`;
}
function notaNome() { $("#r-nota").textContent = salvos.some((x) => mesmoNome(x.nome, $("#r-nome").value)) ? "Já existe um remetente com esse nome. Salvar vai substituir o antigo." : ""; }
function abrirModal(nome, texto) { carregarSalvos(); $("#r-nome").value = nome; $("#r-texto").value = texto; notaNome(); $("#r-modal").showModal(); $("#r-nome").focus(); }
// #r=: link que cadastra um remetente. Com nome já usado por outro endereço, pergunta antes de trocar.
function receberRemetente() {
  if (!location.hash.startsWith("#r=")) return;
  const h = location.hash.slice(3); history.replaceState(null, "", location.pathname);
  try {
    const r = Etq.abrirRemetente(JSON.parse(decodeURIComponent(h))), ja = salvos.find((x) => mesmoNome(x.nome, r.nome));
    ja && !igual(ja.texto, r.texto) ? abrirModal(r.nome, r.texto) : guardar(r);
  } catch { $("#erro").textContent = "Não consegui ler o remetente do link."; }
}
$("#remetente").value = localStorage.getItem(CHR) || "";
$("#remetente").oninput = () => { $("#r-aviso").textContent = ""; localStorage.setItem(CHR, $("#remetente").value); mostrarSalvos(); estado(); };
$("#r-lista").onchange = (e) => { $("#r-aviso").textContent = ""; e.target.value === "" ? mostrarSalvos() : usar(salvos[+e.target.value].texto); };
$("#r-novo").onclick = () => abrirModal("", "");
$("#r-salvar").onclick = () => abrirModal("", $("#remetente").value);
$("#r-nome").oninput = notaNome;
$("#r-cancelar").onclick = () => $("#r-modal").close();
$("#r-form").onsubmit = (e) => { try { guardar(Etq.abrirRemetente({ nome: $("#r-nome").value, texto: $("#r-texto").value })); } catch (x) { e.preventDefault(); $("#r-nota").textContent = x.message; } };
$("#r-tirar").onclick = () => {
  const r = salvos[+$("#r-lista").value]; carregarSalvos(); salvos = salvos.filter((x) => x.nome !== r.nome);
  localStorage.setItem(CHS, JSON.stringify(salvos)); mostrarSalvos(); $("#r-aviso").textContent = `"${r.nome}" saiu da lista. O texto continua na caixa até você trocar.`;
};
$("#esvaziar").onclick = () => { fila = []; salvar(); $("#aviso").textContent = "Fila esvaziada."; mostrar(); };
$("#gerar").onclick = () => {
  Etq.gerar(jspdf.jsPDF, fila, $("#remetente").value).save(`Etiquetas ${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.pdf`);
  $("#aviso").textContent = "PDF gerado. Imprima em tamanho real (100%) e esvazie a fila antes dos próximos pedidos.";
};
// outra aba mudou a fila ou o remetente
addEventListener("storage", (e) => { if (e.key === CH) { carregar(); mostrar(); } if (e.key === CHR) { $("#remetente").value = e.newValue || ""; mostrarSalvos(); estado(); } if (e.key === CHS) { carregarSalvos(); mostrarSalvos(); } });
addEventListener("hashchange", () => { carregar(); receber(); receberRemetente(); mostrar(); });
carregar(); carregarSalvos(); receber(); receberRemetente(); mostrarSalvos(); mostrar();
