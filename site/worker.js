// Roda o núcleo Python (Pyodide) fora da thread da página, para ela não travar.
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
let py = null;

async function iniciar(base) {
  importScripts(base || PYODIDE + "pyodide.js");
  py = await loadPyodide({ indexURL: base ? base.replace(/pyodide\.js$/, "") : PYODIDE });
  await py.loadPackage("Pillow");
  const lista = (await (await fetch("nucleo/lista.txt")).text()).split("\n").filter(Boolean);
  py.FS.mkdirTree("/app/nucleo");
  for (const nome of lista) {
    py.FS.writeFile("/app/nucleo/" + nome, await (await fetch("nucleo/" + nome)).text());
  }
  py.FS.mkdirTree("/app/nucleo/fontes");  // fontes do PDF da ficha (Liberation Sans)
  for (const f of ["LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf"]) {
    py.FS.writeFile("/app/nucleo/fontes/" + f, new Uint8Array(await (await fetch("nucleo/fontes/" + f)).arrayBuffer()));
  }
  py.runPython("import sys; sys.path.insert(0, '/app')");
  py.runPython("from nucleo import web");
}

function limpar(dir) {
  if (!py.FS.analyzePath(dir).exists) return;
  for (const n of py.FS.readdir(dir)) {
    if (n === "." || n === "..") continue;
    const p = dir + "/" + n;
    py.FS.isDir(py.FS.stat(p).mode) ? (limpar(p), py.FS.rmdir(p)) : py.FS.unlink(p);
  }
}

function gravar(dir, arquivos) {
  limpar(dir);
  py.FS.mkdirTree(dir);
  for (const [nome, bytes] of arquivos) py.FS.writeFile(dir + "/" + nome, bytes);
}

const acoes = {
  async orcar({ frentes, versos, modo, precos }) {
    py.globals.set("a", [frentes, versos, modo, py.toPy(precos || {})]);
    return JSON.parse(py.runPython("web.orcar(*a)"));
  },
  async orcar_misto({ grupos }) {
    py.globals.set("a", [py.toPy(grupos)]);
    return JSON.parse(py.runPython("web.orcar_misto(*a)"));
  },
  async orcamento_padrao() { return JSON.parse(py.runPython("web.orcamento_padrao()")); },
  async ficha(args) {
    py.globals.set("a", py.toPy(args));
    return JSON.parse(py.runPython("web.gerar_ficha(**a)"));
  },
  async pix_codigo(args) {
    py.globals.set("a", py.toPy(args));
    return py.runPython("web.pix_payload(**a)");
  },
  async ficha_pdf({ md, imagens, miniaturas, matriz }) {
    gravar("/w/fpdf", []);
    py.globals.set("a", [md, py.toPy(imagens), py.toPy(miniaturas), matriz ? py.toPy(matriz) : null, "/w/fpdf/ficha.pdf"]);
    py.runPython("web.ficha_pdf_arquivo(a[0], dict((k, bytes(v)) for k, v in a[1]), a[2], a[3], a[4])");
    return py.FS.readFile("/w/fpdf/ficha.pdf");
  },
  // Correção de sangria: numpy e scipy só são baixados na primeira vez que o recurso é usado
  async sangria_um({ nome, bytes }) {
    if (!acoes._sg) { await py.loadPackage(["numpy", "scipy"]); acoes._sg = true; }
    for (const d of ["/w/sg_in", "/w/sg_out"]) { limpar(d); py.FS.mkdirTree(d); }
    py.FS.writeFile("/w/sg_in/entrada", new Uint8Array(bytes));
    py.globals.set("a", ["/w/sg_in/entrada", "/w/sg_out"]);
    py.runPython("web.sangria_modos(*a)");
    const ler = (n) => py.FS.readFile("/w/sg_out/" + n);
    const r = { original: ler("prev_original.png"), modos: {} };
    for (const m of ["borda", "branco", "preto"]) r.modos[m] = { saida: ler(m + ".png"), previa: ler("prev_" + m + ".png") };
    return r;
  },
  // Um modo só, sem prévias (imagens do Scryfall: o modo já foi escolhido olhando as miniaturas)
  async sangria_modo({ bytes, modo }) {
    if (!acoes._sg) { await py.loadPackage(["numpy", "scipy"]); acoes._sg = true; }
    limpar("/w/sg_in"); py.FS.mkdirTree("/w/sg_in");
    py.FS.writeFile("/w/sg_in/entrada", new Uint8Array(bytes));
    py.globals.set("a", ["/w/sg_in/entrada", "/w/sg_in/saida.png", modo]);
    py.runPython("web.sangria_um_modo(*a)");
    return py.FS.readFile("/w/sg_in/saida.png");
  },
  // Lorcana: imagem do Lorcast -> PNG 816x1110 com sangria e nitidez média (numpy/scipy como na correção de sangria)
  async lorcana_preparar({ bytes, raridade, nitidez }) {
    if (!acoes._sg) { await py.loadPackage(["numpy", "scipy"]); acoes._sg = true; }
    limpar("/w/lc"); py.FS.mkdirTree("/w/lc");
    py.FS.writeFile("/w/lc/entrada", new Uint8Array(bytes));
    py.globals.set("a", ["/w/lc/entrada", "/w/lc/saida.png", raridade || "", nitidez || "media"]);
    py.runPython("web.lorcana_preparar(*a)");
    const r = py.FS.readFile("/w/lc/saida.png");
    limpar("/w/lc");
    return r;
  },
  async lorcana_xml({ cartas, titulo }) {
    py.globals.set("a", py.toPy({ cartas, titulo: titulo || "Lorcana" }));
    return py.runPython("web.lorcana_xml(a['cartas'], a['titulo'])");
  },
  async zipar({ arquivos }) {
    gravar("/w/zip_in", arquivos);
    py.globals.set("a", ["/w/zip_in", "/w/zip.zip"]);
    py.runPython("web.zipar(*a)");
    return py.FS.readFile("/w/zip.zip");
  },
  async pix_pdf({ matriz, codigo, cliente, valor }) {
    gravar("/w/pix", []);
    py.globals.set("a", [py.toPy(matriz), codigo, cliente, valor, "/w/pix/pix.pdf"]);
    py.runPython("web.pix_pdf(*a)");
    return py.FS.readFile("/w/pix/pix.pdf");
  },
  async checar({ xml, nomes, ignorar }) {
    gravar("/w/pasta", nomes.map((n) => [n, new Uint8Array(0)]));
    gravar("/w/xml", [["pedido.xml", new Uint8Array(xml)]]);
    py.globals.set("a", ["/w/pasta", "/w/xml/pedido.xml", "/w/xml/faltantes.xml", ignorar || []]);
    const r = JSON.parse(py.runPython("web.checar(*a)"));
    const tem = py.FS.analyzePath("/w/xml/faltantes.xml").exists;
    r.faltantes_xml = tem ? py.FS.readFile("/w/xml/faltantes.xml", { encoding: "utf8" }) : null;
    return r;
  },
  async iniciar_montagem() {
    for (const d of ["/w/png", "/w/png_pares", "/w/png_extras", "/w/pdf", "/w/png_f", "/w/png_f_pares", "/w/png_f_extras", "/w/pdf_f"]) { limpar(d); py.FS.mkdirTree(d); }
    return true;
  },
  // Um lote de imagens por vez, para não estourar a memória do navegador.
  async redim({ grupo, arquivos }) {
    gravar("/w/in", arquivos);
    const dest = { pares: "/w/png_pares", extras: "/w/png_extras", f_raiz: "/w/png_f", f_pares: "/w/png_f_pares", f_extras: "/w/png_f_extras" }[grupo] || "/w/png";
    py.globals.set("a", ["/w/in", dest]);
    py.runPython("web.redimensionar_pasta(*a)");
    limpar("/w/in");
    return true;
  },
  async info_formato({ formato, margens }) {
    py.globals.set("a", [formato, margens ? py.toPy(margens) : null]);
    return JSON.parse(py.runPython("web.info_formato(*a)"));
  },
  async receitas_foil() {
    return JSON.parse(py.runPython("web.receitas_foil()"));
  },
  async montar_pdfs({ cliente, xml, formato, margens, foil, receita, semNiveis }) {
    if (receita && !acoes._np) { await py.loadPackage("numpy"); acoes._np = true; }   // o tratamento de cor e o PDF CMYK do foil usam numpy
    let caminhoXml = null;
    if (xml) { gravar("/w/xml", [["pedido.xml", new Uint8Array(xml)]]); caminhoXml = "/w/xml/pedido.xml"; }
    const fm = formato || "A3", mg = fm === "A4" && margens ? py.toPy(margens) : null;
    const rc = fm === "A4" && receita ? receita : null;   // receita só vale para o foil (A4)
    const sn = !!semNiveis;   // Lorcana: página sem o ajuste de Níveis do Magic
    py.globals.set("a", foil ? ["/w/png_f", "/w/png_f_pares", "/w/pdf_f", cliente, caminhoXml, "/w/png_f_extras", fm, mg, rc, sn] : ["/w/png", "/w/png_pares", "/w/pdf", cliente, caminhoXml, "/w/png_extras", fm, mg, rc, sn]);
    const caminhos = JSON.parse(py.runPython("web.montar(*a)"));
    const pdfs = caminhos.map((c) => [c.split("/").pop(), py.FS.readFile(c)]);
    for (const d of foil ? ["/w/png_f", "/w/png_f_pares", "/w/png_f_extras", "/w/pdf_f"] : ["/w/png", "/w/png_pares", "/w/png_extras", "/w/pdf"]) limpar(d);   // libera a memória: PNGs e PDFs ficavam no motor até a próxima montagem
    return pdfs;
  },
};

self.onmessage = async ({ data }) => {
  const { id, acao, args, base } = data;
  try {
    if (acao === "iniciar") await iniciar(base);
    const r = acao === "iniciar" ? true : await acoes[acao](args, (t) => self.postMessage({ id, progresso: t }));
    const transfer = acao === "montar_pdfs" ? r.map((x) => x[1].buffer) : [];
    self.postMessage({ id, ok: r }, transfer);
  } catch (e) {
    self.postMessage({ id, erro: String(e && e.message || e) });
  }
};
