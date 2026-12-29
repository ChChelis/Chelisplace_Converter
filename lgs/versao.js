"use strict";
// Versão de cada favorito. Mudou o código que vai dentro do favorito? Suba `v`, a data, e escreva no CHANGELOG.md (o teste versoes cobra).
// A versão viaja em ?v= no endereço que o favorito abre; favorito sem ?v= é de antes de 29/12/2026.
const FAVORITOS = {
  "/etiquetas": { nome: "Etiqueta de envio", ferramenta: "Etiquetas de envio", v: "1.1", data: "29/12/2026" },
  "/relatorioliga": { nome: "Coletar coleção Liga", ferramenta: "Relatório de coleção da Liga", v: "1.1", data: "29/12/2026" },
  "/precificador": { nome: "Ler preços na Liga", ferramenta: "Precificador de cartas", v: "1.1", data: "29/12/2026" },
};
const OFICIAL = "https://lgstools.chelisplace.com";
// Texto do aviso, ou "" se está tudo certo. `usada`: versão do favorito que abriu a página; null = não veio de favorito.
function avisoVersao(rota, usada, teste) {
  if (teste) return "Esta é a página de teste, e o favorito tirado daqui não é o oficial. Pegue o favorito em " + OFICIAL + rota + " e apague este.";
  const f = FAVORITOS[rota];
  return usada === null || usada === f.v ? "" : `Seu favorito está desatualizado: ${usada ? "é o v" + usada : "é antigo, sem número de versão"}, e o atual é o v${f.v}. Apague o antigo da barra de favoritos e arraste este no lugar:`;
}
if (typeof module !== "undefined") module.exports = { FAVORITOS, avisoVersao };
else {
  // lido já, porque a página limpa o endereço em seguida
  const v = new URLSearchParams(location.search).get("v"), usada = /^#[pdl]=/.test(location.hash) ? (/^\d+\.\d+$/.test(v || "") ? v : "") : null;
  window.siteFavorito = (rota) => `${location.origin}${rota}?v=${FAVORITOS[rota].v}`;
  // Põe nome, versão e código no botão de arrastar, e mostra o aviso e o rodapé de versão.
  window.prontoFavorito = (rota, codigo) => {
    const f = FAVORITOS[rota], marca = document.querySelector("#marcador"), teste = location.hostname.endsWith(".pages.dev");
    marca.textContent = `${f.nome} v${f.v}`; marca.href = "javascript:" + encodeURIComponent(codigo);
    const t = avisoVersao(rota, usada, teste), main = document.querySelector("main");
    if (t) {
      const d = document.createElement("div"); d.className = "conf aviso"; d.id = "aviso-versao"; d.setAttribute("role", "alert"); d.style.margin = "0 0 14px"; d.append(t + " ");
      const a = teste ? document.createElement("a") : marca.cloneNode(true); a.removeAttribute("id");
      if (teste) { a.href = OFICIAL + rota; a.textContent = "Abrir a página oficial"; } else a.onclick = (e) => e.preventDefault();
      d.append(a); main.prepend(d);
    }
    const p = document.createElement("p"), l = document.createElement("a"); p.className = "suave"; l.href = "/novidades"; l.textContent = "Novidades e versões";
    p.append(`Favorito atual: v${f.v}, de ${f.data}. `, l); main.append(p);
  };
}
