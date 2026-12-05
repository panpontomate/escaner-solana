// Registro ligero de lanzamientos (3/12/2026, para el plan de pago de Helius): TODAS las creaciones de Pump.fun
// (~64.000 al día), no solo las ~1.600 que analiza el recolector con el motor. Por cada token: quién lo creó, quién
// pagó, cuándo y su símbolo; a las 24 h, si sigue vivo (DexScreener, gratis, 30 tokens por petición).
// Coste en Helius: getTransactionsForAddress, 10 créditos por cada 100 creaciones (~6.400 al día).
//   node tools/ligero/ligero.mjs            → lee, guarda en D1 y resuelve las de hace 24 h
//   PRUEBA=1 node tools/ligero/ligero.mjs  → solo lee y cuenta, sin tocar D1 (MINUTOS=15 por defecto)
// Necesita SOLANA_RPC (Helius) y, para guardar, CF_API_TOKEN, CF_ACCOUNT_ID y CF_D1_ID.
import { PUMP_AUTORIDAD, filaPump } from "./pump.mjs";
import { OTRAS, ENCENDIDAS, filaOtra } from "./otras.mjs";

export const COLS = ["m", "t", "plat", "cr", "py", "sym"];
export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS lanzl (m TEXT PRIMARY KEY, t INTEGER, plat TEXT, cr TEXT, py TEXT, sym TEXT, dead24 INTEGER, mc24 INTEGER)",
  "CREATE INDEX IF NOT EXISTS lanzl_cr ON lanzl (cr, t)",
  "CREATE INDEX IF NOT EXISTS lanzl_py ON lanzl (py, t)",
  "CREATE INDEX IF NOT EXISTS lanzl_t ON lanzl (t)"
];
export const DEAD_MCAP = 10000;          // como el recolector: por debajo de 10.000 $ a las 24 h cuenta como muerto
export const PAGINAS_MAX = 150;          // por ejecución: 15.000 creaciones como mucho (1.500 créditos)
export const RESOLVER_MAX = 3000;        // tokens que se miran a las 24 h por ejecución (100 peticiones a DexScreener)
const DAY = 86400000;

// INSERT OR IGNORE en trozos (D1 acepta 100 valores por consulta)
export function inserts(rows) {
  const per = Math.floor(100 / COLS.length), out = [];
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    out.push({ sql: "INSERT OR IGNORE INTO lanzl (" + COLS.join(",") + ") VALUES " + part.map(() => "(" + COLS.map(() => "?").join(",") + ")").join(","),
      params: part.flatMap((r) => COLS.map((c) => r[c] === undefined ? null : r[c])) });
  }
  return out;
}

// Resultado a las 24 h de un lote: la mayor capitalización entre sus pares; sin pares = muerto. ms = mints, o
// [{m, plat}]: en DBC y LaunchLab los tokens NACEN valiendo ~20.000 $, así que ahí además hace falta algo de movimiento
// (≥ VIVO_VOL6 $ en las últimas 6 h) para contar como vivo
export const VIVO_VOL6 = 500;
export function resultado(pairs, ms) {
  return ms.map((x) => {
    const m = x.m || x, ps = pairs.filter((p) => p && p.baseToken && p.baseToken.address === m);
    const mc = ps.reduce((s, p) => Math.max(s, p.marketCap || p.fdv || 0), 0);
    const vol6 = ps.reduce((s, p) => s + ((p.volume && p.volume.h6) || 0), 0);
    const vivo = mc >= DEAD_MCAP && (!x.plat || x.plat === "pump_fun" || vol6 >= VIVO_VOL6);
    return { m, dead24: vivo ? 0 : 1, mc24: Math.round(mc) };
  });
}

async function rpc(url, method, params) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (r.status === 429) { await new Promise((o) => setTimeout(o, 2000 * (i + 1))); continue; }
    const j = await r.json();
    if (j.error) throw new Error(method + ": " + JSON.stringify(j.error).slice(0, 160));
    return j.result;
  }
  throw new Error(method + ": 429 seguido");
}

// Todas las creaciones desde `desde` (segundos), de la más nueva hacia atrás. plat = "pump_fun" (lee su autoridad de
// mint: solo creaciones) o una de OTRAS (lee todo el programa y se queda con las creaciones)
export async function leerCreaciones(url, desde, paginasMax = PAGINAS_MAX, plat = "pump_fun") {
  const filas = [], dir = plat === "pump_fun" ? PUMP_AUTORIDAD : OTRAS[plat].id;
  let token, paginas = 0;
  do {
    const res = await rpc(url, "getTransactionsForAddress", [dir, { transactionDetails: "full", sortOrder: "desc", limit: 100,
      encoding: "jsonParsed", maxSupportedTransactionVersion: 1, filters: { blockTime: { gte: desde }, status: "succeeded" }, ...(token ? { paginationToken: token } : {}) }]);
    paginas++;
    for (const tx of res.data || []) { const f = plat === "pump_fun" ? filaPump(tx) : filaOtra(tx, plat); if (f) filas.push(f); }
    token = res.paginationToken;
  } while (token && paginas < paginasMax);
  return { filas, paginas, completo: !token };
}

async function d1(cfg, st) {
  const r = await fetch(cfg.url, { method: "POST", headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" }, body: JSON.stringify(Array.isArray(st) ? { batch: st } : st) });   // varias consultas van en { batch } (una lista suelta da 400)
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.success) throw new Error("D1 " + r.status + ": " + JSON.stringify((j && j.errors) || "").slice(0, 200));
  return j.result;
}

async function main() {
  const url = process.env.SOLANA_RPC, prueba = process.env.PRUEBA === "1", now = Date.now();
  if (!url) { console.log("Falta SOLANA_RPC"); return; }
  const cfg = !prueba && process.env.CF_API_TOKEN && process.env.CF_ACCOUNT_ID && process.env.CF_D1_ID ? {
    url: "https://api.cloudflare.com/client/v4/accounts/" + process.env.CF_ACCOUNT_ID + "/d1/database/" + process.env.CF_D1_ID + "/query", token: process.env.CF_API_TOKEN } : null;
  const base = Math.floor(now / 1000) - 60 * (+process.env.MINUTOS || 15), ult = {};
  if (cfg) {
    for (const sql of SCHEMA) await d1(cfg, { sql });
    for (const r of (await d1(cfg, { sql: "SELECT plat, MAX(t) AS t FROM lanzl GROUP BY plat" }))[0].results) ult[r.plat] = r.t;
  }
  // cada lanzadera desde su última creación guardada (30 s de solape; nunca más de 6 h atrás)
  const log = { leidas: 0, paginas: 0, creditos: 0, completo: true };
  for (const plat of ["pump_fun", ...ENCENDIDAS()]) {
    const desde = ult[plat] ? Math.max(Math.floor(ult[plat] / 1000) - 30, Math.floor(now / 1000) - 6 * 3600) : base;
    const { filas, paginas, completo } = await leerCreaciones(url, desde, PAGINAS_MAX, plat);
    log[plat] = filas.length + " en " + paginas + " páginas"; log.leidas += filas.length; log.paginas += paginas; log.creditos += paginas * 10; log.completo = log.completo && completo;
    if (cfg) for (const st of inserts(filas)) await d1(cfg, st);
  }
  // resultado a las 24 h
  if (cfg) {
    const pend = (await d1(cfg, { sql: "SELECT m, plat FROM lanzl WHERE dead24 IS NULL AND t < ? ORDER BY t LIMIT ?", params: [now - DAY, RESOLVER_MAX] }))[0].results.map((r) => ({ m: r.m, plat: r.plat }));
    let resueltos = 0;
    for (let i = 0; i < pend.length; i += 30) {
      const part = pend.slice(i, i + 30);
      const r = await fetch("https://api.dexscreener.com/tokens/v1/solana/" + part.map((x) => x.m).join(",")).catch(() => null);
      if (!r || !r.ok) { await new Promise((o) => setTimeout(o, 3000)); continue; }   // sin respuesta: se reintenta en la siguiente
      const pairs = await r.json().catch(() => null);
      if (!Array.isArray(pairs)) continue;
      const res = resultado(pairs, part);
      await d1(cfg, res.map((x) => ({ sql: "UPDATE lanzl SET dead24 = ?, mc24 = ? WHERE m = ?", params: [x.dead24, x.mc24, x.m] })));
      resueltos += res.length;
      await new Promise((o) => setTimeout(o, 250));
    }
    log.resueltos = resueltos; log.pendientes24h = pend.length - resueltos;
  }
  console.log(JSON.stringify(log));
}

import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
