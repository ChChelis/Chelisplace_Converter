"use strict";
// Fluxo do pedido: entrada → orçamento → conferência (bot local) → ficha e Pix. Usa as peças de app.js (sessao, chamar, pronto…).
const pedido = { fontes: [], alteracoes: [], modo: "normal", precos: {}, padrao: null, cardId: null, foil: {} };   // foil: { [id da arte]: cópias em foil } (pedido misto)
// Jogo do pedido: Magic (padrão) ou Lorcana. Os dois não se misturam (material, kit e fonte das imagens são outros).
const jogoDe = (f) => f.jogo || "magic";
const jogoDoPedido = () => (pedido.fontes.some((f) => jogoDe(f) === "lorcana") ? "lorcana" : "magic");
const lerJson = (k, pad) => { try { return JSON.parse(guardado.ler(k)) || pad; } catch { return pad; } };

// ---------- entrada ----------
// Vários pedidos no mesmo pedido: a checagem e a montagem leem UM XML só, juntando os dos pedidos (slots em sequência).
const xmlEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function xmlCombinado(fontes) {
  const xmls = fontes.filter((f) => f.xmlTexto);
  if (!xmls.length) return null;
  if (xmls.length === 1) return xmls[0].xmlTexto;
  let off = 0, fr = "", bk = "", total = 0; const cbs = [];
  const carta = (c, add) => {
    const q = (t) => c.querySelector(t)?.textContent || "";
    const slots = q("slots").split(",").map((s) => s.trim()).filter((s) => s !== "").map((s) => +s + add);
    return { id: q("id").trim(), slots, nome: q("name"), query: q("query") };
  };
  const xml = (c) => `<card><id>${xmlEsc(c.id)}</id><slots>${c.slots.join(",")}</slots><name>${xmlEsc(c.nome)}</name><query>${xmlEsc(c.query)}</query></card>`;
  for (const f of xmls) {
    const doc = new DOMParser().parseFromString(f.xmlTexto, "application/xml"), padrao = new Set(f.padraoIds || []);
    let maior = -1;
    for (const c of doc.querySelectorAll("fronts > card")) { const k = carta(c, off); fr += xml(k); total += k.slots.length; maior = Math.max(maior, ...k.slots.map((s) => s - off)); }
    for (const c of doc.querySelectorAll("backs > card")) { const k = carta(c, off); if (padrao.has(k.id)) cbs.push(k.id); else bk += xml(k); }
    for (const t of doc.querySelectorAll("cardback")) if (t.textContent.trim()) cbs.push(t.textContent.trim());
    off += maior + 1;
  }
  return `<?xml version="1.0" encoding="utf-8"?><order><details><quantity>${total}</quantity></details><fronts>${fr}</fronts><backs>${bk}</backs>${[...new Set(cbs)].map((i) => `<cardback>${xmlEsc(i)}</cardback>`).join("")}</order>`;
}
let ultimoXmlTexto = "", xmlDeFontes = false;
// Trocas “usar no lugar”: o ID de uma imagem que sumiu do MPCFill é trocado, no XML, pelo ID da imagem que você subiu à mão
function aplicarTrocas(txt) {
  for (const [antigo, novo] of Object.entries(sessao.trocas || {})) txt = txt.replace(new RegExp("<id>\\s*" + antigo + "\\s*</id>", "g"), `<id>${novo}</id>`);
  return txt;
}
// Troca de arte (etapa 4): as cópias trocadas saem do XML (a carta passa a pedir menos cópias da arte original); as imagens novas entram como pendentes atribuídas.
function aplicarSubstituicoes(txt) {
  for (const s of sessao.substituicoes || []) txt = tirarSlotsDoXml(txt, s.id, s.copias, s.verso ? "backs" : "fronts");
  return txt;
}
function sincronizarXml() {
  let x = xmlCombinado(pedido.fontes); if (x !== null) x = aplicarSubstituicoes(aplicarTrocas(x));
  const n = pedido.fontes.filter((f) => f.xmlTexto).length;
  if (x === null) {  // nenhum pedido com XML: se o XML atual veio das fontes, solta
    if (xmlDeFontes) { sessao.xml = null; sessao.xmlNome = ""; sessao.conferencia = null; ultimoXmlTexto = ""; xmlDeFontes = false; atualizarRotulos(); }
    return;
  }
  if (x === ultimoXmlTexto) return;
  ultimoXmlTexto = x; xmlDeFontes = true;
  sessao.xml = new TextEncoder().encode(x).buffer;
  sessao.xmlNome = n === 1 ? pedido.fontes.find((f) => f.xmlTexto).titulo : `${n} pedidos combinados`;
  sessao.conferencia = null;  // o XML mudou: conferir de novo
  atualizarRotulos();
}
// Slots sem imagem da arte pedida: "nenhum serviu" no bot + cópias cuja arte você trocou (a imagem nova é atribuída a elas)
const subsOrdenadas = () => { const l = sessao.substituicoes || [], fr = l.filter((s) => !s.verso); return [...fr.flatMap((f) => [f, ...l.filter((v) => v.verso && v.frenteId === f.id)]), ...l.filter((v) => v.verso && !fr.some((f) => f.id === v.frenteId))]; };   // o verso trocado vem logo depois da frente trocada (saem juntos no fim)
const pendentesBot = () => [...pedido.fontes.flatMap((f) => f.frentes.filter((c) => c.pendente)),
  ...subsOrdenadas().flatMap((s) => Array.from({ length: s.copias }, () => ({ nome: s.nome, set: "troca", cn: s.id.slice(0, 8), pendente: true, troca: true })))];
window.pendentesBot = pendentesBot;
const assinatura = (f) => [...f.frentes, ...f.versos].map((c) => c.id || c.nome).join("|") + "#" + f.frentes.length;
function addFonte(f) {
  if (pedido.fontes.length && jogoDe(f) !== jogoDe(pedido.fontes[0])) {
    $("#e-erro").textContent = `Este pedido já é de ${jogoDe(pedido.fontes[0]) === "lorcana" ? "Lorcana" : "Magic"}: Magic e Lorcana não se misturam no mesmo pedido (outro material e outro kit). Remova o que já está aí ou comece um pedido novo.`;
    return false;
  }
  const i = pedido.fontes.findIndex((x) => assinatura(x) === assinatura(f));
  if (i >= 0) { pedido.fontes[i] = f; $("#e-erro").textContent = "Esse pedido já estava na lista: mantive uma cópia só."; }  // mesmo conteúdo (ex.: XML do arquivo e do bot)
  else pedido.fontes.push(f);
  renderFontes();
  return true;
}
function renderFontes() {
  sincronizarXml();
  const c = $("#e-fontes");
  const mais = pedido.fontes.length > 0;
  $("#e-t-lista").textContent = mais ? "Adicionar outra lista" : "Lista colada";
  $("#e-t-xml").textContent = mais ? "Adicionar outro(s) XML do MPCFill" : "XML do MPCFill";
  $("#e-t-deck").textContent = mais ? "Adicionar outra(s) decklist(s)" : "Imagens + decklist";
  $("#e-mais").innerHTML = mais ? `<p class="aviso">Já há ${pedido.fontes.length} pedido(s) neste pedido. Usar qualquer uma das entradas de novo <b>adiciona outro pedido</b> (não substitui o que já está aí). Para tirar um, use Remover.</p>` : "";
  c.innerHTML = (pedido.fontes.length > 1 ? `<p class="ok">${pedido.fontes.length} pedidos juntos neste pedido: os slots são somados e os kits incompletos se completam (veja a economia no Orçamento).</p>` : "") + pedido.fontes.map((f, i) => `<div class="fonte"><b>${esc(f.titulo)}</b><span class="suave">${f.frentes.length} frentes${f.versos.length ? " + " + f.versos.length + " versos" : ""}${f.frentes.some((c) => c.pendente) ? " · " + f.frentes.filter((c) => c.pendente).length + " aguardando imagem (outra fonte)" : ""}</span>${(f.versoPadrao || []).map((v) => `<span class="suave">· verso padrão “${esc(v.nome)}” (${v.qtd} slots) não conta</span>`).join("")}<button class="peq" data-rm="${i}">Remover</button></div>`).join("");
  c.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { pedido.fontes.splice(+b.dataset.rm, 1); renderFontes(); }));
  atualizarResumo();
  atualizarPassos();
  preencherOrcamento();
  renderFicha();
}
// O bot só é necessário se algum pedido entrou como lista; XML (do MPCFill ou do bot) e imagens + decklist seguem direto.
const precisaBot = () => pedido.fontes.some((f) => f.origem === "lista");
const botDispensavel = () => pedido.fontes.length > 0 && !precisaBot();
function atualizarPassos() {
  const b = document.querySelector("#passos [data-aba=conferencia]");
  if (!b) return;
  const pular = botDispensavel();
  b.classList.toggle("pulada", pular);
  b.innerHTML = `<b>3</b> Conferência${pular ? ' <small>(não precisa)</small>' : ""}`;
}
const totais = () => ({
  frentes: pedido.fontes.reduce((n, f) => n + f.frentes.length, 0),
  versos: pedido.fontes.reduce((n, f) => n + f.versos.length, 0),
});
function atualizarResumo() {
  const t = totais();
  $("#resumo").innerHTML = pedido.fontes.length
    ? `<span><b>${t.frentes}</b> frentes</span><span><b>${t.versos}</b> versos</span><span><b>${t.frentes + t.versos}</b> slots</span><span><b>${Math.ceil((t.frentes + t.versos) / slotsPorFolha())}</b> ${ehA4($("#o-modo").value) ? "folhas A4" : "páginas"}</span>`
    : `<span>Nenhum pedido carregado ainda.</span>`;
}
$("#e-lista-add").onclick = () => {
  const bruto = $("#e-lista").value, det = Lorcana.detectar(bruto);
  if (det.tipo === "duels" || det.tipo === "liga") { $("#e-lista").value = ""; addLorcana(bruto); return; }   // link do duels.ink ou página da LigaLorcana colada aqui: é Lorcana
  const n = lerLista($("#e-lista").value);
  $("#e-erro").textContent = n.length ? "" : "Não achei nenhuma linha no formato “1 Nome” ou “2x Nome”.";
  if (n.length) { addFonte({ titulo: "Lista colada", origem: "lista", frentes: n, versos: [] }); $("#e-lista").value = ""; }
};
// Lorcana: link do duels.ink, texto ou HTML da LigaLorcana -> cartas resolvidas no Lorcast -> um "pedido" no mesmo formato do XML do MPC
// (o ID do arquivo no Drive é o ID da carta no Lorcast, "crd_…"), então a Checagem, a Montagem e o resto seguem como no Magic.
async function addLorcana(entrada, nomeArq) {
  const est = $("#e-lorcana-estado"), erro = $("#e-erro");
  erro.textContent = ""; est.textContent = "";
  const det = Lorcana.detectar(entrada);
  if (!det.linhas.length) { erro.textContent = "Não achei cartas: cole o link do deck do duels.ink, uma lista (“4 Elsa - Spirit of Winter”) ou escolha a página do deck da LigaLorcana salva (.html)."; return false; }
  const origem = { duels: "duels.ink", liga: "LigaLorcana", texto: "lista" }[det.tipo];
  const buscar = async (u) => { const x = await fetch(u); if (!x.ok) { const e = new Error("Lorcast " + x.status); e.status = x.status; throw e; } return x.json(); };
  est.textContent = `Consultando o Lorcast: 0 de ${det.linhas.length}…`;
  let res;
  try { res = await Lorcana.resolver(det.linhas, buscar, { aoProgredir: (a, b) => { est.textContent = `Consultando o Lorcast: ${a} de ${b}…`; } }); }
  catch (e) { est.textContent = ""; erro.textContent = "Não consegui consultar o Lorcast: " + e.message; return false; }
  const f = Lorcana.fonteDe(res);
  await pronto;
  const xml = await chamar("lorcana_xml", { cartas: f.grupos, titulo: `Lorcana (${origem})` });
  const lido = lerXmlMpc(new TextEncoder().encode(xml).buffer);
  const titulo = `Lorcana (${origem})${nomeArq ? ": " + nomeArq : ""}`;
  const ok = addFonte({ titulo, origem: "lorcana", jogo: "lorcana", ...lido, frentes: f.frentes, versos: [], padraoIds: [], versoPadrao: [] });
  const avisos = [];
  if (f.ruins.length) avisos.push(`<span class="alerta">${f.ruins.length} linha(s) o Lorcast não achou (viram pendentes: ${esc(f.ruins.map((x) => (x.nome || `${x.set}-${x.numero}`) + (x.edicao ? ` [${x.edicao}]` : "")).join("; "))}).</span>`);
  if (f.adivinhadas.length) avisos.push(`Sem set e número: escolhi a impressão mais antiga que não é encantada para ${esc(f.adivinhadas.join("; "))}. Confira.`);
  if (f.foraDoPadrao.length) avisos.push(`Edição fora do padrão (promo?) resolvida só pelo nome: ${esc(f.foraDoPadrao.join("; "))}. Confira.`);
  est.innerHTML = ok ? `<span class="ok">${f.frentes.length} carta(s) de ${det.linhas.length} linha(s) (${origem}).</span> ${avisos.join(" ")}` : "";
  return ok;
}
$("#e-lorcana-add").onclick = async () => { const v = $("#e-lorcana").value; if (await addLorcana(v)) $("#e-lorcana").value = ""; };
$("#e-lorcana-arq").onchange = async (e) => {
  const arqs = Array.from(e.target.files); if (!arqs.length) return;
  e.target.value = "";
  for (const arq of arqs) await addLorcana(await arq.text(), arq.name.replace(/\.html?$/i, ""));
};
// As duas entradas aceitam vários arquivos de uma vez (cada um vira um pedido dentro do mesmo pedido)
$("#e-xml").onchange = async (e) => {
  const arqs = Array.from(e.target.files); if (!arqs.length) return;
  e.target.value = "";  // o nome do arquivo fica na lista de pedidos; assim dá para adicionar outro sem confusão
  const erros = [];
  $("#e-erro").textContent = "";
  for (const arq of arqs) {
    try {
      const r = lerXmlMpc(await arq.arrayBuffer());
      addFonte({ titulo: arq.name, origem: "xml", ...r });  // a Checagem e a Montagem leem o XML combinado de todos os pedidos
    } catch (err) { erros.push(`${arq.name}: ${err.message}`); }
  }
  if (erros.length) $("#e-erro").textContent = erros.join(" · ");  // senão, mantém o aviso de “já estava na lista”, se houve
};
$("#e-deck").onchange = async (e) => {
  const arqs = Array.from(e.target.files); if (!arqs.length) return;
  e.target.value = "";
  const erros = [];
  $("#e-erro").textContent = "";
  for (const arq of arqs) {
    const n = lerLista(await arq.text());
    if (n.length) addFonte({ titulo: "Decklist: " + arq.name, origem: "deco", frentes: n, versos: [] });
    else erros.push(`${arq.name}: vazia ou fora do formato “2x Nome”`);
  }
  if (erros.length) $("#e-erro").textContent = erros.join(" · ");
};

// ---------- orçamento ----------
const VERSAO_PRECOS = 5;   // 5: Holográfico avulso 10; 4: Holográfico cobrado por adesivo (avulso 9, lote de 100 a 6,75) e caixa 0,10; 3: Leitoso 1,50 no lote de 100 (kit de 108 a R$ 150) e unidade 2,00
async function carregarPrecos() {
  await pronto;
  pedido.padrao = await chamar("orcamento_padrao");
  const salvo = lerJson("precos", {});
  pedido.precos = { normal: { ...pedido.padrao.normal, ...(salvo.normal || {}) }, foil: { ...pedido.padrao.foil, ...(salvo.foil || {}) }, foil_a4: { ...pedido.padrao.foil_a4, ...(salvo.foil_a4 || {}) }, lorcana: { ...pedido.padrao.lorcana, ...(salvo.lorcana || {}) } };
  // Atualização de preços (dez/2026): o que você salvou antes vale mais que o padrão, então a tabela nova é aplicada UMA vez (guarda a versão)
  const vSalva = +guardado.ler("precos_v") || 1;
  if (vSalva < VERSAO_PRECOS) {
    if (vSalva < 3) {   // v3: Leitoso lote de 100 (kit de 108 a 150) e avulso 2,00
      const n = pedido.padrao.normal, q = pedido.precos.normal;
      Object.assign(q, { kits: JSON.parse(JSON.stringify(n.kits)), avulso: n.avulso, avulso_auto: false, resto_em_kit: false, caixa: n.caixa, bulk: n.bulk, papel: n.papel });
    }
    if (vSalva < 4) pedido.precos.foil_a4 = JSON.parse(JSON.stringify(pedido.padrao.foil_a4));   // v5: só o avulso do Holográfico muda (para 10); o resto do que você salvou fica
    else pedido.precos.foil_a4.avulso = pedido.padrao.foil_a4.avulso;
    // v4: Holográfico por adesivo (avulso 9, lote de 100 a 6,75), caixa 0,10
    guardado.gravar("precos_v", String(VERSAO_PRECOS)); salvarPrecos();
  }
  for (const m of ["normal", "foil"]) {  // quem tem um kit de até 18 slots quer o resto como kit fechado, a menos que já tenha escolhido
    const q = pedido.precos[m];
    if (q.resto_em_kit === undefined) q.resto_em_kit = !!menorKit(q) && menorKit(q).slots <= 18;
  }
  aplicarJogo();
  desenharPrecos();
  orcar();
}
const salvarPrecos = () => guardado.gravar("precos", JSON.stringify(pedido.precos));
// Lorcana: o modo do orçamento é o do Lorcana (kit de 72 slots) e não há foil; Magic não oferece o modo do Lorcana.
function aplicarJogo() {
  if (!pedido.padrao) return;
  const l = jogoDoPedido() === "lorcana", sel = $("#o-modo");
  for (const o of sel.options) o.disabled = l ? o.value !== "lorcana" : o.value === "lorcana";
  const alvo = l ? "lorcana" : sel.value === "lorcana" ? "normal" : sel.value;
  if (sel.value !== alvo) { sel.value = alvo; sel.dispatchEvent(new Event("change")); }
  $("#o-foil-det").hidden = l;
}
function preencherOrcamento() {
  aplicarJogo();
  foilDesenhar();
  const t = totais();
  $("#o-frentes").value = t.frentes; $("#o-versos").value = t.versos;
  $("#o-origem").textContent = pedido.fontes.length ? `Vindo do pedido: ${pedido.fontes.map((f) => f.titulo).join(" + ")}. Pode ajustar os números à mão.` : "Sem pedido carregado: digite as quantidades à mão ou volte à etapa 1.";
  if (pedido.padrao) orcar();
}
const menorKit = (p) => p.kits.filter((k) => k.slots > 0).sort((x, y) => x.slots - y.slots)[0];
function precosEfetivos(modo) {
  const p = { ...pedido.precos[modo] }, k = menorKit(p);
  if (p.avulso_auto === true && k) p.avulso = k.preco / k.slots;  // avulso = preço do menor kit ÷ slots dele
  return p;
}
const ehA4 = (modo) => modo === "foil_a4";
const slotsPorFolha = (modo = $("#o-modo").value) => (ehA4(modo) ? 8 : 18);   // folha A4: 4x2 cartas; A3: 3x6 (confere com nucleo/formatos.py)
function desenharPrecos() {
  const modo = $("#o-modo").value, p = pedido.precos[modo];
  $("#o-kits").innerHTML = `<tr><th>Kit (slots)</th><th>Preço (R$)</th><th class="suave">Equivale a</th><th class="suave">Neste pedido</th><th></th></tr>` + p.kits.map((k, i) =>
    `<tr><td><input type="number" min="1" data-k="${i}" data-c="slots" value="${k.slots}"></td><td><input type="number" min="0" step="0.01" data-k="${i}" data-c="preco" value="${k.preco}"></td>
     <td class="suave" id="o-eq-${i}"></td><td id="o-uso-${i}"></td><td><button class="peq" data-krm="${i}">Remover</button></td></tr>`).join("") + `<tr><td colspan="5" class="suave" id="o-uso-resto"></td></tr>`;
  const campo = (id, rot, v, extra = "") => `<div><label>${rot}</label><input type="number" min="0" step="0.0001" data-p="${id}" value="${v}" ${extra}></div>`;
  const ef = precosEfetivos(modo), auto = p.avulso_auto === true;
  $("#o-campos").innerHTML = `<div><label>Preço por slot avulso (R$)</label><input type="number" min="0" step="0.0001" data-p="avulso" value="${+ef.avulso.toFixed(4)}" ${auto ? "disabled" : ""}>
      <label style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" id="o-avulso-auto" ${auto ? "checked" : ""}> calcular pelo menor kit</label>
      <label style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" id="o-resto-kit" ${p.resto_em_kit ? "checked" : ""}> o que sobrar vira um kit do menor tamanho</label></div>` +
    campo("colagem", `Colagem por adesivo (R$; paga pela ${ehA4(modo) ? "folha" : "página"} inteira)`, p.colagem) +
    (p.caixa !== undefined ? campo("caixa", "Caixa por adesivo (R$; só os slots do pedido; sem caixa é lucro)", p.caixa) + campo("bulk", "Bulk por adesivo (R$; a carta de trás; só os slots do pedido)", p.bulk) + campo("papel", "Papel por adesivo (R$; 0 = já embutido na impressão)", p.papel) : "") +
    (p.impressao_pagina !== undefined ? campo("impressao_pagina", "Impressão por página (R$)", p.impressao_pagina)
      : p.impressao_slot !== undefined ? campo("impressao_slot", "Impressão por adesivo (R$; 1,275 = 10,20 por folha, a pior faixa da gráfica; vale para todos os pedidos)", p.impressao_slot)
        + `<div><label>Faixas da gráfica (R$ por folha A4, pelo nº de folhas arredondado para cima; só para saber o custo real antes de dar desconto)</label><table>${(p.faixas_a4 || []).map((f, i) => `<tr><td>${f[0]}${f[1] == null ? " em diante" : " a " + f[1]} folhas</td><td><input type="number" min="0" step="0.01" data-faixa="${i}" value="${f[2]}"></td></tr>`).join("")}</table></div>`
        : campo("impressao_kit", "Impressão por kit foil (R$)", p.impressao_kit) + campo("impressao_pagina_extra", "Página extra foil (R$)", p.impressao_pagina_extra));
  const eq = () => p.kits.forEach((k, i) => { const el = $("#o-eq-" + i); if (el) el.textContent = k.slots > 0 ? `${Math.ceil(k.slots / 18)} página(s) · R$ ${fmt(k.preco / k.slots)}/slot` : ""; });
  eq();
  $("#o-kits").querySelectorAll("input").forEach((el) => (el.oninput = () => { p.kits[+el.dataset.k][el.dataset.c] = +el.value; salvarPrecos(); eq(); const av = $("#o-campos [data-p=avulso]"); if (p.avulso_auto === true) av.value = +precosEfetivos(modo).avulso.toFixed(4); orcar(); }));
  $("#o-kits").querySelectorAll("[data-krm]").forEach((b) => (b.onclick = () => { p.kits.splice(+b.dataset.krm, 1); salvarPrecos(); desenharPrecos(); orcar(); }));
  $("#o-campos").querySelectorAll("input[data-p]").forEach((el) => (el.oninput = () => { p[el.dataset.p] = +el.value; salvarPrecos(); orcar(); }));
  $("#o-campos").querySelectorAll("input[data-faixa]").forEach((el) => (el.oninput = () => { p.faixas_a4[+el.dataset.faixa][2] = +el.value || 0; salvarPrecos(); orcar(); }));
  $("#o-resto-kit").onchange = (e) => { p.resto_em_kit = e.target.checked; salvarPrecos(); orcar(); };
  $("#o-avulso-auto").onchange = (e) => { p.avulso_auto = e.target.checked; if (!e.target.checked) p.avulso = +precosEfetivos(modo).avulso.toFixed(4); salvarPrecos(); desenharPrecos(); orcar(); };
}
$("#o-kit-add").onclick = () => { pedido.precos[$("#o-modo").value].kits.push({ slots: 18, preco: 30 }); salvarPrecos(); desenharPrecos(); orcar(); };
$("#o-restaurar").onclick = () => { pedido.precos[$("#o-modo").value] = JSON.parse(JSON.stringify(pedido.padrao[$("#o-modo").value])); salvarPrecos(); desenharPrecos(); orcar(); };
const MATERIAL_LEITOSO = "Vinil Adesivo Leitoso (não foil, A3)", MATERIAL_HOLO = "Vinil Adesivo Holográfico (foil, A4)";
// Material de cada parte do pedido, para a linha "Material:" do card do Trello
function materiaisDoPedido(r) {
  const partes = r.formato === "misto" ? r.grupos.map((g) => ({ nome: g.formato === "A4" ? MATERIAL_HOLO : MATERIAL_LEITOSO, folhas: g.paginas, unidade: g.formato === "A4" ? "folha" : "página" }))
    : r.formato === "A4" ? [{ nome: MATERIAL_HOLO, folhas: r.paginas, unidade: "folha" }]
    : [{ nome: pedido.modo === "foil" ? "Foil A3 (antigo)" : pedido.modo === "lorcana" ? "Lorcana · " + MATERIAL_LEITOSO : MATERIAL_LEITOSO, folhas: r.paginas, unidade: "página" }];
  return partes.filter((m) => m.folhas > 0);
}
const foilAtivo = () => jogoDoPedido() !== "lorcana" && Object.keys(foilValido(pedido.fontes, pedido.foil)).length > 0;
function foilDesenhar() {
  const cartas = cartasParaFoil(pedido.fontes), busca = semAcento($("#o-foil-busca").value.trim()), marc = foilValido(pedido.fontes, pedido.foil);
  const n = Object.values(marc).reduce((t, v) => t + v, 0);
  $("#o-foil-resumo").textContent = n ? `· ${n} carta(s) em foil` : "";
  if (!cartas.length) { $("#o-foil-lista").innerHTML = `<p class="suave">Nenhuma carta de XML carregada ainda (só cartas com ID do MPCFill podem ser marcadas).</p>`; return; }
  const vis = cartas.filter((c) => !busca || semAcento(c.nome).includes(busca));
  $("#o-foil-lista").innerHTML = `<table>` + vis.slice(0, 400).map((c) => `<tr><td>${esc(c.nome)} <span class="suave">× ${c.qtd}</span></td>
    <td>foil: <input type="number" min="0" max="${c.qtd}" style="width:4.5em" data-foil="${esc(c.id)}" value="${marc[c.id] || 0}"> <button class="peq" data-foil-todas="${esc(c.id)}">todas</button></td></tr>`).join("") + `</table>` + (vis.length > 400 ? `<p class="suave">Mostrando 400 de ${vis.length}: use o filtro.</p>` : "");
  const mudar = (id, v) => { const novo = { ...pedido.foil, [id]: v }; if (!v) delete novo[id]; pedido.foil = novo; setTimeout(() => { foilDesenhar(); orcar(); }, 0); };   // adia: redesenhar a lista dentro do próprio evento do campo dá erro de blur
  $("#o-foil-lista").querySelectorAll("[data-foil]").forEach((el) => (el.onchange = () => mudar(el.dataset.foil, Math.max(0, Math.min(+el.max, Math.round(+el.value) || 0)))));
  $("#o-foil-lista").querySelectorAll("[data-foil-todas]").forEach((b) => (b.onclick = () => mudar(b.dataset.foilTodas, cartas.find((c) => c.id === b.dataset.foilTodas).qtd)));
}
$("#o-foil-busca").addEventListener("input", foilDesenhar);
$("#o-foil-tudo").onclick = () => { pedido.foil = foilTudo(pedido.fontes); foilDesenhar(); orcar(); };
$("#o-foil-limpar").onclick = () => { pedido.foil = {}; foilDesenhar(); orcar(); };
let ultimoOrc = null, pagoEditado = false;
async function orcar() {
  if (!pedido.padrao) return;
  pedido.modo = $("#o-modo").value;
  const pr = precosEfetivos(pedido.modo);
  const mix = foilAtivo() ? contarFoil(pedido.fontes, pedido.foil) : null;
  if (mix) {   // pedido misto: o que não é foil fica normal (A3); o foil vai em folhas A4. Cada grupo com os seus preços; o total soma os dois.
    const fr = +$("#o-frentes").value || 0, ve = +$("#o-versos").value || 0;
    const grupos = [{ frentes: Math.max(0, fr - mix.frentes), versos: Math.max(0, ve - mix.versos), modo: "normal", precos: precosEfetivos("normal") },
                    { frentes: mix.frentes, versos: mix.versos, modo: "foil_a4", precos: precosEfetivos("foil_a4") }];
    const m = await chamar("orcar_misto", { grupos });
    ultimoOrc = { ...m, formato: "misto", entradaGrupos: grupos, usados: [], kit_final: null, kits: 0, resto: 0, paginas: m.paginas_a3 + m.paginas_a4 };
  } else ultimoOrc = await chamar("orcar", { frentes: +$("#o-frentes").value || 0, versos: +$("#o-versos").value || 0, modo: pedido.modo, precos: pr });
  const r = ultimoOrc;
  if (!pagoEditado) $("#o-pago").value = r.pago;  // o valor cobrado começa igual ao calculado
  const pago = valorFinal();
  // divisão automática: primeiro os kits maiores, depois os menores; o que sobra vira um kit final, cobrado pelo preço avulso
  const a4 = r.formato === "A4", misto = r.formato === "misto";
  const contas = misto ? r.grupos.filter((g) => g.slots > 0).map((g) => `${g.formato === "A4" ? "Vinil Adesivo Holográfico (foil, A4)" : "Vinil Adesivo Leitoso (não foil, A3)"}: ${g.slots} slots = ${g.paginas} ${g.formato === "A4" ? "folha(s) de 8" : "página(s) de 18"} = ${reais(g.pago)}`) : [...r.usados.map((u) => `${u.qtd} × kit de ${u.slots} slots (${u.qtd * u.slots / 18} pág.) = ${reais(u.qtd * u.preco)}`),
    ...(r.kit_final ? [r.kit_final.kit
      ? `${r.kit_final.qtd} × kit final de ${r.kit_final.kit} slots (sobraram ${r.kit_final.slots}) = ${reais(r.kit_final.preco)}`
      : `${r.kit_final.slots} slots avulsos × R$ ${fmt(pr.avulso)} = ${reais(r.kit_final.preco)}`] : [])];
  $("#o-tabela").innerHTML = [
    ["Slots (frentes + versos)", r.slots], misto ? ["Folhas", `${r.paginas_a3} página(s) A3 (Vinil Adesivo Leitoso) + ${r.paginas_a4} folha(s) A4 (Vinil Adesivo Holográfico)`] : [a4 ? "Folhas A4 (Vinil Adesivo Holográfico, 8 slots cada)" : "Páginas A3 (Vinil Adesivo Leitoso)", r.paginas],
    ...((r.faltam_precos || []).length ? [["Falta preencher", `<span class="alerta">${r.faltam_precos.map((k) => ({}[k] || k)).join(" e ")} (na tabela de preços acima)</span>`]] : []),
    ["Como o valor foi calculado", contas.length ? contas.join("<br>") + `<br><span class="suave">total: ${reais(r.pago)}</span>` : "—"],
    ["Valor cobrado do cliente" + (pago !== r.pago ? " (combinado)" : ""), `<b>${reais(pago)}</b>`],
    [`<span class="aviso">Só para você</span> · impressão${a4 || misto ? ' <span class="suave">(tabela: 10,20 por folha A4)</span>' : ""}`, reais(r.impressao)],
    ...((a4 || misto) && Math.abs((r.impressao_real ?? r.impressao) - r.impressao) > 0.005 ? [[`Impressão <b>real</b> na gráfica <span class="suave">(faixa pelo nº de folhas)</span>`, `<b>${reais(r.impressao_real)}</b> <span class="suave">(${reais(r.impressao_real - r.impressao)} em relação à tabela)</span>`]] : []),
    ...(r.papel ? [["Papel", reais(r.papel)]] : []), [`Colagem <span class="suave">(${misto ? `${r.adesivos} adesivos` : `${r.paginas} ${a4 ? "folhas × 8" : "págs × 18"} adesivos`})</span>`, reais(r.colagem)], ...(r.caixa || r.bulk ? [["Caixa + bulk", reais((r.caixa || 0) + (r.bulk || 0))]] : []), ["Lucro (com o custo da tabela)", reais(pago - r.custo)],
    ...(Math.abs((r.custo_real ?? r.custo) - r.custo) > 0.005 ? [["Lucro com a impressão real", `<b>${reais(pago - r.custo_real)}</b>`]] : []),
  ].map(([k, v]) => `<tr><td>${k}</td><td class="n">${v}</td></tr>`).join("");
  preencherUso(r, pr);
  desenharDescontos(r);
  desenharJuntos(r);
  $("#o-pago-auto").disabled = !pagoEditado;
  renderFicha();
}
// Coluna "Neste pedido": liga a tabela de preços à divisão do pedido (quantos de cada kit foram usados)
function preencherUso(r, pr) {
  const kits = pedido.precos[pedido.modo].kits, kf = r.kit_final;
  kits.forEach((k, i) => {
    const el = $("#o-uso-" + i); if (!el) return;
    const u = r.usados.find((x) => x.slots === k.slots), partes = [];
    if (u) partes.push(`${u.qtd} × = ${reais(u.qtd * u.preco)}`);
    if (kf && kf.kit === k.slots) partes.push(`+ 1 kit final (sobraram ${kf.slots}) = ${reais(kf.preco)}`);
    el.innerHTML = partes.length ? `<b>${partes.join("<br>")}</b>` : `<span class="suave">não usado</span>`;
  });
  const resto = $("#o-uso-resto");
  if (resto) resto.textContent = kf && !kf.kit ? `Sobraram ${kf.slots} slots, cobrados pelo preço avulso: ${reais(kf.preco)}.` : "";
}
// Vários pedidos no mesmo pedido: quanto cada um custaria sozinho × todos juntos (kits incompletos se completam)
let juntosSeq = 0;
async function desenharJuntos(r) {
  const el = $("#o-juntos"), seq = ++juntosSeq;
  if (pedido.fontes.length < 2 || r.formato === "misto") { el.innerHTML = ""; return; }
  const pr = precosEfetivos(pedido.modo), sep = [];
  for (const f of pedido.fontes) {
    const n = f.frentes.length + f.versos.length;
    sep.push([f.titulo, n, (await chamar("orcar", { frentes: n, versos: 0, modo: pedido.modo, precos: pr })).pago]);
    if (seq !== juntosSeq) return;  // chegou um cálculo mais novo
  }
  const soma = sep.reduce((s, x) => s + x[2], 0);
  el.innerHTML = `<b>Pedidos juntos × separados</b><table>` + sep.map(([t, n, v]) => `<tr><td>${esc(t)} <span class="suave">(${n} slots)</span></td><td class="n">${reais(v)}</td></tr>`).join("") +
    `<tr><td>Soma dos pedidos separados</td><td class="n">${reais(soma)}</td></tr><tr><td>Juntos (${r.slots} slots)</td><td class="n"><b>${reais(r.pago)}</b></td></tr>
    <tr><td>Economia ao juntar</td><td class="n ${soma - r.pago > 0 ? "ok" : ""}">${reais(soma - r.pago)}</td></tr></table>`;
}
// Descontos possíveis (confidencial): (1) todos os slots a um preço fixo por slot; (2) ceder uma % do lucro.
let descSlotEditado = false;
function desenharDescontos(r) {
  if (!r.slots) { $("#d-tabela").innerHTML = ""; return; }
  const p = pedido.precos[pedido.modo];
  if (!descSlotEditado) {  // começa no menor preço por slot que a tabela já pratica (o "primeiro nível", ex.: 135 ÷ 108 = 1,25)
    const taxas = p.kits.filter((k) => k.slots > 0).map((k) => k.preco / k.slots);
    $("#d-slot").value = taxas.length ? +Math.min(...taxas).toFixed(4) : "";
  }
  const slot = +$("#d-slot").value || 0, pct = Math.min(Math.max(+$("#d-pct").value || 0, 0), 100);
  const cede = Math.round(r.pago * pct / 100);  // a % é do valor do pedido (não do lucro: o lucro nunca aparece para o cliente)
  const custo = r.custo_real ?? r.custo, lucro = r.pago - custo;   // custo REAL (impressão pela faixa da gráfica): é o que vale antes de oferecer desconto
  const linhas = [
    ...(slot > 0 ? [[`Todos os ${r.slots} slots a R$ ${fmt(slot)}`, Math.round(r.slots * slot)]] : []),
    [`Desconto de ${pct}% sobre o pedido (R$ ${fmt(r.pago * pct / 100)})`, r.pago - cede],
  ];
  $("#d-tabela").innerHTML = `<tr><th>Opção</th><th class="n">Preço</th><th class="n">Desconto</th><th class="n">Lucro</th><th></th></tr>` + linhas.map(([rot, preco], i) => {
    const desc = r.pago - preco, lu = preco - custo, igual = preco === valorFinal();
    return `<tr><td>${rot}</td><td class="n">${reais(preco)}</td><td class="n">${desc > 0 ? "− " + reais(desc) : desc < 0 ? "+ " + reais(-desc) + " (acima da tabela)" : "—"}</td>
      <td class="n ${lu < 0 ? "alerta" : ""}">${reais(lu)}${lu < 0 ? " (prejuízo)" : ""}</td><td><button class="peq" data-aplicar="${preco}" ${igual ? "disabled" : ""}>${igual ? "Aplicado" : "Aplicar"}</button></td></tr>`;
  }).join("");
  $("#d-tabela").querySelectorAll("[data-aplicar]").forEach((b) => (b.onclick = () => { $("#o-pago").value = b.dataset.aplicar; pagoEditado = true; orcar(); }));
}
$("#d-slot").addEventListener("input", () => { descSlotEditado = $("#d-slot").value !== ""; orcar(); });
$("#d-pct").addEventListener("input", orcar);
const valorFinal = () => ($("#o-pago").value !== "" ? +$("#o-pago").value : ultimoOrc ? ultimoOrc.pago : 0);
$("#o-pago").addEventListener("input", () => { pagoEditado = $("#o-pago").value !== ""; orcar(); });
$("#o-pago-auto").onclick = () => { pagoEditado = false; orcar(); };
["#o-frentes", "#o-versos"].forEach((s) => $(s).addEventListener("input", orcar));
$("#o-modo").addEventListener("change", () => {
  // Vinil Adesivo Holográfico (foil, A4): escolher o modo já marca todas as cartas como foil; sair dele desfaz só se ainda estiver tudo marcado
  const tudo = JSON.stringify(foilTudo(pedido.fontes));
  if (ehA4($("#o-modo").value)) pedido.foil = foilTudo(pedido.fontes);
  else if (JSON.stringify(foilValido(pedido.fontes, pedido.foil)) === tudo) pedido.foil = {};
  foilDesenhar(); desenharPrecos(); orcar();
});

// ---------- conferência (motor local do bot) ----------
const MOTOR = "http://127.0.0.1:8781";
const BOT_ZIP = "https://github.com/ChChelis/Chelisplace_Converter/releases/download/bot-latest/Chelisplace_Simba_bot.zip";
let pingBot = null;  // enquanto a página está aberta e o bot conectado, avisa o bot que ainda é usado (ele fecha sozinho sem uso)
const manterBot = () => { if (!pingBot) pingBot = setInterval(() => fetch(MOTOR + "/api/estado").catch(() => {}), 20000); };
async function abrirBot(alvo) {
  // o bot registra o endereço chelisbot:// no Windows na primeira vez que roda; o navegador pergunta se pode abrir
  const a = Object.assign(document.createElement("a"), { href: "chelisbot://abrir" });
  document.body.append(a); a.click(); a.remove();
  alvo.textContent = "Abrindo o bot… (se o navegador perguntar, permita abrir o aplicativo)";
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    try { await fetch(MOTOR + "/api/estado"); return procurarBot(); } catch {}
  }
  alvo.innerHTML = `<span class="aviso">O bot não abriu.</span> Se é a primeira vez, baixe e abra o programa uma vez pelo botão abaixo.`;
}
// Manda a lista do passo 1 direto ao bot como pedido novo (sem colar de novo): o bot cria o pedido e já começa a processar.
function desenharEnvioBot() {
  const alvo = $("#b-enviar"); alvo.innerHTML = "";
  const listas = pedido.fontes.filter((f) => f.origem === "lista");
  if (!listas.length) return;
  const base = nomeParaBot($("#f-cliente").value.trim() || "pedido");
  listas.forEach((f, i) => {
    const caixa = Object.assign(document.createElement("div"), { className: "conf" });
    const nCartas = f.frentes.length, nLinhas = listaParaBot(f.frentes).trim().split("\n").length;
    caixa.innerHTML = `<b>${esc(f.titulo)}</b> <span class="suave">${nCartas} cartas, ${nLinhas} linhas</span><br><label>Nome do pedido no bot <input type="text" size="28" value="${esc(f.nomeBot || (listas.length > 1 ? base + "-" + (i + 1) : base))}"></label> <button class="acao">Enviar ao bot</button><div class="suave msg"></div>`;
    const inp = caixa.querySelector("input"), btn = caixa.querySelector("button"), msg = caixa.querySelector(".msg");
    if (f.enviadoBot) { inp.value = f.enviadoBot; inp.disabled = btn.disabled = true; btn.textContent = "Enviado ✓"; msg.innerHTML = `Já está no bot. <a href="${MOTOR}/#pedido=${encodeURIComponent(f.enviadoBot)}" target="_blank" rel="noopener">Abrir a conferência deste pedido</a>`; }
    btn.onclick = async () => {
      const nome = nomeParaBot(inp.value); inp.value = nome; btn.disabled = true; msg.textContent = "Enviando…";
      try {
        const r = await fetch(MOTOR + "/api/pedidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, lista: listaParaBot(f.frentes) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || "o bot recusou o pedido");
        f.enviadoBot = nome; f.nomeBot = nome; procurarBot();
      } catch (e) { btn.disabled = false; msg.innerHTML = `<span class="aviso">${esc(e.message)}</span>`; }
    };
    alvo.append(caixa);
  });
}
async function procurarBot() {
  const alvo = $("#b-estado"), lista = $("#b-pedidos");
  alvo.textContent = "Procurando o bot…"; lista.innerHTML = ""; $("#b-enviar").innerHTML = "";
  try {
    const est = await (await fetch(MOTOR + "/api/estado")).json();
    alvo.innerHTML = `<span class="ok">Bot conectado</span> <span class="suave">(versão ${esc(est.versao)})</span> <button class="peq" id="b-de-novo">Atualizar</button> <a href="${MOTOR}/${(pedido.fontes.find((f) => f.enviadoBot) || {}).enviadoBot ? "#pedido=" + encodeURIComponent(pedido.fontes.find((f) => f.enviadoBot).enviadoBot) : ""}" target="_blank" rel="noopener">Abrir a conferência do bot</a>`;
    $("#b-de-novo").onclick = procurarBot;
    alvo.insertAdjacentHTML("beforeend", ` <button class="peq" id="b-sair">Fechar o bot</button>`);
    $("#b-sair").onclick = async () => { try { await fetch(MOTOR + "/api/sair", { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }); } catch {} clearInterval(pingBot); pingBot = null; setTimeout(procurarBot, 800); };
    manterBot();
    desenharEnvioBot();
    const peds = await (await fetch(MOTOR + "/api/pedidos")).json();
    lista.innerHTML = peds.length ? "<h3>Pedidos do bot</h3>" : `<p class="suave">O bot ainda não tem pedidos. Abra-o e use “+ Novo pedido”.</p>`;
    for (const p of peds) {
      const b = Object.assign(document.createElement("button"), { className: "acao sec", textContent: `Usar o XML de ${p.nome}` });
      b.onclick = async () => {
        try {
          const r = await fetch(`${MOTOR}/api/pedidos/${encodeURIComponent(p.nome)}/xml`);
          if (!r.ok) throw new Error("Esse pedido ainda não tem XML: gere-o na conferência do bot.");
          const buf = await r.arrayBuffer();
          const novo = lerXmlMpc(buf);
          // o XML do bot substitui a lista que deu origem a ele (a de mesmo tamanho; senão, a primeira lista)
          let k = pedido.fontes.findIndex((f) => f.origem === "lista" && f.frentes.length === novo.frentes.length);
          if (k < 0) k = pedido.fontes.findIndex((f) => f.origem === "lista");
          if (k >= 0) pedido.fontes.splice(k, 1);
          addFonte({ titulo: p.nome + " (bot)", origem: "bot", ...novo });
          pedido.botNome = p.nome;
          b.textContent = "XML carregado ✓"; b.disabled = true;
          const pend = novo.frentes.filter((c) => c.pendente).length;
          if (pend) lista.insertAdjacentHTML("beforeend", `<p class="aviso">${pend} slot(s) sem imagem (nenhum serviu no bot) entraram no pedido como pendentes: a imagem virá de outra fonte (etapas 4 e 6 avisam).</p>`);
          try { const r = await trazerAlteracoesBot(p.nome); if (r.total) lista.insertAdjacentHTML("beforeend", `<p class="ok">${r.total} alteração(ões) do bot levadas para a etapa 5 (Cliente e ficha).</p>`); } catch { /* o botão da etapa 5 tenta de novo */ }
        } catch (e) { lista.insertAdjacentHTML("beforeend", `<p class="alerta">${esc(e.message)}</p>`); }
      };
      lista.append(b);
      const av = Object.assign(document.createElement("button"), { className: "acao sec", textContent: `Cartas sem versão próxima de ${p.nome}` });
      av.onclick = () => cartasParaAvisar(p.nome, lista);
      lista.append(av);
    }
  } catch {
    clearInterval(pingBot); pingBot = null;
    alvo.innerHTML = `<span class="aviso">Bot não encontrado.</span>
      <button class="acao" id="b-abrir">Abrir o bot</button>
      <a class="acao sec" style="text-decoration:none;display:inline-block" href="${BOT_ZIP}" id="b-baixar">Baixar o bot (Windows)</a>
      <button class="peq" id="b-de-novo">Procurar de novo</button>
      <p class="suave">Primeira vez: baixe o zip (<b>Chelisplace_Simba_bot.zip</b>), extraia — a pasta já sai como “Chelisplace_Simba (bot)” — e abra o <b>Chelisplace_Simba (bot).exe</b> uma vez (o Windows pode avisar que o programa é desconhecido: “Mais informações” → “Executar assim mesmo”). Depois disso, o botão <b>Abrir o bot</b> desta página basta. O bot abre minimizado e fecha sozinho quando você para de usar a página.</p>`;
    $("#b-de-novo").onclick = procurarBot;
    $("#b-abrir").onclick = () => abrirBot(alvo);
  }
}

// Cartas em que o cliente precisa ser avisado, com miniatura do que ele pediu (Scryfall) e do que foi usado (MPCFill).
// Cartas que o Chelis marcou para a mensagem ao cliente (mesma regra da tela do bot): marca explícita, ou sem marca: sem versão próxima / com anotação.
function itensDoBot(cat, dec) {
  const nenhum = [], outras = [];
  for (const c of cat.cards || []) {
    if (c.face) continue;  // versos seguem a frente
    const d = dec[c.id] || {};
    const incl = d.msg !== undefined ? !!d.msg : (d.status === "nenhum" || (c.prop && c.prop.conf === "nenhum") || !!d.note);
    if (!incl) continue;
    const rotulo = `${c.name}${c.set && c.set !== "LIGA" ? ` (${c.set.toUpperCase()} ${c.cn})` : ""}${c.qty > 1 ? ` ×${c.qty}` : ""}`, nota = (d.note || "").trim();
    if (d.status === "nenhum") {
      nenhum.push({ texto: `${rotulo}: não existe no MPCFill; a imagem vem de outra fonte${nota ? ` — ${nota}` : ""}`, pedido_img: scryImg(c.set, c.cn), usado_img: "" });
    } else {
      const usadoId = d.status === "ok" ? (d.accept_ids && d.accept_ids[0]) || (c.cands[0] && c.cands[0].id) || "" : "";
      outras.push({ texto: `${rotulo}: ${nota || "não achei a versão pedida; usei a mais próxima"}`, pedido_img: scryImg(c.set, c.cn), usado_img: usadoId ? miniUrl(usadoId) : "" });
    }
  }
  return { nenhum, outras };
}
async function lerBot(nome) {
  const q = encodeURIComponent(nome);
  const [cat, dec] = await Promise.all([fetch(`${MOTOR}/api/pedidos/${q}/catalogo`).then((r) => r.json()), fetch(`${MOTOR}/api/pedidos/${q}/decisoes`).then((r) => r.json())]);
  return itensDoBot(cat, dec);
}
// Leva para a etapa 5 (Alterações) o que o Chelis anotou/marcou no bot; refazer troca só os grupos que vieram do bot.
async function trazerAlteracoesBot(nome) {
  const { nenhum, outras } = await lerBot(nome);
  pedido.alteracoes = pedido.alteracoes.filter((a) => !a.origemBot);
  if (nenhum.length) pedido.alteracoes.push({ titulo: "Imagens de outra fonte (sem versão no MPCFill)", itens: nenhum, origemBot: true });
  if (outras.length) pedido.alteracoes.push({ titulo: "Artes alteradas", itens: outras, origemBot: true });
  renderAlteracoes(); renderFicha();
  return { sem: nenhum.length, trocas: outras.length, total: nenhum.length + outras.length };
}
$("#f-alt-bot").onclick = async () => {
  const msg = $("#f-alt-bot-msg"), nome = pedido.botNome || ((pedido.fontes.find((f) => f.origem === "bot") || {}).titulo || "").replace(/ \(bot\)$/, "");
  if (!nome) { msg.innerHTML = `<span class="aviso">Primeiro use “Usar o XML de …” na etapa 3 (Conferência).</span>`; return; }
  msg.textContent = "Lendo o bot…";
  try { const r = await trazerAlteracoesBot(nome); msg.textContent = r.total ? `${r.total} alteração(ões) trazidas do pedido “${nome}” (${r.sem} sem versão, ${r.trocas} artes alteradas).` : `Nada marcado no pedido “${nome}”: nenhuma carta sem versão, com anotação ou marcada para a mensagem.`; }
  catch (e) { msg.innerHTML = `<span class="aviso">Não consegui ler o bot (${esc(e.message)}). Ele está aberto?</span>`; }
};
async function cartasParaAvisar(nome, lista) {
  let caixa = document.getElementById("b-avisar");
  caixa?.remove();
  caixa = Object.assign(document.createElement("div"), { id: "b-avisar", className: "conf", textContent: "Lendo o pedido no bot…" });
  lista.append(caixa);
  try {
    const bot = await lerBot(nome), achados = [...bot.nenhum, ...bot.outras];
    caixa.innerHTML = achados.length ? `<b>${achados.length} carta(s) para avisar o cliente:</b>` : `<span class="ok">Nenhuma carta sem versão próxima nas decisões deste pedido.</span>`;
    if (!achados.length) return;
    for (const it of achados) caixa.insertAdjacentHTML("beforeend", `<div class="item">${it.pedido_img ? `<img src="${esc(it.pedido_img)}" height="64" alt="">` : ""}${it.usado_img ? `<img src="${esc(it.usado_img)}" height="64" alt="">` : ""} ${esc(it.texto)}</div>`);
    const b = Object.assign(document.createElement("button"), { className: "acao", textContent: "Levar para a ficha como alteração" });
    b.onclick = () => { pedido.alteracoes.push({ titulo: "Cartas sem versão próxima", itens: achados }); renderAlteracoes(); renderFicha(); b.textContent = "Levado para a etapa 5 ✓"; b.disabled = true; };
    caixa.append(b);
  } catch (e) { caixa.innerHTML = `<span class="alerta">${esc(e.message)}</span>`; }
}

// ---------- ficha, mensagem ao cliente e Pix ----------
const idDrive = (t) => { const m = (t || "").match(/[-\w]{25,}/); return m ? m[0] : ""; };
const miniUrl = (id) => `https://drive.google.com/thumbnail?id=${id}&sz=w200`;
const urlPedido = (it) => it.pedido_img || (it.pedido_id ? miniUrl(it.pedido_id) : "");
const urlUsado = (it) => it.usado_img || (it.usado_id ? miniUrl(it.usado_id) : "");
const scryImg = (set, cn) => (set && cn && set !== "LIGA" ? `https://api.scryfall.com/cards/${encodeURIComponent(set.toLowerCase())}/${encodeURIComponent(cn)}?format=image&version=small` : "");
function renderAlteracoes() {
  const c = $("#f-alt");
  c.innerHTML = pedido.alteracoes.map((a, i) => `<div class="alt"><input type="text" data-a="${i}" data-f="titulo" value="${esc(a.titulo)}" placeholder="Título (ex.: Troca de arte)"><button class="peq" data-arm="${i}">Remover</button>` +
    a.itens.map((it, j) => `<div class="item"><input type="text" size="28" data-a="${i}" data-j="${j}" data-f="texto" value="${esc(it.texto)}" placeholder="Carta e o que mudou">
      <input type="text" size="18" data-a="${i}" data-j="${j}" data-f="pedido_id" value="${esc(it.pedido_id || "")}" placeholder="Link/ID do que pediu">${urlPedido(it) ? `<img src="${esc(urlPedido(it))}" alt="">` : ""}
      <input type="text" size="18" data-a="${i}" data-j="${j}" data-f="usado_id" value="${esc(it.usado_id || "")}" placeholder="Link/ID do que usou">${urlUsado(it) ? `<img src="${esc(urlUsado(it))}" alt="">` : ""}</div>`).join("") +
    `<button class="peq" data-iadd="${i}">+ carta</button></div>`).join("");
  c.querySelectorAll("input").forEach((el) => (el.onchange = () => {
    const a = pedido.alteracoes[+el.dataset.a], f = el.dataset.f;
    if (el.dataset.j === undefined) a[f] = el.value;
    else {
      const v = f.endsWith("_id") ? idDrive(el.value) : el.value;
      a.itens[+el.dataset.j][f] = v;
      if (f.endsWith("_id")) {  // só atualiza a miniatura ao lado, sem refazer a lista (não perde o foco)
        el.value = v;
        let img = el.nextElementSibling;
        if (!(img && img.tagName === "IMG")) { img = document.createElement("img"); el.after(img); }
        a.itens[+el.dataset.j][f.replace("_id", "_img")] = "";  // o ID digitado vale mais que a miniatura vinda do bot
        v ? (img.src = miniUrl(v)) : img.remove();
      }
    }
    renderFicha();
  }));
  c.querySelectorAll("[data-arm]").forEach((b) => (b.onclick = () => { pedido.alteracoes.splice(+b.dataset.arm, 1); renderAlteracoes(); renderFicha(); }));
  c.querySelectorAll("[data-iadd]").forEach((b) => (b.onclick = () => { pedido.alteracoes[+b.dataset.iadd].itens.push({ texto: "" }); renderAlteracoes(); }));
}
$("#f-alt-add").onclick = () => { pedido.alteracoes.push({ titulo: "", itens: [{ texto: "" }] }); renderAlteracoes(); };
let nomeClienteEditado = false;
$("#f-nome-cliente").addEventListener("input", () => { nomeClienteEditado = true; renderFicha(); });
$("#f-cliente").addEventListener("input", () => { if (!nomeClienteEditado) $("#f-nome-cliente").value = $("#f-cliente").value.includes("_") ? $("#f-cliente").value.split("_")[0] : ""; });   // sugere o que vem antes do primeiro "_"; você pode mudar
["#f-cliente", "#f-tel", "#f-conclusao"].forEach((s) => $(s).addEventListener("input", () => { if (s === "#f-cliente" && !clienteEditado) $("#m-cliente").value = $(s).value; renderFicha(); }));

let fichaMd = "", fichaManual = false;
$("#f-previa").addEventListener("input", () => { fichaManual = true; fichaMd = $("#f-previa").value; });
$("#f-refazer").onclick = () => { fichaManual = false; renderFicha(); };
async function renderFicha() {
  if (!pedido.padrao) return;
  const alts = pedido.alteracoes.filter((a) => a.titulo.trim() && a.itens.some((i) => i.texto.trim())).map((a) => ({ ...a, itens: a.itens.filter((i) => i.texto.trim()) }));
  try {
    const r = await chamar("ficha", {
      cliente: $("#f-cliente").value.trim() || "<CLIENTE>", telefone: $("#f-tel").value.trim() || "<TELEFONE>",
      fontes: pedido.fontes.map((f, i) => { const mk = marcarFicha(f.frentes), sl = foilAtivo() ? contarFoil(pedido.fontes, pedido.foil).porFonte[i] : null; return { titulo: f.titulo, frentes: sl ? mk.frentes.map((n, k) => n + (f.frentes[k].id && sl.has(f.frentes[k].slot) ? " (foil)" : "")) : mk.frentes, versos: f.versos.map((x) => x.nome), nota: mk.nota }; }),
      alteracoes: alts, conclusao: $("#f-conclusao").value.trim(), modo: pedido.modo, precos: precosEfetivos(pedido.modo),
      chave_pix: $("#p-chave").value.trim() || "<CHAVE_PIX>", pago: ultimoOrc ? valorFinal() : null,
      descontos: { slot: +$("#d-slot").value || null, pct: $("#d-pct").value === "" ? 10 : +$("#d-pct").value }, slots_orc: ultimoOrc ? ultimoOrc.slots : null,
      grupos: ultimoOrc && ultimoOrc.formato === "misto" ? ultimoOrc.entradaGrupos : null,
    });
    if (!fichaManual) { fichaMd = r.markdown; $("#f-previa").value = fichaMd; }
  } catch (e) { if (!fichaManual) $("#f-previa").value = "Erro: " + e.message; }
}
async function copiar(texto, html, aviso) {
  try {
    if (html && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([texto], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    else await navigator.clipboard.writeText(texto);
    $("#f-aviso").textContent = aviso;
  } catch (e) { $("#f-aviso").textContent = "Não consegui copiar: " + e.message; }
}
$("#f-copiar").onclick = () => copiar(fichaMd, null, "Texto da ficha copiado: cole no Obsidian (só texto; as miniaturas ficam no PDF).");
$("#f-msg").onclick = () => {
  const nome = $("#f-cliente").value.trim();
  const linhas = pedido.alteracoes.flatMap((a) => a.itens.filter((i) => i.texto.trim()).map((i) => "• " + i.texto.trim()));
  const html = pedido.alteracoes.flatMap((a) => a.itens.filter((i) => i.texto.trim()).map((i) => `<p>${esc(i.texto)}<br>` + [urlPedido(i), urlUsado(i)].filter(Boolean).map((u) => `<img src="${esc(u)}" height="120">`).join(" ") + "</p>")).join("");
  const texto = `Oi${nome ? ", " + nome : ""}! Sobre o seu pedido:\n\n${linhas.join("\n") || "(nenhuma alteração registrada)"}\n\n${$("#f-conclusao").value.trim()}`.trim();
  copiar(texto, `<p>${esc(texto.split("\n")[0])}</p>${html}<p>${esc($("#f-conclusao").value.trim())}</p>`, "Mensagem copiada (com miniaturas, se o destino aceitar imagens; senão, só o texto).");
};

["p-chave", "p-nome", "p-cidade"].forEach((id) => { $("#" + id).value = guardado.ler(id); $("#" + id).addEventListener("input", () => { guardado.gravar(id, $("#" + id).value); if (id === "p-chave") renderFicha(); }); });
$("#p-pdf").onclick = async () => {
  const av = $("#p-aviso"), saida = $("#p-saida"); saida.innerHTML = ""; av.textContent = "";
  try {
    await pronto;
    const valor = ultimoOrc ? valorFinal() : null;
    const codigo = await chamar("pix_codigo", { chave: $("#p-chave").value, nome: $("#p-nome").value || "Chelisplace", cidade: $("#p-cidade").value || "Sao Paulo", valor });
    const qr = qrcode(0, "M"); qr.addData(codigo); qr.make();
    const n = qr.getModuleCount(), matriz = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (qr.isDark(y, x) ? 1 : 0)));
    const bytes = await chamar("pix_pdf", { matriz, codigo, cliente: $("#f-cliente").value.trim() || "Pedido", valor });
    saida.append(baixar(new Blob([bytes], { type: "application/pdf" }), `Pix ${$("#f-cliente").value.trim() || "pedido"}.pdf`));
  } catch (e) { av.textContent = e.message; }
};

// baixa a miniatura para o PDF: direto (Scryfall aceita), senão pelo Drive logado, senão pelo cache do bot
async function bytesDaMiniatura(url) {
  const id = (url.match(/[?&]id=([-\w]+)/) || [])[1];
  const tentativas = [() => fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))];
  if (id && typeof Drive !== "undefined" && Drive.conectado()) tentativas.push(() => Drive.baixar(id));
  if (id) tentativas.push(() => fetch(`${MOTOR}/img/mpc/${id}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())));
  for (const t of tentativas) { try { const b = await t(); if (b && b.byteLength) return new Uint8Array(b); } catch {} }
  return null;
}
// PDF = a própria ficha (texto de cima, editado ou não) desenhada em A4, sem a parte confidencial, com o QR do Pix no fim
async function gerarPdf(av) {
  await pronto;
  const itens = pedido.alteracoes.flatMap((a) => a.itens.filter((i) => i.texto.trim()));
  const miniaturas = Object.fromEntries(itens.map((i) => [i.texto.trim(), [urlPedido(i), urlUsado(i)].filter(Boolean)]));
  const urls = [...new Set(Object.values(miniaturas).flat())];
  const imagens = [];
  for (const u of urls) { const b = await bytesDaMiniatura(u); if (b) imagens.push([u, b]); }
  let matriz = null;
  const chave = $("#p-chave").value.trim();
  if (chave) {
    const codigo = await chamar("pix_codigo", { chave, nome: $("#p-nome").value || "Chelisplace", cidade: $("#p-cidade").value || "Sao Paulo", valor: ultimoOrc ? valorFinal() : null });
    const qr = qrcode(0, "M"); qr.addData(codigo); qr.make();
    const n = qr.getModuleCount(); matriz = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (qr.isDark(y, x) ? 1 : 0)));
  }
  const md = chave ? fichaMd : fichaMd.replace(/### Pix\n.*\n?$/, "");  // sem chave, o PDF sai sem a parte do Pix
  const bytes = await chamar("ficha_pdf", { md, imagens, miniaturas, matriz });
  const sem = urls.length - imagens.length;
  av.textContent = (sem ? `PDF pronto, mas ${sem} miniatura(s) não puderam ser baixadas (entre no Drive ou abra o bot). ` : "PDF pronto. ") + (chave ? "" : "Sem chave Pix: saiu sem QR.");
  return bytes;
}
const nomeArq = () => `Pedido ${$("#f-cliente").value.trim() || "cliente"}`;
const salvar = (blob, nome) => { const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: nome }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const baixarMd = () => salvar(new Blob([fichaMd], { type: "text/markdown;charset=utf-8" }), nomeArq() + ".md");
const botaoPdf = (fn) => async () => { const av = $("#f-aviso"); av.textContent = "Montando o PDF…"; try { await fn(av); } catch (e) { av.textContent = e.message; } };
$("#f-md").onclick = baixarMd;
$("#f-pdf").onclick = botaoPdf(async (av) => { salvar(new Blob([await gerarPdf(av)], { type: "application/pdf" }), nomeArq() + ".pdf"); });
$("#f-tudo").onclick = botaoPdf(async (av) => {
  const bytes = await gerarPdf(av);
  baixarMd();
  setTimeout(() => salvar(new Blob([bytes], { type: "application/pdf" }), nomeArq() + ".pdf"), 600);  // o navegador pode pedir licença para baixar dois arquivos
  av.textContent += " Baixando o .md e o PDF (se o navegador perguntar, permita vários downloads).";
});
$("#f-copiar").textContent = "Copiar texto da ficha (Obsidian)";

// ---------- imagens do XML direto para o Drive (cópia feita pelo próprio Drive, sem baixar nada) ----------
function nomeNoDrive(c) { return `${c.nome.replace(/[\\/:*?"<>|]/g, "_")} (${c.id})${c.ext || ".jpg"}`; }
let copiando = false;
// Lorcana: a imagem vem do Lorcast (pelo Worker, que põe o CORS), ganha sangria e nitidez no motor Python e é gravada no Drive como PNG 816x1110
async function avifParaPng(bytes) {
  const bmp = await createImageBitmap(new Blob([bytes], { type: "image/avif" }));
  const cv = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
  cv.getContext("2d").drawImage(bmp, 0, 0);
  const png = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("não consegui converter a imagem AVIF"))), "image/png"));
  return new Uint8Array(await png.arrayBuffer());
}
async function imagemLorcast(c) {
  const base = ($("#t-url").value.trim() || WORKER_PADRAO).replace(/\/+$/, "");
  let ultimo = "";
  for (const u of Lorcana.urlsImagem({ id_imagem: c.imagem }, base)) {   // a "full" (1468x2048) primeiro; a "large" (674x940) de reserva
    const r = await fetch(u).catch(() => null);
    if (!r || !r.ok) { ultimo = r ? `o Lorcast respondeu ${r.status}` : "sem conexão com o Worker"; continue; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    return /jpe?g|png/i.test(r.headers.get("content-type") || "") ? bytes : await avifParaPng(bytes);
  }
  throw new Error(ultimo || "imagem não encontrada");
}
async function enviarLorcana(c, pastaId) {
  await pronto;
  const png = await chamar("lorcana_preparar", { bytes: await imagemLorcast(c), raridade: c.raridade });
  await Drive.enviar(nomeNoDrive(c), png, pastaId, "image/png");
}
function desenharEnvio() {
  const alvo = $("#c-enviar"), lorc = jogoDoPedido() === "lorcana";
  const cartas = new Map();
  for (const f of pedido.fontes) for (const c0 of [...f.frentes, ...f.versos]) {
    const c = sessao.trocas[c0.id] ? { ...c0, id: sessao.trocas[c0.id] } : c0;  // imagem trocada à mão: usa o ID dela
    if (c.id && !cartas.has(c.id)) cartas.set(c.id, c);
  }
  if (!cartas.size) { alvo.innerHTML = ""; return; }
  const nomePedido = (sessao.pasta && sessao.pasta.nome) || ($("#f-cliente").value.trim()) || (pedido.fontes[0].titulo.replace(/\.xml$/i, "").replace(/ \(bot\)$/, ""));
  alvo.innerHTML = `<div class="conf"><b>${lorc ? `Imagens do Lorcast (${cartas.size} cartas distintas)` : `Imagens do XML (${cartas.size} arquivos distintos)`}</b><p class="suave">${lorc ? "Se a pasta do pedido ainda não tem as imagens, a página baixa cada carta do Lorcast (a de maior resolução), gera a sangria, aplica nitidez média e grava no seu Drive (816x1110, 300 dpi). Requer o login do Google." : "Se a pasta do pedido ainda não tem as imagens, a página pode copiá-las para o seu Drive, pelo próprio Drive (nada é baixado no seu computador). Requer o login do Google."}</p>
    <label for="c-env-nome">Pasta do pedido em “${esc(Drive.NOME_RAIZ)}”</label><input id="c-env-nome" type="text" size="36" value="${esc(nomePedido)}">
    <br><button class="acao" id="c-env-ir">${lorc ? "Baixar as imagens do Lorcast para o Drive" : "Enviar as imagens para o Drive"}</button><div id="c-env-saida"></div></div>`;
  // se a pasta escolhida já tem todas as imagens do XML, o botão não tem mais o que fazer
  const p0 = sessao.pasta;
  if (p0 && p0.drive) {
    const tem = new Set([...p0.raiz, ...p0.pares].map((x) => (x.nome.match(RE_ID_ARQ) || [])[1]).filter(Boolean));
    if ([...cartas.keys()].every((id) => tem.has(id))) { $("#c-env-ir").disabled = true; $("#c-env-ir").textContent = "Imagens já estão no Drive ✓"; }
  }
  $("#c-env-ir").onclick = () => {
    const nome = $("#c-env-nome").value.trim(), saida = $("#c-env-saida");
    if (!nome) { saida.innerHTML = `<span class="alerta">Dê um nome à pasta do pedido.</span>`; return; }
    if (!Drive.conectado()) { saida.innerHTML = `<span class="alerta">Entre com o Google no quadro “Google Drive” (no alto da página) primeiro.</span>`; return; }
    confirmar(saida, `Criar (ou reaproveitar) a pasta “${nome}” dentro de “${Drive.NOME_RAIZ}” e ${lorc ? "gravar nela" : "copiar para ela"} ${cartas.size} imagem(ns)? Arquivos que já estiverem lá são pulados; nada é apagado.`, async (atualizar) => {
      copiando = true;
      try {
      const raizId = await Drive.raiz();
      const existentes = (await Drive.listar(raizId, ` and mimeType='${Drive.PASTA}'`)).find((x) => x.name === nome);
      const pastaId = existentes ? existentes.id : await Drive.criarPasta(nome, raizId);
      const ja = new Set((await Drive.listar(pastaId)).map((x) => (x.name.match(RE_ID_ARQ) || [])[1]).filter(Boolean));
      const falhas = []; let feitas = 0, puladas = 0;
      const fila = [...cartas.values()];
      const totalCopias = fila.length;
      atualizar("Preparando a pasta no Drive…", 0.02);
      const progresso = () => { const k = feitas + puladas + falhas.length; atualizar(`${lorc ? "Baixando e preparando" : "Copiando"} imagens: ${k} de ${totalCopias}… (${feitas} ${lorc ? "prontas" : "copiadas"}, ${puladas} já estavam lá${falhas.length ? `, ${falhas.length} com erro` : ""})`, k / totalCopias); };
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (fila.length) {
          const c = fila.shift();
          if (ja.has(c.id)) { puladas++; progresso(); continue; }
          try { await (lorc ? enviarLorcana(c, pastaId) : Drive.copiar(c.id, nomeNoDrive(c), pastaId)); feitas++; } catch (e) { falhas.push({ nome: c.nome, motivo: motivoCurto(e.message) }); }
          progresso();
        }
      }));
      sessao.pasta = await montarPastaDrive({ id: pastaId, name: nome });  // a etapa 4 já abre nesta pasta
      carregarIgnorados(); atualizarRotulos();
      $("#c-env-ir").disabled = true; $("#c-env-ir").textContent = "Imagens já estão no Drive ✓"; sessao.conferencia = null;
      if (!falhas.length) return `${feitas} ${lorc ? "preparada(s) e gravada(s)" : "copiada(s)"}, ${puladas} já estava(m) lá. Pasta pronta: clique em Conferir.`;
      const naoExistem = falhas.filter((f) => f.motivo.startsWith("não existe")).length;
      return { html: `${feitas} ${lorc ? "preparada(s) e gravada(s)" : "copiada(s)"}, ${puladas} já estava(m) lá, <span class="alerta">${falhas.length} falharam</span>:<ul>${falhas.map((f) => `<li>${esc(f.nome)}: ${esc(f.motivo)}</li>`).join("")}</ul>` +
        (naoExistem ? `<p class="suave"><b>${naoExistem}</b> dessas imagens não existem mais no Drive do MPCFill (apagadas ou privadas): o bot também não consegue baixá-las. Suba outra versão da carta (ou baixe à mão) para a pasta do pedido, clique em <b>Conferir</b> e use <b>Usar no lugar</b> para trocar uma pela outra.</p>` : "") +
        (falhas.length > naoExistem ? `<p class="suave">As demais podem ter sido limite temporário do Drive: clique em <b>Enviar as imagens para o Drive</b> de novo (ele pula as que já estão lá).</p>` : "") };
      } finally { copiando = false; }
    });
  };
}

window.aoAbrirAba = (aba) => {
  if (aba === "checagem") desenharEnvio();
  if (aba === "conferencia") {
    const av = $("#b-aviso");
    av.innerHTML = botDispensavel() ? `<p class="ok">Seu pedido já veio de XML ou de imagens: <b>esta etapa não é necessária</b>. Siga para a etapa 4.</p>` :
      precisaBot() ? `<p class="aviso">Seu pedido entrou como lista: o bot é necessário para achar as imagens e gerar o XML.</p>` : "";
    procurarBot();
  }
  if (aba === "ficha") { if (!$("#f-cliente").value && sessao.pasta) $("#f-cliente").value = sessao.pasta.nome; if (!$("#f-nome-cliente").value && $("#f-cliente").value.includes("_")) $("#f-nome-cliente").value = $("#f-cliente").value.split("_")[0]; renderFicha(); }
};
renderFontes(); renderAlteracoes();
pronto.then(carregarPrecos);

const motivoCurto = (m) => /404|not found/i.test(m) ? "não existe mais no Drive do MPCFill (apagada ou privada)" : /rate|429|quota|userRateLimit/i.test(m) ? "limite do Drive: tente de novo" : /403|permission|forbidden/i.test(m) ? "sem permissão para copiar" : String(m).replace(/\s+/g, " ").slice(0, 90);

// ---------- Faltando × extras: “usar no lugar” ----------
// Imagens do XML que sumiram do MPCFill e que você substituiu à mão (arquivo com outro ID): diz-se qual entra no lugar de qual.
const baseDaCarta = (n) => n.replace(/\.[A-Za-z0-9]+$/, "").split(/[\[({]/)[0].trim().toLowerCase();
// ---------- Trocar a arte de uma carta do pedido por uma imagem sua (da pasta, de completar/ ou de qualquer subpasta; com ou sem sangria corrigida) ----------
function cartasDoXml() {
  const m = new Map();
  for (const f of pedido.fontes) for (const c of f.frentes) { if (c.pendente || !c.id) continue; const e = m.get(c.id) || { id: c.id, nome: c.nome, qtd: 0 }; e.qtd++; m.set(c.id, e); }
  // versos de dupla-face (o verso padrão já não está em f.versos): cada um pode ter a arte trocada, como a frente; guarda de qual frente é
  const mv = new Map();
  for (const f of pedido.fontes) for (const v of f.versos || []) { if (!v.id) continue; const fr = f.frentes.find((c) => c.slot === v.slot && c.id), e = mv.get(v.id) || { id: v.id, nome: v.nome, qtd: 0, verso: true, frenteId: fr ? fr.id : "", deFrente: fr ? fr.nome : "" }; e.qtd++; mv.set(v.id, e); }
  const livres = (e) => e.qtd - (sessao.substituicoes || []).filter((s) => s.id === e.id && !!s.verso === !!e.verso).reduce((n, s) => n + s.copias, 0);
  return [...m.values(), ...mv.values()].map((e) => ({ ...e, livres: livres(e) }));
}
// Carta cuja arte foi trocada em TODAS as cópias: o XML deixa de pedir a imagem original, que passaria a parecer "fora do pedido" (extra) e pediria decisão/valor.
// Aqui ela vira "original trocada": sai da lista de extras e da montagem, e pode ser guardada em copias_a_mais/.
const rotuloCarta = (c) => c.verso ? `${c.nome} — verso${c.deFrente ? " de " + c.deFrente : ""}` : c.nome;
const idsTrocadosTotal = () => new Set(cartasDoXml().filter((c) => c.livres <= 0).map((c) => c.id));
window.idsTrocadosTotal = idsTrocadosTotal;
function separarOriginaisTrocados(r) {
  const ids = idsTrocadosTotal(), sai = (n) => ids.has(idDoNomeArquivo(n));
  r.originais_trocadas = ids.size ? r.fora_da_lista.filter(sai) : [];
  if (r.originais_trocadas.length) {
    r.fora_da_lista = r.fora_da_lista.filter((n) => !sai(n));
    r.ok = !(r.faltando.length || r.a_duplicar.length || r.excesso.length || r.fora_da_lista.length || r.sem_id.length);  // igual a nucleo/checagem.py
  }
  return r;
}
window.separarOriginaisTrocados = separarOriginaisTrocados;
const compacto = (s) => semAcento(s).replace(/ /g, "");
// Sugestão pelo nome do arquivo: "solring.png" → Sol Ring; "sheoldred.png" → Sheoldred, the Apocalypse (o nome do arquivo tem de caber no nome da carta, ou o contrário)
function sugestoesDeTroca(cartas, cand) {
  const usadas = new Set((sessao.substituicoes || []).map((s) => s.arquivo)), saida = [];
  for (const c of cartas) {
    if (c.livres <= 0) continue;
    const ck = compacto(c.nome);   // (para verso, c.nome é o nome do próprio verso: "terrorofkruinpass.png" → Terror of Kruin Pass)
    const arq = cand.find((i) => { const ik = compacto(i.nome); return !usadas.has(idItem(i)) && ik.length >= 5 && (ck.includes(ik) || (ck.length >= 5 && ik.includes(ck))); });
    if (arq) { usadas.add(idItem(arq)); saida.push({ carta: c, arq }); }
  }
  return saida;
}
function aplicarTroca(c, arq, n) {
  const subs = sessao.substituicoes = sessao.substituicoes || [];
  const usadoId = idDoNomeArquivo(arq.nome), grupo = (pedido.alteracoes.find((a) => a.titulo === "Artes trocadas") || (pedido.alteracoes.push({ titulo: "Artes trocadas", itens: [] }), pedido.alteracoes[pedido.alteracoes.length - 1]));
  const nomeSub = c.verso ? `${c.nome} (verso)` : c.nome;
  const alt = { texto: `${nomeLimpo(c.nome)}${c.verso ? " (verso)" : ""}: usada outra arte${n < c.qtd ? ` em ${n} de ${c.qtd} cópia(s)` : ""}`, pedido_id: c.id, ...(usadoId ? { usado_id: usadoId } : {}) };
  grupo.itens.push(alt);
  subs.push({ id: c.id, nome: nomeSub, copias: n, ...(c.verso ? { verso: true, frenteId: c.frenteId } : {}), arquivo: idItem(arq), rotulo: arq.rotulo || arq.nome, alt });
  sessao.atribManuais = sessao.atribManuais || [];
  sessao.atribManuais.push({ grupo: chaveGrupo({ nome: nomeSub, set: "troca", cn: c.id.slice(0, 8) }), arquivo: idItem(arq), copias: n });
}
function desenharTrocaDireta(r) {
  const el = $("#c-troca-direta"); if (!el) return;
  const p = sessao.pasta, cartas = cartasDoXml();
  if (!p || !cartas.length || !r) { el.innerHTML = ""; return; }
  const fora = new Set([...(r.fora_da_lista || []), ...(r.sem_id || [])]);
  const cand = [...p.raiz.filter((x) => fora.has(x.nome)), ...(p.completar || []), ...(p.subpastas || [])];  // mesma lista que o painel de pendentes usa
  const subs = sessao.substituicoes = sessao.substituicoes || [];
  // o que foi achado nas subpastas (para não haver dúvida do que a página enxerga)
  const porPasta = new Map();
  for (const i of p.subpastas || []) porPasta.set(i.caminho, (porPasta.get(i.caminho) || 0) + 1);
  const achadas = porPasta.size
    ? `<details><summary class="suave">Imagens achadas em subpastas: ${[...porPasta].map(([c, n]) => `${esc(c)} (${n})`).join(" · ")}</summary><ul>${(p.subpastas || []).map((i) => `<li>${esc(i.rotulo)}</li>`).join("")}</ul></details>`
    : `<p class="suave">Nenhuma imagem achada em subpastas (olho até 3 níveis, em todas as pastas do pedido, menos pares, completar, saida, originais_sem_sangria, copias_a_mais e anteriores). Subiu agora? Clique em <b>Reler a pasta</b>.</p>`;
  const usadasSub = new Set(subs.map((s) => s.arquivo)), inc = new Set(sessao.subIncluidas || []);
  const livresSub = (p.subpastas || []).filter((i) => !usadasSub.has(idItem(i)));
  const nInc = livresSub.filter((i) => inc.has(idItem(i))).length;
  const incluirHtml = livresSub.length ? `<details class="conf" id="td-inc"${nInc ? "" : " open"}><summary>${nInc ? `<b class="ok">✔ ${nInc} imagem(ns) das subpastas incluída(s) no pedido como carta extra</b> <span class="suave">(clique para mudar; cópias, total e valor aparecem em “fora do pedido” mais abaixo)</span>` : `<b>Imagens das subpastas que não entram em nenhuma troca</b> <span class="suave">(hoje ficam de fora do pedido; marque as que devem entrar como carta extra, 1 slot cada, nos últimos slots)</span>`}</summary>
    ${livresSub.map((i, k) => `<label style="display:block"><input type="checkbox" data-inc="${k}"${inc.has(idItem(i)) ? " checked" : ""}> ${esc(i.rotulo)}${inc.has(idItem(i)) ? ` <span class="ok">(incluída)</span>` : ""}</label>`).join("")}
    <button class="acao" id="td-inc-ok" disabled>Incluir as marcadas no pedido</button> <span class="suave" id="td-inc-msg">${nInc ? "Mude as caixinhas para alterar o que entra." : "Marque as imagens para habilitar o botão."}</span></details>` : "";
  const sug = sugestoesDeTroca(cartas, cand);
  const sugHtml = sug.length ? `<div class="conf"><b>Sugestões pelo nome do arquivo</b> <span class="suave">(desmarque o que não quiser; troca todas as cópias que restam da carta)</span>
    ${sug.map((s, i) => `<label style="display:block"><input type="checkbox" data-sug="${i}" checked> ${esc(rotuloCarta(s.carta))} ×${s.carta.livres} ← ${esc(s.arq.rotulo || s.arq.nome)}</label>`).join("")}
    <button class="acao" id="td-sug-ok">Trocar as marcadas</button></div>` : "";
  const feitas = subs.length ? `<ul>${subs.map((s, i) => `<li>${esc(s.nome)} ×${s.copias} → ${esc(s.rotulo)} <button class="peq" data-td-desfaz="${i}">Desfazer</button></li>`).join("")}</ul>` : "";
  const filtro = (el.querySelector("#td-filtro") || {}).value || "";
  const opcoes = cand.map((c, k) => ({ c, k })).filter(({ c }) => !filtro || semAcento(c.rotulo || c.nome).includes(semAcento(filtro)));
  el.innerHTML = `<div class="conf conf-so-voce"><b>Trocar a arte de uma carta do pedido</b>
    <p class="suave">Escolha a carta, a imagem que entra no lugar e em quantas cópias. A imagem pode estar na pasta do pedido, em <code>completar/</code> ou em qualquer subpasta (já no Drive, ou subida agora: clique em <b>Reler a pasta</b>). Se ela vier sem sangria, use <b>Corrigir sangria…</b> antes de montar. A troca aparece na ficha como “arte trocada”.</p>
    <button class="acao sec" id="td-reler">Reler a pasta (procura nas subpastas)</button> <button class="acao sec" id="td-sg">Corrigir sangria…</button>
    ${achadas}${sugHtml}${incluirHtml}
    ${feitas ? `<div class="conf"><b class="ok">${subs.length} troca(s)</b>${feitas}</div>` : ""}
    <div class="item" style="margin-top:8px"><input type="text" id="td-filtro" placeholder="filtrar imagens pelo nome" value="${esc(filtro)}" size="24">
      <select id="td-carta">${cartas.map((c, i) => `<option value="${i}"${c.livres ? "" : " disabled"}>${esc(rotuloCarta(c))} ×${c.livres}${c.livres < c.qtd ? ` (de ${c.qtd})` : ""}</option>`).join("")}</select>
      →
      <select id="td-img">${opcoes.length ? opcoes.map(({ c, k }) => `<option value="${k}">${esc(c.rotulo || c.nome)}${c.em === "completar" ? " (completar/)" : ""}</option>`).join("") : '<option value="">(nenhuma imagem encontrada)</option>'}</select>
      em <input type="number" id="td-n" min="1" value="1" style="width:4.5em"> cópia(s) <button class="peq" id="td-todas" title="Trocar em todas as cópias que ainda não foram trocadas">todas</button>
      <button class="acao" id="td-ok"${cand.length ? "" : " disabled"}>Trocar</button></div>
    <div class="suave" id="td-msg"></div></div>`;
  const carta = () => cartas[+el.querySelector("#td-carta").value];
  const ajustar = () => { const c = carta(), n = el.querySelector("#td-n"); if (!c) return; n.max = c.livres; n.value = Math.min(Math.max(1, +n.value || 1), c.livres || 1); };
  el.querySelector("#td-carta").onchange = ajustar; ajustar();
  el.querySelector("#td-todas").onclick = () => { const c = carta(); if (c) el.querySelector("#td-n").value = c.livres; };
  el.querySelector("#td-filtro").oninput = () => { const pos = el.querySelector("#td-filtro").selectionStart, v = el.querySelector("#td-filtro").value, ci = el.querySelector("#td-carta").value, n = el.querySelector("#td-n").value; desenharTrocaDireta(r); const f = el.querySelector("#td-filtro"); f.value = v; f.focus(); f.setSelectionRange(pos, pos); el.querySelector("#td-carta").value = ci; el.querySelector("#td-n").value = n; };
  el.querySelector("#td-reler").onclick = async (ev) => { ev.target.disabled = true; ev.target.textContent = "Lendo a pasta…"; try { await relerPasta(); } catch (e) { /* mantém */ } conferir(); };
  el.querySelector("#td-sg").onclick = () => { $("#sg-abrir").click(); $("#sg").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  el.querySelector("#td-ok").onclick = () => {
    const c = carta(), imgSel = el.querySelector("#td-img").value, msg = el.querySelector("#td-msg");
    if (!c || imgSel === "") { msg.innerHTML = `<span class="aviso">Escolha a carta e a imagem.</span>`; return; }
    const arq = cand[+imgSel], n = Math.max(1, Math.min(c.livres, +el.querySelector("#td-n").value || 1));
    if (!c.livres) { msg.innerHTML = `<span class="aviso">Todas as cópias dessa carta já foram trocadas.</span>`; return; }
    aplicarTroca(c, arq, n);
    sincronizarXml(); renderAlteracoes(); renderFicha(); conferir();
  };
  const incOk = el.querySelector("#td-inc-ok");
  if (incOk) {
    const marcadasAgora = () => new Set([...el.querySelectorAll("[data-inc]")].filter((cb) => cb.checked).map((cb) => idItem(livresSub[+cb.dataset.inc])));
    const atuais = new Set(livresSub.map(idItem).filter((c) => inc.has(c)));
    const mudou = () => { const m = marcadasAgora(); return m.size !== atuais.size || [...m].some((c) => !atuais.has(c)); };
    el.querySelectorAll("[data-inc]").forEach((cb) => (cb.onchange = () => { incOk.disabled = !mudou(); el.querySelector("#td-inc-msg").textContent = mudou() ? `${marcadasAgora().size} marcada(s): clique em Incluir para valer.` : "Nada mudou desde a última inclusão."; }));
    incOk.onclick = () => {
      if (incOk.disabled) return; incOk.disabled = true;   // um clique só: já está valendo
      const fora = new Set(livresSub.map(idItem));
      sessao.subIncluidas = [...(sessao.subIncluidas || []).filter((c) => !fora.has(c)), ...marcadasAgora()];
      el.querySelector("#td-inc-msg").textContent = "Incluindo…";
      sessao.conferencia = null; conferir();
    };
  }
  const sugOk = el.querySelector("#td-sug-ok");
  if (sugOk) sugOk.onclick = () => {
    el.querySelectorAll("[data-sug]").forEach((cb) => { if (!cb.checked) return; const s = sug[+cb.dataset.sug], atual = cartasDoXml().find((x) => x.id === s.carta.id); if (atual && atual.livres > 0) aplicarTroca(atual, s.arq, atual.livres); });
    sincronizarXml(); renderAlteracoes(); renderFicha(); conferir();
  };
  el.querySelectorAll("[data-td-desfaz]").forEach((b) => (b.onclick = () => {
    const s = subs[+b.dataset.tdDesfaz]; if (!s) return;
    sessao.substituicoes = subs.filter((x) => x !== s);
    const g = chaveGrupo({ nome: s.nome, set: "troca", cn: s.id.slice(0, 8) });
    sessao.atribManuais = (sessao.atribManuais || []).filter((m) => !(m.grupo === g && m.arquivo === s.arquivo));
    pedido.alteracoes.forEach((a) => (a.itens = a.itens.filter((it) => it !== s.alt))); pedido.alteracoes = pedido.alteracoes.filter((a) => a.itens.length);
    sincronizarXml(); renderAlteracoes(); renderFicha(); conferir();
  }));
}
function desenharTrocas(r) {
  desenharTrocaDireta(r);
  const el = $("#c-trocas");
  const feitas = Object.entries(sessao.trocas || {});
  // candidatos: imagens fora do XML E cópias "a mais" de imagens que o XML já pede (a sobra pode ser justamente a substituta de uma que sumiu)
  const cands = [...r.fora_da_lista, ...r.sem_id].map((n) => ({ nome: n, id: idDoNomeArquivo(n) })).filter((c) => c.id);
  for (const [id, arqs] of r.excesso_mover || []) if (arqs.length && !cands.some((c) => c.id === id)) cands.push({ nome: arqs[0], id, sobra: true });
  const falt = r.faltando_ids || [];
  let h = "";
  if (feitas.length) h += `<div class="conf"><b class="ok">${feitas.length} troca(s) feita(s)</b> <span class="suave">(o XML passa a usar a imagem que você subiu)</span><ul>${feitas.map(([a, b]) => `<li>${esc(a.slice(0, 8))}… → ${esc(b.slice(0, 8))}… <button class="peq" data-desfaz-troca="${a}">Desfazer</button></li>`).join("")}</ul></div>`;
  if (falt.length && cands.length) {
    h += `<div class="conf conf-so-voce"><b class="aviso">Usar no lugar</b><p class="suave">Estas imagens do XML não estão na pasta, e há imagens na pasta que não são do XML ou que estão <b>sobrando</b> (cópias a mais). Se você subiu outra versão à mão, diga qual entra no lugar de qual: o arquivo escolhido passa a ser pedido no lugar da que sumiu (as cópias que faltarem serão pedidas depois, em “A duplicar”).</p>` +
      falt.map(([id, nome, qtd], i) => {
        const b = baseDaCarta(nome), sug = cands.findIndex((c) => { const cb = baseDaCarta(c.nome); return cb && (cb === b || cb.startsWith(b) || b.startsWith(cb)); });
        return `<div class="item"><span><b>${esc(nome)}</b> × ${qtd}</span> →
          <select data-troca="${i}"><option value="">(não trocar)</option>${cands.map((c, k) => `<option value="${k}" ${k === sug ? "selected" : ""}>${esc(c.nome)}${c.sobra ? " — cópia a mais" : ""}</option>`).join("")}</select></div>`;
      }).join("") + `<button class="acao" id="t-aplicar">Usar no lugar</button></div>`;
  }
  el.innerHTML = h;
  el.querySelectorAll("[data-desfaz-troca]").forEach((b) => (b.onclick = () => {
    const novo = sessao.trocas[b.dataset.desfazTroca]; delete sessao.trocas[b.dataset.desfazTroca];
    pedido.alteracoes.forEach((a) => (a.itens = a.itens.filter((it) => it.usado_id !== novo))); pedido.alteracoes = pedido.alteracoes.filter((a) => a.itens.length);
    sincronizarXml(); renderAlteracoes(); renderFicha(); conferir();
  }));
  const ap = $("#t-aplicar");
  if (ap) ap.onclick = () => {
    let n = 0;
    el.querySelectorAll("[data-troca]").forEach((sel) => {
      if (sel.value === "") return;
      const [id, nome] = falt[+sel.dataset.troca], c = cands[+sel.value];
      sessao.trocas[id] = c.id; n++;
      let grupo = pedido.alteracoes.find((a) => a.titulo === "Artes trocadas (original indisponível)");
      if (!grupo) { grupo = { titulo: "Artes trocadas (original indisponível)", itens: [] }; pedido.alteracoes.push(grupo); }
      grupo.itens.push({ texto: `${nomeLimpo(nome)}: a versão pedida não está mais disponível; usada outra versão`, usado_id: c.id });
    });
    if (!n) return;
    sincronizarXml(); renderAlteracoes(); renderFicha(); conferir();
  };
}
window.desenharTrocas = desenharTrocas;

// ---------- Imagens extras (fora do pedido): completar/ e soltas sem ID ----------
// Elas mudam o total de slots depois do orçamento: a Conferência pede uma decisão e, se incluir, o pedido, o orçamento e a ficha são atualizados.
const nomeLimpo = (n) => n.replace(/\.[A-Za-z0-9]+$/, "").replace(new RegExp("\\s*\\([A-Za-z0-9_-]{20,}\\)" + SUFIXO_COPIA + "\\s*$", "i"), "").trim();
// Das imagens extras da pasta, quais preenchem os slots pendentes do bot (entram sempre, já estão no orçamento) e quais são sobra de verdade (essas, sim, pedem decisão).
// Casa pelo nome da carta no nome do arquivo (ex.: "001_Dawn of Hope.png"); o que sobrar de pendente é coberto, na ordem, por imagens que não casaram.
// Escolhas do Chelis sobre quais imagens cobrem quais pendentes (o resto é automático, por nome); regra em lista.js (testada)
const atribEstado = () => { sessao.atribManuais = sessao.atribManuais || []; sessao.atribBloqueios = sessao.atribBloqueios || []; return sessao; };
const separarExtras = (itens) => {
  const e = atribEstado(), inc = new Set(e.subIncluidas || []);   // imagens de subpasta que você mandou entrar no pedido como extras (as outras só valem se atribuídas a uma carta)
  return atribuir(inc.size ? itens.map((i) => inc.has(idItem(i)) ? { ...i, opcional: false } : i) : itens, pendentesBot(), e.atribManuais, e.atribBloqueios);
};
window.separarExtras = separarExtras;
// Cópias (multiplicar) de uma imagem extra: 1 por padrão; vale para as extras da etapa 4 e da montagem
const copiasDe = (i) => Math.max(1, Math.min(99, +((sessao.copiasExtra || {})[idItem(i)]) || 1));
const expandirCopias = (l) => l.flatMap((i) => Array.from({ length: copiasDe(i) }, () => i));
window.copiasDeExtra = copiasDe; window.expandirCopias = expandirCopias;
function definirCopiasExtra(item, n) {
  sessao.copiasExtra = sessao.copiasExtra || {}; sessao.copiasExtra[idItem(item)] = Math.max(1, Math.min(99, Math.round(+n) || 1));
  const f = pedido.fontes.find((x) => x.origem === "completar");
  if (f && f.itensExtras) { f.frentes = expandirCopias(f.itensExtras).map((x) => ({ nome: nomeLimpo(x.nome) })); renderFontes(); }   // já incluídas: o total e o valor acompanham
}
window.definirCopiasExtra = definirCopiasExtra;
// Verso (_back) ligado a uma frente pendente: carta dupla-face conta 2 slots, então o verso entra no total e no orçamento (+1 cada), sem perguntar
function sincronizarVersosLigados(versos) {
  const chave = versos.map((v) => v.nome).sort().join("|"), atual = pedido.fontes.find((f) => f.origem === "versos_pend");
  if ((atual ? atual.chave : "") === chave) return;
  pedido.fontes = pedido.fontes.filter((f) => f.origem !== "versos_pend");
  if (versos.length) pedido.fontes.push({ titulo: "Versos das duplas-faces pendentes", origem: "versos_pend", chave, frentes: [], versos: versos.map((v) => ({ nome: nomeLimpo(v.nome) })) });
  renderFontes();
}
window.sincronizarVersosLigados = sincronizarVersosLigados;
// ---------- Imagens do Scryfall para as cartas pendentes (você vê as miniaturas, escolhe o modo de sangria e aprova antes de gravar) ----------
// Busca set/número do XML (ou a primeira edição em papel, como o bot), mostra a imagem, e ao aprovar baixa o PNG, corrige a sangria no modo escolhido
// e grava em completar/ (a original sem sangria vai para originais_sem_sangria/). Depois a atribuição à carta pendente já fica feita.
const SC = { cliente: null, itens: [], buscando: false, gravando: false, aberto: false, grupos: [], aoMudar: null, modoGeral: "borda", msg: "" };
const scAchar = (k) => SC.itens.find((i) => i.key === k);
const scAbertas = () => SC.itens.filter((i) => { const g = SC.grupos.find((x) => x.key === i.key); return g && g.faltam > 0; });
function scDesenhar() {
  document.querySelectorAll(".scry-host").forEach((host) => {
    if (!SC.aberto) { host.innerHTML = ""; return; }
    const itens = scAbertas(), prontos = itens.filter((i) => i.card), marcados = prontos.filter((i) => i.incluir), pasta = sessao.pasta;
    const podeGravar = !!(pasta && pasta.gravarEm), ocupado = SC.buscando || SC.gravando;
    host.innerHTML = `<div class="conf"><b>Imagens do Scryfall</b>
      <p class="suave">Impressão do XML do bot (ou a primeira edição em papel, como o bot faz). Confira as miniaturas, desmarque o que não quer e escolha o modo de sangria (sem prévia: decida pela miniatura; o modo <b>borda</b> serve à maioria, <b>branco</b>/<b>preto</b> para imagens com sujeira nos cantos). Só grava depois do seu OK.</p>
      ${SC.msg ? `<p class="${/erro|não|falhou|expir/i.test(SC.msg) ? "alerta" : "ok"}">${esc(SC.msg)}</p>` : ""}
      ${SC.buscando ? `<p class="suave">Buscando no Scryfall… ${itens.filter((i) => i.pronto).length}/${itens.length}</p>` : ""}
      <div>Modo para todas: ${["borda", "branco", "preto"].map((m) => `<label style="display:inline-flex;width:auto;gap:4px;align-items:center;margin-right:14px"><input type="radio" name="sc-modo-geral" value="${m}" ${SC.modoGeral === m ? "checked" : ""} ${ocupado ? "disabled" : ""}> ${NOMES_MODO[m]}</label>`).join("")}</div>
      ${itens.map((i) => { const g = SC.grupos.find((x) => x.key === i.key);
        return `<div class="alt" data-sc="${esc(i.key)}"><label style="display:flex;gap:8px;align-items:center;margin:0"><input type="checkbox" data-sc-inc ${i.incluir && i.card ? "checked" : ""} ${!i.card || ocupado ? "disabled" : ""}> <b>${esc(i.nome)}</b> <span class="suave">×${g.qtd} (faltam ${g.faltam})${i.card ? ` · Scryfall ${esc(i.card.set.toUpperCase())} ${esc(i.card.collector_number)}` : ""}</span></label>
          ${!i.pronto ? `<div class="suave">buscando…</div>` : !i.card ? `<div class="alerta">${esc(i.erro || "Não achei esta carta no Scryfall: use a imagem da pasta.")}</div>` : `
          ${i.avisos.length ? `<div class="suave">${esc(i.avisos.join(" · "))}</div>` : ""}
          <div class="item">${facesDe(i.card).map((f) => `<img src="${esc(f.mini)}" alt="${esc(i.nome)} (${f.rotulo})" title="${f.rotulo}" loading="lazy" referrerpolicy="no-referrer" style="height:150px">`).join("")}
            <span>sangria: <select data-sc-modo ${ocupado ? "disabled" : ""}>${["borda", "branco", "preto"].map((m) => `<option value="${m}" ${i.modo === m ? "selected" : ""}>${NOMES_MODO[m]}</option>`).join("")}</select></span>
            ${i.outras ? `<select data-sc-imp ${ocupado ? "disabled" : ""}>${i.outras.map((o, n) => `<option value="${n}" ${o.card.id === i.card.id ? "selected" : ""}>${esc(o.rotulo)}</option>`).join("")}</select>` : `<button class="peq" data-sc-outras ${ocupado ? "disabled" : ""}>Trocar a impressão…</button>`}</div>`}</div>`; }).join("")}
      <div style="margin-top:8px">
        <button class="acao" id="sc-buscar" ${ocupado ? "disabled" : ""}>Buscar de novo</button>
        <button class="acao" id="sc-gravar" ${ocupado || !marcados.length || !podeGravar ? "disabled" : ""} title="${podeGravar ? "" : "Esta pasta não aceita gravação neste navegador: baixe o zip"}">Gravar ${marcados.length} em completar/</button>
        <button class="acao sec" id="sc-zip" ${ocupado || !marcados.length ? "disabled" : ""}>Só baixar (zip)</button>
        <button class="acao sec" id="sc-fechar" ${ocupado ? "disabled" : ""}>Fechar</button>
        <span id="sc-status" class="suave">${SC.gravando ? esc(SC.progresso || "") : ""}</span></div></div>`;
    const item = (el) => scAchar(el.closest("[data-sc]").dataset.sc);
    host.querySelectorAll("[name=sc-modo-geral]").forEach((r) => (r.onchange = () => { SC.modoGeral = r.value; SC.itens.forEach((i) => (i.modo = r.value)); scDesenhar(); }));
    host.querySelectorAll("[data-sc-inc]").forEach((c) => (c.onchange = () => { item(c).incluir = c.checked; scDesenhar(); }));
    host.querySelectorAll("[data-sc-modo]").forEach((c) => (c.onchange = () => { item(c).modo = c.value; scDesenhar(); }));
    host.querySelectorAll("[data-sc-outras]").forEach((b) => (b.onclick = async () => { const i = item(b); b.disabled = true; b.textContent = "Buscando impressões…"; try { i.outras = await scCliente().impressoes(i.card); } catch (e) { SC.msg = "Erro ao buscar as impressões: " + e.message; } scDesenhar(); }));
    host.querySelectorAll("[data-sc-imp]").forEach((s) => (s.onchange = () => { const i = item(s); i.card = i.outras[+s.value].card; i.avisos = [`impressão trocada para ${i.card.set.toUpperCase()} ${i.card.collector_number}`]; scDesenhar(); }));
    const b = (id, f) => { const el = host.querySelector(id); if (el) el.onclick = f; };
    b("#sc-buscar", () => scBuscar(true)); b("#sc-gravar", scGravar); b("#sc-zip", scZip);
    b("#sc-fechar", () => { SC.aberto = false; SC.msg = ""; scDesenhar(); });
  });
}
const scCliente = () => SC.cliente || (SC.cliente = criarCliente());
async function scBuscar(refazer = false) {
  if (SC.buscando) return;
  const alvo = SC.grupos.filter((g) => g.faltam > 0 && g.set !== "troca");
  if (refazer) SC.itens = SC.itens.filter((i) => !alvo.some((g) => g.key === i.key));
  for (const g of alvo) if (!scAchar(g.key)) SC.itens.push({ key: g.key, nome: g.nome, set: g.set, cn: g.cn, incluir: true, modo: SC.modoGeral, pronto: false, card: null, avisos: [] });
  SC.buscando = true; SC.msg = ""; scDesenhar();
  try {
    for (const i of SC.itens.filter((x) => !x.pronto)) {
      try { const r = await scCliente().resolver({ nome: i.nome, set: i.set, cn: i.cn }); i.card = r.card; i.avisos = r.avisos; if (!r.card) i.erro = "Não achei esta carta no Scryfall: use a imagem da pasta."; }
      catch (e) { i.erro = "Erro ao consultar o Scryfall: " + e.message; }
      i.pronto = true; scDesenhar();
    }
  } finally { SC.buscando = false; scDesenhar(); }
}
// Baixa a imagem (PNG do Scryfall) e aplica a sangria no modo escolhido. Devolve { nome, original, corrigida } por face.
async function scPreparar(i, progresso) {
  const saida = [];
  for (const f of facesDe(i.card)) {
    const nome = nomeArquivo(i.nome, i.card, f.rotulo === "verso");
    progresso(`${nome}: baixando…`);
    const r = await fetch(f.url);
    if (!r.ok) throw new Error(`${nome}: o Scryfall respondeu ${r.status}`);
    const original = new Uint8Array(await r.arrayBuffer());
    progresso(`${nome}: corrigindo a sangria (${NOMES_MODO[i.modo]})… (a primeira vez baixa o módulo de imagens, uns 30 MB)`);
    await pronto;
    saida.push({ nome, original, corrigida: await chamar("sangria_modo", { bytes: original, modo: i.modo }) });
  }
  return saida;
}
async function scGravar() {
  const fila = scAbertas().filter((i) => i.card && i.incluir);
  if (!fila.length || SC.gravando) return;
  SC.gravando = true; SC.msg = ""; SC.progresso = ""; scDesenhar();
  const feitos = [];
  try {
    const tentar = async (fn) => { try { return await fn(); } catch (e) { if (!/401|Invalid Credentials|invalid/i.test(e.message) || typeof Drive === "undefined" || !Drive.conectado()) throw e; await Drive.entrar(guardado.ler("drive-client-id"), true); return fn(); } };  // sessão do Google expirada no meio: renova uma vez
    let n = 0;
    for (const i of fila) {
      n++;
      const faces = await scPreparar(i, (t) => { SC.progresso = `${n}/${fila.length} · ${t}`; const el = document.querySelector("#sc-status"); if (el) el.textContent = SC.progresso; });
      for (const f of faces) {
        if ((sessao.pasta.completar || []).some((x) => x.nome === f.nome)) continue;   // já está em completar/: não duplica
        await tentar(() => sessao.pasta.gravarEm("originais_sem_sangria", f.nome, f.original));
        await tentar(() => sessao.pasta.gravarEm("completar", f.nome, f.corrigida));
      }
      feitos.push({ i, frente: faces[0].nome });
    }
  } catch (e) {
    SC.msg = /401|Invalid Credentials/i.test(e.message) ? "A sessão do Google expirou. Clique em Sair e Entrar de novo no quadro do Google Drive (sem recarregar a página) e grave de novo: o que já foi gravado não se repete." : "Erro ao gravar: " + e.message;
  }
  await scAtribuir(feitos);
  SC.gravando = false;
  if (feitos.length) { SC.msg = SC.msg || `${feitos.length} carta(s) gravada(s) em completar/ e atribuída(s) às pendentes (originais sem sangria em originais_sem_sangria/).`; }
  scDesenhar();
}
// Depois de gravar: relê a pasta e já liga a imagem de frente à carta pendente (o verso _back a página liga sozinha pelo nome)
async function scAtribuir(feitos) {
  if (!feitos.length) return;
  try { await relerPasta(); } catch (e) { SC.msg = "Gravei, mas não consegui reler a pasta: " + e.message + ". Clique em Reler a pasta."; return; }
  const e = atribEstado();
  for (const { i, frente } of feitos) {
    const it = (sessao.pasta.completar || []).find((x) => x.nome === frente), g = SC.grupos.find((x) => x.key === i.key);
    if (!it || !g) continue;
    const arq = idItem(it);
    e.atribManuais = e.atribManuais.filter((m) => !(m.grupo === g.key && m.arquivo === arq)); e.atribManuais.push({ grupo: g.key, arquivo: arq, copias: g.faltam });
    e.atribBloqueios = e.atribBloqueios.filter((b) => b !== g.key + "|" + arq);
  }
  SC.itens = SC.itens.filter((i) => !feitos.some((f) => f.i === i));
  if (SC.aoMudar) SC.aoMudar();
}
async function scZip() {
  const fila = scAbertas().filter((i) => i.card && i.incluir);
  if (!fila.length || SC.gravando) return;
  SC.gravando = true; SC.msg = ""; scDesenhar();
  try {
    const arquivos = []; let n = 0;
    for (const i of fila) { n++; for (const f of await scPreparar(i, (t) => { const el = document.querySelector("#sc-status"); if (el) el.textContent = `${n}/${fila.length} · ${t}`; })) arquivos.push([f.nome, f.corrigida]); }
    const bytes = await chamar("zipar", { arquivos });
    salvar(new Blob([bytes], { type: "application/zip" }), `${(sessao.pasta && sessao.pasta.nome) || "pedido"} - scryfall.zip`);
    SC.msg = "Zip baixado. Coloque as imagens em completar/ na pasta do pedido e clique em Reler a pasta.";
  } catch (e) { SC.msg = "Erro: " + e.message; }
  SC.gravando = false; scDesenhar();
}
window.scryfallDesenhar = scDesenhar;

// Painel: para cada carta pendente (grupo de iguais), qual imagem da pasta vale por ela e em quantos slots (multiplicar). Automático pelo nome; o resto é escolha sua.
function desenharAtribuicao(el, itens, aoMudar, compacto = false) {
  if (!el) return;
  const pend = pendentesBot();
  if (!pend.length) { el.innerHTML = ""; return; }
  const r = separarExtras(itens), faltam = r.grupos.reduce((n, g) => n + g.faltam, 0), e = atribEstado();
  const sug = sugerirPorNome(itens, r.grupos);   // imagem com o nome da carta (até em subpasta/completar), para o seletor já vir certo e para "confirmar todas"
  const nSug = r.grupos.filter((g) => g.faltam > 0 && sug.has(g.key)).length;
  // o seletor já vem na imagem mais provável da carta: a que já está atribuída a ela ou a que tem o nome dela
  const rot = (chave) => { const it = itens.find((i) => idItem(i) === chave); return it ? (it.rotulo || it.nome) : chave; };
  const opc = (g) => { const pad = (g.atrib.length ? g.atrib[g.atrib.length - 1].arquivo : sug.has(g.key) ? idItem(sug.get(g.key)) : "");
    return itens.map((i) => `<option value="${esc(idItem(i))}"${idItem(i) === pad ? " selected" : ""}>${esc(i.rotulo || i.nome)}${i.em === "completar" ? " (completar/)" : ""}</option>`).join(""); };
  const cab = compacto ? "" : (faltam
    ? `<b class="aviso">${faltam} de ${pend.length} slot(s) esperam imagem</b> (nenhum serviu no bot, ou a arte foi trocada; já estão no orçamento). Suba as imagens da outra fonte na pasta do pedido (ou em <code>completar/</code>) e clique em <b>Reler a pasta</b>; se vierem sem sangria, use <b>Corrigir sangria…</b>. Abaixo você diz qual imagem vale por qual carta, e em quantos slots.<br><button class="acao sec" id="p-reler">Reler a pasta</button>`
    : `<b class="ok">Os ${pend.length} slot(s) pendente(s) já têm imagem na pasta.</b>`);
  const nVersos = (r.versos || []).length;
  const cab2 = nVersos ? `<p class="ok">${nVersos} verso(s) <code>_back</code> reconhecido(s) pelo nome: fazem parte das cartas acima, saem logo depois da frente e contam +1 slot cada (dupla-face = 2; já somados no total e no orçamento).</p>` : "";
  SC.grupos = r.grupos; SC.aoMudar = aoMudar;
  const nScry = r.grupos.filter((g) => g.faltam > 0 && g.set !== "troca").length;
  const acoes = `<div class="p-acoes">${nSug ? `<button class="acao" id="p-conf-todas">Confirmar as ${nSug} sugestões pelo nome</button>` : ""}${itens.length ? `<button class="acao sec" id="p-sg-pre">Corrigir sangria destas imagens…</button>` : ""}${nScry ? `<button class="acao" id="p-scry">Buscar as imagens no Scryfall (${nScry})</button>` : ""}</div>`;
  el.innerHTML = `<div class="conf">${cab}${cab2}${acoes}<div class="scry-host"></div>` + r.grupos.map((g, gi) => `<div class="grp" data-g="${gi}" style="margin:8px 0;padding:6px 0;border-top:1px solid #0003">
      <b>${esc(g.nome)}</b>${g.set === "troca" ? ` <span class="suave">(troca de arte)</span>` : g.set ? ` <span class="suave">(${esc(g.set.toUpperCase())} ${esc(g.cn)})</span>` : ""} <span class="suave">×${g.qtd}</span> — <b class="${g.faltam ? "aviso" : "ok"}">${g.preenchidos}/${g.qtd}</b>
      ${g.atrib.map((a, ai) => `<span class="suave" style="margin-left:8px">${esc(rot(a.arquivo))} ×${a.copias}${a.auto ? " (pelo nome)" : ""} <button class="peq" data-rm="${gi}:${ai}" title="Tirar esta imagem desta carta">×</button></span>`).join("")}
      ${g.faltam && itens.length ? `<div style="margin-top:4px"><select data-sel="${gi}">${opc(g)}</select>${!g.atrib.length ? (sug.has(g.key) ? ` <span class="suave">(sugestão pelo nome)</span>` : ` <span class="aviso">nenhuma imagem com o nome desta carta: escolha</span>`) : ""} em <input type="number" min="1" max="${g.faltam}" value="${g.faltam}" size="3" style="width:4.5em" data-n="${gi}"> slot(s) <button class="peq" data-usar="${gi}">Usar esta imagem</button>${g.atrib.length ? ` <button class="peq" data-mult="${gi}">Completar os ${g.faltam} com a mesma imagem</button>` : ""}</div>` : ""}
    </div>`).join("") + `</div>`;
  const bsc = el.querySelector("#p-scry"); if (bsc) bsc.onclick = () => { SC.aberto = true; scBuscar(); };
  scDesenhar();
  const grupo = (b) => r.grupos[+b.dataset.g || +b.dataset.usar || +b.dataset.mult || 0];
  const definir = (g, arquivo, copias) => { e.atribManuais = e.atribManuais.filter((m) => !(m.grupo === g.key && m.arquivo === arquivo)); e.atribManuais.push({ grupo: g.key, arquivo, copias }); e.atribBloqueios = e.atribBloqueios.filter((b) => b !== g.key + "|" + arquivo); };
  el.querySelectorAll("[data-usar]").forEach((b) => (b.onclick = () => { const gi = +b.dataset.usar, g = r.grupos[gi], arq = el.querySelector(`[data-sel="${gi}"]`).value, n = Math.max(1, Math.min(g.faltam, +el.querySelector(`[data-n="${gi}"]`).value || 1)); const ja = g.atrib.find((a) => a.arquivo === arq); definir(g, arq, n + (ja ? ja.copias : 0)); aoMudar(); }));
  el.querySelectorAll("[data-mult]").forEach((b) => (b.onclick = () => { const g = r.grupos[+b.dataset.mult], a = g.atrib[g.atrib.length - 1]; definir(g, a.arquivo, a.copias + g.faltam); aoMudar(); }));
  el.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { const [gi, ai] = b.dataset.rm.split(":").map(Number), g = r.grupos[gi], a = g.atrib[ai]; e.atribManuais = e.atribManuais.filter((m) => !(m.grupo === g.key && m.arquivo === a.arquivo)); e.atribBloqueios.push(g.key + "|" + a.arquivo); aoMudar(); }));
  const bt = el.querySelector("#p-conf-todas"); if (bt) bt.onclick = () => { for (const g of r.grupos) { const it = g.faltam > 0 && sug.get(g.key); if (!it) continue; const arq = idItem(it), ja = g.atrib.find((a) => a.arquivo === arq); definir(g, arq, g.faltam + (ja ? ja.copias : 0)); } aoMudar(); };
  const bs = el.querySelector("#p-sg-pre"); if (bs) bs.onclick = () => {   // abre a correção de sangria já com estas imagens marcadas: as atribuídas às cartas e as sugeridas pelo nome
    const chaves = new Set(); for (const g of r.grupos) { g.atrib.forEach((a) => chaves.add(a.arquivo)); if (g.faltam > 0 && sug.has(g.key)) chaves.add(idItem(sug.get(g.key))); }
    window.abrirSangriaPre(chaves, el);
  };
  const br = el.querySelector("#p-reler"); if (br) br.onclick = async () => { br.disabled = true; br.textContent = "Lendo a pasta…"; try { await relerPasta(); } catch (err) { /* mantém */ } if (window.conferir) conferir(); };
}
window.desenharAtribuicao = desenharAtribuicao;
async function desenharExtras(itens, faltandoQtd = 0) {
  const el = $("#c-extras");
  const { cobrem, sobra, versos = [] } = separarExtras(itens);
  sincronizarVersosLigados(versos);  // só a sobra pede decisão; o que preenche pendentes entra sempre
  const chave = chaveExtras(sobra);
  desenharAtribuicao($("#c-pend"), itens, () => conferir());
  itens = sobra;
  const noPedido = pedido.fontes.some((f) => f.origem === "completar" && f.extrasChave === chave);
  if (!itens.length) {
    pedido.fontes = pedido.fontes.filter((f) => f.origem !== "completar");  // não há mais extras: tira a seção antiga
    sessao.extrasDecisao = null; renderFontes();
    el.innerHTML = cobrem.length ? `<div class="conf"><b class="ok">${cobrem.length} slot(s) pendente(s) do bot preenchido(s) por imagens da pasta</b> (já estão no orçamento e na ficha; entram na montagem)${versos.length ? `, com ${versos.length} verso(s) <code>_back</code> ligado(s) às frentes (+1 slot cada, já no total e no orçamento)` : ""}.</div>` : "";
    return 0;
  }
  const dec = sessao.extrasDecisao && sessao.extrasDecisao.chave === chave ? sessao.extrasDecisao.valor : (noPedido ? "incluir" : null);
  const nSlots = expandirCopias(itens).length;   // cada imagem pode valer várias cópias (multiplicar)
  const lista = `<ul>${itens.slice(0, 40).map((x, k) => `<li>${esc(x.nome)} <span class="suave">${x.em === "completar" ? "(completar/)" : x.em === "sub" ? "(subpasta)" : "(solta na pasta)"}</span> × <input type="number" min="1" max="99" value="${copiasDe(x)}" style="width:4.5em" data-cx="${k}" title="Quantas cópias desta imagem entram no pedido"> cópia(s)</li>`).join("")}${itens.length > 40 ? `<li class="suave">… e mais ${itens.length - 40} (1 cópia cada)</li>` : ""}</ul>`;
  const ligarCopias = () => el.querySelectorAll("[data-cx]").forEach((inp) => (inp.onchange = () => { definirCopiasExtra(itens[+inp.dataset.cx], inp.value); conferir(); }));
  if (dec === "incluir") {
    const fx = pedido.fontes.find((x) => x.origem === "completar"); if (fx) { fx.itensExtras = itens; const novas = expandirCopias(itens).map((x) => ({ nome: nomeLimpo(x.nome) })); if (novas.length !== fx.frentes.length) { fx.frentes = novas; renderFontes(); } }
    el.innerHTML = `<div class="conf"><b class="ok">${itens.length} imagem(ns) extra(s) incluída(s) no pedido</b> (“Cartas para completar”, ${nSlots} slots; já está no orçamento e na ficha). Ajuste as cópias de cada uma:${lista}<button class="peq" id="x-desfazer">Desfazer</button> <button class="peq" id="x-orc">Rever o orçamento</button></div>`;
    ligarCopias();
    $("#x-desfazer").onclick = () => { pedido.fontes = pedido.fontes.filter((f) => f.origem !== "completar"); sessao.extrasDecisao = { chave, valor: "nao" }; renderFontes(); conferir(); };
    $("#x-orc").onclick = () => document.querySelector("#passos [data-aba=orcamento]").click();
    return 0;
  }
  if (dec === "nao") {
    el.innerHTML = `<div class="conf"><b>${itens.length} imagem(ns) extra(s) não entram no pedido.</b> <button class="peq" id="x-mudar">Mudar</button></div>`;
    $("#x-mudar").onclick = () => { sessao.extrasDecisao = null; conferir(); };
    return 0;
  }
  // ainda sem decisão: mostra o que muda no total e no valor
  await pronto;
  const t = totais(), pr = precosEfetivos(pedido.modo), slotsAtual = t.frentes + t.versos;
  const antes = (await chamar("orcar", { frentes: slotsAtual, versos: 0, modo: pedido.modo, precos: pr })).pago;
  const depois = (await chamar("orcar", { frentes: slotsAtual + nSlots, versos: 0, modo: pedido.modo, precos: pr })).pago;
  el.innerHTML = `<div class="conf conf-so-voce"><b class="aviso">${itens.length} imagem(ns) fora do pedido na pasta</b>${lista}
    <p>Elas não estavam no pedido quando o orçamento foi feito. Se entrarem, o pedido passa de <b>${slotsAtual}</b> para <b>${slotsAtual + nSlots} slots</b> e o valor da tabela de <b>${reais(antes)}</b> para <b>${reais(depois)}</b> (cobrado hoje: ${reais(valorFinal())}).</p>
    ${faltandoQtd ? `<p class="aviso">Atenção: ainda faltam ${faltandoQtd} imagem(ns) do XML. Se estas imagens são as <b>trocas</b> delas, use <b>Usar no lugar</b> (acima) e não inclua aqui, senão o pedido conta em dobro.</p>` : ""}
    <button class="acao" id="x-inc-atualiza">Incluir e atualizar o valor</button>
    <button class="acao sec" id="x-inc-mantem">Incluir e manter o valor atual</button>
    <button class="acao sec" id="x-nao">Não incluir</button></div>`;
  const incluir = (atualizarValor) => {
    if (!atualizarValor) { $("#o-pago").value = valorFinal(); pagoEditado = true; }  // congela o valor combinado
    else pagoEditado = false;
    pedido.fontes = pedido.fontes.filter((f) => f.origem !== "completar");
    pedido.fontes.push({ titulo: "Cartas para completar", origem: "completar", extrasChave: chave, itensExtras: itens, frentes: expandirCopias(itens).map((x) => ({ nome: nomeLimpo(x.nome) })), versos: [] });
    sessao.extrasDecisao = { chave, valor: "incluir" };
    renderFontes(); conferir();
  };
  ligarCopias();   // as cópias definidas aqui valem para o total e o valor acima
  $("#x-inc-atualiza").onclick = () => incluir(true);
  $("#x-inc-mantem").onclick = () => incluir(false);
  $("#x-nao").onclick = () => { sessao.extrasDecisao = { chave, valor: "nao" }; conferir(); };
  return itens.length;
}
window.desenharExtras = desenharExtras;

// ---------- Correção de sangria (botão separado; processo do HANDOFF_SANGRIA) ----------
// 816x1110 RGBA, carta 744x1040 centralizada, 299.9994 dpi; modos por imagem: borda (padrão), branco, preto. Nunca sobrescreve sem guardar a original.
const SG = { itens: [], mostrarComId: false, rodando: false, nota: "" };
const semIdNoNome = (n) => !RE_ID_ARQ.test(n);
const nomePng = (n) => n.replace(/\.[A-Za-z0-9]+$/, "") + ".png";
function sgAtualizarLista() {
  const p = sessao.pasta, ja = new Map(SG.itens.map((i) => [i.chave, i]));
  const daPasta = [];
  if (p) for (const it of [...p.raiz, ...p.pares, ...(p.completar || []), ...(p.subpastas || [])]) {  // completar/ e subpastas também: é onde as imagens de outra fonte costumam ser subidas
    if (!SG.mostrarComId && !semIdNoNome(it.nome)) continue;  // imagens com ID de 20+ caracteres já são do MPCFill
    const chave = it.chave || (it.em || "raiz") + "/" + it.nome;
    daPasta.push(ja.get(chave) || { chave, nome: it.nome, item: it, incluir: true, modo: "borda" });
  }
  SG.itens = [...daPasta, ...SG.itens.filter((i) => i.novo)];
}
const sgSaida = (i) => (i.opcoes ? i.opcoes[i.modo].saida : null);  // bytes da opção escolhida
const NOMES_MODO = { borda: "Borda estendida", branco: "Branco", preto: "Preto" };
function sgDesenhar() {
  const box = $("#sg"); box.hidden = false;
  const prontas = SG.itens.filter((i) => i.opcoes && i.incluir);
  const pendentes = SG.itens.filter((i) => i.incluir && !i.opcoes);
  const driveOk = typeof Drive !== "undefined" && Drive.conectado();
  box.innerHTML = `<b>Correção de sangria</b>${SG.nota ? `<p class="ok">${esc(SG.nota)}</p>` : ""}
    <p class="suave">Corrige cantos transparentes e cria a sangria (canvas 816×1110, carta 744×1040, 300 dpi). Para cada imagem a página gera <b>as três opções</b>: veja como fica cada uma (miniatura com zoom nos cantos) e <b>clique na que quer</b>. <b>Borda</b> estende a borda (padrão); <b>branco</b> e <b>preto</b> são para imagens com sujeira nos cantos. Transparência interna (caixas de texto) é preservada.</p>
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="sg-comid" ${SG.mostrarComId ? "checked" : ""}> mostrar também as imagens com ID do MPCFill</label>
    <input id="sg-add" type="file" accept="image/*" multiple> <span class="suave">adicionar imagens do computador</span>
    ${SG.itens.length ? "" : `<p class="aviso">Nenhuma imagem sem ID na pasta. Adicione imagens do computador ou marque a caixa acima.</p>`}
    ${SG.itens.map((i, n) => `<div class="alt"><label style="display:flex;gap:8px;align-items:center;margin:0"><input type="checkbox" data-sg-inc="${n}" ${i.incluir ? "checked" : ""}> <b>${esc(i.nome)}</b>${i.novo ? ' <span class="suave">(do computador)</span>' : ""}
        <span class="${i.erro ? "alerta" : "suave"}">${i.erro ? esc(i.erro) : i.processando ? "gerando as 3 opções…" : i.opcoes ? "" : "aguardando"}</span></label>
      ${i.opcoes ? `<div class="sg-opcoes"><div class="sg-op"><div class="suave">Original</div><img src="${i.urls.original}" alt="original"></div>${["borda", "branco", "preto"].map((m) => `<label class="sg-op ${i.modo === m ? "sel" : ""}"><div><input type="radio" name="sg-m${n}" data-sg-modo="${n}" value="${m}" ${i.modo === m ? "checked" : ""}> <b>${NOMES_MODO[m]}</b>${m === "borda" ? " <span class='suave'>(padrão)</span>" : ""}</div><img src="${i.urls[m]}" alt="${m}"></label>`).join("")}</div>` : ""}</div>`).join("")}
    <button class="acao" id="sg-rodar" ${SG.rodando || !pendentes.length ? "disabled" : ""}>Ver como fica (3 opções)</button>
    <button class="acao sec" id="sg-fechar-painel" ${SG.rodando ? "disabled" : ""}>Fechar</button>
    <span id="sg-status" class="suave"></span>
    ${prontas.length ? `<div class="conf"><b>Usar as ${prontas.length} imagem(ns) corrigida(s) com o modo escolhido?</b>
      <p class="suave">${sessao.pasta && sessao.pasta.podeGravar ? `<b>Inserir no pedido</b>: a original vai para a subpasta <code>originais_sem_sangria</code> (nada é apagado) e a corrigida (PNG) ocupa o lugar dela${SG.itens.some((i) => i.novo && i.opcoes) ? "; as do computador entram como novas" : ""}. Depois é preciso conferir de novo.` : "Esta pasta não aceita gravação neste navegador (use Chrome/Edge ou o Google Drive)."}${driveOk ? " <b>Enviar para o Drive</b>: escolha a pasta do pedido; as corrigidas entram como arquivos novos (as originais não são tocadas)." : ""} Ou baixe um zip.</p>
      ${sessao.pasta && sessao.pasta.podeGravar && sessao.pasta.inserirCorrigida ? `<button class="acao" id="sg-inserir">Sim, inserir no pedido</button>` : ""}
      ${driveOk ? `<button class="acao" id="sg-drive">Enviar para uma pasta do Drive…</button>` : ""}
      <button class="acao sec" id="sg-zip">Só baixar (zip)</button>
      <button class="acao sec" id="sg-descartar">Não, descartar as corrigidas</button><div id="sg-drive-lista"></div></div>` : ""}`;
  box.querySelector("#sg-comid").onchange = (e) => { SG.mostrarComId = e.target.checked; sgAtualizarLista(); sgDesenhar(); };
  box.querySelector("#sg-add").onchange = (e) => { for (const f of e.target.files) SG.itens.push({ chave: "novo/" + f.name + Date.now(), nome: f.name, file: f, novo: true, incluir: true, modo: "borda" }); sgDesenhar(); };
  box.querySelectorAll("[data-sg-inc]").forEach((el) => (el.onchange = () => { SG.itens[+el.dataset.sgInc].incluir = el.checked; sgDesenhar(); }));
  box.querySelectorAll("[data-sg-modo]").forEach((el) => (el.onchange = () => { SG.itens[+el.dataset.sgModo].modo = el.value; sgDesenhar(); }));
  box.querySelector("#sg-rodar").onclick = () => sgRodar(pendentes);
  box.querySelector("#sg-fechar-painel").onclick = () => { if (!SG.itens.some((i) => i.opcoes)) { sgLimpar(); box.hidden = true; } else $("#sg-status").textContent = "Responda primeiro o que fazer com as corrigidas (ou descarte)."; };
  const ins = box.querySelector("#sg-inserir"); if (ins) ins.onclick = sgInserir;
  const dr = box.querySelector("#sg-drive"); if (dr) dr.onclick = sgEnviarDrive;
  const zip = box.querySelector("#sg-zip"); if (zip) zip.onclick = sgBaixarZip;
  const des = box.querySelector("#sg-descartar"); if (des) des.onclick = () => { sgLimpar(true); sgDesenhar(); };
}
function sgLimpar(manterLista) {
  for (const i of SG.itens) { if (i.urls) Object.values(i.urls).forEach((u) => URL.revokeObjectURL(u)); i.urls = null; i.opcoes = null; i.modo = "borda"; }
  if (!manterLista) SG.itens = [];
}
const sgBlobUrl = (bytes) => URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
async function sgRodar(lista) {
  if (SG.rodando || !lista.length) return;
  SG.rodando = true; await pronto;
  try {
    let k = 0;
    for (const i of lista) {
      i.processando = true; i.erro = ""; sgDesenhar();
      $("#sg-status").textContent = `Gerando as opções ${++k}/${lista.length}… (a primeira vez baixa o módulo de imagens, uns 30 MB)`;
      try {
        const arq = i.novo ? i.file : await i.item.ler();
        const r = await chamar("sangria_um", { nome: i.nome, bytes: new Uint8Array(await arq.arrayBuffer()) });
        i.opcoes = r.modos;
        i.urls = { original: sgBlobUrl(r.original), borda: sgBlobUrl(r.modos.borda.previa), branco: sgBlobUrl(r.modos.branco.previa), preto: sgBlobUrl(r.modos.preto.previa) };
        i.modo = "borda";
      } catch (e) { i.erro = e.message; }
      i.processando = false; sgDesenhar();
    }
  } finally { SG.rodando = false; sgDesenhar(); }
}
async function sgInserir() {
  const fila = SG.itens.filter((i) => i.opcoes && i.incluir), st = $("#sg-status");
  $("#sg-inserir").disabled = true;
  try {
    let n = 0;
    const renomeios = [];
    for (const i of fila) { st.textContent = `Inserindo ${++n}/${fila.length}…`; await sessao.pasta.inserirCorrigida(i.novo ? null : i.item, nomePng(i.nome), sgSaida(i)); if (!i.novo && i.item) { const velha = idItem(i.item), nova = velha.endsWith(i.item.nome) ? velha.slice(0, velha.length - i.item.nome.length) + nomePng(i.nome) : nomePng(i.nome); if (nova !== velha) renomeios.push([velha, nova]); } }
    for (const [velha, nova] of renomeios) {  // a escolha "esta imagem vale por esta carta" acompanha o arquivo corrigido (jpg vira png)
      sessao.atribManuais = (sessao.atribManuais || []).map((m) => (m.arquivo === velha ? { ...m, arquivo: nova } : m));
      sessao.atribBloqueios = (sessao.atribBloqueios || []).map((b) => (b.endsWith("|" + velha) ? b.slice(0, -velha.length) + nova : b));
    }
    sgLimpar();
    if (sessao.pasta.recarregar) sessao.pasta = await sessao.pasta.recarregar();
    sessao.conferencia = null; atualizarRotulos();
    const mont = sgNaMontagem();
    $("#sg").innerHTML = `<span class="ok">${fila.length} imagem(ns) corrigida(s) inserida(s).</span> As originais ficaram em <code>originais_sem_sangria</code>. ${mont ? "O plano da montagem já foi atualizado." : "Clique em <b>Conferir</b> de novo."}`;
    if (mont && window.prepararMontagem) prepararMontagem();
  } catch (e) { st.innerHTML = `<span class="alerta">${esc(e.message)}</span>`; $("#sg-inserir").disabled = false; }
}
async function sgBaixarZip() {
  const fila = SG.itens.filter((i) => i.opcoes && i.incluir);
  const bytes = await chamar("zipar", { arquivos: fila.map((i) => [nomePng(i.nome), sgSaida(i)]) });
  salvar(new Blob([bytes], { type: "application/zip" }), `${(sessao.pasta && sessao.pasta.nome) || "pedido"} - sangria corrigida.zip`);
  $("#sg-status").textContent = "Zip baixado. Você ainda pode inserir as corrigidas no pedido ou descartá-las.";
}
// Envia as corrigidas (modo escolhido) para a pasta de um pedido no Drive: entram como arquivos novos; nada é apagado nem movido.
async function sgEnviarDrive() {
  const st = $("#sg-status"), lista = $("#sg-drive-lista");
  try {
    const pasta = await pastaDoDrive(lista);  // lista os pedidos do Drive e espera a escolha
    const fila = SG.itens.filter((i) => i.opcoes && i.incluir);
    let n = 0;
    for (const i of fila) { st.textContent = `Enviando ${++n} de ${fila.length} para “${pasta.nome}” no Drive…`; await pasta.inserirCorrigida(null, nomePng(i.nome), sgSaida(i)); }
    sgLimpar();
    $("#sg").innerHTML = `<span class="ok">${fila.length} imagem(ns) corrigida(s) enviada(s) para “${esc(pasta.nome)}” no Drive.</span> Se for a pasta deste pedido, clique em <b>Conferir</b>: elas aparecem como imagens extras para você decidir se entram no pedido.`;
    if (sessao.pasta && sessao.pasta.drive && sessao.pasta.drive.id === pasta.drive.id && sessao.pasta.recarregar) { sessao.pasta = await sessao.pasta.recarregar(); atualizarRotulos(); }
    sessao.conferencia = null;
  } catch (e) { if (e.message !== "cancelado") st.innerHTML = `<span class="alerta">${esc(e.message)}</span>`; }
}
const sgNaMontagem = () => ($("#sg").parentElement || {}).id === "m-sg-host";
const sgReler = async (box) => { box.hidden = false; box.textContent = "Lendo a pasta…"; try { await relerPasta(); } catch (e) { box.innerHTML = `<span class="alerta">Não consegui reler a pasta: ${esc(e.message)}</span>`; await new Promise((r) => setTimeout(r, 1200)); } };
$("#sg-abrir").onclick = async () => { SG.nota = ""; $("#c-extras").after($("#sg")); await sgReler($("#sg")); sgAtualizarLista(); sgDesenhar(); };
// A partir do painel das cartas pendentes: abre a correção já com as imagens dessas cartas marcadas (as demais desmarcadas)
window.abrirSangriaPre = async (chaves, origem) => {
  if (origem && origem.closest("#montagem")) $("#m-sg-host").append($("#sg")); else $("#c-extras").after($("#sg"));
  await sgReler($("#sg"));
  const marcar = () => { sgAtualizarLista(); for (const i of SG.itens) i.incluir = !!(i.item && chaves.has(idItem(i.item))); return SG.itens.filter((i) => i.incluir).length; };
  let n = marcar();
  if (n < chaves.size && !SG.mostrarComId) { SG.mostrarComId = true; n = marcar(); }   // alguma tem ID de 20+ caracteres no nome: precisa listar essas também
  SG.nota = `${n} imagem(ns) já vêm marcadas: as que valem pelas cartas pendentes. Desmarque o que não precisa de sangria.`;
  sgDesenhar(); $("#sg").scrollIntoView({ behavior: "smooth", block: "nearest" });
};
// Montagem: o mesmo painel aparece embaixo do plano (o botão fica junto do aviso de imagens pendentes)
window.abrirSangriaMontagem = async () => { SG.nota = ""; $("#m-sg-host").append($("#sg")); await sgReler($("#sg")); sgAtualizarLista(); sgDesenhar(); $("#sg").scrollIntoView({ behavior: "smooth", block: "nearest" }); };

// ---------- Etapas: não passa para a próxima com pendência ----------
const ORDEM = ["entrada", "orcamento", "conferencia", "checagem", "ficha", "montagem"];
const NOMES = { entrada: "Entrada", orcamento: "Orçamento", conferencia: "Conferência", checagem: "Imagens", ficha: "Cliente e ficha", montagem: "Montagem" };
function pendencias(etapa) {
  const m = [];
  if (etapa === "entrada" && !pedido.fontes.length) m.push("traga o pedido (lista, XML ou decklist)");
  if (etapa === "orcamento") {
    const t = totais();
    if (!(t.frentes + t.versos)) m.push("o pedido não tem nenhum slot");
    if (!(valorFinal() > 0)) m.push("o valor cobrado está vazio");
  }
  if (etapa === "conferencia" && precisaBot()) m.push("o pedido entrou como lista: gere o XML no bot e use “Usar o XML de …”");
  if (etapa === "checagem") {
    if (copiando) m.push("a cópia das imagens para o Drive ainda está em andamento");
    if (SG.rodando) m.push("a correção de sangria ainda está rodando");
    else if (SG.itens.some((i) => i.opcoes)) m.push("responda se quer inserir as imagens de sangria corrigidas no pedido (ou descarte)");
    if (!sessao.pasta) m.push("escolha a pasta do pedido (ou envie as imagens do XML para o Drive)");
    else if (sessao.xml && !sessao.conferencia) m.push("clique em Conferir para checar as imagens");
    else if (sessao.conferencia && sessao.conferencia.extrasPendentes) m.push(`decida o que fazer com as ${sessao.conferencia.extrasPendentes} imagem(ns) extras (fora do pedido) que a conferência achou`);
    else if (sessao.conferencia && sessao.conferencia.pendentes) {
      const c = sessao.conferencia, itens = [];
      if (c.faltando) itens.push(`${c.faltando} imagem(ns) faltando`);
      if (c.a_duplicar) itens.push(`${c.a_duplicar} para duplicar`);
      if (c.excesso) itens.push(`${c.excesso} cópia(s) a mais`);
      if (c.pares_incompletos) itens.push(`${c.pares_incompletos} par(es) incompleto(s) (resolva ou use “Ignorar este par”)`);
      if (c.soltos) itens.push("pares soltos para mover para pares/");
      m.push("a conferência ainda tem pendências: " + itens.join(", "));
    }
  }
  if (etapa === "ficha" && !$("#f-cliente").value.trim()) m.push("preencha o nome do cliente");
  return m;
}
const etapasAtivas = () => ORDEM.filter((e) => !(e === "conferencia" && botDispensavel()));
function podeAbrirAba(aba) {
  const ate = ORDEM.indexOf(aba), atual = ORDEM.find((e) => !document.getElementById(e).hidden);
  if (ate <= ORDEM.indexOf(atual)) return true;  // voltar é sempre livre
  for (const e of etapasAtivas()) {
    if (ORDEM.indexOf(e) >= ate) break;
    const pend = pendencias(e);
    if (pend.length) {
      const av = $("#nav-aviso");
      av.hidden = false; av.innerHTML = `<b>Termine a etapa “${NOMES[e]}” antes de seguir:</b> ${esc(pend.join("; "))}.`;
      clearTimeout(podeAbrirAba.t); podeAbrirAba.t = setTimeout(() => (av.hidden = true), 7000);
      return false;
    }
  }
  $("#nav-aviso").hidden = true;
  return true;
}
window.podeAbrirAba = podeAbrirAba;

// ---------- Voltar / Próximo em cada etapa ----------
(() => {
  const ir = (aba) => { document.querySelector(`#passos [data-aba=${aba}]`).click(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const vizinho = (i, d) => { let k = i + d; if (ORDEM[k] === "conferencia" && botDispensavel()) k += d; return ORDEM[k]; };
  ORDEM.forEach((id, i) => {
    const sec = document.getElementById(id), barra = document.createElement("div");
    barra.className = "linha passos-rodape";
    if (i > 0) barra.insertAdjacentHTML("beforeend", `<button class="acao sec" data-d="-1">← Voltar</button>`);
    if (i < ORDEM.length - 1) barra.insertAdjacentHTML("beforeend", `<button class="acao" data-d="1">Próximo →</button><span class="aviso motivo" style="align-self:center"></span>`);
    barra.querySelectorAll("button").forEach((b) => (b.onclick = () => ir(vizinho(i, +b.dataset.d))));
    sec.append(barra);
  });
  // o botão Próximo fica desabilitado enquanto a etapa tiver pendência, e diz o motivo
  const atualizarNav = () => {
    ORDEM.forEach((id) => {
      const barra = document.getElementById(id).querySelector(".passos-rodape"), prox = barra && barra.querySelector('[data-d="1"]');
      if (!prox) return;
      const pend = pendencias(id);
      prox.disabled = pend.length > 0;
      barra.querySelector(".motivo").textContent = pend.length ? "Falta: " + pend.join("; ") : "";
    });
  };
  setInterval(atualizarNav, 400); atualizarNav();
})();

// ---------- Novo pedido: zera tudo menos o Google Drive e as configurações ----------
function novoPedido() {
  pedido.fontes = []; pedido.alteracoes = []; pedido.foil = {}; pedido.cardId = null; pedido.botNome = null; $("#t-criar").textContent = "Criar card no Trello";
  sessao.pasta = null; sessao.xml = null; sessao.xmlNome = ""; sessao.ignorar = new Set(); sessao.conferencia = null;
  Object.assign(MONT, { incluirExtras: null, chaveExtras: "", adicionadas: [], copiasAdd: new Map(), permitirBranco: false, chaveBranco: "", pronta: false, plano: null, destinoExtras: null, destAdd: new Map(), faltaDest: null });
  sessao.extrasDecisao = null; sessao.trocas = {}; sessao.atribManuais = []; sessao.atribBloqueios = []; sessao.substituicoes = []; sessao.subIncluidas = []; sessao.copiasExtra = {};
  clienteEditado = false; nomeClienteEditado = false; fichaManual = false; pagoEditado = false; copiando = false; ultimoOrc = null; ultimoXmlTexto = ""; xmlDeFontes = false;
  for (const s of ["#e-lista", "#e-xml", "#e-deck", "#c-xml", "#m-xml", "#f-cliente", "#f-nome-cliente", "#f-tel", "#f-conclusao", "#m-cliente", "#o-pago", "#f-previa"]) $(s).value = "";
  for (const s of ["#e-erro", "#c-resultado", "#c-pasta-nome", "#m-pasta-nome", "#c-xml-nome", "#m-xml-nome", "#m-plano", "#m-resumo", "#m-status", "#m-saida", "#b-pedidos", "#b-aviso", "#p-saida", "#f-aviso", "#c-env-saida", "#m-novo-conf", "#c-extras", "#c-trocas", "#t-aviso"]) { const el = $(s); if (el) el.textContent = ""; }
  $("#m-barra").hidden = true; $("#m-fim").hidden = true; $("#nav-aviso").hidden = true;
  renderFontes(); renderAlteracoes(); fichaMd = ""; atualizarRotulos();
  document.querySelector("#passos [data-aba=entrada]").click();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$("#m-novo").onclick = () => confirmar($("#m-novo-conf"), "Começar um novo pedido? Isso limpa o pedido atual (cartas, ficha, pasta e XML escolhidos). Os PDFs já baixados não são afetados e o Google Drive continua conectado.", async () => { novoPedido(); return ""; });

// ---------- Versão da página: mostra qual está rodando e avisa quando sai uma nova (recarregar zera o pedido) ----------
let versaoRodando = null;
async function checarVersao() {
  try {
    const v = await (await fetch("versao.json", { cache: "no-store" })).json();
    if (!versaoRodando) { versaoRodando = v.versao; $("#versao").textContent = `· versão ${v.versao}`; $("#versao").title = `publicada em ${v.data} (UTC)`; }
    else if (v.versao !== versaoRodando) {
      const a = $("#nova-versao"); a.hidden = false;
      a.innerHTML = `<b>Há uma versão nova da página (${esc(v.versao)}).</b> Esta aba continua rodando a ${esc(versaoRodando)}, com as regras antigas. Termine (ou anote) o pedido em andamento e recarregue com <b>Ctrl+F5</b> para usar a nova: recarregar zera o pedido atual.`;
    }
  } catch { /* sem versao.json (teste local antigo): segue sem mostrar */ }
}
checarVersao(); setInterval(checarVersao, 5 * 60 * 1000);


// ---------- Trello: cria/atualiza o card do pedido pelo Worker (senha só neste navegador) ----------
const WORKER_PADRAO = "https://chelisplace-avisos.shrill-mountain-e326.workers.dev"; // endereço público (não é segredo)
["t-url", "t-senha"].forEach((id) => { $("#" + id).value = guardado.ler(id) || (id === "t-url" ? WORKER_PADRAO : ""); $("#" + id).addEventListener("input", () => guardado.gravar(id, $("#" + id).value.trim())); });
// Conectado ao Google (Drive): o Worker confere a conta, sem senha. Sem Drive, vale a senha da página.
setInterval(() => { const el = $("#t-modo"); if (el) el.textContent = Drive.conectado() ? "Conta Google conectada: não precisa de senha." : "Sem Google conectado: use a senha da página."; }, 1000);
$("#t-criar").onclick = async () => {
  const av = $("#t-aviso"), btn = $("#t-criar");
  const base = ($("#t-url").value.trim() || WORKER_PADRAO).replace(/\/+$/, ""), senha = $("#t-senha").value.trim();
  const credencial = Drive.conectado() ? await Drive.tokenAtual().catch(() => null) : null;
  const bearer = credencial || senha;
  if (!/^https:\/\//.test(base) || !bearer) { av.textContent = " Conecte o Google (Drive) ou preencha a senha da página."; $("#t-det").open = true; return; }
  if (!ultimoOrc || !(valorFinal() > 0)) { av.textContent = " Faça o orçamento antes (valor cobrado e slots)."; return; }
  const slots = ultimoOrc.slots, alts = pedido.alteracoes.filter((a) => a.titulo.trim() && a.itens.some((i) => i.texto.trim())).map((a) => ({ titulo: a.titulo.trim(), itens: a.itens.map((i) => i.texto.trim()).filter(Boolean) }));  // o Worker põe o resumo na descrição e o texto inteiro em comentários
  const corpo = {
    cliente: $("#f-cliente").value.trim(), nomeCliente: $("#f-nome-cliente").value.trim(), telefone: $("#f-tel").value.trim(), slots, paginas: ultimoOrc.paginas, materiais: materiaisDoPedido(ultimoOrc), adesivos: ultimoOrc.adesivos || ultimoOrc.paginas * 18, valor: valorFinal(),
    pastaUrl: sessao.pasta && sessao.pasta.drive ? `https://drive.google.com/drive/folders/${sessao.pasta.drive.id}` : "",
    alteracoes: alts, cardId: pedido.cardId || undefined,
  };
  btn.disabled = true; av.textContent = " Enviando…";
  try {
    const r = await fetch(base + "/card", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + bearer }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || "erro " + r.status);
    pedido.cardId = d.id; btn.textContent = "Atualizar card no Trello";
    av.innerHTML = ` Card ${corpo.cardId ? "atualizado" : "criado"}: <a href="${esc(d.url)}" target="_blank" rel="noopener">abrir no Trello</a>${d.previsao ? ` · <b>${esc(d.previsao)}</b>` : ""}`;
  } catch (e) { av.textContent = " Não deu: " + e.message; }
  btn.disabled = false;
};


// ---------- WhatsApp do cliente (wa.me): abre a conversa com o texto pronto; o Chelis clica em enviar e anexa o PDF ----------
function abrirWhatsApp(texto) {
  const n = $("#f-tel").value.replace(/\D/g, "");
  if (!n) { $("#f-aviso").textContent = "Preencha o telefone do cliente (com DDD) para abrir o WhatsApp."; return; }
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  $("#f-aviso").textContent = "WhatsApp aberto: confira o texto, envie e anexe o PDF à mão.";
}
const nomeDoCliente = () => $("#f-nome-cliente").value.trim() || $("#f-cliente").value.trim().split("_")[0];   // nas mensagens: o nome do cliente, nunca o nome do pedido ("Natan_2_Deck")
const saudacao = () => { const nome = nomeDoCliente(); return `Oi${nome ? ", " + nome : ""}!`; };
$("#f-wa-ficha").onclick = () => {
  abrirWhatsApp(`${saudacao()} Segue a ficha do seu pedido${ultimoOrc ? ` (${ultimoOrc.slots} slots)` : ""}, com os dados para o pagamento no PDF. Qualquer dúvida é só falar.`); // sem valores no texto
};
$("#f-wa-cartas").onclick = () => {
  const alt = pedido.alteracoes.filter((a) => /sem vers/i.test(a.titulo)).flatMap((a) => a.itens.map((i) => i.texto.trim()).filter(Boolean));
  if (!alt.length) { $("#f-aviso").textContent = "Nenhuma carta sem versão próxima registrada. Use o botão da etapa Conferência para levá-las até aqui."; return; }
  abrirWhatsApp(`${saudacao()} Sobre o seu pedido: algumas cartas não tinham a versão pedida.\n\n${alt.map((t) => "• " + t).join("\n")}\n\nPosso seguir assim ou prefere trocar alguma?`);
};
