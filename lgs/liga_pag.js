"use strict";
// Página /relatorioliga: recebe o JSON da coleta (fragmento #d=…, arquivo ou texto colado), mostra o relatório e baixa os PDFs.
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lerConfig = () => { try { return L_.configurar(JSON.parse(localStorage.getItem("liga_config"))); } catch { return L_.configurar(null); } };
const L_ = window.Liga;
let dados = null, calc = null;

function tabela(cab, linhas, dir) {
  return `<table><tr>${cab.map((h, i) => `<th class="${dir.includes(i) ? "n" : ""}">${esc(h)}</th>`).join("")}</tr>` +
    linhas.map((l) => `<tr>${l.map((t, i) => `<td class="${dir.includes(i) ? "n" : ""}">${esc(t)}</td>`).join("")}</tr>`).join("") + "</table>";
}
const mini = (rs) => rs.length ? `<div class="miniaturas">${rs.map((r) => `<figure>${r.img ? `<img src="${esc(r.img)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ""}<figcaption>${esc(r.q + "x " + L_.nome(r))}<br>${esc(r.ed.toUpperCase() + (r.ex ? " · " + r.ex : ""))}<br><b>${r.c === null ? "sem preço" : L_.brl(r.c)}</b></figcaption></figure>`).join("")}</div>` : '<p class="suave">Nenhuma.</p>';

function mostrar(bruto) {
  $("#erro").textContent = "";
  try {
    dados = L_.validar(bruto);
  } catch (e) { $("#erro").textContent = e.message + " Não vou mostrar números sem a soma conferir: refaça a coleta."; return; }
  calc = L_.calcular(dados, lerConfig());
  const c = calc, s = L_.resumo(dados, c), lim = L_.brl(Math.round(c.cfg.limite * 100));
  $("#resultado").hidden = false;
  $("#r-titulo").textContent = dados.titulo || "Coleção " + dados.id;
  $("#r-sub").textContent = `${dados.jogo}, id ${dados.id}. Menor preço de compra. Consulta em ${dados.data}.`;
  $("#r-aviso").textContent = dados.conferido ? "" : "Coleção de uma página só: a soma não foi conferida com o total da Liga. Confira os números.";
  $("#r-simples").innerHTML = tabela(["Item", "Valor"], s.simples.map(([n, v]) => [n, L_.brl(v)]), [1]);
  $("#r-faixas").innerHTML = tabela(["Faixa", "Cartas", "Valor total"], s.faixas.map(([n, q, v]) => [n, L_.num(q), L_.brl(v)]), [1, 2]);
  $("#r-limpo-t").innerHTML = `<h3>Acima de ${esc(lim)} sem terrenos básicos</h3>`;
  $("#r-limpo").innerHTML = tabela(["Item", "Cartas", "Valor"], s.limpo.map(([n, q, v]) => [n, q === null ? "" : L_.num(q), L_.brl(v)]), [1, 2]);
  $("#r-desc-t").innerHTML = `<h3>Descontos (cartas acima de ${esc(lim)}, sem básicos)</h3>`;
  $("#r-desc").innerHTML = tabela(["Desconto", "Valor final"], s.descontos.map(([n, v]) => [n, L_.brl(v)]), [1]);
  const altos = [...c.todas].sort((a, b) => b.c - a.c).slice(0, 5).map((r) => [L_.nome(r), L_.brl(r.c), r.q + "x"]);
  $("#r-altos").innerHTML = tabela(["Carta", "Menor preço", "Cópias"], altos, [1, 2]);
  $("#r-alertas").innerHTML = `<h3>Alerta: cartas de exatamente ${esc(lim)}</h3>${mini(c.iguais)}<h3>Alerta: terrenos básicos acima de ${esc(lim)}</h3>${mini(c.basicas)}` +
    (c.sem_preco.length ? `<h3>Alerta: cartas sem preço (fora dos totais)</h3>${mini(c.sem_preco)}` : "");
  $("#r-baixas-t").textContent = `Cartas abaixo de ${lim} (relatório)`;
  const b = L_.linhasBaixas(c);
  $("#r-baixas").innerHTML = b.length ? tabela(["Carta", "Preço"], b, [1]) : '<p class="suave">Nenhuma.</p>';
  $("#r-todas").innerHTML = tabela(["Carta", "Menor da liga", "Valor de bulk", "Com desconto"], L_.linhasColecao(dados, c), [1, 2, 3]);
  $("#resultado").scrollIntoView();
}

async function baixar(tipo) {
  const botoes = [$("#baixar-relatorio"), $("#baixar-breakdown")], est = $("#r-estado");
  botoes.forEach((b) => (b.disabled = true));
  try {
    est.textContent = "Carregando miniaturas…";
    const urls = [...calc.iguais, ...calc.basicas, ...calc.sem_preco].map((r) => r.img);
    const imagens = await LigaPdf.miniaturas(urls, (n) => (est.textContent = `Miniaturas ${n}/${new Set(urls.filter(Boolean)).size}…`));
    const falhas = new Set(urls.filter(Boolean)).size - imagens.size;
    est.textContent = "Gerando o PDF…";
    const doc = LigaPdf.gerar(window.jspdf.jsPDF, L_, dados, calc, imagens, tipo);
    doc.save(L_.nomeArquivo(tipo, dados));
    est.textContent = falhas ? `PDF gerado. Imagens que falharam: ${falhas} (ficam como "sem imagem").` : "PDF gerado.";
  } catch (e) { est.textContent = "Erro ao gerar o PDF: " + e.message; }
  botoes.forEach((b) => (b.disabled = false));
}

async function descomprimir(b64) {
  const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/")), bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
}

// Plano C (celular sem favorito): o código-fonte de cada página da coleção, colado aqui, vira o mesmo JSON da coleta.
const fontes = [];
function dadosDasFontes() {
  const rows = [], base = "https://www.ligamagic.com.br/";
  let pages = 1, q = null, titulo = "";
  for (const t of fontes) {
    const doc = new DOMParser().parseFromString(t, "text/html");
    lerCartas(doc, rows, base);
    const links = [...doc.querySelectorAll(".col-pagination a")].map((a) => new URL(a.getAttribute("href"), base).href).filter((h) => /[?&]page=\d+/.test(h));
    if (links.length) { pages = Math.max(pages, ...links.map((h) => +h.match(/[?&]page=(\d+)/)[1])); q = q || new URL(links[0]).searchParams; }
    titulo = titulo || doc.title.split(" - Cole")[0];
  }
  return { id: (q && q.get("id")) || "", jogo: fontes.some((t) => /ligalorcana\.com\.br/i.test(t)) ? "LigaLorcana" : "LigaMagic", titulo, data: new Date().toLocaleDateString("pt-BR"), pages, done: q && q.get("pgB") && rows.reduce((n, r) => n + r.q, 0) === +q.get("pgB") ? pages : fontes.length,
    err: null, total_cartas: q && q.get("pgB") ? +q.get("pgB") : null, total_valor: q && q.get("pgC") ? +q.get("pgC") : null, rows };
}
let baseColecao = "";   // https://www.<liga>.com.br/?view=colecao/colecao&id=…&orderBy=8&modoExibicao=2
function linkColecao() {
  try {
    const u = new URL($("#fonte-link").value.trim());
    if (!/(^|\.)(ligamagic|ligalorcana)\.com\.br$/.test(u.hostname) || !/^\d+$/.test(u.searchParams.get("id") || "")) return "";
    return `https://${u.hostname}/?view=colecao/colecao&id=${u.searchParams.get("id")}&orderBy=8&modoExibicao=2`;
  } catch { return ""; }
}
function copiar(texto, botao) {
  navigator.clipboard.writeText(texto).then(() => (botao.textContent = "Copiado"), () => { prompt_(texto, botao); });
}
function prompt_(texto, botao) {   // sem permissão de área de transferência: mostra o link para copiar à mão
  const c = document.createElement("input"); c.value = texto; c.readOnly = true; c.style.width = "100%"; botao.replaceWith(c); c.select();
}
function mostrarLinks(paginas) {
  const cx = $("#fonte-links"); cx.textContent = "";
  if (!baseColecao) return;
  for (let n = 1; n <= paginas; n++) {
    const l = document.createElement("div"), b = document.createElement("button");
    b.type = "button"; b.className = "peq"; b.textContent = "Copiar link";
    const url = "view-source:" + baseColecao + (paginas > 1 || n > 1 ? "&page=" + n : "");
    b.addEventListener("click", () => copiar(url, b));
    l.append(`Página ${n} de ${paginas} `, b); cx.append(l);
  }
}
function estadoFontes() {
  const est = $("#fonte-estado"), gerar = $("#fonte-gerar");
  gerar.disabled = true;
  if (!fontes.length) {
    est.textContent = baseColecao ? `Link confirmado (coleção ${baseColecao.match(/id=(\d+)/)[1]}). Copie o link da página 1, abra, copie o código-fonte e cole abaixo. Os links das outras páginas aparecem depois que você adicionar a página 1 (é nela que o site descobre quantas são).` : "Cole o link da coleção e toque em Confirmar link.";
    mostrarLinks(baseColecao ? 1 : 0); return;
  }
  try {
    const d = dadosDasFontes(), lidas = d.rows.reduce((n, r) => n + r.q, 0);
    const completa = fontes.length >= d.pages || (d.total_cartas != null && lidas === d.total_cartas);
    est.textContent = completa ? `Pronto: ${fontes.length} página(s) lida(s), ${lidas} cartas. Toque em Gerar relatório.`
      : `${fontes.length} de ${d.pages} página(s) adicionada(s) (${lidas} de ${d.total_cartas ?? "?"} cartas). Faltam as páginas ${[...Array(d.pages).keys()].map((i) => i + 1).slice(fontes.length).join(", ")}: use os links da lista.`;
    gerar.disabled = !completa;
    mostrarLinks(d.pages);
  } catch (e) { est.textContent = e.message; }
}

function iniciar() {
  $("#fonte-link").addEventListener("input", () => { $("#fonte-confirmar").disabled = !linkColecao(); baseColecao = ""; estadoFontes(); });
  $("#fonte-confirmar").addEventListener("click", () => { baseColecao = linkColecao(); estadoFontes(); });
  $("#fonte-add").addEventListener("click", () => {
    const t = $("#fonte").value.trim();
    if (t.length < 1000) {
      $("#fonte-estado").textContent = /^(view-source:)?https?:\/\/\S+$/i.test(t)
        ? "Isso é o link, não o código-fonte. Cole o link na barra de endereço do navegador, abra, selecione tudo, copie e só então cole aqui."
        : "Cole o código-fonte inteiro da página (ele é bem longo, milhares de linhas).";
      return;
    }
    for (const doc of t.split(/(?=<!doctype\s+html)/i)) if (doc.length > 1000 && !fontes.includes(doc)) fontes.push(doc);
    $("#fonte").value = ""; estadoFontes();
  });
  $("#fonte-limpar").addEventListener("click", () => { fontes.length = 0; $("#fonte").value = ""; estadoFontes(); });
  $("#fonte-gerar").addEventListener("click", () => { try { mostrar(dadosDasFontes()); } catch (e) { $("#erro").textContent = e.message; } });
  estadoFontes();
  const site = location.origin + "/relatorioliga", marca = $("#marcador");
  marca.href = "javascript:" + encodeURIComponent(`${lerCartas.toString()};(${coletaLiga.toString()})(${JSON.stringify(site)})`);
  if (matchMedia("(pointer:coarse)").matches) $("#fonte-sec").open = true;
  marca.addEventListener("click", (e) => { e.preventDefault(); $("#erro").textContent = "Arraste o botão para a barra de favoritos; clicar aqui não coleta nada."; });
  $("#baixar-relatorio").addEventListener("click", () => baixar("relatorio"));
  $("#baixar-breakdown").addEventListener("click", () => baixar("breakdown"));
  $("#usar-colado").addEventListener("click", () => { try { mostrar(JSON.parse($("#colar").value)); } catch { $("#erro").textContent = "Isso não é um JSON válido."; } });
  $("#arquivo").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 20e6) { $("#erro").textContent = "Arquivo grande demais."; return; }
    try { mostrar(JSON.parse(await f.text())); } catch { $("#erro").textContent = "Isso não é um JSON válido."; }
  });
  const m = location.hash.match(/^#d=([\w-]+)$/);
  if (m) {
    history.replaceState(null, "", location.pathname);
    descomprimir(m[1]).then(mostrar, () => { $("#erro").textContent = "Os dados do link não puderam ser lidos. Colete de novo."; });
  }
}
iniciar();
