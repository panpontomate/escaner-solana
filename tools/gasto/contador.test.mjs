import test from "node:test";
import assert from "node:assert/strict";
import { gastoDe, nuevaCuenta, apuntar, consultas } from "./contador.mjs";

const RPC = "https://mainnet.helius-rpc.com/?api-key=x";

test("cuenta los métodos RPC de Helius con sus créditos", () => {
  assert.deepEqual(gastoDe(RPC, JSON.stringify({ method: "getAccountInfo" })), [["getAccountInfo", 1]]);
  assert.deepEqual(gastoDe(RPC, JSON.stringify({ method: "getTransactionsForAddress" })), [["getTransactionsForAddress", 10]]);
  assert.deepEqual(gastoDe(RPC, JSON.stringify({ method: "getAsset" })), [["getAsset", 10]]);
});

test("las peticiones en lote cuentan cada elemento", () => {
  const b = JSON.stringify([{ method: "getTransaction" }, { method: "getTransaction" }, { method: "getProgramAccounts" }]);
  assert.deepEqual(gastoDe(RPC, b), [["getTransaction", 1], ["getTransaction", 1], ["getProgramAccounts", 10]]);
});

test("la API REST de Helius cuesta 100 y agrupa por ruta sin direcciones", () => {
  assert.deepEqual(gastoDe("https://api.helius.xyz/v0/addresses/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN/transactions?api-key=x", undefined),
    [["rest /v0/addresses/:dir/transactions", 100]]);
});

test("lo que no es Helius no cuenta", () => {
  assert.deepEqual(gastoDe("https://api.mainnet-beta.solana.com", JSON.stringify({ method: "getAccountInfo" })), []);
  assert.deepEqual(gastoDe("https://api.dexscreener.com/tokens/v1/solana/x", undefined), []);
  assert.deepEqual(gastoDe("https://evil.com/helius-rpc.com", "{}"), []);
  assert.deepEqual(gastoDe("no es url", "{}"), []);
});

test("suma por método y prepara las filas de D1", () => {
  const c = nuevaCuenta();
  apuntar(c, RPC, JSON.stringify({ method: "getTransaction" }));
  apuntar(c, RPC, JSON.stringify([{ method: "getTransaction" }, { method: "getTransactionsForAddress" }]));
  assert.deepEqual(c.get("getTransaction"), { n: 2, c: 2 });
  assert.deepEqual(c.get("getTransactionsForAddress"), { n: 1, c: 10 });
  const q = consultas(c, "caras", "2026-12-05");
  assert.equal(q.length, 2);
  assert.deepEqual(q[0].params, ["2026-12-05", "caras", "getTransaction", 2, 2]);
});
