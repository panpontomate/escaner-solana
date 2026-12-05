import test from "node:test";
import assert from "node:assert/strict";
import { puntos, elegir } from "./prioridad.mjs";
import { emptyBase, observe } from "./base.mjs";

const NOW = Date.UTC(2026, 10, 15, 12);

test("points: liquidity and buys add, the people behind can take it away", () => {
  const base = emptyBase();
  assert.equal(puntos({ mc: 3000 }, {}, base).p, 0);
  assert.equal(puntos({ mc: 120e3, liq: 30e3, buys: 120 }, {}, base).p, 6);
  // a big market cap on an almost empty pool adds nothing
  assert.equal(puntos({ mc: 1e9, liq: 500 }, {}, base).p, 0);
  assert.equal(puntos({ mc: 5e6, liq: 20e3 }, {}, base).p, 2);
  assert.deepEqual(puntos({ liq: 12e3, buys: 40 }, {}, base).por, ["liq10k", "compras30"]);
  // a farm paid the creation: it falls behind a tiny token
  for (let i = 0; i < 3; i++) observe(base, { addr: "FARM", role: "payer", token: "T" + i, at: NOW }, NOW);
  assert.equal(puntos({ liq: 30e3 }, { payer: "FARM" }, base).p, -2);
  assert.ok(puntos({ liq: 30e3 }, { payer: "FARM" }, base).por.includes("granja"));
  // a wallet behind more than 20 launches (any role)
  for (let i = 0; i < 21; i++) observe(base, { addr: "SER", role: "funder", token: "S" + i, at: NOW }, NOW);
  assert.ok(puntos({}, { funder: "SER" }, base).por.includes("serie"));
  // DexScreener does not have it (yet, or any more)
  assert.deepEqual(puntos({ par: false }, {}, base), { p: -1, por: ["sinPar"] });
  // unknown wallets change nothing
  assert.equal(puntos({ liq: 11e3 }, { payer: "NEW", creator: "NEW2" }, base).p, 2);
});

test("choose: the best by points, ties by arrival, and the random share among the rest", () => {
  const lista = [{ mint: "a", p: 0 }, { mint: "b", p: 5 }, { mint: "c", p: 5 }, { mint: "d", p: -5 }, { mint: "e", p: 1 }];
  assert.deepEqual(elegir(lista, 2, () => 0, 0), { b: "prio", c: "prio" });
  // 3 slots, 1 random: b and c by points, the random one is the first left (rnd 0) in points order: e
  assert.deepEqual(elegir(lista, 3, () => 0, 1), { b: "prio", c: "prio", e: "azar" });
  // the random share can land on anyone, even a farm
  assert.equal(elegir(lista, 3, () => 0.99, 1).d, "azar");
  // more slots than launches: all of them
  assert.equal(Object.keys(elegir(lista, 40)).length, 5);
  assert.deepEqual(elegir(lista, 0), {});
  // with the default share, 40 slots out of 100: 30 by points, 10 at random
  const cien = Array.from({ length: 100 }, (_, i) => ({ mint: "m" + i, p: i % 7 }));
  const s = Object.values(elegir(cien, 40));
  assert.equal(s.filter((x) => x === "prio").length, 30);
  assert.equal(s.filter((x) => x === "azar").length, 10);
  // few slots: still mostly by points (5 slots, 1 at random)
  assert.equal(Object.values(elegir(cien, 5)).filter((x) => x === "azar").length, 1);
});

import { vivosLigero } from "./prioridad.mjs";
test("vivosLigero (5/12): solo los que valen ≥ 10 k$ y llevan ≥ 20 compras en la última hora", () => {
  const par = (m, mc, buys, dexId = "pumpfun", liq = 5000) => ({ baseToken: { address: m }, marketCap: mc, txns: { h1: { buys } }, dexId, liquidity: { usd: liq } });
  const filas = [{ m: "A", t: 1 }, { m: "B", t: 2 }, { m: "C", t: 3 }, { m: "D", t: 4 }];
  const r = vivosLigero([par("A", 15000, 30), par("B", 15000, 5), par("C", 5000, 99), par("D", 9000, 10, "pumpswap", 1), par("D", 12000, 15, "pumpswap", 9000)], filas);
  assert.deepEqual(r.map((x) => [x.mint, x.dex, x.liq]), [["A", "pump-fun", 5000], ["D", "pumpswap", 9000]]);
});
