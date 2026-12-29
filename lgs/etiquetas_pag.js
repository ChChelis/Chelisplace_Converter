"use strict";
// Página /etiquetas: a fila e o remetente ficam só no localStorage deste navegador.
const $ = (s) => document.querySelector(s), CH = "etiquetas_v1", CHR = "etiquetas_remetente";
let fila = [];
function carregar() { try { const f = JSON.parse(localStorage.getItem(CH)); fila = Array.isArray(f) ? f : []; } catch { fila = []; } }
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
$("#marcador").href = "javascript:" + encodeURIComponent(`${lerPedido.toString()};(${enviarPedido.toString()})(${JSON.stringify(location.origin + "/etiquetas")})`);
$("#marcador").onclick = (e) => { e.preventDefault(); $("#aviso").textContent = "Arraste o botão para a barra de favoritos. Clicar aqui não lê nada."; };
$("#remetente").value = localStorage.getItem(CHR) || "";
$("#remetente").oninput = () => { localStorage.setItem(CHR, $("#remetente").value); estado(); };
$("#esvaziar").onclick = () => { fila = []; salvar(); $("#aviso").textContent = "Fila esvaziada."; mostrar(); };
$("#gerar").onclick = () => {
  Etq.gerar(jspdf.jsPDF, fila, $("#remetente").value).save(`Etiquetas ${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.pdf`);
  $("#aviso").textContent = "PDF gerado. Imprima em tamanho real (100%) e esvazie a fila antes dos próximos pedidos.";
};
// outra aba mudou a fila ou o remetente
addEventListener("storage", (e) => { if (e.key === CH) { carregar(); mostrar(); } if (e.key === CHR) { $("#remetente").value = e.newValue || ""; estado(); } });
addEventListener("hashchange", () => { carregar(); receber(); mostrar(); });
carregar(); receber(); mostrar();
