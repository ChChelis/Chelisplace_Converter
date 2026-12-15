"use strict";
// PDF do relatório/breakdown (jsPDF, no navegador). Layout do handoff, seção 5: A4 retrato, margens 15/12 mm, Helvetica.
// `imagens` = Map url -> {dados: dataURL JPEG, w, h} (miniaturas já carregadas; as que falharam ficam de fora e viram "sem imagem").

(function () {
  const MM = 1, ESQ = 15, DIR = 15, TOPO = 12, BASE = 12, LARG = 210 - ESQ - DIR, ALT = 297;
  const PT = 25.4 / 72;                       // 1 pt em mm

  // Helvetica padrão só tem Latin-1: o que passar disso perde o acento (ou vira "?").
  const latin = (s) => String(s).replace(/[^\u0000-ÿ]/g, (c) => { const b = c.normalize("NFD")[0]; return b && b.charCodeAt(0) < 256 ? b : "?"; });
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  function gerar(jsPDF, L, d, c, imagens, tipo) {
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const cfg = c.cfg, lim = L.brl(Math.round(cfg.limite * 100)), res = L.resumo(d, c);
    let y = TOPO;
    const fonte = (tam, estilo) => { doc.setFont("helvetica", estilo || "normal"); doc.setFontSize(tam); };
    const nova = () => { doc.addPage(); y = TOPO; };
    const precisa = (h) => { if (y + h > ALT - BASE) nova(); };
    const linhas = (t, w) => doc.splitTextToSize(latin(t), w);

    function titulo(t, tam, centro, junto = 22) {
      fonte(tam, "bold"); const ls = linhas(t, LARG), h = ls.length * tam * 1.2 * PT;
      precisa(h + 4 + junto);
      y += tam * PT * 0.9; doc.text(ls, centro ? 105 : ESQ, y, centro ? { align: "center" } : undefined);
      y += h - tam * PT * 0.9 + 3;
    }
    function paragrafo(t) { fonte(10); const ls = linhas(t, LARG); precisa(ls.length * 4.5 + 2); y += 3.6; doc.text(ls, ESQ, y); y += ls.length * 4.5 - 3.6 + 2; }

    // cols: [{w, dir}] em mm; cab: array de textos (ou null); linhas: array de arrays de texto; fundo: cabeçalho colorido
    function tabela(cols, cab, rows, fundo) {
      const pad = 1.6, lh = 4.4, total = cols.reduce((s, k) => s + k.w, 0);
      const desenhar = (cels, negrito, preencher) => {
        fonte(10, negrito ? "bold" : "normal");
        const ls = cels.map((t, i) => linhas(t, cols[i].w - 2 * pad)), n = Math.max(1, ...ls.map((l) => l.length)), h = n * lh + 2 * pad;
        return { ls, h, n, negrito, preencher };
      };
      const pinta = (r) => {
        if (r.preencher) { doc.setFillColor(...hex(r.preencher)); doc.rect(ESQ, y, total, r.h, "F"); }
        doc.setDrawColor(128); doc.setLineWidth(0.18);
        let x = ESQ;
        fonte(10, r.negrito ? "bold" : "normal");
        cols.forEach((k, i) => {
          doc.rect(x, y, k.w, r.h);
          r.ls[i].forEach((t, j) => doc.text(t, k.dir ? x + k.w - pad : x + pad, y + pad + 3.2 + j * lh, k.dir ? { align: "right" } : undefined));
          x += k.w;
        });
        y += r.h;
      };
      const cabecalho = cab && desenhar(cab, true, fundo);
      const prim = rows[0] && desenhar(rows[0], false);
      precisa((cabecalho ? cabecalho.h : 0) + (prim ? prim.h : 0));
      if (cabecalho) pinta(cabecalho);
      for (const cels of rows) {
        const r = desenhar(cels, false);
        if (y + r.h > ALT - BASE) { nova(); if (cabecalho) pinta(cabecalho); }
        pinta(r);
      }
      y += 3;
    }

    // Miniaturas: 5 colunas de 36 mm, imagem até 30×42 mm, texto 7,5 pt.
    function grade(items) {
      if (!items.length) return paragrafo("Nenhuma.");
      for (let k = 0; k < items.length; k += 5) {
        const fila = items.slice(k, k + 5).map((r) => {
          fonte(7.5);
          const preco = r.c === null ? "sem preço" : L.brl(r.c);
          const t1 = linhas(`${r.q}x ${L.nome(r)}`, 34), t2 = linhas(r.ed.toUpperCase() + (r.ex ? ` · ${r.ex}` : ""), 34);
          const im = imagens.get(r.img);
          let w = 0, h = 0;
          if (im) { const e = Math.min(30 / im.w, 42 / im.h); w = im.w * e; h = im.h * e; } else { h = 6; }
          return { r, t1, t2, preco, im, w, h };
        });
        const alt = Math.max(...fila.map((f) => f.h + 1 + (f.t1.length + f.t2.length + 1) * 3.1)) + 2;
        precisa(alt);
        fila.forEach((f, i) => {
          const x0 = ESQ + i * 36, cx = x0 + 18;
          let yy = y;
          if (f.im) doc.addImage(f.im.dados, "JPEG", cx - f.w / 2, yy, f.w, f.h); else { fonte(7.5); doc.text("sem imagem", cx, yy + 4, { align: "center" }); }
          yy += f.h + 1 + 2.6;
          fonte(7.5); doc.text(f.t1, cx, yy, { align: "center" }); yy += f.t1.length * 3.1;
          doc.text(f.t2, cx, yy, { align: "center" }); yy += f.t2.length * 3.1;
          fonte(7.5, "bold"); doc.text(f.preco, cx, yy, { align: "center" });
        });
        y += alt;
      }
      y += 2;
    }

    const cab3 = c.cfg.corCabecalho;
    const dir2 = [{ w: 85 }, { w: 35, dir: 1 }, { w: 50, dir: 1 }];

    // Página 1: resumo simples
    if (cfg.logo) {
      try { const p = doc.getImageProperties(cfg.logo), h = Math.min(18, 60 * p.height / p.width), w = h * p.width / p.height; doc.addImage(cfg.logo, p.fileType, 105 - w / 2, y, w, h); y += h + 3; } catch { /* logo inválida: segue sem */ }
    }
    titulo(d.titulo || `Coleção ${d.id}`, 18, true);
    paragrafo(`${d.jogo}, id ${d.id}. Menor preço de compra. Consulta em ${d.data}.`);
    titulo("Resumo simples", 14);
    tabela([{ w: 120 }, { w: 50, dir: 1 }], ["Item", "Valor"], res.simples.map(([n, v]) => [n, L.brl(v)]), cab3);

    // Página 2: separador
    nova(); y = 110; titulo("Relatório detalhado abaixo", 18, true);

    // Página 3 em diante
    nova();
    titulo("Relatório detalhado", 18);
    titulo("Resumo", 14);
    tabela(dir2, ["Faixa", "Cartas", "Valor total"], res.faixas.map(([n, q, v]) => [n, L.num(q), L.brl(v)]), cab3);
    titulo(`Acima de ${lim} sem terrenos básicos`, 14);
    tabela(dir2, ["Item", "Cartas", "Valor"], res.limpo.map(([n, q, v]) => [n, q === null ? "" : L.num(q), L.brl(v)]), cab3);
    titulo(`Descontos (cartas acima de ${lim}, sem básicos)`, 14);
    tabela(dir2, ["Desconto", "", "Valor final"], res.descontos.map(([n, v]) => [n, "", L.brl(v)]), cab3);
    titulo(`Alerta: cartas de exatamente ${lim}`, 14, false, c.iguais.length ? 62 : 8); grade(c.iguais);
    titulo(`Alerta: terrenos básicos acima de ${lim}`, 14, false, c.basicas.length ? 62 : 8); grade(c.basicas);
    if (c.sem_preco.length) { titulo("Alerta: cartas sem preço (fora dos totais)", 14, false, 62); grade(c.sem_preco); }

    if (tipo === "breakdown") {
      titulo("Coleção inteira (preço por unidade)", 14);
      tabela([{ w: 87 }, { w: 30, dir: 1 }, { w: 28, dir: 1 }, { w: 35, dir: 1 }], ["Carta", "Menor da liga", "Valor de bulk", "Com desconto"], L.linhasColecao(d, c), cab3);
    } else {
      titulo(`Cartas abaixo de ${lim} (preço por unidade)`, 14);
      const baixas = L.linhasBaixas(c);
      if (baixas.length) tabela([{ w: 135 }, { w: 35, dir: 1 }], ["Carta", "Preço"], baixas, null); else paragrafo("Nenhuma.");
    }
    return doc;
  }

  // Carrega uma miniatura como JPEG pela ponte /imagem (mesma origem, então o canvas pode ler); se falhar, devolve null e o PDF mostra "sem imagem".
  function carregar(url) {
    return new Promise((ok) => {
      const img = new Image(), t = setTimeout(() => ok(null), 20000);
      img.crossOrigin = "anonymous";
      img.onload = () => {
        clearTimeout(t);
        try {
          const k = document.createElement("canvas"); k.width = img.naturalWidth; k.height = img.naturalHeight;
          const g = k.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, k.width, k.height); g.drawImage(img, 0, 0);
          ok({ dados: k.toDataURL("image/jpeg", 0.85), w: k.width, h: k.height });
        } catch { ok(null); }
      };
      img.onerror = () => { clearTimeout(t); ok(null); };
      img.src = "/imagem?u=" + encodeURIComponent(url);   // pela ponte do próprio site (_worker.js): o repositório não manda CORS
    });
  }

  async function miniaturas(urls, progresso) {
    const mapa = new Map(), fila = [...new Set(urls.filter(Boolean))];
    let feitas = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (fila.length) {
        const u = fila.pop(), im = await carregar(u);
        if (im) mapa.set(u, im);
        if (progresso) progresso(++feitas);
      }
    }));
    return mapa;
  }

  const api = { gerar, miniaturas };
  if (typeof module !== "undefined") module.exports = api; else window.LigaPdf = api;
})();
