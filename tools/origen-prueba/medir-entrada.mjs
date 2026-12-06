// Prueba 6/12: abuelo = quien mandó el PRIMER SOL a la wallet (transferencia de sistema con destino la wallet),
// mirando las transacciones más antiguas. Comparación con funded-by de Helius.
// Uso: node medir-entrada.mjs fb100.json
import fs from "node:fs";
const env = fs.readFileSync(new URL("../caras/.env", import.meta.url), "utf8");
const RPC = env.match(/SOLANA_RPC=(\S+)/)[1].trim();
const o = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const calls = { sigs: 0, tx: 0, gtfa: 0 };
const rpc = async (method, params) => {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (r.ok) { const j = await r.json(); return j.result; }
    await new Promise((s) => setTimeout(s, 500 * (i + 1)));
  }
  return null;
};
// las firmas más antiguas (de la más vieja a la más nueva), hasta 5
async function oldest(addr) {
  let before = null;
  for (let i = 0; i < 3; i++) {
    calls.sigs++;
    const page = await rpc("getSignaturesForAddress", [addr, before ? { limit: 1000, before } : { limit: 1000 }]);
    if (!page || !page.length) return before ? null : [];
    if (page.length < 1000) return page.slice(-5).reverse().map((s) => s.signature);
    before = page[page.length - 1].signature;
  }
  calls.gtfa++;
  const res = await rpc("getTransactionsForAddress", [addr, { transactionDetails: "signatures", sortOrder: "asc", limit: 5 }]);
  return res && res.data ? res.data.map((d) => d.signature) : null;
}
// quién mandó SOL a addr en esta transacción (instrucciones de sistema, también las internas)
function fuente(tx, addr) {
  if (!tx) return null;
  const ins = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions || []).flatMap((x) => x.instructions)];
  let best = null;
  for (const i of ins) {
    const p = i.parsed;
    if (!p || i.program !== "system") continue;
    const inf = p.info || {};
    if ((p.type === "transfer" || p.type === "transferWithSeed") && inf.destination === addr && inf.lamports > 0) {
      if (!best || inf.lamports > best.l) best = { s: inf.source, l: inf.lamports };
    }
    if (p.type === "createAccount" && inf.newAccount === addr && inf.lamports > 0 && !best) best = { s: inf.source, l: inf.lamports };
  }
  return best && best.s;
}
async function entrada(addr) {
  const sigs = await oldest(addr);
  if (sigs === null) return { r: "sinDato" };
  for (const sig of sigs) {
    calls.tx++;
    const tx = await rpc("getTransaction", [sig, { maxSupportedTransactionVersion: 0, encoding: "jsonParsed", commitment: "confirmed" }]);
    const s = fuente(tx, addr);
    if (s) return { r: "ok", s };
  }
  return { r: "noEntrada" };
}
const st = { igual: 0, distinto: 0, noEntrada: 0, sinDato: 0 }, ej = [];
for (const x of o) {
  if (!x.fb || !x.fb.funder) continue;
  const e = await entrada(x.fu);
  if (e.r !== "ok") { st[e.r]++; continue; }
  if (e.s === x.fb.funder) st.igual++;
  else { st.distinto++; if (ej.length < 8) ej.push([x.fu.slice(0, 6), e.s.slice(0, 6), x.fb.funder.slice(0, 6), x.fb.funderName]); }
}
const cred = calls.sigs + calls.tx + calls.gtfa * 10;
console.log("llamadas", calls, "créditos ≈", cred); console.log("resultado", st); console.log("distintos (nuestro, funded-by, nombre)", ej);
