"use strict";
// Página /conversor: nada é guardado nem enviado; o arquivo é lido e convertido neste navegador.
const $ = (s) => document.querySelector(s), plural = (n, s, p) => `${n.toLocaleString("pt-BR")} ${n === 1 ? s : p}`;
let codigos = null, urls = [];
const ler = (u) => fetch(u).then((r) => (r.ok ? r.text() : Promise.reject()));
Promise.all([ler("conversor_codigos.txt"), ler("conversor_magic.txt")]).then(([l, m]) => { codigos = { lorcana: Conv.lerCodigos(l), magic: Conv.lerCodigosMagic(m) }; $("#arquivo").disabled = false; $("#estado").textContent = ""; })
  .catch(() => { $("#estado").textContent = ""; $("#erro").textContent = "Não consegui carregar a lista de cartas. Recarregue a página."; });

$("#arquivo").onchange = async () => {
  const f = $("#arquivo").files[0]; if (!f) return;
  $("#erro").textContent = ""; $("#s-pronto").hidden = $("#s-fora").hidden = true; $("#baixar").replaceChildren(); $("#fora").replaceChildren();
  urls.forEach(URL.revokeObjectURL); urls = [];
  try {
    if (f.size > 20e6) throw new Error("Arquivo grande demais.");
    const r = Conv.converter(Conv.decodificarArquivo(await f.arrayBuffer()), codigos);
    if (!r.linhas && !r.fora.length) throw new Error("O arquivo não tem nenhuma carta.");
    if (r.linhas) {
      const quais = [["idioma", "sem idioma", "inglês"], ["qual", "sem qualidade", "NM"]].filter(([k]) => r.supostos[k]).map(([k, a, b]) => `${plural(r.supostos[k], "carta", "cartas")} ${a}: entraram como ${b}.`);
      $("#resumo").textContent = `${plural(r.cartas, "carta", "cartas")} em ${plural(r.linhas, "linha", "linhas")}, de ${plural(r.entrada, "carta", "cartas")} no seu arquivo.`;
      $("#supostos").textContent = quais.join(" ");
      $("#precos").hidden = r.jogo !== "lorcana"; // o precificador só abre Lorcana
      const base = f.name.replace(/\.\w+$/, "");
      r.partes.forEach((p, i) => {
        const a = document.createElement("a"), n = r.partes.length; a.href = URL.createObjectURL(new Blob([p], { type: "text/csv" })); urls.push(a.href);
        a.download = `${base}_LV${n > 1 ? `_parte_${i + 1}_de_${n}` : ""}.csv`; a.textContent = n > 1 ? `Baixar parte ${i + 1} de ${n}` : "Baixar o arquivo"; $("#baixar").append(a);
      });
      $("#s-pronto").hidden = false;
    } else $("#erro").textContent = "Nenhuma linha pôde ser convertida. Veja os motivos abaixo.";
    for (const x of r.fora) { const tr = document.createElement("tr"); for (const v of [x.linha, x.nome, x.ed, x.num, x.qtd, x.motivo]) { const td = document.createElement("td"); td.textContent = v; tr.append(td); } $("#fora").append(tr); }
    $("#s-fora").hidden = !r.fora.length;
  } catch (e) { $("#erro").textContent = e.message; }
  $("#arquivo").value = ""; // deixa subir de novo o mesmo arquivo corrigido
};
