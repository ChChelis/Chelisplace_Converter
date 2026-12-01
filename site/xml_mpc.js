"use strict";
// Leitura do XML do MPCFill e do ID no nome do arquivo (compartilhado pela página de pedidos e pelo Separar pedido de grupo).
// ID de 20+ caracteres entre parênteses no fim do nome, tolerando o que o navegador/Windows acrescenta a cópias (" (1)", " - Copia", " - Copy (2)")
const SUFIXO_COPIA = "(?:\\s*(?:-\\s*)?(?:c[oó]pia|copy)(?:\\s*\\(\\d+\\))?|\\s*\\(\\d+\\))*";
const RE_ID_ARQ = new RegExp("\\(([A-Za-z0-9_-]{20,})\\)" + SUFIXO_COPIA + "\\.[A-Za-z0-9]+$", "i");
function lerXmlMpc(buf) {
  const txt = new TextDecoder().decode(buf);
  if (/<!DOCTYPE|<!ENTITY/i.test(txt)) throw new Error("XML recusado (DOCTYPE/ENTITY).");
  const doc = new DOMParser().parseFromString(txt, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("XML inválido.");
  const cartas = (tag) => {
    const saida = [];
    for (const c of doc.querySelectorAll(`${tag} > card`)) {
      const id = c.querySelector("id")?.textContent.trim();
      const ext = ((c.querySelector("name")?.textContent || "").match(/\.(jpe?g|png|webp)$/i) || [".jpg"])[0].toLowerCase();
      const nome = (c.querySelector("name")?.textContent || c.querySelector("query")?.textContent || id || "").replace(/\.(jpe?g|png|webp)$/i, "").replace(/\s*\([^)]{20,}\)\s*$/, "").replace(/(\w)_s\b/g, "$1's").trim();
      const slots = (c.querySelector("slots")?.textContent || "0").split(",").map((x) => x.trim()).filter((x) => x !== "");
      for (const s of (slots.length ? slots : ["0"])) saida.push({ nome, id, ext, slot: +s });
    }
    return saida;
  };
  const frentes = cartas("fronts"), todosVersos = cartas("backs");
  // <pendentes> (XML do bot): cartas em que nenhuma imagem serviu. Contam como slots do pedido (orçamento, ficha), mas não têm imagem: a imagem vem de outra fonte.
  const pendentes = [];
  for (const c of doc.querySelectorAll("pendentes > card")) {
    const nome = (c.querySelector("name")?.textContent || "").trim(), set = (c.querySelector("set")?.textContent || "").trim(), cn = (c.querySelector("number")?.textContent || "").trim();
    const slots = (c.querySelector("slots")?.textContent || "").split(",").map((x) => x.trim()).filter((x) => x !== "");
    for (const s of slots) pendentes.push({ nome, id: "", pendente: true, set, cn, slot: +s });
  }
  // Verso padrão: o da tag <cardback> e o verso repetido em quase todo o pedido (ex.: “Back WUBRG” em 186 slots).
  // Ele não conta como slot, não entra na ficha e sai da pasta no processo; só versos de dupla-face contam.
  const cardback = (doc.querySelector("cardback")?.textContent || "").trim();
  // É padrão (compartilhado) o verso da tag <cardback>, o verso que está em 3+ cartas DIFERENTES (verso de dupla-face é de uma carta só,
  // mesmo com várias cópias) e o que cobre 5+ slots e metade do pedido. Igual a nucleo/xml_mpc.py (versos_padrao).
  const frentePorSlot = new Map(frentes.map((f) => [f.slot, f.id]));
  const porId = new Map();
  for (const v of todosVersos) { const e = porId.get(v.id) || { nome: v.nome, qtd: 0, frentes: new Set() }; e.qtd++; if (frentePorSlot.has(v.slot)) e.frentes.add(frentePorSlot.get(v.slot)); porId.set(v.id, e); }
  const padraoIds = new Set([...porId].filter(([id, e]) => id === cardback || e.frentes.size >= 3 || e.qtd >= Math.max(5, frentes.length * 0.5)).map(([id]) => id));
  return { frentes: frentes.concat(pendentes), versos: todosVersos.filter((v) => !padraoIds.has(v.id)), xmlTexto: txt, padraoIds: [...padraoIds],
    versoPadrao: [...porId].filter(([id]) => padraoIds.has(id)).map(([, e]) => e) };
}
const idDoNomeArquivo = (n) => (n.match(RE_ID_ARQ) || [])[1] || "";
