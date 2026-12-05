import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { b58, leerEvento, filaPump } from "./pump.mjs";
import { inserts, resultado, COLS } from "./ligero.mjs";

const ej = JSON.parse(readFileSync(new URL("./ejemplo-creacion.json", import.meta.url), "utf8"));

test("b58: ceros delante y una dirección conocida", () => {
  assert.equal(b58(Buffer.alloc(32)), "11111111111111111111111111111111");
  assert.equal(b58(Buffer.from([0, 0, 1])), "112");
});

test("filaPump: una creación real de Pump.fun (3/12) da el token, el creador y el pagador", () => {
  const f = filaPump(ej);
  assert.equal(f.m, ej.esperado.m);
  assert.equal(f.plat, "pump_fun");
  assert.equal(f.py, ej.transaction.message.accountKeys[0].pubkey);
  assert.match(f.cr, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  assert.equal(f.t, ej.blockTime * 1000);
});

test("filaPump: nada si no es una creación, si falló o si no hay evento", () => {
  assert.equal(filaPump(null), null);
  assert.equal(filaPump({ ...ej, meta: { ...ej.meta, err: { x: 1 } } }), null);
  assert.equal(filaPump({ ...ej, meta: { err: null, logMessages: ["Program log: Instruction: Buy"] } }), null);
  assert.equal(leerEvento(Buffer.from("corto")), null);
});

test("inserts: trozos de 100 valores como mucho e INSERT OR IGNORE", () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ m: "M" + i, t: i, plat: "pump_fun", cr: "C", py: "P", sym: "S" }));
  const st = inserts(rows);
  assert.ok(st.every((x) => x.params.length <= 100 && x.params.length % COLS.length === 0));
  assert.equal(st.reduce((s, x) => s + x.params.length, 0), 40 * COLS.length);
  assert.match(st[0].sql, /^INSERT OR IGNORE INTO lanzl/);
});

test("resultado: muerto por debajo de 10.000 $ o sin pares; vivo con la mayor capitalización", () => {
  const pairs = [{ baseToken: { address: "A" }, marketCap: 50000 }, { baseToken: { address: "A" }, fdv: 80000 }, { baseToken: { address: "B" }, marketCap: 900 }];
  assert.deepEqual(resultado(pairs, ["A", "B", "C"]), [{ m: "A", dead24: 0, mc24: 80000 }, { m: "B", dead24: 1, mc24: 900 }, { m: "C", dead24: 1, mc24: 0 }]);
});

import { filaOtra } from "./otras.mjs";
test("filaOtra (5/12): creación de Meteora DBC → token, creador y pagador; un swap no cuenta", () => {
  const P = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";
  const tx = (nombre) => ({ blockTime: 100, meta: { err: null, innerInstructions: [], logMessages: ["Program " + P + " invoke [1]", "Program log: Instruction: " + nombre] },
    transaction: { message: { accountKeys: [{ pubkey: "PAGA" }], instructions: [{ programId: P, accounts: ["CFG", "AUT", "CREA", "TOKEN", "SOL"] }] } } });
  assert.deepEqual(filaOtra(tx("InitializeVirtualPoolWithSplToken"), "meteora_dbc"), { m: "TOKEN", t: 100000, plat: "meteora_dbc", cr: "CREA", py: "PAGA", sym: null });
  assert.equal(filaOtra(tx("Swap2"), "meteora_dbc"), null);
});
