import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), { FAVORITOS, avisoVersao } = req("../versao.js");
const e = req("../etiquetas_coleta.js"), l = req("../liga_coleta.js"), p = req("../precificador_coleta.js");
const CODIGO = { "/etiquetas": [e.lerPedido, e.enviarPedido], "/relatorioliga": [l.lerCartas, l.coletaLiga], "/precificador": [p.lerCartaTexto, p.coletaPrecos] };
// Mudou o código do favorito: suba a versão em versao.js, escreva no CHANGELOG.md e anote aqui a versão e a impressão novas.
const REGISTRO = {
  "/etiquetas": "1.1 b04ecfbaba9b",
  "/relatorioliga": "1.1 42259be321b1",
  "/precificador": "1.1 9df3dfa74a9d",
};
test("código do favorito só muda com versão nova", () => {
  for (const [rota, f] of Object.entries(FAVORITOS)) assert.equal(`${f.v} ${createHash("sha256").update(CODIGO[rota].join(";")).digest("hex").slice(0, 12)}`, REGISTRO[rota], rota);
});
test("toda versão atual tem nota no CHANGELOG", () => {
  const notas = readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8");
  for (const f of Object.values(FAVORITOS)) {
    assert.ok(notas.includes(`## ${f.ferramenta}: favorito v${f.v} (${f.data})`), f.ferramenta);
    assert.equal(notas.match(new RegExp(`## ${f.ferramenta}: favorito v([\\d.]+)`))[1], f.v, "a mais nova vem primeiro");
  }
});
test("aviso: só para favorito velho ou página de teste", () => {
  assert.equal(avisoVersao("/etiquetas", null, false), "");
  assert.equal(avisoVersao("/etiquetas", FAVORITOS["/etiquetas"].v, false), "");
  assert.match(avisoVersao("/etiquetas", "0.9", false), /desatualizado: é o v0\.9/);
  assert.match(avisoVersao("/etiquetas", "", false), /sem número de versão/);
  assert.match(avisoVersao("/etiquetas", null, true), /página de teste/);
});
