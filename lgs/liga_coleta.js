"use strict";
// Coleta da LigaMagic (bookmarklet). Roda DENTRO da página da Liga, no navegador do usuário (fora dele a Liga responde 403).
// Lê todas as páginas da coleção (menor preço, modo imagens), comprime o JSON e o entrega à página /relatorioliga pelo fragmento da URL (#d=...),
// que nunca vai ao servidor. `coletaLiga` é serializada com toString(): não pode usar nada de fora dela.
// Lê as cartas de um documento da coleção (modo imagens) e acrescenta em `rows`. Serve ao favorito e ao "colar o código-fonte".
function lerCartas(doc, rows, base) {
  doc.querySelectorAll("div.box[id^=cc_card_]").forEach((b) => {
    const t = (s) => b.querySelector(s)?.textContent.trim() || "";
    const m = b.querySelector('.col-prices[title*="Compra"]')?.textContent.match(/R\$\s*([\d.]+,\d\d)/);
    const img = b.querySelector(".col-img img");
    const href = b.querySelector(".col-subheader a")?.getAttribute("href") || "";
    const q = b.querySelector(".col-header")?.textContent.match(/(\d+)x/);
    if (!q) throw new Error("carta sem quantidade (a página da Liga mudou?)");
    rows.push({
      q: +q[1], pt: t(".col-header a[target=_blank]"), en: t(".col-subheader a"),
      ed: new URL(href, base).searchParams.get("ed") || "", ex: t(".col-extras"),
      v: m ? +m[1].replace(/\./g, "").replace(",", ".") : null,
      img: img?.getAttribute("data-src") || img?.getAttribute("src") || "",
    });
  });
}
// `coletaLiga` e `lerCartas` são serializadas com toString() no favorito: `coletaLiga` não pode usar nada de fora, além de `lerCartas`.
async function coletaLiga(SITE) {
  const id = new URL(location.href).searchParams.get("id");
  if (!/(ligamagic|ligalorcana)\.com\.br$/.test(location.hostname) || !id || !/^\d+$/.test(id)) { alert("Abra a página de uma coleção da LigaMagic ou da LigaLorcana (…?view=colecao/colecao&id=…) e clique de novo."); return; }
  document.getElementById("__liga_ui")?.remove();
  const ui = document.createElement("div");
  ui.id = "__liga_ui";
  ui.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;background:#10131a;color:#eef0f5;font:14px system-ui,sans-serif;padding:12px 16px;border:1px solid #f2b84b;border-radius:10px;box-shadow:0 4px 20px #000a;max-width:320px";
  document.body.appendChild(ui);
  const dizer = (t) => { ui.textContent = t; };
  const fechar = document.createElement("a");
  fechar.textContent = "×"; fechar.href = "#"; fechar.style.cssText = "position:absolute;top:2px;right:8px;color:#8d95a8;text-decoration:none;font-size:18px";
  fechar.onclick = (e) => { e.preventDefault(); ui.remove(); };

  const rows = [];
  const buscar = async (url) => {
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const cs = (r.headers.get("content-type") || "").match(/charset=([\w-]+)/)?.[1] || document.characterSet;
    return new DOMParser().parseFromString(new TextDecoder(cs).decode(await r.arrayBuffer()), "text/html");
  };
  const ler = (doc) => lerCartas(doc, rows, location.href);
  try {
    const u = new URL("/", location.origin);
    u.search = new URLSearchParams({ view: "colecao/colecao", id, orderBy: "8", modoExibicao: "2" });
    dizer("Lendo a página 1…");
    const doc1 = await buscar(u.href);
    const links = [...doc1.querySelectorAll(".col-pagination a")].map((a) => new URL(a.getAttribute("href"), location.href).href).filter((h) => /[?&]page=\d+/.test(h));
    const pages = Math.max(1, ...links.map((h) => +h.match(/[?&]page=(\d+)/)[1]));
    const q = links.length ? new URL(links[0]).searchParams : null;
    ler(doc1);
    for (let p = 2; p <= pages; p++) {
      dizer(`Lendo a página ${p} de ${pages}…`);
      await new Promise((s) => setTimeout(s, 700));
      ler(await buscar(links[0].replace(/([?&]page=)\d+/, "$1" + p)));
    }
    const dados = {
      id, jogo: /lorcana/.test(location.hostname) ? "LigaLorcana" : "LigaMagic", titulo: doc1.title.split(" - Cole")[0], data: new Date().toLocaleDateString("pt-BR"), pages, done: pages, err: null,
      total_cartas: q && q.get("pgB") ? +q.get("pgB") : null, total_valor: q && q.get("pgC") ? +q.get("pgC") : null, rows,
    };
    const json = JSON.stringify(dados);
    const gz = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    let bin = "";
    for (let i = 0; i < gz.length; i += 8192) bin += String.fromCharCode.apply(null, gz.subarray(i, i + 8192));
    const url = SITE + "#d=" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    ui.textContent = "";
    ui.append(fechar);
    const msg = document.createElement("div");
    msg.textContent = `${rows.length} linhas lidas em ${pages} página(s).${dados.total_cartas == null ? " Uma página só: a soma não é conferida." : ""}`;
    ui.append(msg);
    const a = document.createElement("a");
    a.style.cssText = "display:inline-block;margin-top:8px;padding:6px 12px;background:#f2b84b;color:#1b1200;border-radius:8px;font-weight:600;text-decoration:none";
    if (url.length < 1800000) {
      a.textContent = "Abrir relatório"; a.href = url; a.target = "_blank"; a.rel = "noopener";
    } else {
      a.textContent = "Baixar JSON (grande demais para abrir direto)";
      a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = "liga-" + id + ".json";
    }
    ui.append(a);
  } catch (e) {
    ui.textContent = "";
    ui.append(fechar, "Não deu certo: " + (e && e.message || e));
  }
}
if (typeof module !== "undefined") module.exports = { coletaLiga, lerCartas };
