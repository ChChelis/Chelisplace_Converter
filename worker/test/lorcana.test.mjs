import test from "node:test";
import assert from "node:assert/strict";
import { urlImagem, rotaLorcana } from "../src/lorcana.js";

const ID = "crd_04bca46a8e2d4e9ba0fbdbfc6c99e51e";
const ORIGENS = ["https://pedidos.chelisplace.com"];
const cors = (o) => ({ "access-control-allow-origin": o, vary: "origin" });
const pedir = (metodo, origem) => ({ method: metodo, headers: { get: (k) => (k.toLowerCase() === "origin" ? origem || null : null) } });
const rota = (req, partes, buscar) => rotaLorcana(req, partes, { origens: ORIGENS, cors, buscar });

test("urlImagem: só tamanhos e ids do Lorcast", () => {
  assert.equal(urlImagem("full", ID), `https://cards.lorcast.io/card/digital/full/${ID}.jpg`);
  assert.equal(urlImagem("large", ID), `https://cards.lorcast.io/card/digital/large/${ID}.avif`);
  for (const [t, i] of [["huge", ID], ["full", "crd_x"], ["full", "../" + ID], ["__proto__", ID], ["full", ""], ["full", ID + "/../../x"]]) assert.equal(urlImagem(t, i), null);
});

test("rota: busca no CDN, devolve com CORS e cache", async () => {
  let pedido;
  const buscar = async (u) => { pedido = u; return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } }); };
  const r = await rota(pedir("GET", ORIGENS[0]), ["lorcana", "img", "full", ID], buscar);
  assert.equal(r.status, 200);
  assert.equal(pedido, `https://cards.lorcast.io/card/digital/full/${ID}.jpg`);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGENS[0]);
  assert.equal(r.headers.get("content-type"), "image/jpeg");
  assert.match(r.headers.get("cache-control"), /max-age=86400/);
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3]);
});

test("rota: origem de fora, id inválido e CDN fora do ar", async () => {
  const nunca = async () => { throw new Error("não devia buscar"); };
  assert.equal((await rota(pedir("GET", "https://outro.site"), ["lorcana", "img", "full", ID], nunca)).status, 403);
  assert.equal((await rota(pedir("GET", ORIGENS[0]), ["lorcana", "img", "full", "crd_x"], nunca)).status, 400);
  assert.equal((await rota(pedir("GET", ORIGENS[0]), ["lorcana", "outra"], nunca)).status, 404);
  assert.equal((await rota(pedir("OPTIONS", ORIGENS[0]), ["lorcana", "img", "full", ID], nunca)).status, 204);
  const naoAchou = async () => new Response("x", { status: 404 });
  assert.equal((await rota(pedir("GET", ORIGENS[0]), ["lorcana", "img", "full", ID], naoAchou)).status, 404);
  const caiu = async () => new Response("x", { status: 500 });
  assert.equal((await rota(pedir("GET", ORIGENS[0]), ["lorcana", "img", "full", ID], caiu)).status, 502);
});
