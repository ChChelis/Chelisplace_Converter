"use strict";
// Peças comuns das páginas avulsas (Separar pedido de grupo e Vitrine do cliente): sem o motor Python e sem a pipeline de pedidos.
// Usa o mesmo Client ID do Google que a página de pedidos já guarda neste navegador (mesmo endereço), então basta um clique em "Entrar".
const $ = (s) => document.querySelector(s);
const IMG = /\.(jpe?g|png|webp)$/i;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const guardado = { ler: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, gravar: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

(() => {
  const campo = $("#drive-id");
  if (!campo) return;
  campo.value = guardado.ler("drive-client-id");
  const estado = (txt, ok) => { $("#drive-estado").textContent = txt; $("#drive-sair").hidden = !ok; $("#drive-entrar").disabled = ok; document.dispatchEvent(new CustomEvent("drive-estado", { detail: ok })); };
  $("#drive-entrar").addEventListener("click", async () => {
    const id = campo.value.trim();
    $("#drive-erro").textContent = "";
    if (!id) { $("#drive-erro").textContent = "Cole o Client ID do Google antes de entrar."; $("#drive").open = true; return; }
    guardado.gravar("drive-client-id", id);
    try { await Drive.entrar(id, true); await Drive.raiz(); estado("conectado", true); } catch (e) { $("#drive-erro").textContent = e.message; estado("desconectado", false); }
  });
  $("#drive-sair").addEventListener("click", () => { Drive.sair(); estado("desconectado", false); });
  if (!campo.value) $("#drive").open = true;
})();
