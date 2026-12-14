// Cloudflare Pages (modo avançado): serve os arquivos e, em /imagem?u=<url>, busca miniaturas do repositório da Liga.
// Motivo: o repositório não manda CORS, então o navegador não deixa embutir a imagem no PDF. Só aceita esse host (sem redirecionar).
const HOST = "repositorio.sbrauble.com", MAX = 3e6;

async function imagem(url) {
  let alvo;
  try { alvo = new URL(url.searchParams.get("u") || ""); } catch { return new Response("url inválida", { status: 400 }); }
  if (alvo.protocol !== "https:" || alvo.hostname !== HOST || alvo.username || alvo.password || alvo.port) return new Response("host não permitido", { status: 400 });
  const r = await fetch(alvo.href, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0" } });
  const tipo = r.headers.get("content-type") || "";
  if (r.status !== 200 || !/^image\/(jpeg|png|webp|gif)/.test(tipo)) return new Response("sem imagem", { status: 404 });
  const dados = await r.arrayBuffer();
  if (dados.byteLength > MAX) return new Response("grande demais", { status: 413 });
  return new Response(dados, { headers: { "content-type": tipo, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/imagem" && req.method === "GET") {
      try { return await imagem(url); } catch { return new Response("falhou", { status: 502 }); }
    }
    return env.ASSETS.fetch(req);
  },
};
