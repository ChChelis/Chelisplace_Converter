"use strict";
// Página /novidades: versões atuais dos favoritos e o CHANGELOG.md do repositório (títulos "## " e itens "- ").
const novo = (tag, txt) => { const e = document.createElement(tag); e.textContent = txt; return e; };
document.querySelector("#versoes").append(...Object.entries(FAVORITOS).map(([rota, f]) => {
  const tr = document.createElement("tr"), td = document.createElement("td"), a = novo("a", "Pegar o atual"); a.href = rota; td.append(a);
  tr.append(novo("td", f.nome), novo("td", `v${f.v} (${f.data})`), td); return tr;
}));
fetch("novidades.md").then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => {
  const alvo = document.querySelector("#notas"); let ul;
  for (const l of t.split("\n")) {
    if (l.startsWith("## ")) { ul = document.createElement("ul"); alvo.append(novo("h3", l.slice(3)), ul); }
    else if (l.startsWith("- ") && ul) ul.append(novo("li", l.slice(2)));
  }
}).catch(() => { document.querySelector("#notas").textContent = "Não consegui carregar as novidades. Recarregue a página."; });
