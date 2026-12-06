// Prueba 6/12: quién financió a 100 financiadores de creadores (Helius Wallet API funded-by)
import fs from "node:fs";
const env = fs.readFileSync(new URL("../caras/.env", import.meta.url), "utf8");
const key = (env.match(/api-key=([\w-]+)/) || [])[1];
const fus = JSON.parse(fs.readFileSync(process.argv[2], "utf8"))[0].results;
const out = [];
for (const r of fus) {
  const res = await fetch(`https://api.helius.xyz/v1/wallet/${r.fu}/funded-by?api-key=${key}`);
  const j = res.ok ? await res.json() : { error: res.status };
  out.push({ ...r, st: res.status, fb: j });
  await new Promise((s) => setTimeout(s, 120));
}
fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
const st = {}; out.forEach((o) => st[o.st] = (st[o.st] || 0) + 1);
console.log("estados", st); console.log(JSON.stringify(out.slice(0, 2), null, 1));
