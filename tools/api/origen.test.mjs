import test from "node:test";
import assert from "node:assert/strict";
import { fuente, agrupar, primeraEntrada, exchDe } from "./origen.js";

const W = "4j9kCRiUzPJ954qh8MQV4idnJB2HQ4daaNn4R6SrTBpL", A = "4ugDhHJ8XDXAeABmrNmGffFaLbJb9BkPyiFGVSV9ocwo", B = "FDxaiUrehsJqqmB3mBUb1E81QJQWKvvX82XZRV3nGtrW";
const BINANCE = "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9";
const sys = (type, info) => ({ program: "system", parsed: { type, info } });
const tx = (ins, inner) => ({ transaction: { message: { instructions: ins } }, meta: { innerInstructions: inner || [] } });

test("fuente: la transferencia de SOL que entra en la wallet, también interna; la mayor si hay varias", () => {
  assert.equal(fuente(tx([sys("transfer", { source: A, destination: W, lamports: 5e8 })]), W), A);
  assert.equal(fuente(tx([], [{ instructions: [sys("transfer", { source: B, destination: W, lamports: 1e6 })] }]), W), B);
  assert.equal(fuente(tx([sys("transfer", { source: A, destination: W, lamports: 1 }), sys("transfer", { source: B, destination: W, lamports: 9 })]), W), B);
  assert.equal(fuente(tx([sys("createAccount", { source: A, newAccount: W, lamports: 2e6 })]), W), A);
  // sale de la wallet, va a otra o es ella misma: no
  assert.equal(fuente(tx([sys("transfer", { source: W, destination: A, lamports: 5e8 })]), W), null);
  assert.equal(fuente(tx([sys("transfer", { source: W, destination: W, lamports: 5e8 })]), W), null);
  assert.equal(fuente(null, W), null);
});

test("agrupar: exchanges aparte, grupo solo con 2 o más del mismo financiador que no es exchange", () => {
  assert.equal(exchDe(BINANCE), "Binance");
  const filas = [
    { w: "a", pct: 5, tipo: "w", fu: A }, { w: "b", pct: 2, tipo: "w", fu: A },
    { w: "c", pct: 1.5, tipo: "w", fu: BINANCE }, { w: "d", pct: 1, tipo: "w", fu: BINANCE },
    { w: "e", pct: 1, tipo: "w", fu: B }, { w: "f", pct: 3, tipo: "p" }, { w: "g", pct: 0.5, tipo: "w", fu: null },
    { w: "h", pct: 0.4, tipo: "w", fu: "Okx1" }, { w: "i", pct: 0.3, tipo: "w", fu: "Okx1" }
  ];
  const r = agrupar(filas, { Okx1: { nm: "OKX Hot Wallet 2", cat: "Centralized Exchange" } });
  assert.deepEqual(r.grupos.map((g) => [g.fu, g.n, g.pct]), [[A, 2, 7]]);
  assert.deepEqual(r.exch.map((x) => [x.n, x.c]), [["Binance", 2], ["OKX", 2]]);
  assert.equal(r.distintas, 1); assert.equal(r.programas, 1); assert.equal(r.sin, 1);
});

test("primeraEntrada: en lotes, de la transacción más vieja hacia delante, y '' si no hay entrada", async () => {
  const sigs = { [W]: [{ signature: "nueva" }, { signature: "segunda" }, { signature: "vieja" }], [A]: [], [B]: [{ signature: "b1" }] };
  const txs = {
    vieja: tx([sys("transfer", { source: W, destination: A, lamports: 1 })]),       // la más vieja no le mete SOL
    segunda: tx([sys("transfer", { source: B, destination: W, lamports: 7e8 })]),
    b1: tx([])
  };
  let llamadas = 0;
  const fetchFn = async (u, o) => {
    llamadas++;
    const reqs = JSON.parse(o.body);
    return { ok: true, json: async () => reqs.map((q) => ({ id: q.id, result: q.method === "getSignaturesForAddress" ? sigs[q.params[0]] : txs[q.params[0]] || null })) };
  };
  const gasto = { n: 0, c: 0 };
  const r = await primeraEntrada({ SOLANA_RPC: "x" }, [W, A, B], fetchFn, gasto);
  assert.deepEqual(r, { [W]: B, [A]: "", [B]: "" });
  assert.equal(llamadas, 3);   // firmas + 2 rondas de transacciones
  assert.equal(gasto.c, 3 + 2 + 1);
});
