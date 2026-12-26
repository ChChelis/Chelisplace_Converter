"use strict";
// Página /precificador: guarda tudo no localStorage deste navegador (arquivos, leituras da Liga e preços aceitos).
const $ = (s) => document.querySelector(s), CH = "precificador_v1", CHT = "precificador_tempo", ESPERA = 20000;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const vazio = () => ({ arquivos: [], base: null, leituras: {}, falhas: [], precos: {}, off: {}, fora: [], cfg: {}, lote: {}, lorcast: null }); // lote: 1 = desmarcada, 2 = retirada do lote para ver uma a uma
let E = vazio(), arqs = [], linhas = [], aba = "pend", pos = 0, fila = [], atual = null, busca = "", T = Prec.abrirTempo(), visto = 0, gravado = 0;
const digitado = new Map(); // preço digitado e ainda não confirmado nas desmarcadas do lote
const erro = (t) => { $("#erro").textContent = t; }, aviso = (t) => { $("#aviso").textContent = t; };
function carregar() { try { E = { ...vazio(), ...JSON.parse(localStorage.getItem(CH)) }; } catch {} }
function salvar() {
  try { localStorage.setItem(CH, JSON.stringify(E)); return true; }
  catch { erro("O navegador não conseguiu guardar o trabalho (sem espaço). Baixe a cópia do trabalho agora, antes de fechar a página."); return false; }
}
// O cronômetro grava em chave própria: contar tempo nunca regrava os preços e as leituras.
function carregarTempo() { try { T = Prec.abrirTempo(JSON.parse(localStorage.getItem(CHT))); } catch {} }
function gravarTempo() { gravado = Date.now(); try { localStorage.setItem(CHT, JSON.stringify(T)); } catch {} $("#t-estado").textContent = Prec.resumoTempo(T, E.precos); }
function mexeu() {
  if (etapa !== "precificar") { visto = 0; return; } // só conta tempo na tela de precificar
  const t = Date.now(); if (visto) Prec.somarTempo(T, aba === "lote" || aba === "bulk" ? "l" : "u", t - visto);
  visto = t; if (t - gravado > 5000) gravarTempo();
}
function por(l, c, lote) { E.precos[l.chave] = c; T.h[l.chave] = [Date.now(), lote ? 1 : 0]; }
const plural = (n, s, p) => `${n.toLocaleString("pt-BR")} ${n === 1 ? s : p}`;

function montar() {
  arqs = E.arquivos.map((a) => Prec.abrir(a.nome, a.texto));
  linhas = arqs.flatMap((a) => a.linhas);
  const pares = new Map(), idPar = (l) => [l.carta, l.idioma, l.qual].join("|");
  for (const l of linhas) { const k = idPar(l); pares.has(k) ? pares.get(k).push(l) : pares.set(k, [l]); }
  for (const l of linhas) {
    l.par = pares.get(idPar(l)).filter((y) => y.foil !== l.foil);
    l.decks = E.base?.decks[Prec.norm(Prec.base(l.nome))] || null;
    l.menor = E.base?.menor[[l.ed, l.num, l.idioma, l.foil ? 1 : 0].join("|")] ?? null;
    l.bulk = !l.decks && l.menor > 0 && l.menor < 200 && !E.fora.includes(l.chave);
  }
}
const usd = (l) => { const x = E.lorcast?.c[chaveLorcast(l)]; return x ? x[l.foil ? 1 : 0] : null; };
function chaveLorcast(l) { const p = l.num.match(/^(\w+)-(P\d|PD1|C\d|D23)$/); return p ? p[2] + "|" + p[1] : l.ed.replace(/^LOR/, "") + "|" + l.num; }
const conta = (l) => Prec.sugerir(l, { leitura: E.leituras[l.carta] || null, menor: l.menor, decks: l.decks, usd: usd(l), cfg: E.cfg, off: E.off });
// Foil mais barata que a normal da mesma carta, idioma e estado quase sempre é engano. Compara o preço salvo ou, sem ele, a sugestão.
const valor = (l) => E.precos[l.chave] || conta(l).preco;
function invertida(l) {
  const v = valor(l); if (!v) return "";
  const o = l.par.find((y) => { const w = valor(y); return w && (l.foil ? v < w : w < v); }); if (!o) return "";
  const [f, n] = l.foil ? [l, o] : [o, l];
  return `A foil (${Prec.brl(valor(f))}) está mais barata que a normal (${Prec.brl(valor(n))}). Confira as duas.`;
}
function sug(l) { const s = conta(l), t = invertida(l); if (t) { s.avisos.unshift(t); s.olhar = true; } return s; }

// ---- arquivos
async function receber(files) {
  erro(""); aviso("");
  const novos = [];
  try {
    const soltos = [];
    for (const f of files) {
      if (f.size > 20e6) throw new Error(f.name + ": arquivo grande demais.");
      soltos.push(...(/\.zip$/i.test(f.name) ? await Prec.abrirZip(f) : [f]));
    }
    for (const f of soltos) {
      const t = await f.text();
      if (/\.json$/i.test(f.name)) {
        let j; try { j = JSON.parse(t); } catch { throw new Error(f.name + ": não é um JSON válido."); }
        if (j.tipo === "copia-precificador") { E = { ...vazio(), ...j.estado }; if (j.tempo) T = Prec.abrirTempo(j.tempo); gravarTempo(); novos.push("cópia do trabalho"); }
        else if (j.tipo === "base-precificador" && j.decks && j.menor) { E.base = j; novos.push("base"); }
        else throw new Error(f.name + ": não é a base nem uma cópia do trabalho do precificador.");
      } else {
        const a = Prec.abrir(f.name, t), outros = E.arquivos.filter((x) => x.nome !== f.name).map((x) => Prec.abrir(x.nome, x.texto));
        const ja = new Map(outros.flatMap((x) => x.linhas.map((l) => [l.chave, x.nome]))), rep = a.linhas.filter((l) => ja.has(l.chave));
        if (rep.length) throw new Error(`${f.name}: ${plural(rep.length, "linha repetida", "linhas repetidas")} de ${ja.get(rep[0].chave)} (ex.: ${rep[0].nome}). A loja somaria o estoque em dobro. Tire um dos dois arquivos.`);
        E.arquivos = [...E.arquivos.filter((x) => x.nome !== f.name), { nome: f.name, texto: a.texto }];
        for (const l of a.linhas) if (l.preco && !E.precos[l.chave]) E.precos[l.chave] = l.preco;
        novos.push(f.name);
      }
    }
  } catch (e) { erro(e.message); }
  montar(); salvar(); pos = 0; tudo();
  if (novos.length) aviso("Carregado: " + novos.join(", ") + ".");
  lorcast();
}

// ---- dólar e imagens (Lorcast, com CORS; pede ~100 ms entre chamadas)
async function lorcast() {
  const sets = [...new Set(linhas.map((l) => chaveLorcast(l).split("|")[0]))];
  if (!sets.length || (E.lorcast && Date.now() - E.lorcast.t < 864e5 && sets.every((s) => E.lorcast.s.includes(s)))) return;
  const c = {}, falhou = []; let n = 0;
  for (const s of sets) {
    aviso(`Buscando imagens e dólar: edição ${++n} de ${sets.length}…`);
    try {
      const r = await fetch(`https://api.lorcast.com/v0/sets/${encodeURIComponent(s)}/cards`);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      for (const x of Array.isArray(d) ? d : d.results) c[s + "|" + x.collector_number] = [+x.prices?.usd || null, +x.prices?.usd_foil || null, (String(x.image_uris?.digital?.normal).match(/crd_[a-f0-9]{32}/) || [""])[0]];
    } catch { falhou.push(s); }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (Object.keys(c).length) { E.lorcast = { t: Date.now(), s: sets.filter((s) => !falhou.includes(s)), c: { ...E.lorcast?.c, ...c } }; salvar(); }
  aviso(falhou.length ? `Sem imagem e dólar das edições ${falhou.join(", ")}: o Lorcast não respondeu. Recarregue a página para tentar de novo.` : "Imagens e dólar prontos.");
  mostrar();
}

// ---- leitura na Liga
function faltamLer() {
  const reler = $("#l-reler").checked, vis = new Map();
  for (const l of linhas) if (!l.bulk && !E.precos[l.chave]) { const o = vis.get(l.carta); if (!o || (l.decks?.[2] || 0) > (o.decks?.[2] || 0)) vis.set(l.carta, l); }
  return [...vis.values()].filter((l) => { const x = E.leituras[l.carta]; return x ? reler && Date.now() - x.t > 7 * 864e5 : !E.falhas.includes(l.carta); })
    .sort((a, b) => (b.decks?.[2] || 0) - (a.decks?.[2] || 0));
}
async function zip(o) {
  const g = new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let b = ""; for (let i = 0; i < g.length; i += 8192) b += String.fromCharCode.apply(null, g.subarray(i, i + 8192));
  return btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function unzip(s) { return JSON.parse(await new Response(new Blob([Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text()); }
const lote = () => { const f = faltamLer().slice(0, +$("#l-tam").value); return f.length ? zip({ id: String(Date.now()), cartas: f.map((l) => [l.ed, l.num, l.nome]) }) : null; };
async function receberLeituras(cod) {
  try {
    const d = Prec.validarLeituras(await unzip(cod)), n = Object.keys(d.lidas).length;
    Object.assign(E.leituras, d.lidas);
    E.falhas = [...new Set([...E.falhas, ...d.falhas])].filter((k) => !E.leituras[k]);
    if (salvar()) aviso(`${plural(n, "carta lida", "cartas lidas")} na Liga e guardadas aqui.${d.falhas.length ? ` ${plural(d.falhas.length, "carta não foi achada", "cartas não foram achadas")} na Liga e precisa de preço à mão.` : ""}`);
  } catch (e) { erro("Não consegui ler os dados do favorito: " + e.message + " Eles continuam guardados na aba da Liga: clique no favorito lá de novo."); }
}

// ---- telas: uma etapa por vez, guardada no endereço para o Voltar do navegador funcionar
const TELAS = { favorito: "#s-favorito", arquivo: "#s-arquivo", precificar: "#s-prec", exportar: "#s-baixar" };
let etapa = "";
// A página não enxerga a barra de favoritos: leitura guardada ou o "Já instalei" indicam que ele existe.
const temFavorito = () => !!E.cfg.favorito || Object.keys(E.leituras).length > 0;
function abrirEtapa() {
  const h = location.hash.slice(1), tem = linhas.length > 0;
  const x = TELAS[h] && (tem || h === "favorito" || h === "arquivo") ? h : !tem ? (temFavorito() ? "arquivo" : "favorito") : Object.keys(E.precos).length || Object.keys(E.leituras).length ? "precificar" : "arquivo";
  if (x !== etapa) { if (etapa === "precificar" && visto) gravarTempo(); etapa = x; visto = 0; scrollTo(0, 0); }
  for (const [k, s] of Object.entries(TELAS)) $(s).hidden = k !== etapa;
}
function ir(x) { erro(""); aviso(""); if (location.hash === "#" + x) abrirEtapa(); else location.hash = x; }

function tudo() {
  const tem = linhas.length > 0;
  $("#s-liga").hidden = !tem; if (!tem) $("#a-passos").hidden = false; abrirEtapa();
  $("#carregados").innerHTML = E.arquivos.map((a, i) => `${esc(a.nome)}: ${plural(arqs[i].linhas.length, "linha", "linhas")} <button class="peq" data-tirar="${i}">Tirar</button>`).concat(tem ? [E.base ? `Base de ${esc(E.base.data)}` : '<span class="aviso">Falta o base_precificador.json: sem ele não há decks do meta nem bulk.</span>'] : []).join("<br>");
  if (tem) mostrar();
}
const ABAS = { pend: "A precificar", olhar: "Vale olhar", lote: "Em lote", bulk: "Bulk", feitas: "Precificadas" };
function mostrar() {
  if (!linhas.length) return;
  const at = linhas.filter((l) => !l.bulk), pend = at.filter((l) => !E.precos[l.chave]), g = { pend, olhar: pend.filter((l) => E.lote[l.chave] === 2 || (E.leituras[l.carta] && sug(l).olhar)), lote: pend.filter((l) => E.lote[l.chave] !== 2 && E.leituras[l.carta] && Prec.cabeLote(sug(l))), bulk: linhas.filter((l) => l.bulk), feitas: at.filter((l) => E.precos[l.chave]) };
  $("#abas").innerHTML = Object.entries(ABAS).map(([k, t]) => `<button data-aba="${k}" aria-pressed="${k === aba}">${t} ${g[k].length}</button>`).join("") + `<input id="busca" type="search" placeholder="Buscar carta" aria-label="Buscar carta" value="${esc(busca)}">`;
  const q = Prec.norm(busca); fila = g[aba].filter((l) => !q || Prec.norm(l.nome).includes(q));
  if (aba !== "bulk") fila.sort((a, b) => !!E.leituras[b.carta] - !!E.leituras[a.carta] || (b.decks?.[2] || 0) - (a.decks?.[2] || 0) || a.nome.localeCompare(b.nome));
  $("#bulk").hidden = aba !== "bulk"; $("#lote").hidden = aba !== "lote" || !fila.length; $("#tela").hidden = aba === "bulk" || aba === "lote" || !fila.length; $("#vazio").hidden = !!fila.length;
  $("#vazio").textContent = busca ? "Nenhuma carta com esse nome nesta aba." : aba === "pend" ? "Tudo precificado aqui." : "Nada nesta aba.";
  $("#t-estado").textContent = Prec.resumoTempo(T, E.precos);
  if (aba === "lote") {
    atual = null; botaoLote();
    const ver = E.cfg.lote === "lista" ? "lista" : "grade";
    for (const b of document.querySelectorAll("[data-ver]")) b.setAttribute("aria-pressed", b.dataset.ver === ver);
    $("#o-lista").className = "lt " + ver; listarLote();
  } else if (aba === "bulk") {
    $("#b-ok").textContent = `Aplicar a ${plural(fila.length, "linha", "linhas")}`; $("#b-ok").disabled = !fila.length;
    $("#b-lista").innerHTML = fila.map((l) => `<tr><td><button class="peq" data-fora="${esc(l.chave)}">Tirar</button></td><td>${esc(l.nome)}</td><td>${esc([l.ed, l.num, l.idioma, l.foil ? "foil" : ""].join(" "))}</td><td class="n">${l.qtd}</td><td class="n">${Prec.brl(l.menor)}</td><td class="n">${E.precos[l.chave] ? Prec.brl(E.precos[l.chave]) : ""}</td></tr>`).join("");
  } else if (fila.length) { pos = Math.min(Math.max(pos, 0), fila.length - 1); carta(fila[pos]); } else atual = null;
  const f = faltamLer(), lidas = new Set(at.map((l) => l.carta).filter((k) => E.leituras[k])).size, tot = new Set(at.map((l) => l.carta)).size;
  $("#l-barra").style.width = (tot ? (100 * lidas) / tot : 0) + "%";
  $("#l-estado").textContent = `${lidas} de ${plural(tot, "carta lida", "cartas lidas")}.` + (f.length ? ` Faltam ${f.length}: cerca de ${Math.ceil((f.length * (ESPERA + 4000)) / 60000)} minutos no total.` : " Não falta nenhuma.") + (tot && !lidas ? " Este navegador não tem nenhuma leitura guardada. Se você já leu em outro Chrome, suba os arquivos naquele." : "") + (E.falhas.length ? ` ${plural(E.falhas.length, "não achada", "não achadas")} na Liga.` : "");
  $("#l-ler").hidden = $("#a-passos").hidden = !f.length;
  const com = linhas.filter((l) => E.precos[l.chave]).length, falta = linhas.length - com;
  $("#v-prec").textContent = com ? "Continuar precificando" : "Começar a precificar"; $("#v-prec").classList.toggle("sec", f.length > 0);
  $("#p-falta").textContent = falta ? `${plural(falta, "linha sem preço", "linhas sem preço")} de ${linhas.length.toLocaleString("pt-BR")}` : "Tudo precificado";
  $("#p-proximo").disabled = falta > 0; $("#p-exportar").hidden = !falta;
  $("#d-titulo").textContent = falta ? "Exportar no estado atual" : "Tudo precificado: baixar para a loja";
  $("#d-estado").textContent = `${com.toLocaleString("pt-BR")} de ${plural(linhas.length, "linha tem", "linhas têm")} preço. As linhas sem preço vão em branco, e a loja as ignora.`;
  const inv = linhas.filter((l) => l.foil && E.precos[l.chave] && l.par.some((y) => E.precos[y.chave] > E.precos[l.chave]));
  $("#d-inv").hidden = !inv.length;
  $("#d-inv").innerHTML = inv.length ? `<b>${plural(inv.length, "foil está mais barata", "foils estão mais baratas")} que a normal.</b> Confira antes de subir: ${inv.map((l) => `<button class="peq" data-ir="${esc(l.chave)}">${esc(l.nome)} (${esc([l.ed, l.num, l.idioma].join(" "))}): foil ${Prec.brl(E.precos[l.chave])}, normal ${Prec.brl(Math.max(...l.par.map((y) => E.precos[y.chave] || 0)))}</button>`).join(" ")}` : "";
  $("#d-baixar").disabled = !com; $("#d-dec").value = E.cfg.decimal || ",";
}
const imagem = (l) => { const id = E.lorcast?.c[chaveLorcast(l)]?.[2]; return id ? `https://cards.lorcast.io/card/digital/normal/${id}.avif` : ""; };
const linkLiga = (l) => { const u = new URL("https://www.ligalorcana.com.br/"); u.search = new URLSearchParams({ view: "cards/card", card: `${l.nome} (${l.num})`, ed: l.ed, num: l.num }); return u.href; };
// últimas vendas da mesma versão, da mais antiga para a mais nova; `curto` mostra só o preço em cima da barra
const vendas = (l, n) => (E.leituras[l.carta]?.v || []).filter((r) => !!r[3] === l.foil).slice(0, n).reverse();
function barras(v, alt, curto) { const mx = Math.max(...v.map((r) => r[5]), 1); return v.map((r) => `<i style="height:${Math.round((r[5] / mx) * alt)}px" data-v="${curto ? "" : r[4] + "×"}${Prec.brl(r[5]).slice(3)}" title="${esc(`${r[0]} ${r[1]} ${r[2]}: ${r[4]} × ${Prec.brl(r[5])}`)}"></i>`).join(""); }
function cartaLote(l) {
  const s = sug(l), v = vendas(l, 5), im = imagem(l), k = esc(l.chave), conc = s.fatores.find((f) => f.id === "conc");
  return `<li class="${l.foil ? "foil" : ""}"><label class="lf"><input type="checkbox" data-lote="${k}" checked aria-label="Aceitar ${esc(l.nome)}${l.foil ? " foil" : ""} a ${Prec.brl(s.preco)}">${im ? `<img src="${im}" alt="" loading="lazy">` : '<span class="semfoto">Sem imagem</span>'}${l.foil ? '<span class="selo">FOIL</span>' : ""}</label>
<div class="ln"><b>${esc(l.nome)}</b><span class="suave">${esc([l.ed, "nº " + l.num, l.idioma, l.qual].join(" "))} · ${l.foil ? "<b>foil</b>" : "não foil"} · ${plural(l.qtd, "unidade", "unidades")}</span></div>
<div class="lv">${v.length ? `<div class="vend">${barras(v, 34, true)}</div><span class="suave">${v.length > 1 ? `Vendas de ${v[0][0].slice(0, 5)} a ${v[v.length - 1][0].slice(0, 5)}` : `Venda de ${v[0][0].slice(0, 5)}`}</span>` : '<span class="suave">Sem vendas recentes desta versão</span>'}</div>
<span class="suave lc">${esc(conc.detalhe.replace(/R\$ /g, "R$\u00a0"))}</span>
<div class="lp"><strong>${Prec.brl(s.preco)}</strong><a href="${esc(linkLiga(l))}" target="_blank" rel="noopener" data-lliga="${k}">Ver na Liga</a></div>
<div class="lr"><input data-lpreco="${k}" inputmode="decimal" autocomplete="off" placeholder="Seu preço" aria-label="Seu preço para ${esc(l.nome)}"><button class="acao" data-lok="${k}">Confirmar preço</button><button class="acao sec" data-lfora="${k}">Confirmar retirada</button></div></li>`;
}
// Só cria o que mudou: assim confirmar uma carta não apaga o que está digitado nas outras nem move a página.
function listarLote() {
  const ul = $("#o-lista"), velhos = new Map([...ul.children].map((e) => [e.dataset.k, e]));
  const novos = fila.map((l) => {
    const h = cartaLote(l), v = velhos.get(l.chave); let e = v;
    if (v?.html !== h) { const t = document.createElement("template"); t.innerHTML = h; e = t.content.firstElementChild; e.html = h; e.dataset.k = l.chave; }
    e.querySelector("[data-lote]").checked = !E.lote[l.chave]; if (e !== v) e.querySelector("[data-lpreco]").value = digitado.get(l.chave) || "";
    return e;
  });
  const fica = new Set(novos); for (const e of [...ul.children]) if (!fica.has(e)) e.remove();
  if (novos.some((e, i) => ul.children[i] !== e)) ul.replaceChildren(...novos);
}
// recado na barra presa ao topo do lote, que é onde a pessoa está olhando
function dizer(t) { aviso(t); $("#o-nota").textContent = t; }
function precoLote(k) {
  const l = fila.find((x) => x.chave === k), c = Prec.centavos(digitado.get(k)); if (!l) return;
  if (!c) return dizer(`${l.nome}: digite um preço, como 3,49, ou clique em Confirmar retirada.`);
  por(l, c, true); delete E.lote[k]; digitado.delete(k); if (!salvar()) return;
  gravarTempo(); mostrar(); dizer(`Salvo: ${l.nome} (${l.foil ? "foil" : "não foil"}) a ${Prec.brl(c)}.`);
}
function retirar(ks) { for (const k of ks) { E.lote[k] = 2; digitado.delete(k); } return salvar(); }
function botaoLote() {
  const n = fila.filter((l) => !E.lote[l.chave]).length, m = fila.filter((l) => E.lote[l.chave] && !digitado.get(l.chave)).length;
  $("#o-ok").textContent = n ? `Aceitar ${plural(n, "preço", "preços")}` : `Retirar ${plural(m, "desmarcada", "desmarcadas")}`; $("#o-ok").disabled = !n && !m;
  $("#o-nota").textContent = n && m ? `${plural(m, "desmarcada sem preço vai", "desmarcadas sem preço vão")} para Vale olhar.` : "";
}
function carta(l) {
  const troca = atual?.chave !== l.chave; atual = l;
  const x = E.leituras[l.carta], s = sug(l), im = imagem(l);
  if ($("#c-img").getAttribute("src") !== im) { im ? $("#c-img").setAttribute("src", im) : $("#c-img").removeAttribute("src"); $("#arte").style.backgroundImage = im ? `url("${im}")` : ""; }
  $("#c-img").alt = l.nome + (l.foil ? " (foil)" : ""); $("#c-nome").textContent = l.nome;
  $("#tela").classList.toggle("foil", l.foil); $("#c-tit").textContent = l.foil ? "O bot sugere para a versão foil" : "O bot sugere para a versão normal (não foil)"; $("#c-ok").textContent = l.foil ? "Aceitar preço da FOIL (Enter)" : "Aceitar (Enter)";
  $("#c-sub").textContent = `${l.ed} nº ${l.num} · ${l.raridade} · ${l.idioma} · ${l.foil ? "foil" : "não foil"} · ${l.qual} · ${pos + 1} de ${fila.length}`;
  $("#c-est").textContent = `${plural(l.qtd, "unidade", "unidades")} no nosso estoque` + (x ? `. Liga lida em ${new Date(x.t).toLocaleDateString("pt-BR")}.` : ". Ainda não lida na Liga.");
  const v = vendas(l, 8);
  $("#c-vend").hidden = !v.length; $("#c-vend").innerHTML = barras(v, 58);
  $("#c-vendt").textContent = v.length ? `Vendas desta versão, ${v[0][0].slice(0, 5)} a ${v[v.length - 1][0].slice(0, 5)} (quantidade × preço)` : "";
  // na foil, o preço já aceito da não foil entra no meio da conferência, sem botão: não muda a conta
  const nf = l.foil ? linhas.filter((y) => y.carta === l.carta && !y.foil && E.precos[y.chave]) : [], igual = nf.filter((y) => y.idioma === l.idioma && y.qual === l.qual);
  const compara = (igual.length ? igual : nf).map((y) => `<div class="fat comp"><span></span><span>Nossa versão não foil<br><span class="suave">Preço que você aceitou (${esc(y.idioma)}, ${esc(y.qual)}); só compara</span></span><span>${Prec.brl(E.precos[y.chave])}</span></div>`).join("");
  $("#c-fat").innerHTML = s.fatores.map((f) => `${f.id === "bh" ? compara : ""}<label class="fat ${E.off[f.id] ? "off" : ""} ${f.tem ? "" : "sem"}"><input type="checkbox" data-fat="${f.id}" ${E.off[f.id] ? "" : "checked"}><span>${esc(f.titulo)}<br><span class="suave">${esc(f.detalhe)}</span></span><span>${esc(f.valor)}</span></label>`).join("");
  $("#c-preco").textContent = s.preco ? Prec.brl(s.preco) : "Sem dado"; $("#c-ok").disabled = !s.preco;
  $("#c-alt").hidden = !s.alt; if (s.alt) $("#c-alt").textContent = `Usar 60% do médio: ${Prec.brl(s.alt)}`;
  $("#c-conta").textContent = s.preco ? `${Prec.brl(s.bruto)} antes de arredondar. Confiança ${s.confianca}.` : "Leia a carta na Liga ou digite o preço.";
  $("#c-avisos").innerHTML = s.avisos.map((t) => `<p class="aviso" style="margin:8px 0 0">${esc(t)}</p>`).join("");
  if (troca) { $("#c-meu").value = ""; if (F && aba !== "lote") pintarFlut(l); }
  const p = E.precos[l.chave]; if (p || troca) $("#c-salvo").textContent = p ? "Preço salvo: " + Prec.brl(p) : "";
}
function definir(c) {
  const l = atual; if (!l || !c) return;
  por(l, c); if (!salvar()) return; gravarTempo();
  if (aba === "feitas") pos++;
  mostrar(); $("#c-salvo").textContent = `Salvo: ${l.nome} (${l.foil ? "foil" : "não foil"}) a ${Prec.brl(c)}.${invertida(l) ? " Atenção: " + invertida(l) : ""}`;
}

// ---- janela flutuante: fica por cima de qualquer aba e grava direto aqui
let F = null; // { w: janela, l: linha mostrada }
const temFlut = () => "documentPictureInPicture" in window;
async function abrirLiga(l) {
  // o Chrome só deixa abrir uma janela por clique: no primeiro abre a flutuante, e o botão dela abre a Liga; com ela aberta, um clique basta
  if (F || !temFlut()) { window.open(linkLiga(l), "_blank", "noopener"); if (F) pintarFlut(l); return; }
  try {
    const w = await documentPictureInPicture.requestWindow({ width: 340, height: 500 }), d = w.document;
    d.documentElement.lang = "pt-BR"; d.title = "Preço da carta"; d.body.append($("#flut").content.cloneNode(true)); F = { w, l };
    for (const ev of ["pointerdown", "pointermove", "keydown"]) d.addEventListener(ev, mexeu, { capture: true, passive: true });
    d.querySelector("#f-form").onsubmit = (e) => { e.preventDefault(); confirmarFlut(Prec.centavos(d.querySelector("#f-preco").value)); };
    d.querySelector("#f-ok").onclick = () => confirmarFlut(sug(F.l).preco);
    d.querySelector("#f-alt").onclick = () => confirmarFlut(sug(F.l).alt);
    d.querySelector("#f-liga").onclick = () => w.open(linkLiga(F.l), "_blank", "noopener");
    w.addEventListener("pagehide", () => { F = null; });
    pintarFlut(l);
  } catch { F = null; erro("O Chrome não abriu a janela flutuante. Clique de novo em Abrir na Liga."); }
}
function pintarFlut(l, recado) {
  const f = (s) => F.w.document.querySelector(s), s = l && sug(l), im = l && imagem(l), p = l && E.precos[l.chave];
  F.l = l; f("#f-carta").hidden = !l; f("#f-recado").textContent = recado || (p ? "Preço salvo: " + Prec.brl(p) : ""); if (!l) return;
  f("#f-carta").classList.toggle("foil", l.foil); f("#f-img").hidden = !im; if (im) f("#f-img").src = im;
  f("#f-nome").textContent = l.nome; f("#f-sub").textContent = `${l.ed} nº ${l.num} · ${l.idioma} · ${l.qual} · ${l.foil ? "FOIL" : "não foil"} · ${plural(l.qtd, "unidade", "unidades")}`;
  f("#f-sug").textContent = s.preco ? Prec.brl(s.preco) : "Sem dado"; f("#f-ok").disabled = !s.preco;
  f("#f-alt").hidden = !s.alt; if (s.alt) f("#f-alt").textContent = `Usar 60% do médio: ${Prec.brl(s.alt)}`;
  f("#f-aviso").textContent = s.avisos.join(" "); f("#f-preco").value = "";
}
function confirmarFlut(c) {
  const l = F?.l; if (!l) return;
  const d = F.w.document;
  if (!c) { d.querySelector("#f-recado").textContent = "Digite um preço, como 3,49."; return; }
  const i = fila.findIndex((x) => x.chave === l.chave);
  por(l, c, aba === "lote"); delete E.lote[l.chave]; digitado.delete(l.chave);
  if (!salvar()) { d.querySelector("#f-recado").textContent = "Não consegui guardar. Volte ao precificador."; return; }
  gravarTempo(); if (aba === "feitas" && i >= 0) pos = i + 1; mostrar();
  const inv = invertida(l), prox = i < 0 ? l : aba === "feitas" ? fila[pos] : fila[Math.min(i, fila.length - 1)];
  if (i >= 0 && aba !== "feitas" && aba !== "lote" && prox) { pos = fila.indexOf(prox); mostrar(); }
  pintarFlut(prox || null, `Salvo: ${l.nome} (${l.foil ? "foil" : "não foil"}) a ${Prec.brl(c)}.${inv ? " Atenção: " + inv : ""}${prox ? "" : " Acabaram as cartas desta aba."}`);
}
function baixar(nome, texto, tipo) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

const CFG = { bh: "Comprar em BH: aumento máximo (%)", bhMeio: "Comprar em BH: preço em que cai à metade (R$)", foilMedio: "Foil sem venda: % do preço médio", foilPiso: "Foil com venda: mínimo em % do preço médio", meta: "Aumento do meta (%)", metaMin: "Meta a partir de (% das partidas)", estoque: "Desconto de estoque alto (%)", estoqueMin: "Estoque alto a partir de", escassez: "Aumento por pouca oferta (%)", escassezMax: "Pouca oferta até (anúncios)", tendencia: "Tendência (%)", minimo: "Sugestão mínima (R$)", dolar: "Dólar (R$)", avisoDolar: "Avisar longe do dólar (%)" };
function iniciar() {
  carregar(); carregarTempo(); try { montar(); } catch (e) { erro("O trabalho guardado não abriu: " + e.message); E.arquivos = []; montar(); }
  $("#marcador").href = "javascript:" + encodeURIComponent(`${lerCartaTexto.toString()};(${coletaPrecos.toString()})(${JSON.stringify(location.origin + "/precificador")},${ESPERA})`);
  $("#marcador").onclick = (e) => { e.preventDefault(); aviso("Arraste o botão para a barra de favoritos. Clicar aqui não lê nada."); };
  $("#b-cfg").onclick = () => $("#s-cfg").showModal();
  $("#v-ok").onclick = () => { E.cfg.favorito = 1; salvar(); ir("arquivo"); };
  $("#v-prec").onclick = () => ir("precificar");
  $("#cfg").innerHTML = Object.entries(CFG).map(([k, t]) => `<label>${t}<br><input type="number" min="0" step="any" data-cfg="${k}" value="${esc(E.cfg[k] ?? Prec.PADRAO[k])}"></label>`).join("");
  $("#arquivos").onchange = async (e) => { const f = [...e.target.files]; e.target.value = ""; await receber(f); };
  document.addEventListener("click", (e) => {
    const d = e.target.dataset;
    if (d.aba) { aba = d.aba; pos = 0; mostrar(); }
    if (d.lliga && !e.ctrlKey && !e.metaKey && !e.shiftKey) { const l = fila.find((x) => x.chave === d.lliga); if (l) { e.preventDefault(); abrirLiga(l); } }
    if (d.lok) precoLote(d.lok);
    if (d.lfora && retirar([d.lfora])) { gravarTempo(); mostrar(); dizer("Carta retirada do lote. Ela está em Vale olhar."); }
    if (d.ir) { const l = linhas.find((x) => x.chave === d.ir); busca = l.nome; aba = l.bulk ? "bulk" : "feitas"; pos = 0; mostrar(); pos = Math.max(0, fila.indexOf(l)); mostrar(); ir("precificar"); }
    if (d.etapa) ir(d.etapa);
    if (d.ver) { E.cfg.lote = d.ver; salvar(); mostrar(); }
    if (d.tirar) { E.arquivos.splice(+d.tirar, 1); montar(); salvar(); tudo(); }
    if (d.fora) { E.fora.push(d.fora); delete E.precos[d.fora]; montar(); salvar(); mostrar(); }
  });
  document.addEventListener("input", (e) => {
    const t = e.target, d = t.dataset;
    if (d.lote) { t.checked ? delete E.lote[d.lote] : (E.lote[d.lote] = 1); if (t.checked) { digitado.delete(d.lote); t.closest("li").querySelector("[data-lpreco]").value = ""; } salvar(); botaoLote(); }
    if (d.lpreco) { t.value.trim() ? digitado.set(d.lpreco, t.value) : digitado.delete(d.lpreco); botaoLote(); }
    if (t.id === "busca") { const p = t.selectionStart; busca = t.value; pos = 0; mostrar(); $("#busca").focus(); $("#busca").setSelectionRange(p, p); }
    if (d.fat) { t.checked ? delete E.off[d.fat] : (E.off[d.fat] = 1); salvar(); const k = d.fat; mostrar(); $(`[data-fat=${k}]`)?.focus(); }
    if (d.cfg) { const n = parseFloat(t.value); if (n >= 0) E.cfg[d.cfg] = n; else delete E.cfg[d.cfg]; salvar(); mostrar(); }
  });
  $("#c-ok").onclick = () => definir(atual && sug(atual).preco);
  const usar = () => { const c = Prec.centavos($("#c-meu").value); c ? definir(c) : ($("#c-salvo").textContent = "Digite um preço, como 3,49."); };
  $("#c-alt").onclick = () => definir(atual && sug(atual).alt);
  $("#c-usar").onclick = usar;
  $("#c-ant").onclick = () => { pos--; mostrar(); }; $("#c-prox").onclick = () => { pos = (pos + 1) % fila.length; mostrar(); };
  $("#c-liga").onclick = () => abrirLiga(atual);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "c-meu") return usar();
    if (e.key === "Enter" && e.target.dataset.lpreco) return precoLote(e.target.dataset.lpreco);
    if (etapa !== "precificar" || $("#s-cfg").open || $("#tela").hidden || /INPUT|SELECT|TEXTAREA|BUTTON|A|SUMMARY/.test(e.target.tagName)) return;
    if (e.key === "Enter") $("#c-ok").click(); if (e.key === "ArrowRight") $("#c-prox").click(); if (e.key === "ArrowLeft") $("#c-ant").click();
  });
  $("#b-ok").onclick = () => { const c = Prec.centavos($("#b-preco").value); if (!c) return erro("Digite o preço único do bulk, como 1,99."); erro(""); for (const l of fila) por(l, c, true); if (salvar()) { gravarTempo(); mostrar(); aviso(`${plural(fila.length, "linha", "linhas")} do bulk a ${Prec.brl(c)}.`); } };
  $("#o-ok").onclick = () => {
    const f = fila.filter((l) => !E.lote[l.chave]), r = fila.filter((l) => E.lote[l.chave] && !digitado.get(l.chave)), d = fila.length - f.length - r.length;
    for (const l of f) { const c = sug(l).preco; if (c) por(l, c, true); }
    if (!retirar(r.map((l) => l.chave))) return;
    gravarTempo(); mostrar();
    dizer([f.length ? `${plural(f.length, "preço aceito", "preços aceitos")} em lote. Para mudar algum, abra Precificadas.` : "", r.length ? `${plural(r.length, "carta retirada está", "cartas retiradas estão")} em Vale olhar.` : "", d ? `${plural(d, "carta tem preço digitado e não confirmado", "cartas têm preço digitado e não confirmado")}: ainda está aqui.` : ""].filter(Boolean).join(" "));
  };
  $("#l-abrir").onclick = async () => { const w = window.open("about:blank", "_blank"), c = await lote(); if (!w) return erro("O navegador bloqueou a aba da Liga. Permita pop-ups para este site e clique de novo."); w.opener = null; w.location.href = "https://www.ligalorcana.com.br/?view=cards/search#lote=" + c; };
  $("#l-copiar").onclick = async () => { try { await navigator.clipboard.writeText(await lote()); aviso("Lote copiado. Cole no quadro que o favorito mostra na Liga."); } catch { erro("O navegador não deixou copiar o lote."); } };
  $("#l-reler").onchange = mostrar;
  $("#d-dec").onchange = (e) => { E.cfg.decimal = e.target.value; salvar(); };
  $("#d-baixar").onclick = async () => { let n = 0; for (const a of arqs) if (a.linhas.some((l) => E.precos[l.chave])) { baixar(a.nome.replace(/(_sem_preco)?(_COM_PRECO)?\.csv$/i, "") + "_COM_PRECO.csv", Prec.gravar(a, E.precos, E.cfg.decimal || ","), "text/csv"); n++; await new Promise((r) => setTimeout(r, 600)); } aviso(plural(n, "arquivo baixado", "arquivos baixados") + ". Se o navegador perguntar, permita vários downloads."); };
  $("#d-backup").onclick = () => baixar("copia-precificador.json", JSON.stringify({ tipo: "copia-precificador", estado: E, tempo: T }), "application/json");
  for (const ev of ["pointerdown", "pointermove", "keydown", "wheel", "visibilitychange"]) document.addEventListener(ev, mexeu, { capture: true, passive: true });
  window.addEventListener("pagehide", () => { if (visto) gravarTempo(); });
  window.addEventListener("storage", (e) => { if (e.key === CHT) carregarTempo(); if (e.key === CH) { carregar(); montar(); tudo(); aviso("Atualizado com o que chegou em outra aba."); } });
  const chegar = async () => {
    const m = location.hash.match(/^#l=([\w-]+)$/); if (!m) return;
    history.replaceState(null, "", "#arquivo"); await receberLeituras(m[1]);
  };
  window.addEventListener("hashchange", () => chegar().then(tudo));
  chegar().then(() => { tudo(); lorcast(); });
}
iniciar();
