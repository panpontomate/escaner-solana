// Prueba 6/12: ¿quién financió a las 20 mayores cuentas de un token? (primera entrada de SOL)
// Uso: node top20.mjs <mint>
import fs from "node:fs";
const env = fs.readFileSync(new URL("../caras/.env", import.meta.url), "utf8");
const RPC = env.match(/SOLANA_RPC=(\S+)/)[1].trim();
const mint = process.argv[2];
let cred = 0;
const rpc = async (method, params, c = 1) => { cred += c; for (let i = 0; i < 3; i++) { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); if (r.ok) return (await r.json()).result; await new Promise((s) => setTimeout(s, 600)); } return null; };
const sup = await rpc("getTokenSupply", [mint]);
const big = await rpc("getTokenLargestAccounts", [mint]);
const accs = await rpc("getMultipleAccounts", [big.value.map((a) => a.address), { encoding: "jsonParsed" }]);
const total = Number(sup.value.uiAmount);
const top = big.value.map((a, i) => ({ owner: accs.value[i]?.data?.parsed?.info?.owner, pct: (100 * Number(a.uiAmount)) / total }));
async function oldest(addr) {
  let before = null;
  for (let i = 0; i < 3; i++) { const page = await rpc("getSignaturesForAddress", [addr, before ? { limit: 1000, before } : { limit: 1000 }]); if (!page || !page.length) return []; if (page.length < 1000) return page.slice(-5).reverse().map((s) => s.signature); before = page[page.length - 1].signature; }
  const res = await rpc("getTransactionsForAddress", [addr, { transactionDetails: "signatures", sortOrder: "asc", limit: 5 }], 10);
  return res && res.data ? res.data.map((d) => d.signature) : [];
}
function fuente(tx, addr) {
  if (!tx) return null;
  const ins = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions || []).flatMap((x) => x.instructions)];
  let best = null;
  for (const i of ins) { const p = i.parsed; if (!p || i.program !== "system") continue; const inf = p.info || {};
    if ((p.type === "transfer" || p.type === "transferWithSeed" || p.type === "createAccount") && (inf.destination === addr || inf.newAccount === addr) && inf.lamports > 0 && (!best || inf.lamports > best.l)) best = { s: inf.source, l: inf.lamports }; }
  return best && best.s;
}
for (const h of top) {
  if (!h.owner) continue;
  const info = await rpc("getAccountInfo", [h.owner, { encoding: "base64" }]);
  h.prog = info?.value?.owner; // System = wallet normal; otro = pool/programa
  if (h.prog !== "11111111111111111111111111111111") continue;
  for (const sig of await oldest(h.owner)) { const tx = await rpc("getTransaction", [sig, { maxSupportedTransactionVersion: 0, encoding: "jsonParsed" }]); const s = fuente(tx, h.owner); if (s) { h.fu = s; break; } }
}
const g = {};
top.forEach((h) => { if (h.fu) (g[h.fu] = g[h.fu] || []).push(h); });
console.log("créditos ≈", cred);
top.forEach((h, i) => console.log(i + 1, h.owner, h.pct.toFixed(2) + "%", h.prog === "11111111111111111111111111111111" ? "wallet" : "programa", h.fu || ""));
console.log("GRUPOS:"); Object.entries(g).filter(([, v]) => v.length > 1).forEach(([k, v]) => console.log(k, v.length, v.reduce((a, b) => a + b.pct, 0).toFixed(2) + "%"));
