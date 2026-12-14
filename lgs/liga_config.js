"use strict";
// Página /relatorioliga-config: edita a configuração do relatório (localStorage "liga_config"); valida com Liga.configurar.
const $ = (s) => document.querySelector(s);
const lista = (t) => String(t).split(/[,\s;]+/).filter(Boolean).map(Number);
let logo = "";

function carregar() {
  let c;
  try { c = Liga.configurar(JSON.parse(localStorage.getItem("liga_config"))); } catch { c = Liga.configurar(null); }
  $("#limite").value = c.limite; $("#baixo").value = c.limiteBulkBaixo; $("#resumo").value = c.descontoResumo;
  $("#balto").value = c.descontoBulkAlto; $("#bbaixo").value = c.descontoBulkBaixo;
  $("#descontos").value = c.descontos.join(", "); $("#extras").value = c.extras.join(", "); $("#cor").value = c.corCabecalho;
  logo = c.logo; mostrarLogo();
}
function mostrarLogo() { $("#logo-previa").hidden = $("#logo-tirar").hidden = !logo; if (logo) $("#logo-previa").src = logo; }

$("#logo").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {   // reduz para no máximo 600 px de largura e grava como PNG
    const k = document.createElement("canvas"), e = Math.min(1, 600 / img.naturalWidth);
    k.width = Math.round(img.naturalWidth * e); k.height = Math.round(img.naturalHeight * e);
    k.getContext("2d").drawImage(img, 0, 0, k.width, k.height);
    logo = k.toDataURL("image/png"); URL.revokeObjectURL(url); mostrarLogo();
  };
  img.onerror = () => { $("#erro").textContent = "Não consegui abrir essa imagem."; };
  img.src = url;
});
$("#logo-tirar").addEventListener("click", () => { logo = ""; $("#logo").value = ""; mostrarLogo(); });
$("#salvar").addEventListener("click", () => {
  const bruto = { limite: parseFloat($("#limite").value), limiteBulkBaixo: parseFloat($("#baixo").value), descontoResumo: +$("#resumo").value,
    descontoBulkAlto: +$("#balto").value, descontoBulkBaixo: +$("#bbaixo").value, descontos: lista($("#descontos").value), extras: lista($("#extras").value),
    corCabecalho: $("#cor").value, logo };
  const pct = (n) => Number.isInteger(n) && n >= 0 && n <= 100;
  const ok = bruto.limite > 0 && bruto.limiteBulkBaixo >= 0 && [bruto.descontoResumo, bruto.descontoBulkAlto, bruto.descontoBulkBaixo].every(pct)
    && [bruto.descontos, bruto.extras].every((l) => l.length > 0 && l.length <= 12 && l.every(pct));
  if (!ok) { $("#erro").textContent = "Algum valor é inválido (percentuais são inteiros de 0 a 100; limite maior que zero; as listas não podem ficar vazias)."; return; }
  const c = Liga.configurar(bruto);
  $("#erro").textContent = "";
  localStorage.setItem("liga_config", JSON.stringify(c)); carregar(); $("#estado").textContent = "Salvo.";
});
$("#padrao").addEventListener("click", () => { localStorage.removeItem("liga_config"); carregar(); $("#estado").textContent = "Valores de fábrica restaurados."; });
carregar();
