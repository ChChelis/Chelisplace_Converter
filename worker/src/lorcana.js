// Imagens de cartas do Lorcana: o CDN do Lorcast (cards.lorcast.io) não manda CORS, então o navegador não consegue LER os pixels
// (Pyodide/PDF). Esta rota busca a imagem e a devolve com CORS. Só aceita o host e o formato de caminho do Lorcast (não é proxy aberto).
// Rota: GET /lorcana/img/<tamanho>/<id>   (tamanho: full | large | normal | small; id: crd_<32 hex>)
const ID = /^crd_[a-f0-9]{32}$/;
const EXT = { full: "jpg", large: "avif", normal: "avif", small: "avif" };
const CDN = "https://cards.lorcast.io/card/digital";
const MAX_BYTES = 5 * 1024 * 1024;

export function urlImagem(tamanho, id) {
  if (!Object.hasOwn(EXT, tamanho) || !ID.test(String(id || ""))) return null;
  return `${CDN}/${tamanho}/${id}.${EXT[tamanho]}`;
}

export async function rotaLorcana(req, partes, { origens, cors, buscar = fetch } = {}) {
  const origem = req.headers.get("origin") || "";
  const h = origens.includes(origem) ? cors(origem) : null;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...(h || {}), "access-control-allow-methods": "GET, OPTIONS" } });
  if (!h) return new Response("origem não permitida", { status: 403 });
  if (req.method !== "GET" || partes.length !== 4 || partes[1] !== "img") return new Response("não existe", { status: 404, headers: h });
  const u = urlImagem(partes[2], partes[3]);
  if (!u) return new Response("imagem inválida", { status: 400, headers: h });
  const r = await buscar(u, { headers: { "user-agent": "chelisplace-pedidos/1.0" } });
  if (!r.ok) return new Response("imagem não encontrada", { status: r.status === 404 ? 404 : 502, headers: h });
  const corpo = await r.arrayBuffer();
  if (corpo.byteLength > MAX_BYTES) return new Response("imagem grande demais", { status: 502, headers: h });
  return new Response(corpo, { status: 200, headers: { ...h, "content-type": r.headers.get("content-type") || "application/octet-stream", "cache-control": "public, max-age=86400" } });
}
