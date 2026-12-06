import test from "node:test";
import assert from "node:assert/strict";
import { avisosBallenas, volumenes, avisoVolumen, avisosDiarios, elegir, resumenDia, MAX_DIA } from "./radar.mjs";

const M = "MEFNBXixkEbait3xn9bkm8WsJzXtVsaJEn4c8Sam21u", W = "32WMXy2CjmgweedFaUuNVHj6yM3DyVWH6eLQ4g2PHzkw";
const info = { [M]: { sym: "ME", n: "Magic Eden", ap: "apps" } };
const T = Date.UTC(2026, 10, 27, 11, 0);

test("ballenas: baja de 5 puntos avisa con tokens y dólares; 2 puntos no", () => {
  const a = avisosBallenas([[M, T, "baja", W, 27.6, 22.6, null, null, 49639912, 0.04291], [M, T, "baja", "x", 10, 8, null, null, 1, 1]], info, { [W]: "w" }, {});
  assert.equal(a.length, 1);
  assert.match(a[0].text, /27\.6%/); assert.match(a[0].text, /22\.6%/); assert.match(a[0].text, /\$2\.1M/);
});
test("ballenas: las del propio proyecto solo si mandan a un exchange", () => {
  const p = { [W]: "j" }, pj = { [W]: ["Magic Eden", "treasury"] };
  assert.equal(avisosBallenas([[M, T, "baja", W, 30, 20, null, null, 1e8, 0.04]], info, p, pj).length, 0);
  const e = avisosBallenas([[M, T, "envio", W, 30, 20, "X", "Binance", 1e8, 0.04]], info, p, pj);
  assert.equal(e.length, 1); assert.match(e[0].text, /Binance/); assert.match(e[0].text, /project's own wallet/);
});
test("volumen: solo con 50 k$ o más y ordenado por veces", () => {
  const normal = { t: { a: ["A", "defi", "pa", 100000, 7], b: ["B", "defi", "pb", 10000, 7], c: ["C", "defi", "pc", 1000, 7] } };
  const pares = [{ pairAddress: "pa", volume: { h24: 450000 } }, { pairAddress: "pb", volume: { h24: 60000 } }, { pairAddress: "pc", volume: { h24: 40000 } }];
  const L = volumenes(normal, pares, { a: { sym: "A" }, b: { sym: "B" }, c: { sym: "C" } });
  assert.deepEqual(L.map((x) => x.sym), ["B", "A"]);
  const v = avisoVolumen(L[0], [[T, 1, 20000], [T, 0, 5000]]);
  assert.match(v.text, /6× its usual volume/); assert.match(v.text, /sold \$20k net/);
});
test("diarios: comisiones de más de un 30 % en proyectos de más de 300 k$ y web caída", () => {
  const eco = { rows: [{ n: "Big", ap: "DeFi", med: "fees", m: 7.5e6, c: -0.59, sym: "BIG", mint: "m1" }, { n: "Small", ap: "DeFi", med: "fees", m: 1e5, c: -0.9 },
    { n: "Calm", ap: "DeFi", med: "fees", m: 5e6, c: 0.1 }, { n: "Alch", ap: "IA", med: "vale", m: 1, c: 0, sym: "ALCH", mint: "m2" }] };
  const out = avisosDiarios(eco, { t: { m2: { web: { u: "https://alchemistai.app", ok: false, s: 500 } } } }, T);
  assert.deepEqual(out.map((x) => x.k), ["u:Big:-", "w:m2"]);
  assert.match(out[0].text, /down 59%/); assert.match(out[0].text, /was about \$18\.3M/);
});
test("elegir: tope del día, sin repetir y un aviso por token", () => {
  const st = {}, c = (k, m, pri = 3) => ({ k, m, pri, text: k, resumen: k });
  const l = [c("v:a", "a"), c("b:a:w", "a"), ...Array.from({ length: 8 }, (_, i) => c("w:" + i, "t" + i))];
  const out = elegir(l, st, T);
  assert.equal(out.length, MAX_DIA); assert.equal(out.filter((x) => x.m === "a").length, 1);
  assert.equal(elegir([c("v:a", "a")], st, T + 3600e3).length, 0);
  const r = resumenDia(st, [{ sym: "MPLX", x: 4.6 }], Date.UTC(2026, 10, 27, 20, 5));
  assert.match(r.text, /MPLX 4\.6×/); assert.match(r.text, /Alerts today:<\/b> 6/);
  assert.equal(resumenDia(st, [], Date.UTC(2026, 10, 27, 20, 30)), null);
});

test("origen (6/12): creador nuevo + dinero de una wallet detrás de muchos lanzamientos muertos; exchanges y creadores con historial fuera", async () => {
  const { avisoOrigen, elegir, TOPE_TIPO } = await import("./radar.mjs");
  const l = { m: "BZZFrzuQ5noe72wnhNhoeunY5RwTKRJ8uCNrjZE5pump", t: Date.UTC(2026, 11, 6, 12, 0), liq: 28416, sym: "pinkmlk", cr: "Cc3hzVnSrkDqFhBgLgVpfcWsqgyShpwgbw7NCBzRTSe5", fu: "8Sm6E4d6FxeWuh2YGiPXGPwSikT1GnvEv6GE9JBoGjWW" };
  const B = { creator: { wallet: l.cr, resolved: 0 }, funder: { wallet: l.fu } };
  const o = { fu: "EMXJqHznGSnSzeMyigBGQNEFw4EeaNDbj1UwaFTpp3sg", exch: null, n: 113, creadores: 53, resolved: 104, dead24: 104 };
  const a = avisoOrigen(l, B, o);
  assert.match(a.text, /^🧬 <b>New face, old money: \$pinkmlk<\/b>/);
  assert.match(a.text, /funded <b>53 creators<\/b>: <b>113 launches, 104 dead within 24 h<\/b>/);
  assert.match(a.text, /Creator <code>Cc3h…TSe5<\/code> ← funded by <code>8Sm6…oGjWW<\/code> ← funded by <code>EMXJ…Tpp3sg<\/code>|Creator <code>Cc3h…/);
  assert.equal(a.k, "o:" + l.m);
  assert.equal(avisoOrigen(l, B, { ...o, exch: "MoonPay Hot Wallet 2" }), null);
  assert.equal(avisoOrigen({ ...l, liq: 5000 }, B, o), null);
  assert.match(avisoOrigen({ ...l, liq: 0, mc: 36920 }, B, o).text, /Market cap: <b>\$37k<\/b>/);   // en la curva
  assert.equal(avisoOrigen(l, { ...B, creator: { wallet: l.cr, resolved: 8 } }, o), null);
  assert.equal(avisoOrigen(l, B, { ...o, dead24: 50 }), null);
  // como mucho TOPE_TIPO.o al día
  const st = {}, ahora = Date.UTC(2026, 11, 6, 12, 0);
  const cands = Array.from({ length: 7 }, (_, i) => ({ k: "o:m" + i, pri: 4, m: "m" + i, resumen: "r" + i }));
  assert.equal(elegir(cands, st, ahora).length, Math.min(TOPE_TIPO.o, 6));
});
