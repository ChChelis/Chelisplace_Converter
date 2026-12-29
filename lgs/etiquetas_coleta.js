"use strict";
// Favorito "Etiqueta de envio": roda no pedido aberto do painel da loja na Liga e manda nome e endereço para a página /etiquetas.
// Só lê o pedido aberto. Telefone, CPF e e-mail não são levados. As duas funções são serializadas com toString(): nada de fora.

// Texto cru do pedido. A arrumação fica na página, para melhorar sem reinstalar o favorito.
function lerPedido(doc) {
  const caixa = doc.querySelector("#box-endereco-original"), txt = (e) => (e ? e.textContent : "").replace(/\s+/g, " ").trim();
  const num = ((doc.querySelector(".order-number") || doc.querySelector(".panel-order--number") || {}).textContent || "").match(/#(\d+)/);
  if (!caixa || !num) return { erro: "Abra um pedido no painel da loja (a página com o número e o Endereço do Cliente) e clique no favorito de novo." };
  const cep = [...caixa.querySelectorAll(".user-cep")].map(txt).find((t) => /^CEP/i.test(t)), end = caixa.querySelector(".user-address");
  if (!cep || !end) return { erro: "O pedido #" + num[1] + " não tem endereço de entrega. Deve ser retirada na loja." };
  const nome = caixa.querySelector(".user-name").cloneNode(true); nome.querySelectorAll(".user-nick").forEach((e) => e.remove());
  const e = end.cloneNode(true); e.querySelectorAll("br").forEach((b) => b.replaceWith("\u0001"));
  return { num: num[1], nome: txt(nome), end: e.textContent.split("\u0001").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean), cep: cep.replace(/^CEP\W*/i, "") };
}

function enviarPedido(SITE) {
  const aviso = (t) => {
    document.getElementById("__etq")?.remove();
    const d = document.createElement("div"); d.id = "__etq"; d.setAttribute("role", "alert"); d.textContent = t; d.onclick = () => d.remove();
    d.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;max-width:360px;background:#10131a;color:#eef0f5;font:15px/1.45 system-ui,sans-serif;padding:14px 16px;border:1px solid #f2b84b;border-radius:12px;box-shadow:0 8px 30px #000c;cursor:pointer";
    document.body.append(d);
  };
  try {
    if (!/(^|\.)liga(lorcana|magic)\.com\.br$/.test(location.hostname)) return aviso("Este favorito funciona no pedido aberto na LigaLorcana ou na LigaMagic.");
    const p = lerPedido(document); if (p.erro) return aviso(p.erro);
    const url = SITE + "#p=" + encodeURIComponent(JSON.stringify(p));
    if (!window.open(url, "_blank")) location.href = url;
  } catch (e) { aviso("Não consegui ler este pedido. Copie esta mensagem e peça conserto: " + (e && e.message || e)); }
}
if (typeof module !== "undefined") module.exports = { lerPedido, enviarPedido };
