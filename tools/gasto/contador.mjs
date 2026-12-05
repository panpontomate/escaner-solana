// Contador del gasto de Helius por pieza (5/12/2026, con el plan Developer: 10 M de créditos al mes).
// Se carga ANTES del script, sin tocarlo:
//   GASTO_PIEZA=caras node --import ./tools/gasto/contador.mjs tools/caras/collect.mjs
// Mira cada fetch a Helius, lo cuenta por método con los créditos de su tabla de precios y, al terminar el
// proceso, lo suma en D1 (tabla gastoh: día UTC, pieza, método, llamadas, créditos). Sin CF_* solo lo escribe en
// la consola. Nunca rompe el script: si algo falla al contar o al guardar, sigue igual.

// créditos por llamada (helius.dev/docs/billing, 5/12/2026); lo que no está aquí cuesta 1
export const CREDITOS = {
  getProgramAccounts: 10, getTransactionsForAddress: 10, getTransfersByAddress: 10,
  getAsset: 10, getAssetBatch: 10, getAssetProof: 10, getAssetProofBatch: 10, getAssetsByOwner: 10,
  getAssetsByAuthority: 10, getAssetsByCreator: 10, getAssetsByGroup: 10, searchAssets: 10,
  getSignaturesForAsset: 10, getTokenAccounts: 10, getNftEditions: 10, getPriorityFeeEstimate: 1
};

const esHelius = (u) => /(^|\.)helius(-rpc)?\.(com|xyz|dev)$/.test(u.hostname);

// lo que gasta una petición: [[método, créditos], …] (las peticiones en lote cuentan cada elemento)
export function gastoDe(url, body) {
  let u; try { u = new URL(url); } catch { return []; }
  if (!esHelius(u)) return [];
  if (!/rpc/.test(u.hostname)) {   // API REST (Enhanced Transactions, Wallet API…): 100 créditos
    const p = u.pathname.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, ":dir");
    return [["rest " + p, 100]];
  }
  let j; try { j = typeof body === "string" ? JSON.parse(body) : null; } catch { j = null; }
  const lista = Array.isArray(j) ? j : j ? [j] : [];
  return lista.map((x) => { const m = (x && x.method) || "?"; return [m, CREDITOS[m] || 1]; });
}

export function nuevaCuenta() { return new Map(); }
export function apuntar(cuenta, url, body) {
  for (const [m, c] of gastoDe(url, body)) {
    const a = cuenta.get(m) || { n: 0, c: 0 };
    a.n++; a.c += c; cuenta.set(m, a);
  }
}

// filas para D1: una por método, sumando si ya había del mismo día y pieza
export function consultas(cuenta, pieza, dia) {
  return [...cuenta].map(([m, a]) => ({
    sql: "INSERT INTO gastoh (d, p, m, n, c) VALUES (?, ?, ?, ?, ?) ON CONFLICT(d, p, m) DO UPDATE SET n = n + excluded.n, c = c + excluded.c",
    params: [dia, pieza, m, a.n, a.c]
  }));
}
export const TABLA = "CREATE TABLE IF NOT EXISTS gastoh (d TEXT NOT NULL, p TEXT NOT NULL, m TEXT NOT NULL, n INTEGER NOT NULL, c INTEGER NOT NULL, PRIMARY KEY (d, p, m))";

const pieza = process.env.GASTO_PIEZA;
if (pieza && !globalThis.__gastoh) {
  globalThis.__gastoh = true;
  const cuenta = nuevaCuenta(), orig = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
      apuntar(cuenta, url, init && init.body);
    } catch { /* contar nunca rompe */ }
    return orig.apply(this, arguments);
  };
  let hecho = false;
  process.on("beforeExit", async () => {
    if (hecho) return; hecho = true;
    globalThis.fetch = orig;
    const total = [...cuenta.values()].reduce((s, a) => s + a.c, 0);
    console.log("gasto Helius · " + pieza + ": " + total + " créditos · " + [...cuenta].map(([m, a]) => m + " " + a.n).join(", "));
    const { CF_API_TOKEN: tk, CF_ACCOUNT_ID: ac, CF_D1_ID: db } = process.env;
    if (!cuenta.size || !tk || !ac || !db) return;
    try {
      const dia = new Date().toISOString().slice(0, 10);
      const r = await orig("https://api.cloudflare.com/client/v4/accounts/" + ac + "/d1/database/" + db + "/query", {
        method: "POST", headers: { authorization: "Bearer " + tk, "content-type": "application/json" },
        body: JSON.stringify({ batch: [{ sql: TABLA }, ...consultas(cuenta, pieza, dia)] })   // varias consultas: { batch: [...] } (una lista suelta da 400)
      });
      if (!r.ok) console.log("gasto: D1 " + r.status + " " + (await r.text()).slice(0, 200));
    } catch (e) { console.log("gasto: no se guardó (" + (e && e.message) + ")"); }
  });
}
