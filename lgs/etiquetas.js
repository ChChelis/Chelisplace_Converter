"use strict";
// Etiquetas de envio: arruma o endereço, distribui nas folhas e desenha o PDF (jsPDF). Medidas em mm, tiradas do modelo da loja.
const Etq = (() => {
  const LARG = 150, X = 30, TOPO = 14, POR_FOLHA = 4, PT = 25.4 / 72;
  const TIPO = { d: { alt: 62, titulo: "DESTINATÁRIO:", corpo: 17 }, r: { alt: 46, titulo: "REMETENTE:", corpo: 14 } };
  const limpo = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 200);

  // Só mexe em nome todo em maiúsculas ou todo em minúsculas.
  function nomeProprio(s) {
    if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
    return s.toLowerCase().replace(/(^|[\s'’-])(\p{L}+)/gu, (t, a, p) => a + (a && /^(de|da|do|das|dos|e)$/.test(p) ? p : p[0].toUpperCase() + p.slice(1)));
  }
  // Dados do favorito (entrada não confiável) -> { num, texto }, uma linha da etiqueta por linha do texto.
  function abrir(p) {
    const num = String(p?.num ?? ""), nome = limpo(p?.nome), cep = limpo(p?.cep), end = Array.isArray(p?.end) ? p.end.slice(0, 8).map(limpo).filter(Boolean) : [];
    if (!/^\d{1,12}$/.test(num) || !nome || !cep || end.length < 2) throw new Error("O pedido veio incompleto. Volte à Liga e clique no favorito de novo.");
    const cidade = end.pop(), rua = end[0].match(/^(.+?,[^-]*?)\s+-\s+(.+)$/); // "Rua X, 10 - Apto 2" vira duas linhas
    return { num, texto: [nomeProprio(nome), ...(rua ? [rua[1], rua[2]] : [end[0]]), ...end.slice(1), `${cep}  ${cidade}`].join("\n") };
  }
  // Remetente salvo ou vindo de link (entrada não confiável) -> { nome, texto }.
  function abrirRemetente(r) {
    const nome = limpo(r?.nome).slice(0, 60), texto = linhas(String(r?.texto ?? "").slice(0, 600)).slice(0, 8).join("\n");
    if (!nome || !texto) throw new Error("O remetente precisa de um nome e do endereço.");
    return { nome, texto };
  }
  const linhas = (t) => String(t).split("\n").map((s) => s.trim()).filter(Boolean);

  // Folhas de até 4 etiquetas. 1 ou 2 pedidos: frente e verso na mesma folha. 3 ou mais: destinatários primeiro, remetentes depois.
  // O que sobra na última folha vira remetente extra.
  function folhas(pedidos) {
    const d = pedidos.map((p) => ({ t: "d", num: p.num, texto: p.texto })), r = pedidos.map((p) => ({ t: "r", num: p.num }));
    const todas = pedidos.length <= 2 ? d.flatMap((x, i) => [x, r[i]]) : [...d, ...r];
    while (todas.length % POR_FOLHA) todas.push({ t: "r", num: null });
    const f = []; for (let i = 0; i < todas.length; i += POR_FOLHA) f.push(todas.slice(i, i + POR_FOLHA));
    return f;
  }
  // Helvetica padrão só tem Latin-1.
  const latin = (s) => s.replace(/[^\u0000-ÿ]/g, (c) => ({ "–": "-", "—": "-", "’": "'", "‘": "'", "“": '"', "”": '"' }[c] || (c.normalize("NFD")[0].charCodeAt(0) < 256 ? c.normalize("NFD")[0] : "?")));

  function gerar(jsPDF, pedidos, remetente) {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setProperties({ title: "Etiquetas de envio" });
    folhas(pedidos).forEach((folha, i) => {
      if (i) doc.addPage();
      const soma = folha.reduce((s, e) => s + TIPO[e.t].alt, 0), vao = Math.min(12, (297 - 2 * TOPO - soma) / (POR_FOLHA - 1));
      let y = TOPO;
      for (const e of folha) {
        const T = TIPO[e.t], ls = linhas(e.t === "d" ? e.texto : remetente).map(latin);
        doc.setFont("helvetica", "normal"); doc.setFontSize(8);
        doc.text(e.num ? `Pedido #${e.num} - ${e.t === "d" ? "FRENTE" : "VERSO"} do envelope` : "Remetente extra", X, y - 2.5);
        doc.setLineWidth(0.21); doc.setLineDashPattern([1.06, 1.06], 0); doc.rect(X, y, LARG, T.alt); doc.setLineDashPattern([], 0);
        doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(T.titulo, X + 6, y + 10);
        // diminui a letra até caber na caixa; linha comprida quebra em duas
        let c = T.corpo, partes;
        for (; ; c -= 0.5) {
          doc.setFontSize(c);
          partes = ls.flatMap((l, k) => { const b = k === 0 || k === ls.length - 1; doc.setFont("helvetica", b ? "bold" : "normal"); return doc.splitTextToSize(l, LARG - 12).map((t) => [t, b]); });
          if (c <= 7 || partes.length * c * 1.32 * PT <= T.alt - 10 - 4) break;
        }
        partes.forEach(([t, b], k) => { doc.setFont("helvetica", b ? "bold" : "normal"); doc.text(t, X + 6, y + 10 + (k + 1) * c * 1.32 * PT); });
        y += T.alt + vao;
      }
    });
    return doc;
  }
  return { abrir, abrirRemetente, folhas, gerar, linhas };
})();
if (typeof module !== "undefined") module.exports = Etq;
