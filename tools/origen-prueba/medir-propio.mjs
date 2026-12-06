// Prueba 6/12: abuelo con nuestro método (primera transacción, como firstSigners de caras) y comparación con funded-by
import fs from "node:fs";
const env = fs.readFileSync(new URL("../caras/.env", import.meta.url), "utf8");
const RPC = env.match(/SOLANA_RPC=(\S+)/)[1].trim();
const o = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const calls = { sigs: 0, tx: 0, gtfa: 0 };
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); const j = await r.json(); return j.result; };
async function earliest(addr) {
  let before = null;
  for (let i = 0; i < 3; i++) {
    calls.sigs++;
    const page = await rpc("getSignaturesForAddress", [addr, before ? { limit: 1000, before } : { limit: 1000 }]);
    if (!page || !page.length) return { r: "vacia" };
    if (page.length < 1000) {
      calls.tx++;
      const tx = await rpc("getTransaction", [page[page.length - 1].signature, { maxSupportedTransactionVersion: 1, encoding: "jsonParsed", commitment: "confirmed" }]);
      const keys = tx && tx.transaction && tx.transaction.message.accountKeys;
      return { r: "ok", signers: keys ? keys.filter((k) => k.signer).map((k) => k.pubkey) : null, paginas: i + 1 };
    }
    before = page[page.length - 1].signature;
  }
  calls.gtfa++;
  const res = await rpc("getTransactionsForAddress", [addr, { transactionDetails: "signatures", sortOrder: "asc", limit: 1 }]);
  return { r: "helius", sig: res && res.data && res.data[0] };
}
const st = { igual: 0, distinto: 0, mismo: 0, sinDato: 0, helius: 0 }, ej = [];
for (const x of o) {
  const e = await earliest(x.fu);
  if (e.r === "helius") { st.helius++; continue; }
  const s = e.signers && e.signers.find((k) => k !== x.fu);
  if (!e.signers) st.sinDato++;
  else if (!s) st.mismo++;
  else if (s === x.fb.funder) st.igual++;
  else { st.distinto++; if (ej.length < 5) ej.push([x.fu.slice(0, 6), s.slice(0, 6), x.fb.funder.slice(0, 6), x.fb.funderName]); }
}
console.log("llamadas", calls); console.log("resultado", st); console.log("distintos (nuestro, funded-by, nombre)", ej);
