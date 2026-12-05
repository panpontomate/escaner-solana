// Ballenas al momento (5/12/2026): webhooks de Helius → este Worker → D1.
//
// · La recogida (Bot-Hosting) apunta en la tabla vigilo qué wallets de cada token mirar: las 10 mayores wallets y las del
//   propio proyecto, sacadas de su foto de las 20 mayores cuentas.
// · Cada hora (reloj de las :07) sincronizar() pasa esa lista a UN webhook de Helius (tipo enhanced): como mucho
//   TOPE wallets, sin las que se mueven a lo loco (más de LOCA movimientos en 24 h: bots, market makers).
// · Helius llama a POST /api/hook/helius con cada transacción de esas wallets (1 crédito por evento). recibir() comprueba
//   la cabecera secreta, se queda con las transferencias del token por el que vigilamos a esa wallet y las guarda en mov.
// · La web las lee con 15 min de retraso (RETRASO); al momento solo el bot Pro (más adelante).
import { knownWallet } from "solana-risk-engine";
// nombre del exchange (o custodio) de una wallet de la lista del motor, o null
export const esExch = (a) => { const k = knownWallet(a); return k && (k.t === "exchange" || k.t === "custodian") ? k.n || "exchange" : null; };
// 5/12 11:00: el webhook vigila la CUENTA DEL TOKEN de cada wallet (columna c de vigilo), no la wallet: vigilando la
// wallet, Helius cobraba todas sus transacciones de cualquier token (63.000 créditos en 45 min con 680 wallets).
// Bots fuera antes: más de LOCA movimientos en 24 h o más de LOCA_H en 1 h. Y un freno: si en un día el webhook pasa
// de TOPE_DIA créditos, se borra solo hasta el día siguiente.
export const TOPE = 3000, LOCA = 50, LOCA_H = 15, TOPE_DIA = 30000, RETRASO = 15 * 60000;
export const HOOK_URL = "https://api.solflag.com/api/hook/helius";
export const MOV_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS vigilo (w TEXT, m TEXT, rol TEXT, t INTEGER, c TEXT, PRIMARY KEY (w, m))",
  "CREATE TABLE IF NOT EXISTS mov (sig TEXT, i INTEGER, t INTEGER, m TEXT, w TEXT, dir INTEGER, otro TEXT, tok REAL, tipo TEXT, PRIMARY KEY (sig, i))",
  "CREATE INDEX IF NOT EXISTS mov_mt ON mov (m, t)",
  "CREATE INDEX IF NOT EXISTS mov_wt ON mov (w, t)",
  "CREATE TABLE IF NOT EXISTS hook (k TEXT PRIMARY KEY, v TEXT)"
];

// De las transacciones de Helius (enhanced), los movimientos de wallets vigiladas EN SU token.
// vig = Map(wallet → Set(mint)). Fila: [sig, i, t, m, w, dir (+1 entra, -1 sale), otro, tok, tipo]
export function extraer(txs, vig) {
  const out = [];
  for (const tx of Array.isArray(txs) ? txs : []) {
    if (!tx || !tx.signature || tx.transactionError) continue;
    const t = (tx.timestamp || 0) * 1000, tipo = String(tx.type || "UNKNOWN").slice(0, 24);
    (tx.tokenTransfers || []).forEach((x, j) => {
      const m = x && x.mint, n = Number(x && x.tokenAmount);
      if (!m || !(n > 0)) return;
      const de = x.fromUserAccount, a = x.toUserAccount;
      if (de && vig.has(de) && vig.get(de).has(m)) out.push([tx.signature, j * 2, t, m, de, -1, a || null, n, tipo]);
      if (a && vig.has(a) && vig.get(a).has(m)) out.push([tx.signature, j * 2 + 1, t, m, a, 1, de || null, n, tipo]);
    });
  }
  return out;
}

// direcciones que salen en las transferencias (para preguntar a D1 solo por esas)
export function direcciones(txs) {
  const s = new Set();
  for (const tx of Array.isArray(txs) ? txs : []) for (const x of (tx && tx.tokenTransfers) || []) {
    if (x.fromUserAccount) s.add(x.fromUserAccount); if (x.toUserAccount) s.add(x.toUserAccount);
  }
  return [...s];
}

// Comparación de la cabecera sin atajos de tiempo
function igual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function recibir(req, env) {
  if (!env.HELIUS_HOOK_SECRET || !igual(req.headers.get("authorization") || "", env.HELIUS_HOOK_SECRET)) return new Response("no", { status: 401 });
  let txs; try { txs = await req.json(); } catch { return new Response("json", { status: 400 }); }
  const dirs = direcciones(txs), vig = new Map();
  for (let i = 0; i < dirs.length; i += 90) {
    const l = dirs.slice(i, i + 90);
    const r = await env.DB.prepare("SELECT w, m FROM vigilo WHERE w IN (" + l.map(() => "?").join(",") + ")").bind(...l).all();
    for (const { w, m } of r.results || []) { if (!vig.has(w)) vig.set(w, new Set()); vig.get(w).add(m); }
  }
  const filas = extraer(txs, vig), st = [];
  for (let i = 0; i < filas.length; i += 10) {
    const l = filas.slice(i, i + 10);
    st.push(env.DB.prepare("INSERT INTO mov (sig, i, t, m, w, dir, otro, tok, tipo) VALUES " + l.map(() => "(?,?,?,?,?,?,?,?,?)").join(",") + " ON CONFLICT DO NOTHING").bind(...l.flat()));
  }
  // gasto: 1 crédito por transacción entregada (tabla gastoh, como el contador de los scripts)
  const n = Array.isArray(txs) ? txs.length : 0, dia = new Date().toISOString().slice(0, 10);
  if (n) st.push(env.DB.prepare("INSERT INTO gastoh (d, p, m, n, c) VALUES (?, 'webhook', 'evento', ?, ?) ON CONFLICT(d, p, m) DO UPDATE SET n = n + excluded.n, c = c + excluded.c").bind(dia, n, n));
  if (st.length) await env.DB.batch(st);
  if (n) await freno(env, dia).catch(() => {});
  return new Response("ok");
}

// Freno de seguridad: si hoy el webhook ya gastó más de TOPE_DIA créditos, se borra en Helius y no se vuelve a crear
// hasta mañana (sincronizar mira «cortado»)
export async function freno(env, dia, fetchFn = fetch) {
  const g = await env.DB.prepare("SELECT c FROM gastoh WHERE d = ? AND p = 'webhook'").bind(dia).first();
  if (!g || !(g.c > TOPE_DIA)) return false;
  const H = Object.fromEntries((((await env.DB.prepare("SELECT k, v FROM hook").all()).results) || []).map((x) => [x.k, x.v]));
  if (H.cortado === dia) return false;
  const key = (/api-key=([^&]+)/.exec(env.SOLANA_RPC || "") || [])[1];
  if (key && H.id) await fetchFn("https://api.helius.xyz/v0/webhooks/" + H.id + "?api-key=" + key, { method: "DELETE" });
  await env.DB.batch([env.DB.prepare("DELETE FROM hook WHERE k IN ('id', 'huella')"),
    env.DB.prepare("INSERT INTO hook (k, v) VALUES ('cortado', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(dia)]);
  console.log("hook: FRENO, " + g.c + " créditos hoy; webhook borrado hasta mañana");
  return true;
}

// Lista para Helius: las CUENTAS DEL TOKEN de las wallets vigiladas al día (foto de los últimos 3 días), sin las de
// wallets que se mueven a lo loco, como mucho TOPE. Primero las del proyecto, luego las de tokens Pro.
export async function lista(db, ahora) {
  const loc = await db.prepare("SELECT w FROM mov WHERE t > ? GROUP BY w HAVING COUNT(*) > ? OR SUM(t > ?) > ?").bind(ahora - 864e5, LOCA, ahora - 3600e3, LOCA_H).all();
  const fuera = new Set((loc.results || []).map((x) => x.w));
  const r = await db.prepare("SELECT w, c, rol FROM vigilo WHERE t > ? AND c IS NOT NULL ORDER BY (rol = 'j') DESC, (rol = 'p') DESC LIMIT ?").bind(ahora - 3 * 864e5, TOPE + 500).all();
  const cs = [...new Set((r.results || []).filter((x) => !fuera.has(x.w)).map((x) => x.c))].slice(0, TOPE).sort();
  return { ws: cs, locas: fuera.size };
}

// Una vez por hora: si la lista cambió, se la pasa al webhook de Helius (lo crea la primera vez).
export async function sincronizar(env, ahora, fetchFn = fetch) {
  const key = (/api-key=([^&]+)/.exec(env.SOLANA_RPC || "") || [])[1];
  if (!key || !env.HELIUS_HOOK_SECRET) return "sin clave";
  // 5/12 11:00: APAGADO. Con ANY, Helius cobra cada transacción de las wallets vigiladas (63.000 créditos en 45 min con
  // 680 wallets, y solo 526 eran de su token). Se enciende con la variable HOOK_ON = "1" cuando esté arreglado
  if (env.HOOK_ON !== "1") return "apagado (HOOK_ON)";
  for (const sql of MOV_SCHEMA) await env.DB.prepare(sql).run();
  try { await env.DB.prepare("ALTER TABLE vigilo ADD COLUMN c TEXT").run(); } catch (e) { /* ya estaba */ }
  // tokens de los usuarios Pro que no sigue la recogida: sus 10 mayores wallets (se renuevan cada 3 días)
  const rpc = async (method, params) => { const r = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); const j = await r.json(); return j.result; };
  const nPro = await completarPro(env, ahora, rpc);
  const { ws, locas } = await lista(env.DB, ahora);
  if (!ws.length) return "lista vacía";
  const huella = ws.length + ":" + ws.join("").length + ":" + ws[0] + ws[ws.length - 1] + ":" + ws.reduce((h, w) => (h * 31 + w.charCodeAt(5) + w.charCodeAt(20)) % 1e9, 7);
  const ant = await env.DB.prepare("SELECT k, v FROM hook").all(), H = Object.fromEntries((ant.results || []).map((x) => [x.k, x.v]));
  if (H.cortado === new Date(ahora).toISOString().slice(0, 10)) return "cortado hoy por el freno (" + TOPE_DIA + " créditos)";
  if (H.huella === huella && H.id) return "igual (" + ws.length + ")";
  const cuerpo = { webhookURL: HOOK_URL, transactionTypes: ["ANY"], accountAddresses: ws, webhookType: "enhanced", authHeader: env.HELIUS_HOOK_SECRET };
  const base = "https://api.helius.xyz/v0/webhooks", q = "?api-key=" + key;
  let id = H.id;
  if (!id) {   // ¿ya hay uno nuestro (por la URL)?
    const l = await fetchFn(base + q).then((r) => r.ok ? r.json() : []).catch(() => []);
    const ya = (Array.isArray(l) ? l : []).find((h) => h.webhookURL === HOOK_URL); if (ya) id = ya.webhookID;
  }
  const r = await fetchFn(base + (id ? "/" + id : "") + q, { method: id ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
  if (!r.ok) return "Helius " + r.status + " " + (await r.text()).slice(0, 160);
  const j = await r.json().catch(() => ({})); id = j.webhookID || id;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO hook (k, v) VALUES ('id', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(id),
    env.DB.prepare("INSERT INTO hook (k, v) VALUES ('huella', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(huella)
  ]);
  return (H.id ? "actualizado" : "creado") + " (" + ws.length + " cuentas, " + locas + " wallets locas fuera, " + nPro + " tokens Pro nuevos)";
}

// ---- Fase 2 (5/12): lo que enseña la web (Escáner › Ballenas y la ficha), con RETRASO (15 min; al momento solo en Pro).
// Movimientos de los últimos 7 días de las wallets vigiladas de un token, juntados por wallet y sentido dentro de 1 hora
// (si hace varios seguidos sale uno con la suma), valorados al precio de la foto más cercana de «quién la tiene» (quienh)
// y con su % del total (tabla emision, si la tenemos). Solo los de minUsd o más. Fila:
//   [t (ms, el último del grupo), wallet, dir (+1 entra / -1 sale), la otra parte, exchange (nombre) o null,
//    tokens, usd, % del total o null, repite (t del anterior igual de la misma wallet) o null, cuántos juntos, t del primero]
export const VENTANA = 7 * 864e5, JUNTAR = 3600e3, MIN_USD = 25000;
export function agrupar(rows, precios, supply, esExch, minUsd = MIN_USD) {
  const g = [];
  for (const r of rows) {   // rows de lo más viejo a lo más nuevo: {t, w, dir, otro, tok}
    const xn = r.otro ? esExch(r.otro) : null;
    const ult = g.find((x) => x.w === r.w && x.dir === r.dir && x.xn === xn && r.t - x.t0 <= JUNTAR);
    if (ult) { ult.tok += r.tok; ult.t = r.t; ult.n++; if (!ult.otro && r.otro) ult.otro = r.otro; }
    else g.push({ t0: r.t, t: r.t, w: r.w, dir: r.dir, otro: r.otro, xn, tok: r.tok, n: 1 });
  }
  const precio = (t) => { let p = null; for (const x of precios) { if (x.t <= t || p == null) p = x.precio; if (x.t > t) break; } return p; };
  const out = [];
  g.forEach((x, i) => {
    const p = precio(x.t), usd = p ? Math.round(x.tok * p) : null;
    if (!(usd >= minUsd)) return;
    const ant = g.slice(0, i).reverse().find((y) => y.w === x.w && y.dir === x.dir && !!y.xn === !!x.xn);
    out.push([x.t, x.w, x.dir, x.otro || null, x.xn, Math.round(x.tok), usd, supply > 0 ? Math.round(x.tok / supply * 1000) / 10 : null, ant ? ant.t : null, x.n, x.t0]);
  });
  return out.reverse();
}
export async function movimientos(db, m, ahora, esExch, minUsd = MIN_USD, retraso = RETRASO) {
  const no = (e) => /no such table/i.test(String(e && e.message));
  try {
    const desde = ahora - VENTANA, hasta = ahora - retraso;
    const rows = (await db.prepare("SELECT t, w, dir, otro, tok FROM mov WHERE m = ? AND t > ? AND t <= ? ORDER BY t LIMIT 2000").bind(m, desde, hasta).all()).results || [];
    if (!rows.length) return [];
    const precios = ((await db.prepare("SELECT t, precio FROM quienh WHERE m = ? AND t > ? AND precio > 0 ORDER BY t").bind(m, desde - 864e5).all()).results || []);
    let supply = null;
    try { const e = await db.prepare("SELECT supply, dec FROM emision WHERE m = ? ORDER BY dia DESC LIMIT 1").bind(m).first(); if (e) supply = Number(e.supply) / Math.pow(10, e.dec || 0); } catch (e) { if (!no(e)) throw e; }
    return agrupar(rows, precios, supply, esExch, minUsd).slice(0, 20);
  } catch (e) { if (no(e)) return []; throw e; }
}

// ---- Fase 3 (5/12): avisos AL MOMENTO para el bot Pro. Solo con la clave del bot (BALLENAS_KEY, cabecera x-bot-key).
// GET  /api/hook/recientes?desde=<ms>  → movimientos agrupados (sin retraso ni mínimo) de los tokens con algo nuevo desde
//      «desde» (como mucho 30 min atrás): { ahora, movs: { mint: [filas como movimientos()] } }
// POST /api/hook/pro {mints:[…]}        → los tokens que vigilan los usuarios Pro (tabla vigpro). Si alguno no está en la
//      lista de la recogida, sincronizar() le busca sus 10 mayores wallets (Helius) y las mete en vigilo (rol «p»).
function clave(req, env) { return env.BALLENAS_KEY && igual(req.headers.get("x-bot-key") || "", env.BALLENAS_KEY); }
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export async function recientes(req, env, ahora = Date.now()) {
  if (!clave(req, env)) return J({ error: "no" }, 401);
  const desde = Math.max(Number(new URL(req.url).searchParams.get("desde")) || 0, ahora - 30 * 60000);
  let ms = [];
  try { ms = ((await env.DB.prepare("SELECT DISTINCT m FROM mov WHERE t > ? LIMIT 50").bind(desde).all()).results || []).map((x) => x.m); }
  catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; }
  const out = {};
  for (const m of ms) out[m] = (await movimientos(env.DB, m, ahora, esExch, 0, 0)).filter((x) => x[0] > desde);
  return J({ ahora, movs: out });
}
// ---- Fase 4 (5/12): el canal Radar (lo llama la recogida cada 15 min). Público: es lo mismo que enseña la web, con
// 15 min de retraso. GET /api/hook/radar?desde=<ms> → { ahora, hasta, movs: { mint: [filas] }, cubiertos: [mints] }
// Solo lo gordo: ≥ RADAR_USD, o ≥ RADAR_EXCH si va a un exchange o sale de él. «cubiertos» = tokens que ya vigila el
// webhook (la recogida no repite para ellos los avisos de la foto de cada 2 h).
export const RADAR_USD = 500000, RADAR_EXCH = 100000;
export function gordo(x) { return x[6] >= (x[4] ? RADAR_EXCH : RADAR_USD); }
export async function radar(req, env, ahora = Date.now()) {
  const hasta = ahora - RETRASO, desde = Math.max(Number(new URL(req.url).searchParams.get("desde")) || 0, ahora - 3 * 3600e3);
  const no = (e) => /no such table/i.test(String(e && e.message));
  let ms = [], cub = [];
  try { ms = ((await env.DB.prepare("SELECT DISTINCT m FROM mov WHERE t > ? AND t <= ? LIMIT 100").bind(desde, hasta).all()).results || []).map((x) => x.m); } catch (e) { if (!no(e)) throw e; }
  try { cub = ((await env.DB.prepare("SELECT DISTINCT m FROM vigilo WHERE c IS NOT NULL AND t > ?").bind(ahora - 3 * 864e5).all()).results || []).map((x) => x.m); } catch (e) { if (!no(e)) throw e; }
  const out = {};
  for (const m of ms) { const l = (await movimientos(env.DB, m, ahora, esExch, RADAR_EXCH)).filter((x) => x[0] > desde && gordo(x)); if (l.length) out[m] = l; }
  return J({ ahora, hasta, movs: out, cubiertos: cub });
}
export async function pro(req, env, ahora = Date.now()) {
  if (!clave(req, env)) return J({ error: "no" }, 401);
  let b; try { b = await req.json(); } catch { return J({ error: "json" }, 400); }
  const ms = [...new Set((b && b.mints) || [])].filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)).slice(0, 2000);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS vigpro (m TEXT PRIMARY KEY, t INTEGER)").run();
  const st = [env.DB.prepare("DELETE FROM vigpro")];
  for (let i = 0; i < ms.length; i += 40) { const l = ms.slice(i, i + 40); st.push(env.DB.prepare("INSERT INTO vigpro (m, t) VALUES " + l.map(() => "(?,?)").join(",")).bind(...l.flatMap((m) => [m, ahora]))); }
  await env.DB.batch(st);
  return J({ ok: ms.length });
}
// Las 10 mayores wallets de un token que no sigue la recogida (Helius: 1 + 2 consultas), con su mayor cuenta del token:
// [[wallet, cuenta], …]. Fuera exchanges y programas.
export async function mayoresWallets(rpc, m) {
  const big = await rpc("getTokenLargestAccounts", [m]);
  const cuentas = ((big && big.value) || []).map((x) => [x.address, Number(x.uiAmountString || x.uiAmount || 0)]);
  if (!cuentas.length) return [];
  const a = await rpc("getMultipleAccounts", [cuentas.map((c) => c[0]), { encoding: "jsonParsed" }]);
  const por = {};
  const cta = {};
  cuentas.forEach(([c, n], i) => { const v = a && a.value && a.value[i], o = v && v.data && v.data.parsed && v.data.parsed.info && v.data.parsed.info.owner;
    if (o) { por[o] = (por[o] || 0) + n; if (!cta[o] || n > cta[o][1]) cta[o] = [c, n]; } });
  const duenos = Object.keys(por);
  if (!duenos.length) return [];
  const d = await rpc("getMultipleAccounts", [duenos, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
  const sis = (i) => { const v = d && d.value && d.value[i]; return !v || v.owner === "11111111111111111111111111111111"; };
  return duenos.map((w, i) => [w, por[w], sis(i)]).filter((x) => x[2] && !esExch(x[0])).sort((x, y) => y[1] - x[1]).slice(0, 10).map((x) => [x[0], cta[x[0]][0]]);
}
export async function completarPro(env, ahora, rpc) {
  let faltan = [];
  try { faltan = ((await env.DB.prepare("SELECT m FROM vigpro WHERE m NOT IN (SELECT m FROM vigilo WHERE t > ?) LIMIT 20").bind(ahora - 3 * 864e5).all()).results || []).map((x) => x.m); }
  catch (e) { return 0; }
  let n = 0;
  for (const m of faltan) {
    const ws = await mayoresWallets(rpc, m).catch(() => []);
    if (!ws.length) continue;
    await env.DB.batch([env.DB.prepare("DELETE FROM vigilo WHERE m = ?").bind(m),
      env.DB.prepare("INSERT INTO vigilo (w, m, rol, t, c) VALUES " + ws.map(() => "(?,?,?,?,?)").join(",")).bind(...ws.flatMap(([w, c]) => [w, m, "p", ahora, c]))]);
    n++;
  }
  return n;
}
