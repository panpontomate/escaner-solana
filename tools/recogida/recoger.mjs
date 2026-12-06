// Recogida de datos de los tokens de la portada (24/11/2026). Cada 15 min (GitHub Actions, workflow recogida.yml):
//   · gratis: precio, volumen, compras/ventas y liquidez del pool principal (DexScreener, una petición para todos) y
//     las operaciones de más de 1.000 $ con su wallet (GeckoTerminal, las nuevas desde la última vista);
//   · cada hora (con SOLANA_RPC de Helius; desde el 5/12, hasta 500 tokens: ver FOTO_HORA y eligeExtra): las 20 mayores cuentas y la cantidad de tokens;
//     cada cuenta va como [cuenta, cantidad, dueño] y los dueños ya vistos se guardan en estado.json (25/11).
// Guarda una línea JSON por foto en <SALIDA>/AAAA-MM-DD.jsonl y la memoria (lo último visto) en <SALIDA>/estado.json.
// Sirve para el simulador: dos semanas mirando qué se ve antes de los movimientos, sin estrategia fijada.
import fs from "node:fs";
import path from "node:path";
import { isOnCurve } from "./curva.mjs";
import { avisosBallenas, avisosMovs, volumenes, avisoVolumen, avisosDiarios, avisoOrigen, elegir, resumenDia, ESPERA } from "./radar.mjs";
import { enviar as enviarTG, madrid } from "../caras/radar.mjs";

export const TOKENS = [
  ["PUMP", "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn", "defi"], ["JUP", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "defi"],
  ["MET", "METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL", "defi"], ["RAY", "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "defi"],
  ["SANC", "CLoUDKc4Ane7HeQcPpE3YHnznRxhMimJ4MyaUqyHFzAu", "defi"], ["JTO", "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", "defi"],
  ["ORCA", "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", "defi"], ["KMNO", "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS", "defi"],
  // 2/12/2026: STONK (pedido del usuario: hoy se compara mucho con PUMP; quema de verdad, ver tools/quemas/lista.json)
  ["STONK", "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx", "defi"],
  ["CARDS", "CARDSccUMFKoPRZxt5vt3ksUbxEFEcnZ3H2pd3dKxYjp", "juegos"], ["ORE", "oreoU2P8bN6jkk3jbaiVxYnG1dCXcYxwhwyK9jSybcp", "juegos"],
  ["ATLAS", "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx", "juegos"],
  ["USDC", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "rwa"], ["PYUSD", "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "rwa"],
  ["HUMA", "HUMA1821qVDKta3u2ovmfDQeW2fSQouSKE8fkF44wvGw", "rwa"],
  ["GRASS", "Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs", "ia"], ["IO", "BZLbGTNCSFfoth2GYDtwr7e4imWzpR5jqcUuGEwr646K", "ia"],
  ["RENDER", "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", "otros"], ["MASK", "HuAXPyDWDaMYFKuwQHpqL1oPnj93zdzWmtvFGzCeCUa7", "otros"],
  ["MPLX", "METAewgxyPbgwsseH8T16a39CQ5VyVxZi9zXiDPY18m", "otros"],
  ["PENGU", "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", "meme"], ["TRUMP", "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", "meme"],
  ["BONK", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "meme"], ["WIF", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "meme"],
  ["FARTCOIN", "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", "meme"],
  ["ME", "MEFNBXixkEbait3xn9bkm8WsJzXtVsaJEn4c8Sam21u", "apps"], ["TNSR", "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6", "apps"],
  ["SKR", "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3", "apps"],
  ["SOL", "So11111111111111111111111111111111111111112", "otros"]
];
// SOL (29/11, con el usuario): precio, liquidez y volumen cada 15 min como los demás, pero sin «quién la tiene» (el SOL
// de verdad no es un token SPL: las mayores cuentas de wSOL son reservas de pools, no personas) y solo operaciones
// de 250.000 $ o más (por SOL/USDC pasan miles de más de 1.000 $ cada vuelta: llenarían ops y los avisos de ruido)
export const SOL = "So11111111111111111111111111111111111111112", MIN_USD_SOL = 250000;
export const minUsd = (m) => m === SOL ? MIN_USD_SOL : MIN_USD;
const SALIDA = process.env.SALIDA || "recogida";
const RPC = process.env.SOLANA_RPC || "";
const MIN_USD = 1000;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(u, init, intentos = 3) {
  for (let i = 0; i < intentos; i++) {
    try { const r = await fetch(u, init); if (r.status === 429) { await espera(4000 * (i + 1)); continue; } if (!r.ok) return null; return await r.json(); }
    catch { await espera(1500); }
  }
  return null;
}
const rpc = (method, params) => json(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((j) => j && j.result);

// «Quién la tiene» con Helius a su ritmo (27/11; antes, todos los tokens cada 2 h y el 98 % de las fotos repetía lo
// que ya sabíamos): cada token se mira cuando toca o cuando hay una señal gratis de movimiento (de DexScreener y
// GeckoTerminal, que ya se piden cada 15 min). La cantidad total (supply) casi nunca cambia: una vez al día.
// 5/12 (con el usuario): con Helius de pago, TODOS cada hora (una foto = 1 crédito; 500 tokens ≈ 0,37 M/mes). 55 min
// porque la recogida va cada 15 min (:03 :18 :33 :48): así a cada token le toca una vez por hora. Antes: 2 h si se
// movía y 8 h si estaba quieto. Las señales gratis siguen adelantando la foto (30 min desde la última).
export const FOTO_HORA = 55 * 60e3, FOTO_SENAL = 30 * 60e3, MOV_DIAS = 3, SUP_EDAD = 864e5, FOTOS_MAX = 220;
// por qué toca foto ahora (o null): ult = última foto, mov = último cambio visto en sus 20 mayores (ya no cambia el
// ritmo; se guarda para más adelante), dx = cifras de DexScreener de ahora, ops = operaciones grandes nuevas, liq0 = liquidez en la última foto
export function motivoFoto(ult, mov, dx, ops, liq0, ahora) {
  if (!ult) return "primera";
  const desde = ahora - ult;
  const v = dx && dx.vol, senal = (ops || []).some((o) => o.usd >= 10000) ||
    !!(v && v.h1 >= 20000 && v.h24 > 0 && v.h1 > 3 * v.h24 / 24) || !!(dx && liq0 && dx.liq < liq0 * 0.8);
  if (senal && desde >= FOTO_SENAL) return "señal";
  return desde >= FOTO_HORA ? "toca" : null;
}
// 5/12: hasta 500 tokens con «quién la tiene». A los de siempre (fijos, Ecosistema, los más analizados) se suman
// «extra» elegidos con nuestros datos: lanzamientos que analizó el escáner y siguen vivos (lanz), lo analizado en la web
// en 30 días (pedidos), los que tienen nota estos días (notas) y las listas de GeckoTerminal que ya guarda el recolector
// (gtl) y, desde el 6/12, los lanzamientos de las últimas 24 h aún sin resultado (lanz). Entra si ahora tiene ≥ 25 k$ de
// liquidez o ≥ 50 k$ de volumen en 24 h (6/12; antes 50 k$ / 100 k$: llegaba a ~330 de 500) (DexScreener, gratis) y sale a los 3
// días sin cumplirlo. Los extra solo llevan la foto de cada hora: ni operaciones de GeckoTerminal, ni webhook, ni Radar.
export const TOTAL_MAX = 500, EXTRA_LIQ = 25000, EXTRA_VOL = 50000, EXTRA_DIAS = 3, EXTRA_CADA = 3600e3;
export const cumpleExtra = (p) => !!p && ((p.liq || 0) >= EXTRA_LIQ || ((p.vol && p.vol.h24) || 0) >= EXTRA_VOL);
// visto = { mint: última vez que cumplió }, P = pools() de los candidatos, base = mints que ya se siguen
export function eligeExtra(visto, P, base, ahora, max) {
  for (const [m, p] of Object.entries(P)) if (cumpleExtra(p)) visto[m] = ahora;
  for (const [m, t] of Object.entries(visto)) if (t < ahora - EXTRA_DIAS * 864e5 || base.has(m)) delete visto[m];
  const v24 = (m) => (P[m] && P[m].vol && P[m].vol.h24) || 0;
  return Object.keys(visto).sort((a, b) => (visto[b] === ahora) - (visto[a] === ahora) || v24(b) - v24(a) || visto[b] - visto[a]).slice(0, Math.max(0, max));
}
export function mintsDeGt(j) {
  const out = [];
  for (const x of (j && j.included) || []) if (x && x.type === "token" && x.attributes && x.attributes.address) out.push(x.attributes.address);
  return out;
}
async function candidatosExtra(ahora) {
  const set = new Set(), q = async (sql, params) => { try { const r = await d1({ sql, params }); return (r[0] && r[0].results) || []; } catch (e) { console.log("extra:", e.message); return []; } };
  for (const r of await q("SELECT m FROM lanz WHERE dead24 = 0")) set.add(r.m);
  for (const r of await q("SELECT m FROM lanz WHERE dead24 IS NULL AND t > ?", [ahora - 864e5])) set.add(r.m);
  for (const r of await q("SELECT m FROM pedidos WHERE t1 > ?", [ahora - 30 * 864e5])) set.add(r.m);
  for (const r of await q("SELECT DISTINCT m FROM notas WHERE dia >= ?", [new Date(ahora - 3 * 864e5).toISOString().slice(0, 10)])) set.add(r.m);
  for (const r of await q("SELECT j FROM gtl")) { try { for (const m of mintsDeGt(JSON.parse(r.j))) set.add(m); } catch {} }
  return [...set].filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m));
}
// ¿han cambiado sus 20 mayores? (mayor wallet, 10 mayores, exchanges, del proyecto; en puntos de %)
export const cambioQuien = (a, q) => !!(a && q) && Math.max(Math.abs(a[0] - q.mayor), Math.abs(a[1] - q.top10w), Math.abs(a[2] - q.exch), Math.abs(a[3] - (q.proy || 0))) >= 0.3;
// el pool principal de cada token (el de más liquidez donde el token es la base) y sus cifras de DexScreener
export function pools(pares, mints) {
  const out = {};
  for (const p of pares || []) {
    const m = p && p.baseToken && p.baseToken.address;
    if (!mints.includes(m)) continue;
    const liq = (p.liquidity && p.liquidity.usd) || 0;
    if (!out[m] || liq > out[m].liq) out[m] = { pool: p.pairAddress, dex: p.dexId, liq: Math.round(liq), precio: Number(p.priceUsd) || null,
      vol: p.volume || null, tx: p.txns || null, cambio: p.priceChange || null, mcap: p.marketCap || null };
  }
  return out;
}
// sin operaciones grandes posibles: su pool movió menos de MIN_USD en la última hora (DexScreener) → no se pregunta a
// GeckoTerminal (30 por minuto, era lo que alargaba la recogida); lo perdido se recupera en la siguiente vuelta
export const quieto = (p) => !!(p && p.vol && typeof p.vol.h1 === "number" && p.vol.h1 < MIN_USD);
// operaciones grandes nuevas (más recientes que la última vista de ese pool)
export function nuevas(data, desde, mint) {
  return (data || []).map((d) => d.attributes || {}).filter((a) => !a.is_anomalous)
    .map((a) => ({ t: Date.parse(a.block_timestamp), lado: a.from_token_address === mint ? "vende" : a.to_token_address === mint ? "compra" : null,
      usd: Math.round(Number(a.volume_in_usd) || 0), w: a.tx_from_address, tx: a.tx_hash,
      amt: Number(a.from_token_address === mint ? a.from_token_amount : a.to_token_amount) || 0 }))
    .filter((x) => x.t > desde && x.lado && x.w).sort((a, b) => a.t - b.t);
}
// Marcas de la gráfica que no se pierden (25/11): las operaciones grandes de los 27 y de hasta 20 tokens de los más
// analizados en la web en las últimas 6 h (tabla pedidos, la llena /api/visto) van a D1, tabla ops; la web las lee con
// /api/marcas/<mint>. Se guardan para siempre (desde el 26/11; antes 30 días): si D1 se acerca a su límite,
// archivar las viejas (ya están también en los .jsonl de la rama «recogida»). Necesita CF_API_TOKEN, CF_ACCOUNT_ID y CF_D1_ID (sin ellos no se guarda nada).
export const OPS_SCHEMA = ["CREATE TABLE IF NOT EXISTS ops (m TEXT, tx TEXT, t INTEGER, sell INTEGER, usd INTEGER, w TEXT, amt REAL, PRIMARY KEY (m, tx))",
  "CREATE INDEX IF NOT EXISTS ops_mt ON ops (m, t)"];
// D1 admite 100 parámetros por consulta: 14 filas de 7
export function opsInsert(m, ops) {
  const out = [];
  for (let i = 0; i < ops.length; i += 14) {
    const l = ops.slice(i, i + 14);
    out.push({ sql: "INSERT INTO ops (m, tx, t, sell, usd, w, amt) VALUES " + l.map(() => "(?,?,?,?,?,?,?)").join(",") + " ON CONFLICT DO NOTHING",
      params: l.flatMap((o) => [m, o.tx, o.t, o.lado === "vende" ? 1 : 0, o.usd, o.w, o.amt || 0]) });
  }
  return out;
}
const D1 = process.env.CF_API_TOKEN && process.env.CF_ACCOUNT_ID && process.env.CF_D1_ID
  ? { url: "https://api.cloudflare.com/client/v4/accounts/" + process.env.CF_ACCOUNT_ID + "/d1/database/" + process.env.CF_D1_ID + "/query", token: process.env.CF_API_TOKEN } : null;
async function d1(st) {
  const r = await fetch(D1.url, { method: "POST", headers: { authorization: "Bearer " + D1.token, "content-type": "application/json" }, body: JSON.stringify(st) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.success) throw new Error("D1 " + r.status + ": " + JSON.stringify((j && j.errors) || "").slice(0, 200));
  return j.result;
}
// «Quién la tiene» (25/11): de las 20 mayores cuentas, qué parte del total tienen las wallets (sin pools ni exchanges
// conocidos), los exchanges conocidos y los programas (bloqueos, pools…). tipo = {dueño: "w" | "x" | "p"}; números en %.
export function quienDe(top, supply, tipo) {
  const sup = Number(supply); if (!(sup > 0) || !top || !top.length) return null;
  const por = {};
  for (const [, n, d] of top) if (d) por[d] = (por[d] || 0) + Number(n);
  const de = (k) => Object.entries(por).filter(([d]) => tipo[d] === k).sort((a, b) => b[1] - a[1]);
  // 26/11: las wallets del propio proyecto («j»: tesorería, emisor, creador, de la lista del motor) no son «la mayor wallet»:
  // van aparte (proy) y jo dice cuál es la mayor de ellas, para nombrarla
  const w = de("w"), x = de("x"), p = de("p"), j = de("j"), pc = (v) => Math.round(v / sup * 1000) / 10, suma = (l) => l.reduce((a, y) => a + y[1], 0);
  return { mo: w.length ? w[0][0] : null, mayor: w.length ? pc(w[0][1]) : 0, top10w: pc(suma(w.slice(0, 10))), exch: pc(suma(x)), pools: pc(suma(p)),
    proy: pc(suma(j)), jo: j.length ? j[0][0] : null };
}
export const QUIEN_SCHEMA = "CREATE TABLE IF NOT EXISTS quien (m TEXT PRIMARY KEY, t INTEGER, mayor REAL, top10w REAL, exch REAL, pools REAL, mn TEXT, proy REAL)";
// proy (26/11): % en wallets del propio proyecto; mn: la mayor de ellas, «nombre|función» (Raydium|treasury), o null
// wallets con nombre de la lista del motor (src/known.js), leída de jsDelivr una vez al día: exchanges y custodios
// (0.8.3: Fireblocks) cuentan como «x»; las del propio proyecto (t: "project", con su función r) se guardan en
// est.exch.pj para decir de quién es la mayor wallet. Se vuelve a leer si aún no trae lo de la 0.8.3 (Bitget).
export function listaConocidas(txt) {
  const l = [], n = {}, pj = {};
  for (const x of txt.matchAll(/"([1-9A-HJ-NP-Za-km-z]{32,44})":\s*\{([^}]*)\}/g)) {
    const f = (k) => { const v = new RegExp(k + ':\\s*"([^"]+)"').exec(x[2]); return v ? v[1] : null; }, t = f("t"), nm = f("n");
    if (t === "exchange" || t === "custodian") { l.push(x[1]); if (nm) n[x[1]] = nm; }
    else if (t === "project" && nm) pj[x[1]] = [nm, f("r") || "treasury"];
  }
  return { l, n, pj };
}
async function exchangesConocidos(est, ahora) {
  if (est.exch && est.exch.n && est.exch.pj && est.exch.t > ahora - 864e5 && est.exch.l.includes("3RtJvxpkok13LGQsQ3Ye4QvCkbP3ioMpra7ccuf9XqsF")) return new Set(est.exch.l);
  // 5/12: el motor ya no sale a npm/jsDelivr; la lista va dentro del repo (tools/vendor, la pone empaquetar.mjs)
  let txt = ""; try { txt = fs.readFileSync(new URL("../vendor/solana-risk-engine/src/known.js", import.meta.url), "utf8"); } catch { txt = ""; }
  const k = listaConocidas(txt);
  if (k.l.length) est.exch = { t: ahora, l: k.l, n: k.n, pj: k.pj };
  return new Set(k.l.length ? k.l : (est.exch && est.exch.l) || []);
}
// Ballenas al momento (5/12): qué wallets de cada token vigilan los webhooks de Helius. De la foto de las 20 mayores
// cuentas: las 10 mayores wallets (w) y todas las del propio proyecto (j). Fuera exchanges y programas. Va a la tabla
// vigilo de D1 y el Worker se la pasa a Helius cada hora (con el tope de 3.000 wallets).
// 5/12 11:00: con cada wallet va su mayor CUENTA DEL TOKEN (c): el webhook vigila esa cuenta y no la wallet entera
// (vigilando la wallet, Helius cobraba todas sus transacciones de cualquier token: 63.000 créditos en 45 min)
export function vigilarDe(top, tipo, max = 10) {
  const por = {}, cta = {};
  for (const [c, n, d] of top || []) if (d && (tipo[d] === "w" || tipo[d] === "j")) {
    por[d] = (por[d] || 0) + Number(n);
    if (!cta[d] || Number(n) > cta[d][1]) cta[d] = [c, Number(n)];
  }
  const l = Object.entries(por).sort((a, b) => b[1] - a[1]);
  return [...l.filter(([d]) => tipo[d] === "w").slice(0, max).map(([d]) => [d, "w", cta[d][0]]), ...l.filter(([d]) => tipo[d] === "j").map(([d]) => [d, "j", cta[d][0]])];
}
export const VIG_SCHEMA = "CREATE TABLE IF NOT EXISTS vigilo (w TEXT, m TEXT, rol TEXT, t INTEGER, c TEXT, PRIMARY KEY (w, m))";
// dueño de cada cuenta de token (respuesta jsonParsed de getMultipleAccounts); las que no existen o no son de token, fuera
export function duenos(cuentas, valores) {
  const out = {};
  cuentas.forEach((c, i) => { const o = valores[i] && valores[i].data && valores[i].data.parsed && valores[i].data.parsed.info && valores[i].data.parsed.info.owner; if (o) out[c] = o; });
  return out;
}

// Historial de «Quién la tiene» y avisos de las 20 mayores cuentas (26/11; lo enseña el Escáner en Ballenas con
// /api/ballenas/<mint>). En cada foto de Helius se suma lo de cada dueño (wallets «w» y exchanges conocidos «x») y se
// compara con la foto anterior del mismo token (est.prev). Avisos, en % del total:
//   envio = una wallet bajó ≥ 2 puntos y un exchange subió al menos el 80 % de eso (dest = ese exchange);
//   baja  = una wallet bajó ≥ 2 puntos (a = null si ya no está entre las 20 mayores);
//   sube / entra = una wallet subió ≥ 2 puntos (entra = no estaba entre las 20 mayores).
//   Si sale o entra de las 20 mayores, solo se cuenta lo seguro: hasta la cuenta más pequeña de las 20 (lim), porque
//   fuera del top 20 no sabemos cuánto tiene (las de ~1 % entran y salen del borde y no son movimientos).
//   exch  = lo de todos los exchanges conocidos cambió ≥ 3 puntos.
// Los 3 mayores movimientos de wallet por foto, más el de exchanges. Se guarda para siempre (26/11, pedido del usuario:
// que el historial no se pierda; ~90 MB al año).
export const HIST_SCHEMA = ["CREATE TABLE IF NOT EXISTS quienh (m TEXT, t INTEGER, mayor REAL, top10w REAL, exch REAL, pools REAL, precio REAL, proy REAL, PRIMARY KEY (m, t))",
  "CREATE TABLE IF NOT EXISTS avisos (m TEXT, t INTEGER, k TEXT, w TEXT, de REAL, a REAL, dest TEXT, dn TEXT, tok REAL, precio REAL, PRIMARY KEY (m, t, k, w))",
  "CREATE INDEX IF NOT EXISTS avisos_mt ON avisos (m, t)"];
export function porDueno(top, tipo) {
  const o = { w: {}, x: {}, lim: 0 };
  // las del propio proyecto («j») también avisan si se mueven (la tesorería que manda tokens a un exchange importa)
  for (const [, n, d] of top || []) if (d && (tipo[d] === "w" || tipo[d] === "x" || tipo[d] === "j")) { const k = tipo[d] === "x" ? "x" : "w"; o[k][d] = (o[k][d] || 0) + Number(n); }
  if (top && top.length >= 20) o.lim = Math.min(...top.map((x) => Number(x[1]) || 0));
  return o;
}
export function avisosDe(ant, act, sup) {
  sup = Number(sup); if (!(sup > 0) || !ant || !act) return [];
  const pc = (n) => Math.round(n / sup * 1000) / 10, out = [];
  const subeX = Object.entries(act.x).map(([d, n]) => [d, n - (ant.x[d] || 0)]).sort((a, b) => b[1] - a[1])[0];
  for (const [d, n] of Object.entries(ant.w)) {
    const ya = act.w[d] || 0, baja = n - (d in act.w ? ya : act.lim || 0);
    if (baja / sup < 0.02) continue;
    const dest = subeX && subeX[1] >= baja * 0.8 ? subeX[0] : null;
    out.push({ k: dest ? "envio" : "baja", w: d, de: pc(n), a: d in act.w ? pc(ya) : null, dest, tok: baja });
  }
  for (const [d, n] of Object.entries(act.w)) {
    const sube = n - (d in ant.w ? ant.w[d] : ant.lim || 0);
    if (sube / sup >= 0.02) out.push({ k: d in ant.w ? "sube" : "entra", w: d, de: d in ant.w ? pc(ant.w[d]) : null, a: pc(n), dest: null, tok: sube });
  }
  const res = out.sort((a, b) => b.tok - a.tok).slice(0, 3);
  const sx = (o) => Object.values(o.x).reduce((a, b) => a + b, 0), xa = sx(ant), xb = sx(act);
  if (Math.abs(xb - xa) / sup >= 0.03) res.push({ k: "exch", w: "", de: pc(xa), a: pc(xb), dest: null, tok: xb - xa });
  return res;
}
// una foto de un token: fila del historial y sus avisos; deja la suma por dueño en est.prev para la siguiente
export function procesaFoto(est, m, t, top, sup, precio, tipo, nombres) {
  const q = quienDe(top, sup, tipo); if (!q) return null;
  est.prev = est.prev || {};
  const act = porDueno(top, tipo), av = avisosDe(est.prev[m], act, sup);
  est.prev[m] = act;
  const p = typeof precio === "number" && precio > 0 ? precio : null;
  return { h: [m, t, q.mayor, q.top10w, q.exch, q.pools, p, q.proy || 0],
    av: av.map((a) => [m, t, a.k, a.w, a.de, a.a, a.dest, a.dest ? (nombres[a.dest] || null) : null, Math.round(a.tok), p]) };
}
// INSERT con los valores escritos (direcciones de Solana, números y nombres de exchanges de known.js): así van cientos
// de filas por petición a la API de D1 (con parámetros, solo 100 por consulta). Solo filas cuyo mint es una dirección.
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function sqlVal(v) {
  if (v == null) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  return "'" + String(v).replace(/'/g, "''") + "'";
}
export function insertsHist(tabla, cols, filas, porLote = 300) {
  const out = [], ok = filas.filter((f) => B58.test(f[0]));
  for (let i = 0; i < ok.length; i += porLote)
    out.push({ sql: "INSERT INTO " + tabla + " (" + cols + ") VALUES " + ok.slice(i, i + porLote).map((f) => "(" + f.map(sqlVal).join(",") + ")").join(",") + " ON CONFLICT DO NOTHING" });
  return out;
}
async function historial(est, filas, tipo, ahora) {
  const nombres = (est.exch && est.exch.n) || {}, H = [], A = [];
  if (est.rehacer) { await d1({ sql: "DELETE FROM quienh" }).catch(() => {}); await d1({ sql: "DELETE FROM avisos" }).catch(() => {}); }
  const mete = (r) => { if (r) { H.push(r.h); A.push(...r.av); } };
  // la primera vez, lo que ya estaba en los .jsonl (fotos con dueño, desde el 25/11), en orden
  if (!est.histD1) {
    est.prev = {};
    const viejas = [];
    for (const fi of fs.readdirSync(SALIDA).filter((x) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(x)).sort())
      for (const l of fs.readFileSync(path.join(SALIDA, fi), "utf8").split("\n")) { if (!l) continue; const f = JSON.parse(l); if (f.top && f.supply && f.top.some((x) => x[2])) viejas.push(f); }
    viejas.sort((a, b) => a.t - b.t);
    for (const f of viejas) mete(procesaFoto(est, f.m, f.t, f.top, f.supply, f.dx && f.dx.precio, tipo, nombres));
  }
  for (const f of filas) if (f.top && f.supply) mete(procesaFoto(est, f.m, ahora, f.top, f.supply, f.dx && f.dx.precio, tipo, nombres));
  for (const sql of HIST_SCHEMA) await d1({ sql });
  if (!est.quienhProy) { await d1({ sql: "ALTER TABLE quienh ADD COLUMN proy REAL" }).catch(() => {}); est.quienhProy = 1; }
  for (const st of insertsHist("quienh", "m, t, mayor, top10w, exch, pools, precio, proy", H)) await d1(st);
  for (const st of insertsHist("avisos", "m, t, k, w, de, a, dest, dn, tok, precio", A)) await d1(st);
  // avisos guardados sin el nombre del exchange (el 26/11 la lista de nombres aún no estaba): se completan
  const dests = Object.keys(nombres).filter((d) => B58.test(d));
  if (dests.length) await d1({ sql: "UPDATE avisos SET dn = CASE dest " + dests.map((d) => "WHEN " + sqlVal(d) + " THEN " + sqlVal(nombres[d])).join(" ") + " END WHERE dn IS NULL AND dest IN (" + dests.map(sqlVal).join(",") + ")" });
  for (const m of Object.keys(est.prev)) if (!filas.some((f) => f.m === m)) delete est.prev[m];
  est.histD1 = est.histD1 || ahora;
  if (est.rehacer) { est.rehacer = false; est.histV = 4; }
  return [H.length, A.length, A.filter((a) => a[1] === ahora)];
}

async function main() {
  fs.mkdirSync(SALIDA, { recursive: true });
  const fEst = path.join(SALIDA, "estado.json");
  let est = {}; try { est = JSON.parse(fs.readFileSync(fEst, "utf8")); } catch {}
  est.ult = est.ult || {};
  const ahora = Date.now();
  // todos los tokens del Ecosistema de hoy que están en Solana (25/11; antes solo las memecoins): «Quién la tiene» y ballenas
  const eco = await json("https://solflag.com/datos/ecosistema.json");
  const LISTA = TOKENS.slice();
  const AP = { "DeFi": "defi", "Juegos": "juegos", "Activos tokenizados": "rwa", "IA": "ia", "Otros": "otros", "Apps y bots": "apps", "Meme": "meme" };
  for (const r of ((eco && eco.rows) || []).filter((r) => r.mint && !r.cad))
    if (!LISTA.some((t) => t[1] === r.mint)) LISTA.push([r.sym, r.mint, AP[r.ap] || "otros"]);
  // los más analizados en la web se siguen de forma FIJA (25/11; antes solo los 20 de las últimas 6 h y solo ballenas):
  // entra cada token del top 20 de pedidos de las últimas 6 h y se queda mientras alguien lo analice en 14 días (máx. 60)
  est.fijos = est.fijos || {};
  const nuevoFijo = new Set();
  if (D1) try {
    const r = await d1({ sql: "SELECT m FROM pedidos WHERE t1 > ? ORDER BY n DESC LIMIT 60", params: [ahora - 6 * 3600000] });
    const top = ((r[0] && r[0].results) || []).map((x) => x.m).filter((m) => !LISTA.some((t) => t[1] === m)).slice(0, 20);
    for (const m of top) { if (!est.fijos[m]) nuevoFijo.add(m); est.fijos[m] = ahora; }
  } catch (e) { console.log("pedidos:", e.message); }
  const fijos = Object.entries(est.fijos).filter(([, t]) => t > ahora - 14 * 864e5).sort((a, b) => b[1] - a[1]).slice(0, 60);
  est.fijos = Object.fromEntries(fijos);
  for (const [m] of fijos) if (!LISTA.some((t) => t[1] === m)) LISTA.push([null, m, "web"]);
  // 5/12: los extra hasta TOTAL_MAX (ver eligeExtra); la lista se rehace una vez por hora
  est.extraV = est.extraV || {};
  const base = new Set(LISTA.map((t) => t[1]));
  if (D1 && RPC && (!est.extraT || ahora - est.extraT >= EXTRA_CADA)) {
    const cand = (await candidatosExtra(ahora)).filter((m) => !base.has(m));
    let pc = [];
    for (let i = 0; i < cand.length; i += 30) { pc = pc.concat((await json("https://api.dexscreener.com/tokens/v1/solana/" + cand.slice(i, i + 30).join(","))) || []); await espera(300); }
    est.extraL = eligeExtra(est.extraV, pools(pc, cand), base, ahora, TOTAL_MAX - LISTA.length);
    est.extraT = ahora;
    console.log(`extra: ${cand.length} candidatos · ${Object.keys(est.extraV).length} cumplen (o cumplieron hace < ${EXTRA_DIAS} días) · ${est.extraL.length} entran`);
  }
  const XTRA = new Set((est.extraL || []).filter((m) => !base.has(m)).slice(0, Math.max(0, TOTAL_MAX - LISTA.length)));
  for (const m of XTRA) LISTA.push([null, m, "extra"]);
  const mints = LISTA.map((t) => t[1]);
  // 1) DexScreener: hasta 30 tokens por petición
  let pares = [];
  for (let i = 0; i < mints.length; i += 30) pares = pares.concat((await json("https://api.dexscreener.com/tokens/v1/solana/" + mints.slice(i, i + 30).join(","))) || []);
  const P = pools(pares, mints);
  for (const t of LISTA) if (!t[0]) { const x = pares.find((p) => p && p.baseToken && p.baseToken.address === t[1]); t[0] = (x && x.baseToken.symbol) || null; }
  // GeckoTerminal con tope de 6 min por vuelta (25/11: con 93 tokens una vuelta llegó a 12 min y GitHub la canceló; sus 429
  // desde GitHub alargan cada llamada): primero los pools con más volumen en la última hora; lo que no dé tiempo, la siguiente vuelta
  const vh = (m) => (P[m] && P[m].vol && P[m].vol.h1) || 0;
  LISTA.sort((x, y) => vh(y[1]) - vh(x[1]));
  const finGT = Date.now() + 6 * 60000;
  // 2) Helius a su ritmo (27/11): ver motivoFoto
  est.foto = est.foto || {}; est.sup = est.sup || {}; est.mov = est.mov || {}; est.liq0 = est.liq0 || {}; est.qAnt = est.qAnt || {};
  const filas = [], porMint = {}, motivos = {};
  let nFotos = 0, nSup = 0;
  for (const [sym, m, ap] of LISTA) {
    const p = P[m] || null, f = { t: ahora, sym, m, ap, dx: p };
    if (p && p.pool && ap !== "extra" && !quieto(p) && Date.now() < finGT) {
      const j = await json("https://api.geckoterminal.com/api/v2/networks/solana/pools/" + p.pool + "/trades?trade_volume_in_usd_greater_than=" + minUsd(m));
      const ops = nuevas(j && j.data, est.ult[p.pool] || (nuevoFijo.has(m) ? 0 : ahora - 3600000), m);
      if (j) { f.ops = ops; porMint[m] = ops; if (ops.length) est.ult[p.pool] = ops[ops.length - 1].t; else if (!est.ult[p.pool]) est.ult[p.pool] = ahora - 3600000; }
      await espera(2200);   // GeckoTerminal: 30 por minuto
    }
    const motivo = RPC && nFotos < FOTOS_MAX && m !== SOL ? motivoFoto(est.foto[m], est.mov[m], p, f.ops, est.liq0[m], ahora) : null;
    if (motivo) {
      const supViejo = !est.sup[m] || ahora - est.sup[m].t > SUP_EDAD;
      const [big, sup] = await Promise.all([rpc("getTokenLargestAccounts", [m]), supViejo ? rpc("getTokenSupply", [m]) : null]);
      if (sup && sup.value) { est.sup[m] = { v: sup.value.uiAmountString, t: ahora }; nSup++; }
      if (big && big.value && est.sup[m]) {
        f.top = big.value.map((x) => [x.address, x.uiAmountString]); f.supply = est.sup[m].v;
        est.foto[m] = ahora; if (p) est.liq0[m] = p.liq; nFotos++; motivos[motivo] = (motivos[motivo] || 0) + 1;
      }
    }
    filas.push(f);
  }
  // 3) de quién es cada una de las 20 mayores cuentas: solo las que no estaban ya en estado.json (getMultipleAccounts, 100 por petición)
  est.duenos = est.duenos || {};
  const faltan = [...new Set(filas.flatMap((f) => (f.top || []).map((x) => x[0])))].filter((c) => !(c in est.duenos));
  for (let i = 0; i < faltan.length; i += 100) {
    const lote = faltan.slice(i, i + 100), r = await rpc("getMultipleAccounts", [lote, { encoding: "jsonParsed" }]);
    if (r && r.value) Object.assign(est.duenos, duenos(lote, r.value));
  }
  for (const f of filas) if (f.top) f.top = f.top.map(([c, n]) => [c, n, est.duenos[c] || null]);
  // 3b) qué es cada dueño: exchange conocido, wallet (cuenta del System Program) o programa; solo los que no sabíamos
  est.tipo = est.tipo || {};
  const hayFoto = nFotos > 0;
  const EXCH = hayFoto ? await exchangesConocidos(est, ahora) : new Set();
  const nuevosD = [...new Set(filas.flatMap((f) => (f.top || []).map((x) => x[2]).filter(Boolean)))].filter((d) => !(d in est.tipo));
  for (let i = 0; i < nuevosD.length; i += 100) {
    const lote = nuevosD.slice(i, i + 100), r = await rpc("getMultipleAccounts", [lote, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
    if (r && r.value) lote.forEach((d, k) => { const a = r.value[k]; est.tipo[d] = (!a || a.owner === "11111111111111111111111111111111") && isOnCurve(d) ? "w" : "p"; });
  }
  // 26/11: las cuentas fuera de la curva (Raydium Authority V4, Meteora Pool Authority, bóvedas de Squads…) son del System
  // Program pero no son de nadie: programa. Una vez, se corrigen las que ya estaban guardadas como wallet; y cuando la lista
  // del motor ya trae los exchanges nuevos (0.8.2: Gate, Binance, Robinhood, Bybit, Kraken, MEXC), se rehace el historial
  // de «quién la tiene» y sus avisos con los tipos buenos (el 26/11 salió un aviso de Gate moviendo a Gate).
  if (est.tipoV !== 2) { for (const [d, t] of Object.entries(est.tipo)) if (t === "w" && !isOnCurve(d)) est.tipo[d] = "p"; est.tipoV = 2; }
  if (hayFoto && est.histV !== 4 && EXCH.has("3RtJvxpkok13LGQsQ3Ye4QvCkbP3ioMpra7ccuf9XqsF")) { est.histD1 = null; est.rehacer = true; }   // 0.8.3 + «del proyecto» aparte: rehacer
  const PJT = (est.exch && est.exch.pj) || {};
  const tipo = {}; for (const [d, t] of Object.entries(est.tipo)) tipo[d] = EXCH.has(d) ? "x" : PJT[d] && t === "w" ? "j" : t;
  const quien = filas.map((f) => f.top && f.supply ? [f.m, quienDe(f.top, f.supply, tipo)] : null).filter((x) => x && x[1]);
  // los que se mueven se miran más a menudo (cada 2 h durante MOV_DIAS días); los tranquilos, cada 8 h
  for (const [m, q] of quien) { if (cambioQuien(est.qAnt[m], q)) est.mov[m] = ahora; est.qAnt[m] = [q.mayor, q.top10w, q.exch, q.proy || 0]; }
  for (const [k, t] of Object.entries(est.ult)) if (t < ahora - 7 * 864e5) delete est.ult[k];   // pools que ya no se miran
  // la primera vez, también lo que ya estaba en los .jsonl (desde el 24/11)
  if (D1 && !est.opsD1) for (const fi of fs.readdirSync(SALIDA).filter((x) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(x)))
    for (const l of fs.readFileSync(path.join(SALIDA, fi), "utf8").split("\n")) { if (!l) continue; const f = JSON.parse(l); if (f.ops && f.ops.length) porMint[f.m] = (porMint[f.m] || []).concat(f.ops); }
  let enD1 = 0;
  if (D1) try {
    for (const sql of OPS_SCHEMA) await d1({ sql });
    for (const [m, ops] of Object.entries(porMint)) for (const st of opsInsert(m, ops)) { await d1(st); }
    enD1 = Object.values(porMint).reduce((s, o) => s + o.length, 0);
    est.opsD1 = est.opsD1 || ahora;
  } catch (e) { console.log("ops:", e.message); }
  if (D1 && quien.length) try {
    await d1({ sql: QUIEN_SCHEMA });
    if (!est.quienMn) { await d1({ sql: "ALTER TABLE quien ADD COLUMN mn TEXT" }).catch(() => {}); est.quienMn = 1; }
    if (!est.quienProy) { await d1({ sql: "ALTER TABLE quien ADD COLUMN proy REAL" }).catch(() => {}); est.quienProy = 1; }
    const PJ = (est.exch && est.exch.pj) || {};
    for (let i = 0; i < quien.length; i += 12) { const l = quien.slice(i, i + 12);
      await d1({ sql: "INSERT INTO quien (m, t, mayor, top10w, exch, pools, mn, proy) VALUES " + l.map(() => "(?,?,?,?,?,?,?,?)").join(",") + " ON CONFLICT(m) DO UPDATE SET t=excluded.t, mayor=excluded.mayor, top10w=excluded.top10w, exch=excluded.exch, pools=excluded.pools, mn=excluded.mn, proy=excluded.proy",
        params: l.flatMap(([m, q]) => [m, ahora, q.mayor, q.top10w, q.exch, q.pools, q.jo && PJ[q.jo] ? PJ[q.jo].join("|") : null, q.proy || 0]) }); }
  } catch (e) { console.log("quien:", e.message); }
  // ballenas al momento: solo los tokens cuya lista cambió desde la última vez
  let nVig = 0;
  if (D1) try {
    est.vig = est.vig || {}; await d1({ sql: VIG_SCHEMA });
    if (!est.vigC) { await d1({ sql: "ALTER TABLE vigilo ADD COLUMN c TEXT" }).catch(() => {}); est.vigC = 1; est.vig = {}; }
    for (const f of filas) if (f.top && f.ap !== "extra") {   // 5/12: los extra no van al webhook (se cobra por cuenta vigilada)
      const l = vigilarDe(f.top, tipo), k = l.map((x) => x.join(":")).join(",");
      if (!l.length || est.vig[f.m] === k) continue;
      await d1({ sql: "DELETE FROM vigilo WHERE m = ?", params: [f.m] });
      await d1({ sql: "INSERT INTO vigilo (w, m, rol, t, c) VALUES " + l.map(() => "(?,?,?,?,?)").join(","), params: l.flatMap(([w, r, c]) => [w, f.m, r, ahora, c]) });
      est.vig[f.m] = k; nVig++;
    }
  } catch (e) { console.log("vigilo:", e.message); }
  let hist = null;
  if (D1 && hayFoto) try { hist = await historial(est, filas, tipo, ahora); } catch (e) { console.log("historial:", e.message); }
  try { await radar(est, ahora, eco, pares, hist ? hist[2] : [], tipo); } catch (e) { console.log("radar:", e.message); }
  const dia = new Date(ahora).toISOString().slice(0, 10);
  // los extra solo cuando tienen foto (cada 15 min con sus cifras de DexScreener serían ~35.000 líneas más al día)
  fs.appendFileSync(path.join(SALIDA, dia + ".jsonl"), filas.filter((f) => f.ap !== "extra" || f.top).map((f) => JSON.stringify(f)).join("\n") + "\n");
  // lo guardado de tokens que ya no se siguen, fuera a los 7 días de su última foto
  const sigo = new Set(mints);
  for (const m of Object.keys(est.foto)) if (!sigo.has(m) && est.foto[m] < ahora - 7 * 864e5) for (const k of ["foto", "sup", "mov", "liq0", "qAnt", "vig"]) if (est[k]) delete est[k][m];
  est.ultima = ahora;
  fs.writeFileSync(fEst, JSON.stringify(est));
  console.log(`recogida: ${filas.length} tokens · ${filas.filter((f) => f.dx).length} con pool · ${filas.reduce((s, f) => s + (f.ops ? f.ops.length : 0), 0)} operaciones grandes nuevas · Helius: ${nFotos} fotos (${Object.entries(motivos).map(([k, n]) => k + " " + n).join(", ") || "ninguna"}), ${nSup} supply · ${fijos.length} fijos de la web (${nuevoFijo.size} nuevos) · ${enD1} operaciones a D1 · quién la tiene: ${quien.length} (${XTRA.size} extra) · vigilo: ${nVig}${hist ? ` · historial ${hist[0]} fotos, ${hist[1]} avisos` : ""}`);
}
// Radar del canal t.me/SolFlagRadar (27/11, radar.mjs): ballenas, volumen, uso real, novedades y resumen de las 21:00.
// Sin RADAR_TELEGRAM_TOKEN no hace nada; con RADAR_PRUEBA=1 solo escribe en el log lo que mandaría.
const EXTRA = { MEFNBXixkEbait3xn9bkm8WsJzXtVsaJEn4c8Sam21u: "Magic Eden", TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6: "Tensor", SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: "Seeker" };
const RADAR_DESDE = Date.UTC(2026, 10, 28, 8, 0);
async function radar(est, ahora, eco, pares, avNuevos, tipo) {
  const TOK = process.env.RADAR_TELEGRAM_TOKEN, CHAT = process.env.RADAR_TELEGRAM_CHAT || "@SolFlagRadar", prueba = process.env.RADAR_PRUEBA === "1";
  if (!TOK && !prueba) return;
  if (ahora < RADAR_DESDE && !prueba) return;   // empieza el sábado 28/11 a las 9:00 de Madrid (decidido 27/11)
  const st = est.radar2 = est.radar2 || {};
  const info = {};
  for (const [sym, m, ap] of TOKENS) { const r = ((eco && eco.rows) || []).find((x) => x.mint === m); info[m] = { sym, n: (r && r.n) || EXTRA[m] || sym, ap }; }
  // 5/12: ballenas al momento (webhook) con 15 min de retraso; para los tokens que ya vigila el webhook no se repiten los
  // avisos de la foto de cada 2 h
  let rm = null;
  try { rm = await json("https://api.solflag.com/api/hook/radar?desde=" + (st.movDesde || ahora - 30 * 60000)); } catch (e) { console.log("radar movs:", e.message); }
  const cub = new Set((rm && rm.cubiertos) || []);
  const cands = avisosBallenas((avNuevos || []).filter((x) => !cub.has(x[0])), info, tipo, (est.exch && est.exch.pj) || {});
  if (rm && rm.movs) { cands.push(...avisosMovs(rm.movs, info, (est.exch && est.exch.pj) || {})); st.movDesde = rm.hasta; }
  const normal = await json("https://solflag.com/datos/normal.json");
  const top = volumenes(normal, pares, info);
  for (const t of top.filter((x) => x.x >= 3)) {
    let ops = [];
    if (D1) try { const r = await d1({ sql: "SELECT t, sell, usd FROM ops WHERE m = ? AND t > ?", params: [t.m, ahora - 864e5] }); ops = ((r[0] && r[0].results) || []).map((o) => [o.t, o.sell, o.usd]); } catch {}
    cands.push(avisoVolumen(t, ops));
  }
  // una vez al día, con el Ecosistema nuevo (sale a las ~07:45 de Madrid)
  if (eco && eco.fecha && st.diario !== eco.fecha && madrid(ahora).hora >= 9) {
    st.diario = eco.fecha;
    cands.push(...avisosDiarios(eco, await json("https://solflag.com/datos/perfiles.json"), ahora));
  }
  // 6/12: lanzamientos de las últimas 6 h: ¿de dónde viene el dinero? (/api/origen calcula una vez y guarda). La liquidez
  // (≥ 20 k$, o ≥ 30 k$ de capitalización si sigue en la curva) se mira AHORA en DexScreener, solo en los que tienen el dinero de una wallet en serie: al analizarlos casi
  // ninguno llega (el 6/12, 11 de ~200 en 12 h)
  if (D1) try {
    const r = await d1({ sql: "SELECT m, t, liq, cr, fu FROM lanz WHERE t > ? AND fu IS NOT NULL ORDER BY t DESC LIMIT 25", params: [ahora - 6 * 3600e3] });
    const L = ((r[0] && r[0].results) || []).filter((l) => !(st.k && st.k["o:" + l.m] && ahora - st.k["o:" + l.m] < ESPERA.o));
    for (const l of L) {
      const o = await json("https://api.solflag.com/api/origen/" + l.fu);
      if (!o || !o.fu || o.exch || !(o.resolved >= 5)) continue;
      const tk = await json("https://api.solflag.com/api/token/" + l.m);
      const dx = await json("https://api.dexscreener.com/tokens/v1/solana/" + l.m);
      const p = Array.isArray(dx) && dx[0];
      const a = avisoOrigen(Object.assign({}, l, { sym: p && p.baseToken && p.baseToken.symbol, liq: (p && p.liquidity && p.liquidity.usd) || 0, mc: (p && (p.marketCap || p.fdv)) || 0 }), tk && tk.behind, o);
      if (a) cands.push(a);
    }
  } catch (e) { console.log("radar origen:", e.message); }
  const msgs = elegir(cands, st, ahora);
  const res = resumenDia(st, top, ahora); if (res) msgs.push(res);
  for (const msg of msgs) {
    if (prueba) { console.log("RADAR (prueba): " + JSON.stringify(msg.botones || []) + "\n" + msg.text + "\n"); continue; }
    try { await enviarTG(TOK, CHAT, msg); await espera(1500); } catch (e) { console.log("::warning::Radar: " + e.message); }
  }
  if (msgs.length) console.log("radar: " + msgs.length + " mensajes");
}
if (import.meta.url === "file://" + process.argv[1] || process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
