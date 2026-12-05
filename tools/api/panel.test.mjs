import { test } from "node:test";
import assert from "node:assert/strict";
import { elegirPeq, mejorPar, panelData } from "./panel.js";

const par = (m, cap, vol, liq) => ({ baseToken: { address: m, symbol: m.toUpperCase() }, marketCap: cap, volume: { h24: vol }, liquidity: { usd: liq } });

test("mejorPar elige el de más liquidez", () => {
  assert.equal(mejorPar([par("a", 1, 1, 5), par("a", 2, 2, 50), par("b", 3, 3, 99)], "a").marketCap, 2);
  assert.equal(mejorPar([], "a"), null);
});

test("elegirPeq: solo entre 20 k$ y 100 k$ con volumen, los 3 con más volumen", () => {
  const now = Date.UTC(2026, 11, 5);
  const cand = ["a", "b", "c", "d", "e"].map((m) => ({ m, t: now - 10 * 864e5 }));
  const pares = [par("a", 50000, 9000, 1), par("b", 150000, 9000, 1), par("c", 30000, 1000, 1), par("d", 90000, 3000, 1), par("e", 25000, 20000, 1)];
  const r = elegirPeq(cand, pares, now);
  assert.deepEqual(r.map((x) => x.m), ["e", "a", "d"]);
  assert.equal(r[0].dias, 10);
});

test("panelData junta el registro y sobrevive a DexScreener caído", async () => {
  const res = [[{ n: 887 }], [{ n: 1144 }], [{ s: "BTC", n: 65 }], [{ n: 669, muertos: 643 }], [{ m: "a", t: 0 }], [{ m: "x", liq: 9000, mc24: 0 }]];
  let i = 0;
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: res[i++] }) }) }) };
  const d = await panelData(db, async () => { throw new Error("caído"); }, 1e13);
  assert.equal(d.nacidosHora, 887); assert.equal(d.analizados24, 1144);
  assert.deepEqual(d.imitadores, [{ s: "BTC", n: 65 }]);
  assert.deepEqual(d.ayer, { n: 669, muertos: 643, l: [{ m: "x", sym: null, img: null, liq: 9000, mc24: 0 }] });
  assert.deepEqual(d.peq, []);
});
