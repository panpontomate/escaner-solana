// API pública de SolFlag (Cloudflare Worker delante de la base D1 «solflag-plano» que llena el recolector).
// Solo hechos de la cadena: quién pagó, creó o financió cada lanzamiento, quién compró en los primeros bloques y
// cómo acabó a las 24 h. Sin etiquetas personales.
//
//   GET  /api/wallet/<dirección>   lo que se sabe de una wallet en los lanzamientos registrados
//   GET  /api/token/<mint>         un lanzamiento: quién está detrás (con su historial) y sus primeros compradores
//   GET  /api/portada              lo de las últimas 24 h para la portada: lanzamientos por DEX y nivel, creadores
//                                  en serie, financiadores de varios creadores y quién compra en los primeros bloques
//   GET  /api/ventas/<mint>?w=<w1,w2…>&desde=<unix>   compras y ventas de ese token de hasta 5 wallets desde que nació
//                                  (Helius), para las marcas de la gráfica; 30 min en la caché
//   GET  /api/caida/<pool>?m=<mint>&desde=<unix>&hasta=<unix>   en una caída brusca (máx. 30 min), las wallets que más
//                                  tokens soltaron (Helius); una semana en la caché si ya pasó
//   GET  /api/logo/<mint>         el logo del token (getAsset de Helius), una semana en la caché
//   GET  /api/gt/<lista>          listas de GeckoTerminal del Escáner (nuevos, t5m, t1h, t6h, t24h, vol), las pide el recolector
//   GET  /api/panel               el Escáner como panel: nacidos en 1 h, imitadores, «ayer avisamos», top 3 < 100 k$ (panel.js)
//   GET  /api/lanzaderas          por plataforma: tokens que vimos nacer y cuántos murieron a las 24 h (registro)
//   GET  /api/sello/<mint>?lang=en   para la página /sello/: si el token puede llevar el sello y por qué (sello.js)
//   GET  /api/apoya               saldo y movimientos de la wallet de donaciones (apoya.js), 5 min en caché
//   GET  /api/acciones            activos tokenizados (lista diaria) frente al precio real: prima, bolsa abierta, liquidez (acciones.js)
//   GET  /api/cotiza/<mint>        dónde se negocia: pools de la cadena y exchanges con comisión, identidad y MiCA (cotiza.js)
//   GET  /api/top/<mint>           mayores cuentas del token (Helius, 10 min en caché, 30/min por conexión)
//   GET  /api/marcas/<mint>?desde= operaciones de más de 1.000 $ guardadas por la recogida (marcas de la gráfica, 5 min en caché)
//   GET  /api/emision/<mint>         total de tokens guardado cada día desde el 29/11 (tabla emision, 1 h en caché; para «Comparar»)
//   GET  /api/quien                quién tiene las memecoins (top 20) y ballenas de 24 h, de la recogida (5 min en caché)
//   GET  /api/ballenas/<mint>      de un token que sigue la recogida: historial de «quién la tiene», avisos de las 20 mayores
//                                  cuentas y operaciones grandes de 24 h (Escáner › Ballenas, 5 min en caché)
//   POST /api/rpc                  plan B de RPC de la web (Helius; solo lectura, 60/min por conexión y tope diario)
//   (por token.solflag.com, la ficha pública de cada token: ver ficha.js, y el sello en /sello/<mint>.svg: ver sello.js)
//   POST /api/hook/helius          webhook de Helius: movimientos de las wallets vigiladas (movs.js, cabecera secreta)
//   POST /api/visto/<mint>         la web avisa de que alguien escaneó ese token: se apunta solo el token y cuántas
//                                  veces (tabla pedidos), nada de quién. El recolector lo analiza después él mismo
//
// Formato versión 1 (v: 1). Si cambia de forma incompatible, sube v.
// Cada respuesta se guarda 5 min en la caché de Cloudflare para no repetir consultas a D1.

import { panelData } from "./panel.js";
import { ficha, HOST as FICHA_HOST } from "./ficha.js";
import { acciones } from "./acciones.js";
import { cotiza } from "./cotiza.js";
import { apoya } from "./apoya.js";
import { origenDe, origenTop } from "./origen.js";
import { recibir as hookRecibir, sincronizar as hookSincronizar, movimientos, esExch, recientes as hookRecientes, pro as hookPro, radar as hookRadar } from "./movs.js";
import { obtener as selloObtener, vuelta as selloVuelta, selloSVG, info as selloInfo } from "./sello.js";

export const V = 1;
export const LIST = 25;            // lanzamientos y compras que se devuelven, los más recientes
export const CACHE_S = 300;
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ROLES = [["payer", "py"], ["creator", "cr"], ["funder", "fu"]];

const HEAD = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=" + CACHE_S,
  "x-content-type-options": "nosniff"
};
const json = (body, status) => new Response(JSON.stringify(body), { status: status || 200, headers: HEAD });
// los errores no se guardan en ninguna caché: un 404 o un 503 de paso no debe quedarse en el navegador
const fail = (status, error) => new Response(JSON.stringify({ v: V, error: error }), { status: status, headers: Object.assign({}, HEAD, { "cache-control": "no-store" }) });

// Resumen de un grupo de lanzamientos: cuántos, cuántos tienen ya el resultado de 24 h y cuántos murieron
const SUM = "COUNT(*) AS n, SUM(dead24 IS NOT NULL) AS resolved, SUM(dead24 = 1) AS dead24";
const tally = (r) => ({ n: r.n || 0, resolved: r.resolved || 0, dead24: r.dead24 || 0 });
const launch = (r) => {
  const o = { m: r.m, t: r.t, plat: r.plat, dex: r.dex, lvl: r.lvl, tr: r.tr || undefined, dead24: r.dead24 == null ? null : !!r.dead24, mc24: r.mc24 };
  Object.keys(o).forEach((k) => { if (o[k] == null && k !== "dead24") delete o[k]; });
  return o;
};

async function all(db, sql, args) { return (await db.prepare(sql).bind(...args).all()).results || []; }

export async function wallet(db, a) {
  const roles = {};
  const counts = await all(db, ROLES.map(([k, c]) => "SELECT '" + k + "' AS role, " + SUM + " FROM lanz WHERE " + c + " = ?1").join(" UNION ALL "), [a]);
  counts.forEach((r) => { roles[r.role] = tally(r); });
  const rows = await all(db, "SELECT * FROM lanz WHERE py = ?1 OR cr = ?1 OR fu = ?1 ORDER BY t DESC LIMIT " + LIST, [a]);
  const launches = rows.map((r) => Object.assign(launch(r), { roles: ROLES.filter(([, c]) => r[c] === a).map(([k]) => k) }));
  const bsum = (await all(db, "SELECT COUNT(*) AS n, SUM(l.dead24 IS NOT NULL) AS resolved, SUM(l.dead24 = 1) AS dead24 FROM compras c LEFT JOIN lanz l ON l.m = c.m WHERE c.w = ?1", [a]))[0] || {};
  const brows = await all(db, "SELECT c.m, c.d, l.t, l.plat, l.dex, l.lvl, l.tr, l.dead24, l.mc24 FROM compras c LEFT JOIN lanz l ON l.m = c.m WHERE c.w = ?1 ORDER BY l.t DESC LIMIT " + LIST, [a]);
  const buys = Object.assign(tally(bsum), { list: brows.map((r) => Object.assign(launch(r), { blocks: r.d })) });
  const known = Object.values(roles).some((r) => r.n) || buys.n > 0;
  return { v: V, wallet: a, known: known, roles: roles, launches: launches, firstBuys: buys };
}

// Historial de una wallet ANTES de este lanzamiento (3/12): como creador o pagador juntos (la misma persona paga y crea),
// del registro con motor (lanz) y del registro ligero de todas las creaciones (lanzl, si ya existe). Como financiador,
// solo ese papel (un financiador da fondos a muchos). vivos = siguió vivo a las 24 h; mejor = mayor capitalización a las
// 24 h (sin las cifras basura de más de 10.000 M$).
export const MC_BASURA = 1e10;
async function historial(db, w, t, financiador) {
  const donde = financiador ? "fu = ?1 AND t < ?2" : "(py = ?1 OR cr = ?1) AND t < ?2";
  const resumen = (de) => "SELECT COUNT(*) AS n, SUM(d IS NOT NULL) AS resolved, SUM(d = 1) AS dead24, SUM(d = 0) AS vivos, MAX(CASE WHEN mc < " + MC_BASURA +
    " THEN mc END) AS mejor FROM (SELECT m, MAX(dead24) AS d, MAX(mc24) AS mc FROM (" + de + ") GROUP BY m)";
  const lanz = "SELECT m, dead24, mc24 FROM lanz WHERE " + donde;
  let r;
  if (financiador) r = (await all(db, resumen(lanz), [w, t]))[0];
  else {
    try { r = (await all(db, resumen(lanz + " UNION ALL SELECT m, dead24, mc24 FROM lanzl WHERE " + donde), [w, t]))[0]; }
    catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; r = (await all(db, resumen(lanz), [w, t]))[0]; }
  }
  r = r || {};
  return Object.assign(tally(r), { vivos: r.vivos || 0, mejor: r.mejor == null ? null : Math.round(r.mejor) });
}

export async function token(db, m) {
  const r = (await all(db, "SELECT * FROM lanz WHERE m = ?1", [m]))[0];
  if (!r) return null;
  const behind = {};
  for (const [k, c] of ROLES) {
    if (!r[c]) continue;
    behind[k] = Object.assign({ wallet: r[c] }, await historial(db, r[c], r.t, c === "fu"));
  }
  const buyers = (await all(db, "SELECT w, d FROM compras WHERE m = ?1 ORDER BY d, w", [m])).map((b) => ({ wallet: b.w, blocks: b.d }));
  return { v: V, token: launch(r), cara: r.cara || undefined, behind: behind, firstBuyers: buyers };
}

// Portada: las últimas 24 h. Devuelve TOP de cada lista (la web quita después los exchanges conocidos).
// spark: lanzamientos (o compras) en 8 tramos de 3 h, del más antiguo al más reciente
// Lanzaderas (21/11): del registro, cuántos tokens vimos nacer en cada plataforma y cuántos estaban muertos a las 24 h.
// Lo usa Ecosistema › Meme. «con» = los que ya tienen resultado a 24 h (los de hoy aún no).
export async function lanzaderas(db) {
  const rows = await all(db, "SELECT plat, COUNT(*) AS n, SUM(dead24 IS NOT NULL) AS con, SUM(dead24 = 1) AS muertos, MIN(t) AS desde FROM lanz GROUP BY plat", []);
  const plats = {}; let n = 0, con = 0, muertos = 0, desde = Infinity;
  rows.forEach((r) => { const k = r.plat || "unknown"; const p = plats[k] || (plats[k] = { n: 0, con: 0, muertos: 0 });
    p.n += r.n || 0; p.con += r.con || 0; p.muertos += r.muertos || 0; n += r.n || 0; con += r.con || 0; muertos += r.muertos || 0; if (r.desde && r.desde < desde) desde = r.desde; });
  // 5/12: las cifras de «todo lo que nace» salen del registro ligero (D1 lanzl: TODAS las creaciones de Pump.fun y DBC),
  // no de lo que analiza caras (que desde el 5/12 elige a propósito los que siguen vivos). Registrados = lo de caras de
  // antes del registro ligero + todas sus creaciones; muertos y vivos a las 24 h, solo del registro ligero, en cuanto
  // tenga TODO_MIN resultados. Hasta entonces, las cifras de siempre.
  let total = { n, con, muertos }, todo = false;
  try {
    const L = (await all(db, "SELECT COUNT(*) AS n, SUM(dead24 IS NOT NULL) AS con, SUM(dead24 = 1) AS muertos, MIN(t) AS desde FROM lanzl", []))[0] || {};
    if ((L.con || 0) >= TODO_MIN) {
      const antes = ((await all(db, "SELECT COUNT(*) AS n FROM lanz WHERE t < ?1", [L.desde]))[0] || {}).n || 0;
      total = { n: antes + L.n, con: L.con, muertos: L.muertos || 0 }; todo = true;
    }
  } catch (e) { /* sin registro ligero: las cifras de siempre */ }
  return { v: 1, desde: isFinite(desde) ? desde : null, total, todo, plats };
}
export const TODO_MIN = 5000;
export const TOP = 12, DAY = 86400000, SLOT = 10800000;
// financiadores: más candidatos, porque la web quita los de ritmo de exchange (24/11 las 12 primeras lo eran todas
// y la tarjeta «Financia creadores» desapareció)
export const TOP_FU = 50;
export async function portada(db, now) {
  // ph(n, k): marcadores ?k … ?(k+n-1) para un IN
  const since = now - DAY, ph = (n, k) => Array.from({ length: n }, (_, i) => "?" + (i + k)).join(",");
  const spark = (rows, list) => { const by = {}; list.forEach((x) => { x.spark = by[x.w] = [0, 0, 0, 0, 0, 0, 0, 0]; });
    rows.forEach((r) => { const b = Math.max(0, Math.min(7, r.b)); if (by[r.w]) by[r.w][b] += r.n; }); };
  const tot = (await all(db, "SELECT COUNT(*) AS n, SUM(lvl = 'HIGH') AS hi, SUM(lvl IS NOT NULL) AS lv FROM lanz WHERE t > ?1", [since]))[0] || {};
  const dex = (await all(db, "SELECT dex, COUNT(*) AS n, SUM(lvl = 'HIGH') AS hi, SUM(lvl = 'MEDIUM') AS me, SUM(lvl = 'LOW') AS lo FROM lanz WHERE t > ?1 AND dex IS NOT NULL GROUP BY dex ORDER BY n DESC LIMIT 8", [since]))
    .map((r) => ({ dex: r.dex, n: r.n, hi: r.hi || 0, me: r.me || 0, lo: r.lo || 0 }));

  const creators = (await all(db, "SELECT cr AS w, COUNT(*) AS n, SUM(lvl = 'HIGH') AS hi, MAX(t) AS last FROM lanz WHERE t > ?1 AND cr IS NOT NULL GROUP BY cr HAVING n > 1 ORDER BY n DESC LIMIT " + TOP, [since]))
    .map((r) => ({ w: r.w, n: r.n, hi: r.hi || 0, last: r.last }));
  if (creators.length) {
    const ws = creators.map((c) => c.w), byW = {};
    creators.forEach((c) => { byW[c.w] = c; });
    (await all(db, "SELECT cr AS w, " + SUM + " FROM lanz WHERE cr IN (" + ph(ws.length, 1) + ") GROUP BY cr", ws))
      .forEach((r) => { Object.assign(byW[r.w], { all: tally(r) }); });
    spark(await all(db, "SELECT cr AS w, CAST((t - ?1) / " + SLOT + " AS INTEGER) AS b, COUNT(*) AS n FROM lanz WHERE t > ?1 AND cr IN (" + ph(ws.length, 2) + ") GROUP BY cr, b", [since].concat(ws)), creators);
  }

  const funders = (await all(db, "SELECT fu AS w, COUNT(DISTINCT cr) AS c, COUNT(*) AS n, MIN(t) AS first FROM lanz WHERE t > ?1 AND fu IS NOT NULL GROUP BY fu HAVING c > 1 ORDER BY c DESC, n DESC LIMIT " + TOP_FU, [since]))
    .map((r) => ({ w: r.w, creators: r.c, n: r.n }));
  if (funders.length) {
    const ws = funders.map((f) => f.w);
    spark(await all(db, "SELECT fu AS w, CAST((t - ?1) / " + SLOT + " AS INTEGER) AS b, COUNT(*) AS n FROM lanz WHERE t > ?1 AND fu IN (" + ph(ws.length, 2) + ") GROUP BY fu, b", [since].concat(ws)), funders);
  }

  const buyers = (await all(db, "SELECT c.w AS w, COUNT(*) AS n, SUM(c.d = 0) AS d0 FROM compras c JOIN lanz l ON l.m = c.m WHERE l.t > ?1 GROUP BY c.w HAVING n > 1 ORDER BY n DESC LIMIT " + TOP, [since]))
    .map((r) => ({ w: r.w, n: r.n, d0: r.d0 || 0 }));
  if (buyers.length) {
    const ws = buyers.map((b) => b.w), byW = {};
    buyers.forEach((b) => { byW[b.w] = b; });
    (await all(db, "SELECT w, COUNT(*) AS n FROM compras WHERE w IN (" + ph(ws.length, 1) + ") GROUP BY w", ws))
      .forEach((r) => { byW[r.w].all = r.n; });
    spark(await all(db, "SELECT c.w AS w, CAST((l.t - ?1) / " + SLOT + " AS INTEGER) AS b, COUNT(*) AS n FROM compras c JOIN lanz l ON l.m = c.m WHERE l.t > ?1 AND c.w IN (" + ph(ws.length, 2) + ") GROUP BY c.w, b", [since].concat(ws)), buyers);
  }
  return { v: V, since: since, until: now, launches: { n: tot.n || 0, analyzed: tot.lv || 0, high: tot.hi || 0 }, dex: dex, creators: creators, funders: funders, buyers: buyers };
}

const PEDIDOS = "CREATE TABLE IF NOT EXISTS pedidos (m TEXT PRIMARY KEY, n INTEGER, t0 INTEGER, t1 INTEGER, hecho INTEGER)";
// un token ya procesado que no llegó a la base (o se quitó, como los viejos que estrenaban pool) vuelve a la cola si
// alguien lo escanea otra vez: así la ficha puede decir «escanéalo y lo analizaremos» sin mentir
const SEEN = "INSERT INTO pedidos (m, n, t0, t1) VALUES (?1, 1, ?2, ?2) ON CONFLICT(m) DO UPDATE SET n = n + 1, t1 = ?2";
const AGAIN = "UPDATE pedidos SET hecho = NULL WHERE m = ?1 AND hecho IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lanz WHERE lanz.m = ?1)";

// Apunta un token escaneado. Si la tabla aún no existe (antes de la primera ejecución del recolector), la crea
export async function seen(db, m, now) {
  try { await db.prepare(SEEN).bind(m, now).run(); }
  catch (e) { await db.prepare(PEDIDOS).bind().run(); await db.prepare(SEEN).bind(m, now).run(); }
  try { await db.prepare(AGAIN).bind(m).run(); } catch (e) { /* sin tabla lanz todavía: no hay nada que repetir */ }
}

async function visto(req, env, m) {
  const empty = (status) => new Response(null, { status: status, headers: { "access-control-allow-origin": "*", "cache-control": "no-store" } });
  if (!ADDR.test(m)) return empty(400);
  // límite por conexión con el limitador de Cloudflare (lo guarda él, de paso y en memoria; aquí no se apunta la IP)
  if (env.VISTO_LIMIT) {
    const { success } = await env.VISTO_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "?" });
    if (!success) return empty(429);
  }
  try { await seen(env.DB, m, Date.now()); return empty(204); }
  catch (e) { return empty(503); }
}

// Logo de un token con getAsset de Helius (secreto SOLANA_RPC), para que la web no gaste GeckoTerminal en eso
// (15/11). null = no tiene logo; undefined = el RPC no contestó (no se guarda en la caché)
export async function logo(env, m, fetchFn) {
  if (!env.SOLANA_RPC) return undefined;
  const j = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAsset", params: { id: m } }) })
    .then((r) => r.json()).catch(() => null);
  if (!j) return undefined;
  const c = j.result && j.result.content;
  if (!c) return j.error ? null : undefined;
  const f = (c.files || []).find((x) => x && x.uri && /^image\//.test(x.mime || "image/"));
  return logoUrl((c.links && c.links.image) || (f && f.uri) || null);
}
// Mayores cuentas de un token (getTokenLargestAccounts) con Helius, para el análisis de la web (15/11): el RPC público
// que las da (Solana Vibe Station) va en cola a 1 por segundo y era el paso más lento del veredicto (~1,6 s en móvil).
// Devuelve el «result» de la llamada tal cual, o undefined si Helius no contestó (la web vuelve entonces al público)
export async function top(env, m, fetchFn) {
  if (!env.SOLANA_RPC) return undefined;
  // 28/11: con tokens enormes (JUP, BONK) Helius falla a veces a la primera y contesta a la segunda: un reintento
  for (let i = 0; i < 2; i++) {
    const j = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenLargestAccounts", params: [m] }) })
      .then((r) => r.ok ? r.json() : null).catch(() => null);
    if (j && j.result && Array.isArray(j.result.value)) return j.result;
  }
  return undefined;
}
// ipfs.io y dweb.link contestan 429 a menudo: lo de IPFS va por la pasarela de Pump.fun. Todo pasa por el CDN de
// Helius a 192 px (un logo de 320 KB queda en ~13 KB y en su caché)
export const LOGO_CDN = "https://cdn.helius-rpc.com/cdn-cgi/image/width=192/";
export function logoUrl(u) {
  if (!u || typeof u !== "string") return null;
  const cid = u.match(/^ipfs:\/\/(?:ipfs\/)?([A-Za-z0-9]+)(\/[^?#]*)?/) || u.match(/^https:\/\/[^/]+\/ipfs\/([A-Za-z0-9]+)(\/[^?#]*)?/);
  if (cid) u = "https://pump.mypinata.cloud/ipfs/" + cid[1] + (cid[2] || "");
  return /^https:\/\//.test(u) ? LOGO_CDN + u : null;
}

// Marcas de la gráfica (15/11): lo que compraron y vendieron de este token el creador y los compradores del lanzamiento,
// desde que nació, con getTransactionsForAddress de Helius (100 transacciones por wallet, ~10 créditos). La web la
// pide solo cuando las últimas 300 operaciones de GeckoTerminal no llegan al nacimiento del token
export const VENTAS_MAX = 5;
export function cambio(t, m, w) {
  if (!t || !t.meta || t.meta.err || !t.transaction) return null;
  let d = 0, pre = 0;
  const add = (b, sg) => { if (b && b.mint === m && b.owner === w) { const n = Number(b.uiTokenAmount && b.uiTokenAmount.uiAmount) || 0; d += sg * n; if (sg < 0) pre += n; } };
  (t.meta.preTokenBalances || []).forEach((b) => add(b, -1));
  (t.meta.postTokenBalances || []).forEach((b) => add(b, 1));
  if (Math.abs(d) < 1e-9) return null;
  const keys = (t.transaction.message && t.transaction.message.accountKeys || []).map((k) => k.pubkey || k);
  const i = keys.indexOf(w), sol = i >= 0 ? ((t.meta.postBalances[i] || 0) - (t.meta.preBalances[i] || 0)) / 1e9 : 0;
  return { t: t.blockTime, d: d, pre: pre, sol: Math.round(sol * 1e6) / 1e6, sig: t.transaction.signatures && t.transaction.signatures[0] };
}
// rec = true («Venden ahora», 28/11): solo desde «desde» hasta ahora, lo más nuevo primero (hasta 50 por wallet), sin
// buscar el nacimiento: para saber si el creador o los del lanzamiento están vendiendo en la última hora
export async function ventas(env, m, ws, desde, fetchFn, rec) {
  const out = {};
  if (rec) {
    for (const w of ws) {
      const j = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress", params: [w, { transactionDetails: "full", sortOrder: "desc", limit: 50,
          encoding: "jsonParsed", maxSupportedTransactionVersion: 0, filters: { blockTime: { gte: desde }, status: "succeeded" } }] }) })
        .then((r) => r.json()).catch(() => null);
      const data = j && j.result && j.result.data;
      out[w] = Array.isArray(data) ? { ev: data.map((t) => cambio(t, m, w)).filter(Boolean).reverse(), full: data.length < 50 } : null;
    }
    return { v: V, mint: m, desde: desde, rec: 1, wallets: out };
  }
  // cuándo nació el token: su transacción más antigua (la web solo sabe la fecha del pool, que en un graduado es posterior)
  const f = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress", params: [m, { transactionDetails: "signatures", sortOrder: "asc", limit: 1 }] }) })
    .then((r) => r.json()).catch(() => null);
  const born = f && f.result && f.result.data && f.result.data[0] && f.result.data[0].blockTime;
  if (born && born < desde) desde = born;
  for (const w of ws) {
    const j = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress", params: [w, { transactionDetails: "full", sortOrder: "asc", limit: 100,
        encoding: "jsonParsed", maxSupportedTransactionVersion: 0, filters: { blockTime: { gte: desde } } }] }) })
      .then((r) => r.json()).catch(() => null);
    const data = j && j.result && j.result.data;
    // full: si son menos de 100, está toda su historia desde que nació el token
    out[w] = Array.isArray(data) ? { ev: data.map((t) => cambio(t, m, w)).filter(Boolean), full: data.length < 100 } : null;
  }
  return { v: V, mint: m, desde: desde, wallets: out };
}

// Caída brusca (25/11): en una ventana corta del pool, qué wallets se deshicieron de más tokens. Helius
// getTransactionsForAddress con filtro de hora, hasta CAIDA_PAG páginas de 100. Son hechos de la cadena: la wallet que
// manda tokens al pool (o a un enrutador) en esa ventana.
export const CAIDA_PAG = 3, CAIDA_TOP = 5;
export function salidas(t, m) {
  if (!t || !t.meta) return {};
  const d = {};
  const add = (b, sg) => { if (b && b.mint === m && b.owner) d[b.owner] = (d[b.owner] || 0) + sg * (Number(b.uiTokenAmount && b.uiTokenAmount.uiAmount) || 0); };
  (t.meta.preTokenBalances || []).forEach((b) => add(b, -1));
  (t.meta.postTokenBalances || []).forEach((b) => add(b, 1));
  return d;
}
export async function caida(env, pool, m, desde, hasta, fetchFn) {
  const por = {}; let tok, n = 0, completo = false;
  for (let pg = 0; pg < CAIDA_PAG; pg++) {
    const j = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransactionsForAddress", params: [pool, { transactionDetails: "full", sortOrder: "asc", limit: 100,
        encoding: "jsonParsed", maxSupportedTransactionVersion: 1, paginationToken: tok, filters: { blockTime: { gte: desde, lt: hasta }, status: "succeeded" } }] }) })
      .then((r) => r.json()).catch(() => null);
    const r = j && j.result; if (!r || !Array.isArray(r.data)) return null;
    for (const t of r.data) { n++;
      for (const [w, v] of Object.entries(salidas(t, m))) if (v < 0 && w !== pool) {
        const x = por[w] || (por[w] = { w: w, tok: 0, n: 0, t: t.blockTime, sig: t.transaction && t.transaction.signatures && t.transaction.signatures[0] });
        x.tok += -v; x.n++; } }
    tok = r.paginationToken; if (!tok) { completo = true; break; }
  }
  const top = Object.values(por).sort((a, b) => b.tok - a.tok).slice(0, CAIDA_TOP).map((x) => Object.assign(x, { tok: Math.round(x.tok) }));
  return { v: V, pool: pool, mint: m, desde: desde, hasta: hasta, ops: n, completo: completo, vendedores: top };
}

// {mint: {t, mayor, top10w, exch, pools, compra, vende, n}}: la última foto de «quién la tiene» (tabla quien) y las
// compras y ventas de más de 1.000 $ de las últimas 24 h (tabla ops). Sin tablas todavía: vacío
export async function quienTodos(db, ahora) {
  const out = {}, no = (e) => /no such table/i.test(String(e && e.message));
  // mn (26/11): «nombre|función» si la mayor wallet es del propio proyecto (tesorería, emisor, creador); sin la columna aún, sin él
  const fila = (r) => Object.assign({ t: r.t, mayor: r.mayor, top10w: r.top10w, exch: r.exch, pools: r.pools }, r.mn ? { mn: r.mn } : {}, r.proy ? { proy: r.proy } : {});
  try { for (const r of (await db.prepare("SELECT m, t, mayor, top10w, exch, pools, mn, proy FROM quien").bind().all()).results || []) out[r.m] = fila(r); }
  catch (e) {
    if (no(e)) { /* sin tabla todavía */ }
    else if (/no such column/i.test(String(e && e.message))) { for (const r of (await db.prepare("SELECT m, t, mayor, top10w, exch, pools FROM quien").bind().all()).results || []) out[r.m] = fila(r); }
    else throw e;
  }
  // av (26/11): el último aviso de las 20 mayores cuentas de las últimas 24 h (sin el de exchanges): [t, k, de, a, nombre del exchange]
  try {
    for (const r of (await db.prepare("SELECT m, t, k, de, a, dn FROM avisos WHERE t > ? AND k <> 'exch' ORDER BY t DESC").bind(ahora - 864e5).all()).results || [])
      if (out[r.m] && !out[r.m].av) out[r.m].av = [r.t, r.k, r.de, r.a, r.dn || null];
  } catch (e) { if (!no(e)) throw e; }
  try {
    const q = "SELECT m, SUM(CASE WHEN sell = 0 THEN usd ELSE 0 END) AS compra, SUM(CASE WHEN sell = 1 THEN usd ELSE 0 END) AS vende, COUNT(*) AS n FROM ops WHERE t > ? GROUP BY m";
    for (const r of (await db.prepare(q).bind(ahora - 864e5).all()).results || []) if (out[r.m]) Object.assign(out[r.m], { compra: r.compra, vende: r.vende, n: r.n });
  } catch (e) { if (!no(e)) throw e; }
  return { v: V, quien: out };
}

// Ballenas de un token que sigue la recogida (26/11): historial de «quién la tiene» desde que lo seguimos (tabla quienh:
// [t, mayor, top10w, exch, pools, precio]; los últimos 30 días todas las fotos y, antes, la última de cada día), los 10 avisos más nuevos (tabla avisos: [t, k, w, de, a,
// dest, nombre del exchange, tokens, precio]) y las operaciones de más de 1.000 $ de 24 h ([t, vende 1/0, usd, w, tx],
// hasta 40, la más nueva primero). seguido = false si la recogida aún no tiene fotos de ese token.
// movs (5/12): movimientos de las wallets vigiladas de 25.000 $ o más de 7 días, con 15 min de retraso (ver movs.js).
export async function ballenas(db, m, ahora) {
  const no = (e) => /no such table/i.test(String(e && e.message)), out = { v: V, mint: m, seguido: false, desde: null, hist: [], avisos: [], ops: [] };
  try {
    const corte = ahora - 30 * 864e5;
    const viejo = (await db.prepare("SELECT t, mayor, top10w, exch, pools, precio, proy FROM quienh WHERE m = ? AND t IN (SELECT MAX(t) FROM quienh WHERE m = ? AND t <= ? GROUP BY t / 86400000) ORDER BY t").bind(m, m, corte).all()).results || [];
    const nuevo = (await db.prepare("SELECT t, mayor, top10w, exch, pools, precio, proy FROM quienh WHERE m = ? AND t > ? ORDER BY t").bind(m, corte).all()).results || [];
    out.hist = viejo.concat(nuevo).map((x) => [x.t, x.mayor, x.top10w, x.exch, x.pools, x.precio, x.proy || 0]);
    out.seguido = out.hist.length > 0; out.desde = out.seguido ? out.hist[0][0] : null;
    const a = (await db.prepare("SELECT t, k, w, de, a, dest, dn, tok, precio FROM avisos WHERE m = ? ORDER BY t DESC, tok DESC LIMIT 10").bind(m).all()).results || [];
    out.avisos = a.map((x) => [x.t, x.k, x.w, x.de, x.a, x.dest, x.dn, x.tok, x.precio]);
  } catch (e) { if (!no(e)) throw e; }
  try {
    const o = (await db.prepare("SELECT t, sell, usd, w, tx FROM ops WHERE m = ? AND t > ? ORDER BY t DESC LIMIT 40").bind(m, ahora - 864e5).all()).results || [];
    out.ops = o.map((x) => [x.t, x.sell, x.usd, x.w, x.tx]);
  } catch (e) { if (!no(e)) throw e; }
  // 5/12: movimientos al momento de las wallets vigiladas (webhooks de Helius), con 15 min de retraso: movs.js
  out.movs = await movimientos(db, m, ahora, esExch);
  return out;
}

// Operaciones guardadas de un token: [t ms, vende 1/0, usd, wallet, tx, cantidad], de la más antigua a la más nueva (las
// 3.000 últimas). «desde» = la primera que tenemos de ese token. Sin tabla todavía: lista vacía
// Total de tokens guardado cada día (tabla emision, desde el 29/11/2026; lo escribe tools/notas): para ver cuánto se
// ha quemado. Solo D1, sin Helius. [[dia, supply en unidades mínimas (texto), decimales], …] de lo más viejo a lo más nuevo
export async function emision(db, m) {
  const rows = (await db.prepare("SELECT dia, supply, dec FROM emision WHERE m = ?1 ORDER BY dia LIMIT 400").bind(m).all()).results || [];
  return { v: V, mint: m, dias: rows.map((r) => [r.dia, r.supply, r.dec]) };
}

export async function marcas(db, m, desde) {
  try {
    const r = await db.prepare("SELECT t, sell, usd, w, tx, amt FROM ops WHERE m = ? AND t >= ? ORDER BY t DESC LIMIT 3000").bind(m, desde).all();
    const p = await db.prepare("SELECT MIN(t) AS d FROM ops WHERE m = ?").bind(m).first();
    return { v: V, mint: m, desde: (p && p.d) || null, ops: (r.results || []).reverse().map((x) => [x.t, x.sell, x.usd, x.w, x.tx, x.amt]) };
  } catch (e) {
    if (/no such table/i.test(String(e && e.message))) return { v: V, mint: m, desde: null, ops: [] };
    throw e;
  }
}

// Plan B de RPC para la web (25/11): si los RPC públicos fallan (el 24/11 Vibe Station rechazaba y PublicNode daba
// error de CORS, y el análisis se quedaba sin concentración), la web repite la petición aquí y va a Helius.
// Solo métodos de lectura que usa el análisis, de uno en uno (sin lotes) y con tope de cuentas.
const RPC_OK = new Set(["getAccountInfo", "getBalance", "getMultipleAccounts", "getSignaturesForAddress", "getTransaction",
  "getTokenAccountsByOwner", "getTokenLargestAccounts", "getTokenSupply"]);
export function rpcValido(q) {
  if (!q || typeof q !== "object" || Array.isArray(q) || !RPC_OK.has(q.method) || !Array.isArray(q.params)) return false;
  if (q.method === "getMultipleAccounts") return Array.isArray(q.params[0]) && q.params[0].length <= 100 && q.params[0].every((a) => ADDR.test(a));
  return typeof q.params[0] === "string" && q.params[0].length <= 100;
}
// Tope diario de créditos de Helius que se pueden gastar a través de la API (28/11): los límites por conexión se
// esquivan cambiando de IP; este cuenta el total del día en D1 (tabla gasto) y al pasarlo esas rutas dan 429 hasta
// el día siguiente (UTC). COSTE = créditos aproximados por petición. Si D1 falla, no se corta nada.
export const TOPE_DIA = 10000;
export const COSTE = { rpc: 1, top: 1, logo: 10, apoya: 12, ventas: 10, caida: 10, sello: 5, origen: 5, origenTop: 100 };
export async function presupuesto(db, coste, ahora) {
  if (!db) return true;
  try {
    const r = await db.prepare("INSERT INTO gasto (d, n) VALUES (?, ?) ON CONFLICT(d) DO UPDATE SET n = n + excluded.n RETURNING n")
      .bind(new Date(ahora).toISOString().slice(0, 10), coste).first();
    return !r || r.n <= TOPE_DIA;
  } catch (e) { return true; }
}
const sinPresupuesto = () => fail(429, "daily budget reached, try again tomorrow");
// Rutas que gastan créditos de fuera (Helius, CoinGecko) sin límite propio: el de /api/top, 30 por minuto por conexión (28/11)
async function limiteCaro(req, env) {
  if (!env.TOP_LIMIT) return true;
  const { success } = await env.TOP_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "?" });
  return success;
}
async function rpcPlanB(req, env) {
  if (!env.SOLANA_RPC) return fail(503, "rpc unavailable");
  if (env.RPC_LIMIT) {
    const { success } = await env.RPC_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "?" });
    if (!success) return fail(429, "too many requests");
  }
  const txt = await req.text();
  if (txt.length > 20000) return fail(413, "too large");
  let q; try { q = JSON.parse(txt); } catch (e) { return fail(400, "not JSON"); }
  if (!rpcValido(q)) return fail(400, "method not allowed");
  if (!(await presupuesto(env.DB, COSTE.rpc, Date.now()))) return sinPresupuesto();
  const r = await fetch(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: q.id ?? 1, method: q.method, params: q.params }) }).catch(() => null);
  if (!r) return fail(503, "rpc unavailable");
  return new Response(await r.text(), { status: r.status, headers: Object.assign({}, HEAD, { "content-type": "application/json", "cache-control": "no-store" }) });
}

// La caché guarda por URL: con «?x=1», «?x=2»… cada petición se saltaba la caché y gastaba créditos (28/11).
// Solo ventas, caída y marcas leen parámetros; en el resto se quitan para la clave de la caché.
const GT_LISTAS = ["nuevos", "t5m", "t1h", "t6h", "t24h", "vol"];
const CON_PARAMS = /^\/api\/(ventas|caida|marcas)\//;
export function claveCache(req) {
  const u = new URL(req.url);
  // el sello: solo cuentan tema y lang (con otros parámetros se saltaría la caché)
  if (/^\/(api\/)?sello\//.test(u.pathname)) {
    const q = new URLSearchParams();
    if (u.searchParams.get("tema") === "claro") q.set("tema", "claro");
    if (u.searchParams.get("lang") === "en") q.set("lang", "en");
    u.search = q.toString();
    return new Request(u.toString(), { method: "GET" });
  }
  if (!u.search || CON_PARAMS.test(u.pathname)) return req;
  u.search = "";
  return new Request(u.toString(), { method: "GET" });
}
export async function handle(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: Object.assign({}, HEAD, { "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" }) });
  const p = new URL(req.url).pathname.replace(/\/+$/, "").split("/");
  if (req.method === "POST" && p.length === 4 && p[1] === "api" && p[2] === "visto") return visto(req, env, p[3]);
  if (req.method === "POST" && p.length === 3 && p[1] === "api" && p[2] === "rpc") return rpcPlanB(req, env);
  // 5/12: Helius avisa aquí de cada movimiento de las wallets vigiladas (movs.js; con cabecera secreta)
  if (req.method === "POST" && p.length === 4 && p[1] === "api" && p[2] === "hook" && p[3] === "helius") return hookRecibir(req, env);
  // 5/12: el bot Pro (con su clave): avisos al momento y sus tokens vigilados
  if (req.method === "POST" && p.length === 4 && p[1] === "api" && p[2] === "hook" && p[3] === "pro") return hookPro(req, env);
  if (req.method === "GET" && p.length === 4 && p[1] === "api" && p[2] === "hook" && p[3] === "recientes") return hookRecientes(req, env);
  if (req.method === "GET" && p.length === 4 && p[1] === "api" && p[2] === "hook" && p[3] === "radar") return hookRadar(req, env);
  if (req.method !== "GET") return fail(405, "only GET");
  if (p.length === 4 && p[1] === "api" && p[2] === "sello") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    if (!(await limiteCaro(req, env))) return fail(429, "too many requests");
    try {
      const st = await selloObtener(env, p[3], Date.now(), { gasto: () => presupuesto(env.DB, COSTE.sello, Date.now()) });
      return json(Object.assign({ v: V }, selloInfo(st, new URL(req.url).searchParams.get("lang"))));
    } catch (e) { return fail(e && e.message === "presupuesto" ? 429 : 503, "badge unavailable"); }
  }
  if (p.length === 3 && p[1] === "api" && p[2] === "lanzaderas") {
    try { const res = json(await lanzaderas(env.DB)); res.headers.set("cache-control", "public, max-age=21600"); return res; } catch (e) { return fail(503, "database unavailable"); }
  }
  // 6/12: listas de GeckoTerminal que pide el recolector de Bot-Hosting (tools/servidor/listas.mjs), tal cual vienen.
  // Si son viejas (el recolector se paró), 503: la web vuelve a pedirlas ella a GeckoTerminal
  if (p.length === 4 && p[1] === "api" && p[2] === "gt") {
    const k = p[3], viejo = k === "nuevos" ? 5 * 60000 : 15 * 60000;
    if (!GT_LISTAS.includes(k)) return fail(404, "unknown list");
    try {
      const row = await env.DB.prepare("SELECT at, j FROM gtl WHERE k = ?").bind(k).first();
      if (!row || Date.now() - row.at > viejo) return fail(503, "list not fresh");
      return new Response(row.j, { headers: Object.assign({}, HEAD, { "cache-control": "public, max-age=" + (k === "nuevos" ? 30 : 120) }) });
    } catch (e) { return fail(503, "database unavailable"); }
  }
  // 5/12: el Escáner como panel (panel.js); 10 min en caché porque mira DexScreener para el «Top 3 de menos de 100 k$»
  if (p.length === 3 && p[1] === "api" && p[2] === "panel") {
    try { const d = await panelData(env.DB, (u, o) => fetch(u, o)); const res = json(d); res.headers.set("cache-control", "public, max-age=" + (d.peq.length ? 600 : 60)); return res; } catch (e) { return fail(503, "database unavailable"); }
  }
  if (p.length === 3 && p[1] === "api" && p[2] === "portada") {
    try { return json(await portada(env.DB, Date.now())); } catch (e) { return fail(503, "database unavailable"); }
  }
  if (p.length === 4 && p[1] === "api" && p[2] === "ventas") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    const q = new URL(req.url).searchParams, ws = String(q.get("w") || "").split(",").filter((w) => ADDR.test(w)).slice(0, VENTAS_MAX);
    const desde = Math.floor(Number(q.get("desde")));
    if (!ws.length || !(desde > 1.6e9) || desde > Date.now() / 1000) return fail(400, "use ?w=<wallets>&desde=<unix seconds>");
    if (!env.SOLANA_RPC) return fail(503, "rpc unavailable");
    if (env.VENTAS_LIMIT) {
      const { success } = await env.VENTAS_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "?" });
      if (!success) return fail(429, "too many requests");
    }
    if (!(await presupuesto(env.DB, COSTE.ventas * ws.length, Date.now()))) return sinPresupuesto();
    const rec = q.get("rec") === "1";
    const v = await ventas(env, p[3], ws, desde, fetch, rec);
    const res = json(v);
    // si alguna wallet no contestó, que no se quede media hora en la caché; lo reciente, 2 min
    res.headers.set("cache-control", "public, max-age=" + (rec ? 120 : Object.values(v.wallets).some((x) => !x) ? 60 : 1800));
    return res;
  }
  if (p.length === 4 && p[1] === "api" && p[2] === "caida") {
    const q = new URL(req.url).searchParams, m = String(q.get("m") || ""), desde = Math.floor(Number(q.get("desde"))), hasta = Math.floor(Number(q.get("hasta")));
    if (!ADDR.test(p[3]) || !ADDR.test(m)) return fail(400, "use /api/caida/<pool>?m=<mint>&desde=&hasta=");
    if (!(desde > 1.6e9) || !(hasta > desde) || hasta - desde > 1800) return fail(400, "desde/hasta: unix seconds, 30 min at most");
    if (!env.SOLANA_RPC) return fail(503, "rpc unavailable");
    if (env.VENTAS_LIMIT) {
      const { success } = await env.VENTAS_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "?" });
      if (!success) return fail(429, "too many requests");
    }
    if (!(await presupuesto(env.DB, COSTE.caida, Date.now()))) return sinPresupuesto();
    const c = await caida(env, p[3], m, desde, hasta, fetch);
    if (!c) return fail(503, "rpc unavailable");
    const res = json(c);
    // el pasado no cambia: una semana en la caché si la ventana ya acabó hace más de 10 min
    res.headers.set("cache-control", "public, max-age=" + (hasta < Date.now() / 1000 - 600 ? 604800 : 120));
    return res;
  }
  // «Quién la tiene» y ballenas de 24 h de lo que sigue la recogida (25/11, vista de Meme del Ecosistema)
  if (p.length === 3 && p[1] === "api" && p[2] === "quien") {
    try { const res = json(await quienTodos(env.DB, Date.now())); res.headers.set("cache-control", "public, max-age=300"); return res; }
    catch (e) { return fail(503, "database unavailable"); }
  }
  // Escáner › Ballenas (26/11): historial, avisos y operaciones grandes de un token que sigue la recogida
  if (p.length === 4 && p[1] === "api" && p[2] === "ballenas") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    try { const res = json(await ballenas(env.DB, p[3], Date.now())); res.headers.set("cache-control", "public, max-age=300"); return res; }
    catch (e) { return fail(503, "database unavailable"); }
  }
  // Origen de las wallets (6/12, origen.js): quién le dio los fondos a una wallet (se calcula una vez y se guarda)
  if (p.length === 4 && p[1] === "api" && p[2] === "origen") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    if (!(await limiteCaro(req, env))) return fail(429, "too many requests");
    if (!(await presupuesto(env.DB, COSTE.origen, Date.now()))) return sinPresupuesto();
    try {
      const o = await origenDe(env, p[3], fetch, Date.now());
      if (!o) return fail(503, "rpc unavailable");
      const res = json(Object.assign({ v: V }, o)); res.headers.set("cache-control", "public, max-age=3600"); return res;
    } catch (e) { return fail(503, "unavailable"); }
  }
  // De dónde sacaron el SOL las 20 mayores cuentas (6/12): solo los tokens que sigue la recogida (tabla quien)
  if (p.length === 4 && p[1] === "api" && p[2] === "origen-top") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    try {
      const sig = await env.DB.prepare("SELECT 1 AS s FROM quien WHERE m = ?").bind(p[3]).first();
      if (!sig) return fail(404, "not followed");
      if (!(await limiteCaro(req, env))) return fail(429, "too many requests");
      if (!(await presupuesto(env.DB, COSTE.origenTop, Date.now()))) return sinPresupuesto();
      const o = await origenTop(env, p[3], fetch, Date.now());
      if (!o) return fail(503, "rpc unavailable");
      const res = json(Object.assign({ v: V }, o)); res.headers.set("cache-control", "public, max-age=21600"); return res;
    } catch (e) { return fail(503, "unavailable"); }
  }
  // total de tokens de cada día (2/12, «Comparar»): una hora en la caché (se guarda una vez al día)
  if (p.length === 4 && p[1] === "api" && p[2] === "emision") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    try { const res = json(await emision(env.DB, p[3])); res.headers.set("cache-control", "public, max-age=3600"); return res; }
    catch (e) { return fail(503, "database unavailable"); }
  }
  // marcas de la gráfica que no se pierden (25/11): operaciones de más de 1.000 $ que guarda la recogida (tabla ops)
  if (p.length === 4 && p[1] === "api" && p[2] === "marcas") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    const desde = Math.max(0, Math.floor(Number(new URL(req.url).searchParams.get("desde")) || 0));
    try { const res = json(await marcas(env.DB, p[3], desde)); res.headers.set("cache-control", "public, max-age=300"); return res; }
    catch (e) { return fail(503, "database unavailable"); }
  }
  if (p.length === 4 && p[1] === "api" && p[2] === "logo") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    if (!(await limiteCaro(req, env))) return fail(429, "too many requests");
    if (!(await presupuesto(env.DB, COSTE.logo, Date.now()))) return sinPresupuesto();
    const img = await logo(env, p[3], fetch);
    if (img === undefined) return fail(503, "rpc unavailable");
    const res = json({ v: V, mint: p[3], img: img });
    // un logo no cambia: una semana en la caché; si aún no tiene, se vuelve a mirar en una hora
    res.headers.set("cache-control", "public, max-age=" + (img ? 604800 : 3600));
    return res;
  }
  if (p.length === 4 && p[1] === "api" && p[2] === "top") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    if (!env.SOLANA_RPC) return fail(503, "rpc unavailable");
    if (env.TOP_LIMIT) {
      const { success } = await env.TOP_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "?" });
      if (!success) return fail(429, "too many requests");
    }
    if (!(await presupuesto(env.DB, COSTE.top, Date.now()))) return sinPresupuesto();
    const r = await top(env, p[3], fetch);
    if (!r) return fail(503, "rpc unavailable");
    const res = json({ v: V, mint: p[3], result: r });
    res.headers.set("cache-control", "public, max-age=600");   // 10 min (23/11, antes 2): Helius tarda 3–7 s con tokens grandes y cada análisis lo esperaba; cada token nuevo, 1 crédito
    return res;
  }
  if (p.length === 3 && p[1] === "api" && p[2] === "apoya") {
    if (!env.SOLANA_RPC) return fail(503, "rpc unavailable");
    if (!(await limiteCaro(req, env))) return fail(429, "too many requests");
    if (!(await presupuesto(env.DB, COSTE.apoya, Date.now()))) return sinPresupuesto();
    const a = await apoya(env, fetch);
    if (!a) return fail(503, "rpc unavailable");
    const res = json(a);
    res.headers.set("cache-control", "public, max-age=" + (a.mov && a.solUsd ? 300 : 60));
    return res;
  }
  if (p.length === 3 && p[1] === "api" && p[2] === "acciones") {
    try {
      const a = await acciones(env), res = json(a);
      // si falta algún precio, que no se quede 5 min en la caché
      if (a.filas.filter((f) => f.precio === null).length > 3 || (a.dolares || []).some((d) => d.valor === null)) res.headers.set("cache-control", "public, max-age=60");
      return res;
    } catch (e) { return fail(503, "prices unavailable"); }
  }
  if (p.length === 4 && p[1] === "api" && p[2] === "cotiza") {
    if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
    if (!(await limiteCaro(req, env))) return fail(429, "too many requests");
    try {
      const c = await cotiza(env, p[3]), res = json(c);
      if (c.cex === null) res.headers.set("cache-control", "public, max-age=60");   // CoinGecko no contestó: reintentar pronto
      return res;
    } catch (e) { return fail(503, "markets unavailable"); }
  }
  // /api/<tipo>/<dirección>
  if (p.length !== 4 || p[1] !== "api" || !/^(wallet|token)$/.test(p[2])) return fail(404, "use /api/wallet/<address> or /api/token/<mint>");
  if (!ADDR.test(p[3])) return fail(400, "not a Solana address");
  try {
    if (p[2] === "wallet") return json(await wallet(env.DB, p[3]));
    const t = await token(env.DB, p[3]);
    // 28/11: un token que no está en el registro (los anteriores al 29/10, como JUP) no es un error: 200 con found:false
    // (con 404 cada análisis dejaba un error rojo en la consola del navegador)
    if (t) return json(t);
    const no = json({ v: V, mint: p[3], found: false });
    no.headers.set("cache-control", "public, max-age=300");   // el recolector puede apuntarlo en la próxima media hora
    return no;
  } catch (e) {
    return fail(503, "database unavailable");
  }
}

// Reloj de los workflows: el horario de GitHub se salta ejecuciones, así que los lanza el Worker:
// recogida cada 15 min y caras (con el Mapa del momento) cada hora al minuto 7 (25/11: GitHub solo corrió caras 2 veces en el día;
// 26/11: de cada 30 min a cada hora, por el gasto de Helius).
// Necesita el secreto GH_DISPATCH_TOKEN (token fino de GitHub, solo este repo, permiso Actions: escritura).
async function lanzarWorkflow(env, wf) {
  if (!env.GH_DISPATCH_TOKEN) return;
  const r = await fetch("https://api.github.com/repos/panpontomate/escaner-solana/actions/workflows/" + wf + "/dispatches", {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.GH_DISPATCH_TOKEN,
      accept: "application/vnd.github+json",
      "user-agent": "solflag-api",
      "content-type": "application/json",
    },
    body: JSON.stringify({ ref: "main" }),
  });
  if (r.status !== 204) console.log(wf + ": GitHub contestó " + r.status + " " + (await r.text()).slice(0, 200));
}

// token.solflag.com/sello/<mint>.svg[?tema=claro][&lang=en]: el sello (sello.js). Si algo falla, un sello «Sin mercado»
// nunca: un error de 503 sin caché (el <img> se queda vacío un rato, mejor que enseñar un nivel falso).
async function selloRuta(req, env) {
  const u = new URL(req.url), m = (u.pathname.match(/^\/sello\/([1-9A-HJ-NP-Za-km-z]{32,44})\.svg$/) || [])[1];
  if (!m) return new Response("not found", { status: 404, headers: { "cache-control": "no-store" } });
  const L = u.searchParams.get("lang") === "en" ? "en" : "es", ahora = Date.now();
  let st = null;
  try { st = await selloObtener(env, m, ahora, { pide: true, gasto: () => presupuesto(env.DB, COSTE.sello, ahora) }); }
  catch (e) { return new Response("unavailable", { status: 503, headers: { "cache-control": "no-store", "retry-after": "600" } }); }
  return new Response(selloSVG(st || { tier: "NONE", t: ahora }, u.searchParams.get("tema"), L, ahora), { headers: {
    "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=900", "access-control-allow-origin": "*",
    "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
}

export default {
  async scheduled(event, env, ctx) {
    // 3/12: el registro ligero (ligero.yml) va con la recogida cada 15 min, solo si la variable LIGERO = "1" (se enciende con el plan de pago)
    // 5/12: recogida, registro ligero y caras los lanza el recolector de Bot-Hosting (tools/servidor/recolector.mjs), no GitHub
    if (event.cron !== "7 * * * *") return;
    // el sello, cada hora. Con await (no waitUntil): lo que queda en waitUntil al acabar scheduled() solo tiene ~30 s,
    // y el 4/12 a las 16:07 la vuelta se cortó tras los 3 primeros de 41 (con await el cron de cada hora tiene hasta 15 min)
    const sello = selloVuelta(env, event.scheduledTime).catch((e) => console.log("sello: " + (e && e.message)));
    const h = new Date(event.scheduledTime).getUTCHours();
    // 28/11: ecosistema (con normal.json para «Los 3 que más se mueven») y emisores también se los saltaba GitHub: van en la vuelta de la hora
    // 5/12 noche: ecosistema ya lo hace el recolector de Bot-Hosting 4 veces al día (0, 6, 12 y 18 UTC)
    ctx.waitUntil(Promise.all([h === 7 ? lanzarWorkflow(env, "emisores.yml") : null]));
    // 5/12: lista de wallets vigiladas → webhook de Helius (solo si cambió)
    try { console.log("hook: " + await hookSincronizar(env, event.scheduledTime)); } catch (e) { console.log("hook: " + (e && e.message)); }
    await sello;
  },
  async fetch(req, env, ctx) {
    const cache = typeof caches !== "undefined" ? caches.default : null;
    const key = claveCache(req);
    // 5/12: /api/hook/… (bot Pro, con clave) nunca pasa por la caché: daría lo de otro momento y sin mirar la clave
    const sinCache = /^\/api\/hook\//.test(new URL(req.url).pathname);
    if (cache && req.method === "GET" && !sinCache) {
      const hit = await cache.match(key);
      if (hit) return hit;
    }
    // token.solflag.com: la ficha pública de cada token (ficha.js); el resto, la API
    const u = new URL(req.url);
    const res = u.hostname !== FICHA_HOST ? await handle(req, env) : /^\/sello\//.test(u.pathname) ? await selloRuta(req, env) : await ficha(req, env);
    if (cache && req.method === "GET" && res.status === 200 && !sinCache) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
};
