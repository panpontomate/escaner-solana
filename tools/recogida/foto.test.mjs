import test from "node:test";
import assert from "node:assert/strict";
import { motivoFoto, cambioQuien, FOTO_MOV, FOTO_QUIETO, FOTO_SENAL } from "./recoger.mjs";

const T = Date.UTC(2026, 10, 28, 12, 0), H = 3600e3;
const tranquilo = { liq: 1e6, vol: { h1: 1000, h24: 48000 } };

test("foto: la primera vez siempre", () => assert.equal(motivoFoto(0, 0, tranquilo, [], 0, T), "primera"));
test("foto: un token tranquilo, cada 8 h", () => {
  assert.equal(motivoFoto(T - 3 * H, 0, tranquilo, [], 1e6, T), null);
  assert.equal(motivoFoto(T - FOTO_QUIETO, 0, tranquilo, [], 1e6, T), "toca");
});
test("foto: uno que se ha movido en los últimos 3 días, cada 2 h", () => {
  assert.equal(motivoFoto(T - H, T - 864e5, tranquilo, [], 1e6, T), null);
  assert.equal(motivoFoto(T - FOTO_MOV, T - 864e5, tranquilo, [], 1e6, T), "se mueve");
  assert.equal(motivoFoto(T - FOTO_MOV, T - 4 * 864e5, tranquilo, [], 1e6, T), null);   // hace más de 3 días: vuelve a tranquilo
});
test("foto: señal gratis (ballena, volumen raro o liquidez que cae), con 30 min desde la última", () => {
  assert.equal(motivoFoto(T - H, 0, tranquilo, [{ usd: 15000 }], 1e6, T), "señal");
  assert.equal(motivoFoto(T - H, 0, { liq: 1e6, vol: { h1: 40000, h24: 96000 } }, [], 1e6, T), "señal");
  assert.equal(motivoFoto(T - H, 0, { liq: 7e5, vol: { h1: 1000, h24: 48000 } }, [], 1e6, T), "señal");
  assert.equal(motivoFoto(T - FOTO_SENAL / 2, 0, tranquilo, [{ usd: 15000 }], 1e6, T), null);
  assert.equal(motivoFoto(T - H, 0, tranquilo, [{ usd: 5000 }], 1e6, T), null);
});
test("cambio en las 20 mayores: 0,3 puntos o más", () => {
  assert.equal(cambioQuien([10, 30, 5, 0], { mayor: 10.1, top10w: 30.2, exch: 5, proy: 0 }), false);
  assert.equal(cambioQuien([10, 30, 5, 0], { mayor: 10, top10w: 30, exch: 5.4, proy: 0 }), true);
  assert.equal(cambioQuien(null, { mayor: 1, top10w: 1, exch: 1 }), false);
});

import { vigilarDe } from "./recoger.mjs";
test("vigilarDe: las 10 mayores wallets y las del proyecto; fuera exchanges y programas", () => {
  const top = [["c1", "50", "x1"], ["c2", "40", "p1"], ["c3", "30", "j1"], ...Array.from({ length: 12 }, (_, i) => ["w" + i, String(20 - i), "w" + i]), ["c9", "5", "w0"]];
  const tipo = { x1: "x", p1: "p", j1: "j" }; for (let i = 0; i < 12; i++) tipo["w" + i] = "w";
  const l = vigilarDe(top, tipo);
  assert.equal(l.filter((x) => x[1] === "w").length, 10);
  assert.deepEqual(l[0], ["w0", "w", "w0"]);   // la cuenta mayor de w0 (20) y no la pequeña (c9, 5)
  assert.ok(l.some((x) => x[0] === "j1" && x[1] === "j"));
  assert.ok(!l.some((x) => x[0] === "x1" || x[0] === "p1"));
});

import { avisosMovs } from "./radar.mjs";
test("avisosMovs (5/12): ballena al momento a exchange, con repetición; sin info del token, nada", () => {
  const M = "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx", W = "BmDYcavQw3hKZAvXQt5QMkj5dBtpmhCCGJkH26SRkPxA", T = Date.UTC(2026, 11, 5, 10);
  const movs = { [M]: [[T, W, -1, "CLNEV", "Gate", 24.3e6, 841095, 3.9, T - 4 * 864e5, 2, T - 6e5]], OTRO: [[T, W, 1, null, null, 1, 1e6, null, null, 1, T]] };
  const c = avisosMovs(movs, { [M]: { sym: "STONK", n: "Stonk" } }, {});
  assert.equal(c.length, 1);
  assert.equal(c[0].k, "b:" + M + ":" + W); assert.equal(c[0].pri, 1);
  assert.match(c[0].text, /a whale sent tokens to an exchange/);
  assert.match(c[0].text, /sent <b>24\.3M STONK<\/b> \(3\.9% of the supply, about <b>\$841k<\/b>\) to <b>Gate<\/b> in 2 moves in a row/);
  assert.match(c[0].text, /🔁 <b>Not the first time:<\/b> on 1 Dec/);
});
