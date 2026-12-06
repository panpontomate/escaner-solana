// Listas de GeckoTerminal para el Escáner (6/12/2026). Antes las pedía cada navegador (4–5 peticiones por visita) y,
// al entrar varias veces seguidas, GeckoTerminal nos bloqueaba (429 sin CORS → «Cargando…» para siempre). Ahora las
// pide solo el recolector desde Bot-Hosting (desde Cloudflare GeckoTerminal da 429 a todo), las guarda en D1 (tabla
// gtl) y el Worker las sirve en /api/gt/<clave> tal cual vienen. Si la API falla, la web vuelve a GeckoTerminal.
//
//   nuevos   cada minuto      (Recién lanzados y la lista de nuevos)
//   t5m t1h t6h t24h  cada 5 minutos (Tendencia con sus 4 plazos)
//   vol               cada 5 minutos, 2 minutos después (Mayor volumen): como 6.ª petición seguida daba siempre 429 (6/12)
const GT = "https://api.geckoterminal.com/api/v2/networks/solana/";
export const LISTAS = {
  nuevos: "new_pools?page=1&include=base_token",
  t5m: "trending_pools?include=base_token&duration=5m&page=1",
  t1h: "trending_pools?include=base_token&duration=1h&page=1",
  t6h: "trending_pools?include=base_token&duration=6h&page=1",
  t24h: "trending_pools?include=base_token&duration=24h&page=1",
  vol: "pools?page=1&sort=h24_volume_usd_desc&include=base_token"
};
export const SCHEMA = "CREATE TABLE IF NOT EXISTS gtl (k TEXT PRIMARY KEY, at INTEGER, j TEXT)";
const PAUSA = 6000;   // entre peticiones a GeckoTerminal: con 2,5 s la 6.ª ya daba 429 (6/12)

// las que tocan en este minuto
export function tocan(minuto) {
  if (minuto % 5 === 0) return ["nuevos", "t5m", "t1h", "t6h", "t24h"];
  if (minuto % 5 === 2) return ["nuevos", "vol"];
  return ["nuevos"];
}

export async function listas(minuto, { fetchFn = fetch, env = process.env, esperar = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
  const { CF_API_TOKEN: tok, CF_ACCOUNT_ID: acc, CF_D1_ID: db } = env;
  if (!tok || !acc || !db) return log("listas: sin Cloudflare, no se guarda nada");
  const d1 = async (sql, params) => {
    const r = await fetchFn("https://api.cloudflare.com/client/v4/accounts/" + acc + "/d1/database/" + db + "/query", {
      method: "POST", headers: { Authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
    if (!r.ok) throw new Error("D1 " + r.status);
  };
  await d1(SCHEMA);
  const mal = [];
  for (const [i, k] of tocan(minuto).entries()) {
    if (i) await esperar(PAUSA);
    try {
      let r = await fetchFn(GT + LISTAS[k], { headers: { accept: "application/json" } });
      if (r.status === 429) { await esperar(4 * PAUSA); r = await fetchFn(GT + LISTAS[k], { headers: { accept: "application/json" } }); }
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      if (!j || !Array.isArray(j.data) || !j.data.length) throw new Error("vacía");
      await d1("INSERT OR REPLACE INTO gtl (k, at, j) VALUES (?, ?, ?)", [k, Date.now(), JSON.stringify(j)]);
    } catch (e) { mal.push(k + " " + (e && e.message)); }
  }
  if (mal.length) log("listas: fallaron " + mal.join(", "));
}
