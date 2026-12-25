"use strict";
// Coleta de preços de cartas da LigaLorcana (favorito). Roda DENTRO da Liga, no navegador do usuário, uma carta por vez e em ritmo fixo.
// A página da carta monta os preços por script, então cada carta é aberta num quadro e lida depois de pronta. Só lê o que está em texto:
// preço e quantidade de cada loja a Liga desenha fora do texto de propósito, e isso não é decifrado.
// Se a Liga bloquear ou pedir verificação, para na hora e nunca insiste. `lerCartaTexto` e `coletaPrecos` são serializadas com toString(): nada de fora.

// Texto visível da carta (antes e depois de abrir "Vendas") -> dados. Função pura, testada em Node.
function lerCartaTexto(antes, depois) {
  const limpo = (s) => String(s || "").replace(/\s+/g, " ").trim(), a = limpo(antes), d = limpo(depois || antes);
  const cent = (s) => Math.round(parseFloat(s.replace(/\./g, "").replace(",", ".")) * 100);
  const trecho = (t, ini, fim) => { const i = t.search(ini); if (i < 0) return ""; const r = t.slice(i).replace(ini, ""), f = r.search(fim); return f < 0 ? r : r.slice(0, f); };
  const pares = (t) => { const o = {}; for (const m of t.matchAll(/([\p{L}][\p{L} /.-]*?) (\d+)(?= |$)/gu)) o[m[1].trim()] = +m[2]; return o; };
  const p = {}, tp = trecho(a, /Preço Médio de Venda no Marketplace/, /Vendas nos Últimos|Últimas Vendas|Comprar no Marketplace/);
  for (const m of tp.matchAll(/([\p{L}]{3,}) R\$ ([\d.]+,\d\d) R\$ ([\d.]+,\d\d) R\$ ([\d.]+,\d\d)/gu)) p[m[1]] = [cent(m[2]), cent(m[3]), cent(m[4])];
  const r = trecho(a, /Vendas nos Últimos 3 meses/, /Comprar no Marketplace/).match(/(\d+) unidades? R\$ ([\d.]+,\d\d) R\$ ([\d.]+,\d\d) R\$ ([\d.]+,\d\d)/);
  const v = [], tv = trecho(d, /DATA I COND\. Q PREÇO/, /Comprar no Marketplace/);
  for (const m of tv.matchAll(/(\d\d\/\d\d\/\d{4}) ([A-Z]{2,4}) (M|NM|SP|MP|HP|D)\b(.{0,40}?) (\d+) R\$ ([\d.]+,\d\d)/g)) v.push([m[1], m[2], m[3], /foil/i.test(m[4]) ? 1 : 0, +m[5], cent(m[6])]);
  const filtros = trecho(d, /Comprar no Marketplace/, /Lojas Vendendo/).replace(/Exibir (mais|menos) Filtros/g, " ").replace(/\s+/g, " ");
  return {
    temPreco: /Preço Médio de Venda no Marketplace/.test(a), temCarta: /Detalhes da Carta/.test(a), temTabela: /DATA I COND\. Q PREÇO/.test(d),
    p, r: r ? [+r[1], cent(r[2]), cent(r[3]), cent(r[4])] : null, v,
    uf: pares(trecho(filtros, /Estado \(UF\)/, /Média de Avaliações|Tempo médio|Lojas Vendendo/)),
    ex: pares(trecho(filtros, /Extras /, /Qualidades/)), q4: +(filtros.match(/4 ou mais unidades (\d+)/) || [])[1] || 0,
  };
}

async function coletaPrecos(SITE, ESPERA) {
  const CH = "precificador_lote", espera = new Map(); let relogio = null, nEsp = 0;
  // o Chrome segura os relógios de aba escondida em 1 por minuto; o de um Worker continua no ritmo certo
  try {
    relogio = new Worker(URL.createObjectURL(new Blob(["onmessage=(e)=>setTimeout(()=>postMessage(e.data[0]),e.data[1])"], { type: "text/javascript" })));
    relogio.onmessage = (e) => { espera.get(e.data)?.(); espera.delete(e.data); };
    relogio.onerror = () => { relogio = null; for (const s of espera.values()) s(); espera.clear(); };
  } catch { relogio = null; }
  const dormir = (ms) => new Promise((s) => { if (relogio) { espera.set(++nEsp, s); relogio.postMessage([nEsp, ms]); } else setTimeout(s, ms); });
  document.getElementById("__prec_ui")?.remove();
  const ui = document.createElement("div"); ui.id = "__prec_ui";
  ui.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;width:360px;max-width:calc(100vw - 24px);max-height:92vh;overflow:auto;background:#10131a;color:#eef0f5;font:14px/1.45 system-ui,sans-serif;padding:14px 16px;border:1px solid #f2b84b;border-radius:12px;box-shadow:0 8px 30px #000c;text-align:left";
  document.body.append(ui);
  const el = (tag, txt, css) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (css) e.style.cssText = css; return e; };
  const BT = "display:inline-block;margin:10px 8px 0 0;padding:8px 14px;border-radius:8px;border:0;font:600 14px system-ui;cursor:pointer;text-decoration:none;", PRI = BT + "background:#f2b84b;color:#1b1200", SEC = BT + "background:#262c3a;color:#eef0f5";
  const botao = (t, css, f) => { const b = el("button", t, css); b.onclick = f; return b; };
  const guardar = (e) => localStorage.setItem(CH, JSON.stringify(e));
  const zip = async (o) => { const g = new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()); let b = ""; for (let i = 0; i < g.length; i += 8192) b += String.fromCharCode.apply(null, g.subarray(i, i + 8192)); return btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unzip = async (s) => JSON.parse(await new Response(new Blob([Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  // Cada falha tem código, explicação e o que fazer. O botão copia tudo para colar no chat do conserto.
  const AJUDA = {
    "PREC-01 VERIFICAÇÃO": ["A Liga pediu verificação de segurança.", "Abra uma carta qualquer da Liga numa aba, espere a verificação passar e clique no favorito de novo. Ele continua de onde parou."],
    "PREC-02 BLOQUEIO": ["A Liga recusou o acesso.", "Pare por hoje e tente amanhã. Se repetir amanhã, copie o erro e peça conserto."],
    "PREC-03 NÃO ABRIU": ["A Liga não respondeu, mesmo depois de esperar 1 minuto e tentar de novo. Não é bloqueio: é a internet ou o site fora do ar.", "Confira a internet e se a Liga está no ar, e clique no favorito de novo."],
    "PREC-04 PÁGINA MUDOU": ["A carta abriu, mas não achei os preços onde eles ficavam. A Liga deve ter mudado a página.", "Isto precisa de conserto: copie o erro e cole no chat."],
    "PREC-05 CARTAS NÃO ACHADAS": ["Três cartas seguidas não foram achadas na Liga. O endereço das cartas deve ter mudado.", "Isto precisa de conserto: copie o erro e cole no chat."],
    "PREC-06 VENDAS NÃO LIDAS": ["Três cartas seguidas mostram vendas, mas a tabela de vendas não abriu. A Liga deve ter mudado a página.", "Isto precisa de conserto: copie o erro e cole no chat."],
    "PREC-07 SEM LOGIN": ["A Liga só mostra as vendas para quem está logado, e este navegador não está.", "Entre na sua conta da Liga aqui e clique no favorito de novo. Se as cartas já foram lidas em outro Chrome, use o precificador naquele."],
    "PREC-99 OUTRO": ["Aconteceu um erro que não estava previsto.", "Isto precisa de conserto: copie o erro e cole no chat."],
  };
  const falha = (cod, carta, detalhe) => Object.assign(new Error(cod), { cod, carta, detalhe });

  try {
    if (!/(^|\.)ligalorcana\.com\.br$/.test(location.hostname)) { ui.append(el("div", "Abra a LigaLorcana pelo botão do precificador e clique no favorito lá.")); return; }
    if (window.__precRodando) { ui.append(el("div", "A leitura já está rodando nesta aba. Recarregue a página para começar de novo.")); return; }
    let est = null; try { est = JSON.parse(localStorage.getItem(CH)); } catch {}
    const cod = location.hash.match(/^#lote=([\w-]+)$/)?.[1];
    if (cod) { const novo = await unzip(cod); if (!est || est.id !== novo.id) { est = { ...novo, lidas: {}, falhas: [], antes: est && !est.levado ? { ...est.antes, ...est.lidas } : {} }; guardar(est); } }
    if (!est?.cartas?.length) {
      ui.append(el("div", "Não recebi a lista de cartas. Volte ao precificador, clique em Copiar lote e cole aqui:"));
      const t = el("textarea", "", "width:100%;height:70px;margin-top:8px;background:#08090c;color:#eef0f5;border:1px solid #262c3a;border-radius:8px"); ui.append(t);
      ui.append(botao("Usar este lote", PRI, () => { location.hash = "lote=" + t.value.trim(); coletaPrecos(SITE, ESPERA); }));
      return;
    }
    window.__precRodando = true;
    const tit = el("b", "Lendo preços na Liga"), msg = el("div", "", "margin:6px 0"), sub = el("div", "", "color:#9aa2b5;font-size:13px"), caixa = el("div", "", "width:326px;height:200px;overflow:hidden;border-radius:8px;margin-top:10px;background:#000");
    const f = el("iframe", "", "width:1304px;height:800px;border:0;transform:scale(.25);transform-origin:0 0;pointer-events:none"); f.title = "Carta sendo lida"; caixa.append(f);
    let parar = false; const bp = botao("Pausar", SEC, () => { parar = true; bp.disabled = true; bp.textContent = "Pausando…"; });
    ui.append(tit, msg, sub, caixa, bp);
    const total = est.cartas.length, k = (c) => c[0] + "|" + c[1];
    const fila = est.cartas.filter((c) => !est.lidas[k(c)] && !est.antes?.[k(c)] && !est.falhas.some((x) => x.k === k(c)));
    const texto = () => f.contentDocument?.querySelector("main")?.innerText || f.contentDocument?.body?.innerText || "";
    const clicar = (e) => e && e.click();
    let nAchou = 0, nVendas = 0, repetiu = false, erro = null;

    const lerUma = async (c) => {
      const u = new URL("/", location.origin);
      u.search = new URLSearchParams({ view: "cards/card", card: `${c[2]} (${c[1]})`, ed: c[0], num: c[1] });
      const url = u.href, info = `${c[2]} (${c[0]} nº ${c[1]})\n${url}`, fim = Date.now() + 40000;
      performance.clearResourceTimings(); // a lista do navegador para em 250
      await new Promise((ok) => { f.onload = ok; f.src = url; setTimeout(ok, 40000); });
      for (;;) {
        let doc = null; try { doc = f.contentDocument; } catch {}
        if (!doc) { // quadro ilegível: página de erro do navegador (sem resposta, status 0) ou recusa da Liga
          const h = performance.getEntriesByType("resource").filter((e) => e.initiatorType === "iframe").pop()?.responseStatus;
          throw h === 0 ? falha("PREC-03 NÃO ABRIU", info, "sem resposta da Liga; internet " + (navigator.onLine ? "ligada" : "desligada")) : falha("PREC-02 BLOQUEIO", info, "o quadro da carta foi recusado, HTTP " + h);
        }
        const st = f.contentWindow.performance.getEntriesByType("navigation")[0]?.responseStatus || 0, t = texto();
        if (/um momento|just a moment|attention required/i.test(doc.title) || /verificação de segurança|verify you are human/i.test(t.slice(0, 600))) {
          // a verificação às vezes passa sozinha; só espera, nunca clica
          if (Date.now() > fim) throw falha("PREC-01 VERIFICAÇÃO", info, "HTTP " + st);
        } else if (st >= 400) throw falha("PREC-02 BLOQUEIO", info, "HTTP " + st);
        else {
          const x = lerCartaTexto(t);
          if (x.temPreco) break;
          if (/Itens encontrados|Nenhum (item|resultado|card)/i.test(t)) return null;
          if (Date.now() > fim) throw x.temCarta || t.length > 200 ? falha("PREC-04 PÁGINA MUDOU", info, "HTTP " + st + "\n" + t.replace(/\s+/g, " ").slice(0, 500)) : falha("PREC-03 NÃO ABRIU", info, "HTTP " + st);
        }
        await dormir(500);
      }
      await dormir(1200);
      const doc = f.contentDocument, folhas = [...doc.querySelectorAll("main *")].filter((e) => !e.children.length), antes = texto();
      if (!antes.includes("#" + c[1])) return null;
      folhas.filter((e) => /^Exibir mais Filtros$/i.test(e.textContent.trim()) && e.offsetParent).forEach(clicar);
      // o título tem um ícone dentro, então pega o elemento mais interno que começa com o texto e o primeiro "Ver Mais" depois dele
      const tit2 = [...doc.querySelectorAll("main *")].filter((e) => /^Vendas nos Últimos/i.test(e.textContent.trim())).pop();
      if (tit2) {
        clicar(folhas.find((e) => /^Ver Mais$/i.test(e.textContent.trim()) && tit2.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
        for (let n = 0; n < 16 && !lerCartaTexto(antes, texto()).temTabela; n++) {
          const lim = texto().match(/atingiu o limite de (\d+) consultas em (\d+) horas/i); // cota da própria Liga para a tabela de vendas
          if (/precisa estar logado/i.test(texto())) throw falha("PREC-07 SEM LOGIN", info, "a tabela de vendas pediu login");
          if (lim) throw Object.assign(falha("LIMITE", info, lim[0]), { max: +lim[1], horas: +lim[2] });
          await dormir(500);
        }
        await dormir(500);
      } else await dormir(500);
      const x = lerCartaTexto(antes, texto());
      // seção de preço presente, mas nenhum valor lido, com vendas: o formato mudou
      if (!Object.keys(x.p).length && x.r) throw falha("PREC-04 PÁGINA MUDOU", info, "seção de preços sem valores\n" + antes.replace(/\s+/g, " ").slice(0, 500));
      return { t: Date.now(), p: x.p, r: x.r, v: x.v, uf: x.uf, ex: x.ex, q4: x.q4, semVendas: !!x.r && !x.v.length };
    };

    for (let n = 0; n < fila.length && !parar; n++) {
      const c = fila[n], ini = Date.now(), feitas = total - fila.length + n;
      msg.textContent = `Carta ${feitas + 1} de ${total}: ${c[2]}`;
      sub.textContent = `Faltam cerca de ${Math.ceil(((fila.length - n) * (ESPERA + 4000)) / 60000)} min. Deixe esta aba aberta.`;
      try {
        let x = await lerUma(c);
        // algumas cartas da edição 12 estão na Liga com hífen tipográfico: "Good‐Natured", "Wind‐Up"
        if (!x && /\w-\w/.test(c[2])) x = await lerUma([c[0], c[1], c[2].replace(/(\w)-(?=\w)/g, "$1\u2010")]);
        if (!x) { nAchou++; est.falhas.push({ k: k(c), nome: c[2] }); if (nAchou >= 3) { est.falhas.splice(-3); guardar(est); throw falha("PREC-05 CARTAS NÃO ACHADAS", `${c[2]} (${c[0]} nº ${c[1]})\n${f.src}`, texto().replace(/\s+/g, " ").slice(0, 300)); } }
        else { nAchou = 0; nVendas = x.semVendas ? nVendas + 1 : 0; est.lidas[k(c)] = x; if (nVendas >= 3) { fila.slice(n - 2, n + 1).forEach((y) => delete est.lidas[k(y)]); guardar(est); throw falha("PREC-06 VENDAS NÃO LIDAS", `${c[2]} (${c[0]} nº ${c[1]})\n${f.src}`, texto().replace(/\s+/g, " ").slice(300, 900)); } }
        est.levado = false; repetiu = false; guardar(est);
      } catch (e) {
        if (e.cod === "PREC-03 NÃO ABRIU" && !repetiu && !parar) { repetiu = true; sub.textContent = "A Liga não respondeu. Esperando 1 minuto para tentar esta carta mais uma vez."; await dormir(ESPERA * 3); n--; continue; }
        if (e.cod === "LIMITE") {
          // respeita a cota: espera até caber o resto do lote (10 de folga, para consultas feitas à mão) e nunca menos de 15 min
          const jan = e.horas * 36e5, ts = Object.values({ ...est.antes, ...est.lidas }).map((x) => x.t).filter((x) => Date.now() - x < jan).sort((x, y) => x - y);
          const sair = Math.min(ts.length, ts.length + (fila.length - n) - (e.max - 10)), ate = Math.max(Date.now() + 9e5, sair > 0 ? ts[sair - 1] + jan + 3e5 : 0);
          msg.textContent = `Pausa até ${new Date(ate).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. ${n + total - fila.length} de ${total} cartas lidas.`;
          sub.textContent = `A Liga deixa ver as vendas de ${e.max} cartas a cada ${e.horas} horas. Deixe esta aba aberta: a leitura continua sozinha.`;
          while (Date.now() < ate && !parar) await dormir(1000);
          n--; continue;
        }
        erro = e; break;
      }
      while (n < fila.length - 1 && !parar && Date.now() - ini < ESPERA + 4000) await dormir(250);
    }

    window.__precRodando = false; ui.textContent = "";
    const lidas = est.cartas.filter((c) => est.lidas[k(c)] || est.antes?.[k(c)]).length, falta = total - lidas - est.falhas.length;
    if (erro) {
      const cod2 = AJUDA[erro.cod] ? erro.cod : "PREC-99 OUTRO", [oque, fazer] = AJUDA[cod2];
      ui.append(el("b", "A leitura parou: " + cod2, "color:#ff7a7a"), el("div", oque, "margin-top:6px"), el("div", fazer, "margin-top:6px"));
      const rel = `Erro do precificador: ${cod2}\nQuando: ${new Date().toLocaleString("pt-BR")}\nCarta: ${erro.carta || "nenhuma"}\nDetalhe: ${erro.detalhe || erro.message}\nLidas: ${lidas} de ${total}`;
      const area = el("textarea", "", "width:100%;height:110px;margin-top:8px;background:#08090c;color:#9aa2b5;border:1px solid #262c3a;border-radius:8px;font:12px monospace"); area.readOnly = true; area.value = rel;
      const bc = botao("Copiar erro", SEC, async () => { try { await navigator.clipboard.writeText(rel); bc.textContent = "Copiado"; } catch { area.select(); bc.textContent = "Selecionado: Ctrl+C"; } });
      ui.append(area, bc);
    } else ui.append(el("b", falta ? "Leitura pausada" : "Lote pronto"));
    ui.append(el("div", `${lidas} de ${total} cartas lidas.${est.falhas.length ? ` ${est.falhas.length} não achada(s) na Liga: ${est.falhas.map((x) => x.nome).join("; ")}.` : ""}${falta ? ` Faltam ${falta}: clique no favorito para continuar.` : ""}`, "margin-top:10px"));
    if (lidas || est.falhas.length) {
      const a = el("a", "Levar ao precificador", PRI); a.href = SITE + "#l=" + (await zip({ id: est.id, lidas: { ...est.antes, ...est.lidas }, falhas: est.falhas })); a.target = "_blank"; a.rel = "noopener"; a.onclick = () => { est.levado = true; guardar(est); }; ui.append(a);
    }
    ui.append(botao("Fechar", SEC, () => ui.remove()));
  } catch (e) {
    window.__precRodando = false; ui.textContent = "";
    ui.append(el("b", "PREC-99 OUTRO: o favorito não conseguiu começar.", "color:#ff7a7a"), el("div", `Copie esta mensagem e peça conserto: ${e && e.message || e}`, "margin-top:6px"));
  }
}
if (typeof module !== "undefined") module.exports = { lerCartaTexto, coletaPrecos };
