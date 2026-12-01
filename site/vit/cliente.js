"use strict";
// Subpágina do cliente: lê a lista no Worker e mostra a grade/rolagem (visor.js). Só dá para trocar o modo, girar a roleta e, na grade, abrir uma carta sozinha (popup); nada mais.
const WORKER = "https://chelisplace-avisos.shrill-mountain-e326.workers.dev"; // endereço público (não é segredo)
const aviso = (t, d) => { $("#main").innerHTML = `<div class="aviso"><b>${esc(t)}</b>${esc(d || "")}</div>`; };

async function iniciar() {
  const slug = slugDoEndereco(location.pathname, location.search);
  if (!slug) return aviso("Vitrine não encontrada", "Confira o endereço que você recebeu.");
  let r, d;
  try { r = await fetch(`${WORKER}/vitrine/${encodeURIComponent(slug)}`, { cache: "no-store" }); d = await r.json().catch(() => ({})); }
  catch { return aviso("Sem conexão", "Não consegui carregar agora. Tente de novo em instantes."); }
  if (r.status === 410 || r.status === 404) return aviso("Esta vitrine não está mais no ar", "O prazo acabou. Peça um novo link.");
  if (!r.ok) return aviso("Não consegui abrir", "Tente de novo em instantes.");
  document.title = d.titulo; $("#titulo").textContent = d.titulo;
  const itens = d.itens.map((i) => ({ legenda: i.legenda, src: (w) => thumbUrl(i.id, w) }));
  const v = criarVisor({ itens, meta: (modo, idx, n) => `${modo === "rolagem" ? `${idx + 1} / ${n}` : `${n} ${n === 1 ? "imagem" : "imagens"}`} · no ar por ${quantoFalta(d.expira, Date.now())}` });
  const intervalo = setInterval(() => { if (Date.now() >= d.expira) { clearInterval(intervalo); v.destruir(); aviso("Esta vitrine não está mais no ar", "O prazo acabou. Peça um novo link."); $("#meta").textContent = ""; } else v.meta(); }, 30000);
}
iniciar();
