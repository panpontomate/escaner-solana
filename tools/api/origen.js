// Origen de las wallets (6/12/2026): quién mandó el PRIMER SOL a una wallet, mirado en la cadena con nuestro método
// (prueba con 100 wallets en tools/origen-prueba: 90 de 100 iguales a funded-by de Helius, ~4 créditos por wallet en
// vez de 100). La primera entrada de SOL no cambia nunca: cada wallet se calcula UNA vez y se guarda en D1 (tabla origen).
//
// · GET /api/origen/<wallet>: quién le dio los fondos a esa wallet y qué ha hecho esa otra en el registro (para «Quién
//   está detrás»: la wallet que dio los fondos al creador, ¿de dónde sacó ella el dinero?).
// · GET /api/origen-top/<mint>: de dónde sacaron el SOL las 20 mayores cuentas (solo tokens que sigue la recogida), y
//   los grupos: 2 o más de ellas con el mismo financiador que NO es un exchange.
//
// Todo va en lotes de JSON-RPC (Helius los acepta): pocas llamadas del Worker aunque sean 20 wallets.
import { knownWallet } from "solana-risk-engine";

export const ORIGEN_SCHEMA = [
  // fu: quien mandó el primer SOL ('' = no hay entrada de SOL en sus 5 transacciones más antiguas)
  "CREATE TABLE IF NOT EXISTS origen (w TEXT PRIMARY KEY, fu TEXT, t INTEGER)",
  // nombres de Helius (batch-identity, 100 créditos por petición): solo de financiadores repetidos; '' = sin nombre
  "CREATE TABLE IF NOT EXISTS nombres (w TEXT PRIMARY KEY, nm TEXT, cat TEXT, t INTEGER)"
];
export const SISTEMA = "11111111111111111111111111111111";
export const VIEJAS = 5;            // transacciones más antiguas que se miran buscando la entrada de SOL
export const PAGINAS = 3;           // páginas de 1.000 firmas antes de pedir getTransactionsForAddress (10 créditos)
export const COSTE_GTFA = 10;

// nombre de un exchange (o custodio) de la lista revisada a mano del motor, o null
export const exchDe = (a) => { const k = a && knownWallet(a); return k && (k.t === "exchange" || k.t === "custodian") ? k.n || "exchange" : null; };

// quién mandó SOL a «addr» en esta transacción (instrucciones de sistema, también las internas); la mayor si hay varias
export function fuente(tx, addr) {
  if (!tx || !tx.transaction || !tx.meta) return null;
  const ins = (tx.transaction.message.instructions || []).concat(...(tx.meta.innerInstructions || []).map((x) => x.instructions || []));
  let best = null;
  for (const i of ins) {
    const p = i && i.parsed;
    if (!p || i.program !== "system" || typeof p !== "object") continue;
    const inf = p.info || {};
    const a = p.type === "createAccount" || p.type === "createAccountWithSeed" ? inf.newAccount : (p.type === "transfer" || p.type === "transferWithSeed") ? inf.destination : null;
    if (a === addr && inf.source && inf.source !== addr && inf.lamports > 0 && (!best || inf.lamports > best.l)) best = { s: inf.source, l: inf.lamports };
  }
  return best && best.s;
}

// un lote de JSON-RPC; devuelve los «result» en el mismo orden (null si falló esa)
export async function lote(env, reqs, fetchFn, gasto) {
  if (!reqs.length) return [];
  const out = new Array(reqs.length).fill(null);
  for (let i = 0; i < reqs.length; i += 50) {
    const parte = reqs.slice(i, i + 50);
    const body = JSON.stringify(parte.map((r, k) => ({ jsonrpc: "2.0", id: i + k, method: r[0], params: r[1] })));
    let j = null;
    for (let n = 0; n < 2 && !Array.isArray(j); n++)
      j = await fetchFn(env.SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" }, body }).then((x) => x.ok ? x.json() : null).catch(() => null);
    parte.forEach((r) => { gasto.c += r[0] === "getTransactionsForAddress" ? COSTE_GTFA : 1; gasto.n++; });
    if (Array.isArray(j)) j.forEach((x) => { if (x && typeof x.id === "number" && x.result !== undefined) out[x.id] = x.result; });
  }
  return out;
}

// primera entrada de SOL de varias wallets: {w: fuente | '' (no hay) | undefined (el RPC no contestó)}
export async function primeraEntrada(env, ws, fetchFn, gasto) {
  const res = {}, viejas = {}, pend = ws.slice(), antes = {}, ult = {};
  for (let pag = 0; pag < PAGINAS && pend.length; pag++) {
    const r = await lote(env, pend.map((w) => ["getSignaturesForAddress", [w, antes[w] ? { limit: 1000, before: antes[w] } : { limit: 1000 }]]), fetchFn, gasto);
    const sigue = [];
    pend.forEach((w, i) => {
      const s = r[i];
      if (!Array.isArray(s)) return;                       // sin respuesta: se queda sin dato esta vez
      if (s.length === 1000) { antes[w] = s[999].signature; ult[w] = s; sigue.push(w); return; }
      if (!s.length && !antes[w]) { res[w] = ""; return; }   // wallet sin transacciones
      viejas[w] = (s.length ? s : ult[w]).slice(-VIEJAS).reverse().map((x) => x.signature);
    });
    pend.length = 0; pend.push(...sigue);
  }
  if (pend.length) {
    const r = await lote(env, pend.map((w) => ["getTransactionsForAddress", [w, { transactionDetails: "signatures", sortOrder: "asc", limit: VIEJAS }]]), fetchFn, gasto);
    pend.forEach((w, i) => { const d = r[i] && r[i].data; if (Array.isArray(d)) viejas[w] = d.map((x) => x.signature); });
  }
  // de la más vieja hacia delante, todas las wallets a la vez
  for (let k = 0; k < VIEJAS; k++) {
    const q = Object.keys(viejas).filter((w) => res[w] === undefined && viejas[w][k]);
    if (!q.length) break;
    const r = await lote(env, q.map((w) => ["getTransaction", [viejas[w][k], { maxSupportedTransactionVersion: 0, encoding: "jsonParsed", commitment: "confirmed" }]]), fetchFn, gasto);
    q.forEach((w, i) => { const s = fuente(r[i], w); if (s) res[w] = s; });
  }
  Object.keys(viejas).forEach((w) => { if (res[w] === undefined) res[w] = ""; });
  return res;
}

async function anotarGasto(db, ahora, gasto) {
  if (!db || !gasto.c) return;
  try {
    await db.prepare("INSERT INTO gastoh (d, p, m, n, c) VALUES (?, 'origen', 'rpc', ?, ?) ON CONFLICT(d, p, m) DO UPDATE SET n = n + excluded.n, c = c + excluded.c")
      .bind(new Date(ahora).toISOString().slice(0, 10), gasto.n, gasto.c).run();
  } catch (e) { /* el contador no corta nada */ }
}

// orígenes de varias wallets: lo guardado en D1 y, lo que falte, calculado ahora y guardado. {w: fuente | ''}
export async function origenes(env, ws, fetchFn, ahora, gasto) {
  const db = env.DB, out = {}, u = [...new Set(ws)];
  for (let i = 0; i < u.length; i += 90) {
    const p = u.slice(i, i + 90);
    const rs = (await db.prepare("SELECT w, fu FROM origen WHERE w IN (" + p.map(() => "?").join(",") + ")").bind(...p).all()).results || [];
    rs.forEach((r) => { out[r.w] = r.fu || ""; });
  }
  const falta = u.filter((w) => out[w] === undefined);
  if (falta.length && env.SOLANA_RPC) {
    const nuevo = await primeraEntrada(env, falta, fetchFn, gasto);
    const st = Object.keys(nuevo).filter((w) => nuevo[w] !== undefined).map((w) => { out[w] = nuevo[w]; return db.prepare("INSERT OR REPLACE INTO origen (w, fu, t) VALUES (?, ?, ?)").bind(w, nuevo[w], ahora); });
    if (st.length) await db.batch(st);
  }
  await anotarGasto(db, ahora, gasto);
  return out;
}

// exchanges, y también puentes (Relay Solver) y cuentas de spam: no son una persona detrás de lanzamientos (6/12)
const esCex = (x) => !!x && /exchange|bridge|spam/i.test(x.cat || "");

// lo que ha hecho una wallet como financiadora en el registro (todos sus lanzamientos, no solo los de antes)
export async function comoFinanciador(db, w) {
  const r = await db.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT cr) AS cr, SUM(dead24 IS NOT NULL) AS resolved, SUM(dead24 = 1) AS dead24 FROM lanz WHERE fu = ?").bind(w).first() || {};
  return { n: r.n || 0, creadores: r.cr || 0, resolved: r.resolved || 0, dead24: r.dead24 || 0 };
}

// GET /api/origen/<wallet>
export async function origenDe(env, w, fetchFn, ahora) {
  const gasto = { n: 0, c: 0 };
  const o = await origenes(env, [w], fetchFn, ahora, gasto);
  const fu = o[w];
  if (fu === undefined) return null;                       // el RPC no contestó: no se guarda en la caché
  if (!fu) return { w: w, fu: null };
  let ex = exchDe(fu);
  const f = ex ? null : await comoFinanciador(env.DB, fu);
  // 6/12: muchos «financiadores en serie» son exchanges que no están en la lista del motor (MoonPay, Coinbase,
  // FixedFloat, Gemini…): con 3 lanzamientos o más se pregunta su nombre a Helius (se guarda) antes de señalarla
  if (f && f.n >= 3) { const nm = (await nombres(env, [fu], fetchFn, ahora))[fu]; if (esCex(nm)) ex = nm.nm; }
  return Object.assign({ w: w, fu: fu, exch: ex }, ex ? {} : f);
}

// nombres de Helius de unas pocas direcciones (batch-identity, 100 créditos por petición), guardados en D1
export async function nombres(env, ws, fetchFn, ahora) {
  const db = env.DB, out = {};
  if (!ws.length) return out;
  const rs = (await db.prepare("SELECT w, nm, cat FROM nombres WHERE w IN (" + ws.map(() => "?").join(",") + ")").bind(...ws).all()).results || [];
  rs.forEach((r) => { out[r.w] = { nm: r.nm || "", cat: r.cat || "" }; });
  const falta = ws.filter((w) => !out[w]), key = (String(env.SOLANA_RPC || "").match(/api-key=([\w-]+)/) || [])[1];
  if (!falta.length || !key) return out;
  const j = await fetchFn("https://api.helius.xyz/v1/wallet/batch-identity?api-key=" + key, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ addresses: falta }) })
    .then((x) => x.ok ? x.json() : null).catch(() => null);
  if (!Array.isArray(j)) return out;
  const por = {}; j.forEach((x) => { if (x && x.address) por[x.address] = x; });
  const st = falta.map((w) => { const x = por[w] || {}; out[w] = { nm: x.name || "", cat: x.category || x.type || "" }; return db.prepare("INSERT OR REPLACE INTO nombres (w, nm, cat, t) VALUES (?, ?, ?, ?)").bind(w, out[w].nm, out[w].cat, ahora); });
  await db.batch(st);
  try { await db.prepare("INSERT INTO gastoh (d, p, m, n, c) VALUES (?, 'origen', 'identity', 1, 100) ON CONFLICT(d, p, m) DO UPDATE SET n = n + 1, c = c + 100").bind(new Date(ahora).toISOString().slice(0, 10)).run(); } catch (e) { /* */ }
  return out;
}

// Reparto: filas [{w, pct, tipo 'w' wallet | 'p' programa, fu}] → resumen de exchanges y grupos (sin exchanges)
export function agrupar(filas, nom) {
  const ex = {}, g = {};
  let distintas = 0, programas = 0, sin = 0;
  for (const f of filas) {
    if (f.tipo === "p") { programas++; continue; }
    if (!f.fu) { sin++; continue; }
    const n = exchDe(f.fu) || (esCex(nom && nom[f.fu]) ? nom[f.fu].nm : null);
    if (n) { const k = n.replace(/\s+(hot\s+)?wallet.*$/i, "").replace(/\s+\d+$/, ""); ex[k] = ex[k] || { n: 0, pct: 0 }; ex[k].n++; ex[k].pct += f.pct; continue; }
    (g[f.fu] = g[f.fu] || []).push(f);
  }
  const grupos = [];
  Object.keys(g).forEach((fu) => { if (g[fu].length >= 2) grupos.push({ fu: fu, n: g[fu].length, pct: g[fu].reduce((a, b) => a + b.pct, 0), nm: nom && nom[fu] && nom[fu].nm || null }); else distintas++; });
  grupos.sort((a, b) => b.pct - a.pct);
  return { exch: Object.keys(ex).map((k) => ({ n: k, c: ex[k].n, pct: ex[k].pct })).sort((a, b) => b.pct - a.pct), grupos: grupos, distintas: distintas, programas: programas, sin: sin };
}

// GET /api/origen-top/<mint>: las 20 mayores cuentas, de quién son (wallet o programa) y de dónde sacaron el SOL
export async function origenTop(env, m, fetchFn, ahora) {
  const gasto = { n: 0, c: 0 };
  const [sup, big] = await lote(env, [["getTokenSupply", [m]], ["getTokenLargestAccounts", [m]]], fetchFn, gasto);
  const total = sup && sup.value && Number(sup.value.uiAmount), cuentas = big && big.value;
  if (!total || !Array.isArray(cuentas)) { await anotarGasto(env.DB, ahora, gasto); return null; }
  const [ca] = await lote(env, [["getMultipleAccounts", [cuentas.map((a) => a.address), { encoding: "jsonParsed" }]]], fetchFn, gasto);
  if (!ca || !Array.isArray(ca.value)) { await anotarGasto(env.DB, ahora, gasto); return null; }
  // la misma wallet con varias cuentas del token cuenta una vez
  const porDueno = {};
  cuentas.forEach((a, i) => { const ow = ca.value[i] && ca.value[i].data && ca.value[i].data.parsed && ca.value[i].data.parsed.info && ca.value[i].data.parsed.info.owner; if (ow) porDueno[ow] = (porDueno[ow] || 0) + 100 * Number(a.uiAmount || 0) / total; });
  const duenos = Object.keys(porDueno);
  const [da] = await lote(env, [["getMultipleAccounts", [duenos, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]]], fetchFn, gasto);
  const filas = duenos.map((w, i) => { const a = da && da.value && da.value[i]; return { w: w, pct: porDueno[w], tipo: !a || a.owner === SISTEMA ? "w" : "p" }; });
  const ws = filas.filter((f) => f.tipo === "w").map((f) => f.w);
  const o = await origenes(env, ws, fetchFn, ahora, gasto);
  filas.forEach((f) => { if (f.tipo === "w") f.fu = o[f.w] || null; });
  filas.sort((a, b) => b.pct - a.pct);
  // nombres solo de los financiadores repetidos que no están en nuestra lista: un exchange que no tenemos no es un «grupo»
  const cuenta = {}; filas.forEach((f) => { if (f.fu && !exchDe(f.fu)) cuenta[f.fu] = (cuenta[f.fu] || 0) + 1; });
  const rep = Object.keys(cuenta).filter((k) => cuenta[k] >= 2);
  const nom = rep.length ? await nombres(env, rep, fetchFn, ahora) : {};
  const r = agrupar(filas, nom);
  return Object.assign({ mint: m, t: ahora }, r, { filas: filas.map((f) => [f.w, Math.round(f.pct * 100) / 100, f.tipo, f.fu || null, f.fu ? exchDe(f.fu) || (esCex(nom[f.fu]) ? nom[f.fu].nm : null) : null]) });
}
