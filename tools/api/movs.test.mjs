import test from "node:test";
import assert from "node:assert/strict";
import { extraer, direcciones, recibir, sincronizar, HOOK_URL } from "./movs.js";

const M = "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx", W = "BmDYcavQw3hKZAvXQt5QMkj5dBtpmhCCGJkH26SRkPxA", GATE = "CLNEVwuSAiGsvPtE74yLhda4beNfd8qfZXVKkUcAJZDL";
const tx = (o) => Object.assign({ signature: "sig1", timestamp: 1764570780, type: "TRANSFER", tokenTransfers: [] }, o);

test("extraer: solo la wallet vigilada y en su token, con dirección", () => {
  const vig = new Map([[W, new Set([M])]]);
  const txs = [tx({ tokenTransfers: [
    { mint: M, fromUserAccount: W, toUserAccount: GATE, tokenAmount: 24309109 },
    { mint: "OTRO", fromUserAccount: W, toUserAccount: GATE, tokenAmount: 5 },          // otro token: fuera
    { mint: M, fromUserAccount: GATE, toUserAccount: W, tokenAmount: 10 },               // entra
    { mint: M, fromUserAccount: "x", toUserAccount: "y", tokenAmount: 99 }               // nadie vigilado
  ] }), tx({ signature: "falló", transactionError: { x: 1 }, tokenTransfers: [{ mint: M, fromUserAccount: W, toUserAccount: GATE, tokenAmount: 1 }] })];
  const f = extraer(txs, vig);
  assert.equal(f.length, 2);
  assert.deepEqual(f[0], ["sig1", 0, 1764570780000, M, W, -1, GATE, 24309109, "TRANSFER"]);
  assert.deepEqual(f[1].slice(4, 8), [W, 1, GATE, 10]);
});

test("direcciones: todas las de las transferencias, sin repetir", () => {
  assert.deepEqual(direcciones([tx({ tokenTransfers: [{ fromUserAccount: "a", toUserAccount: "b" }, { fromUserAccount: "b", toUserAccount: "c" }] })]).sort(), ["a", "b", "c"]);
  assert.deepEqual(direcciones(null), []);
});

// D1 de mentira: guarda las consultas y devuelve lo que diga «resp» según el SQL
function falsoDB(resp = () => []) {
  const hechas = [];
  const st = (sql) => { const o = { sql, params: [], bind(...p) { o.params = p; return o; }, async all() { hechas.push(o); return { results: resp(sql, o.params) }; }, async run() { hechas.push(o); return {}; } }; return o; };
  return { hechas, prepare: st, async batch(l) { hechas.push(...l); return []; } };
}

test("recibir: sin la cabecera secreta, 401 y no toca D1", async () => {
  const DB = falsoDB(), req = new Request("https://x/api/hook/helius", { method: "POST", body: "[]", headers: { authorization: "malo" } });
  assert.equal((await recibir(req, { DB, HELIUS_HOOK_SECRET: "bueno" })).status, 401);
  assert.equal(DB.hechas.length, 0);
});

test("recibir: guarda el movimiento y apunta el gasto", async () => {
  const DB = falsoDB((sql) => /FROM vigilo/.test(sql) ? [{ w: W, m: M }] : []);
  const body = JSON.stringify([tx({ tokenTransfers: [{ mint: M, fromUserAccount: W, toUserAccount: GATE, tokenAmount: 7 }] })]);
  const r = await recibir(new Request("https://x/api/hook/helius", { method: "POST", body, headers: { authorization: "bueno" } }), { DB, HELIUS_HOOK_SECRET: "bueno" });
  assert.equal(r.status, 200);
  const ins = DB.hechas.find((h) => /INSERT INTO mov/.test(h.sql)), g = DB.hechas.find((h) => /gastoh/.test(h.sql));
  assert.deepEqual(ins.params.slice(3, 8), [M, W, -1, GATE, 7]);
  assert.equal(g.params[1], 1);
});

test("sincronizar: crea el webhook la primera vez y no repite si la lista no cambia", async () => {
  let guardado = {};
  const DB = falsoDB((sql, p) => /FROM vigpro/.test(sql) ? [] : /FROM mov/.test(sql) ? [] : /FROM vigilo/.test(sql) ? [{ w: W, c: "cW" }, { w: GATE, c: "cG" }] : /FROM hook/.test(sql) ? Object.entries(guardado).map(([k, v]) => ({ k, v })) : []);
  DB.batch = async (l) => { for (const s of l) guardado[s.sql.includes("'id'") ? "id" : "huella"] = s.params[0]; };
  const llamadas = [];
  const f = async (url, o) => { llamadas.push([url, o && o.method, o && o.body && JSON.parse(o.body)]); return new Response(o && o.method ? JSON.stringify({ webhookID: "h1" }) : "[]", { status: 200 }); };
  const env = { DB, SOLANA_RPC: "https://mainnet.helius-rpc.com/?api-key=K", HELIUS_HOOK_SECRET: "s", HOOK_ON: "1" };
  assert.match(await sincronizar(env, Date.now(), f), /creado \(2 cuentas/);
  const post = llamadas.find((l) => l[1] === "POST");
  assert.equal(post[2].webhookURL, HOOK_URL); assert.deepEqual(post[2].accountAddresses, ["cG", "cW"]);   // las cuentas del token, no las wallets assert.equal(post[2].authHeader, "s");
  assert.match(await sincronizar(env, Date.now(), f), /igual/);
  assert.equal(llamadas.filter((l) => l[1]).length, 1);
});

test("sincronizar: sin clave de Helius no hace nada", async () => {
  assert.equal(await sincronizar({ DB: falsoDB(), SOLANA_RPC: "https://api.mainnet-beta.solana.com" }, 0), "sin clave");
});

import { agrupar, movimientos } from "./movs.js";
const H = 3600e3, T0 = Date.UTC(2026, 11, 1, 5, 33), ex = (a) => a === GATE ? "Gate" : null;
test("agrupar: junta en 1 hora, valora, % del total, exchange y repetición", () => {
  const rows = [
    { t: T0 - 26 * H, w: W, dir: -1, otro: GATE, tok: 26.5e6 },
    { t: T0, w: W, dir: -1, otro: GATE, tok: 20e6 }, { t: T0 + 10 * 60e3, w: W, dir: -1, otro: GATE, tok: 4.3e6 },   // juntos
    { t: T0 + 2 * H, w: "otra", dir: 1, otro: "x", tok: 100 }                                                     // poco: fuera
  ];
  const r = agrupar(rows, [{ t: T0 - 30 * H, precio: 0.0327 }, { t: T0 - H, precio: 0.0346 }], 627e6, ex);
  assert.equal(r.length, 2);
  const [n, v] = r;
  assert.deepEqual([n[1], n[2], n[3], n[4], n[5], n[9]], [W, -1, GATE, "Gate", 24.3e6, 2]);
  assert.equal(n[6], Math.round(24.3e6 * 0.0346)); assert.equal(n[7], 3.9); assert.equal(n[8], T0 - 26 * H);
  assert.equal(v[8], null); assert.equal(v[6], Math.round(26.5e6 * 0.0327));
});
test("agrupar: sin precio no sale; sin supply, % null", () => {
  assert.deepEqual(agrupar([{ t: 1, w: W, dir: 1, otro: null, tok: 1e9 }], [], null, ex), []);
  assert.equal(agrupar([{ t: 1, w: W, dir: 1, otro: null, tok: 1e9 }], [{ t: 0, precio: 1 }], null, ex)[0][7], null);
});
test("movimientos: respeta los 15 min de retraso y sin tabla devuelve []", async () => {
  let rango;
  const DB = falsoDB((sql, p) => { if (/FROM mov/.test(sql)) { rango = p; return []; } return []; });
  assert.deepEqual(await movimientos(DB, M, 1e12, ex), []);
  assert.equal(rango[2], 1e12 - 15 * 60000);
  const roto = { prepare() { return { bind() { return this; }, async all() { throw new Error("D1_ERROR: no such table: mov"); } }; } };
  assert.deepEqual(await movimientos(roto, M, 1e12, ex), []);
});

import { mayoresWallets, recientes } from "./movs.js";
test("mayoresWallets: suma por dueño, fuera programas y exchanges, las 10 mayores", async () => {
  const rpc = async (method, params) => {
    if (method === "getTokenLargestAccounts") return { value: [{ address: "c1", uiAmountString: "50" }, { address: "c2", uiAmountString: "40" }, { address: "c3", uiAmountString: "30" }, { address: "c4", uiAmountString: "25" }] };
    if (params[1].encoding === "jsonParsed") return { value: params[0].map((c) => ({ data: { parsed: { info: { owner: { c1: "pool", c2: GATE, c3: W, c4: W }[c] } } } })) };
    return { value: params[0].map((d) => ({ owner: d === "pool" ? "PROGRAMA" : "11111111111111111111111111111111" })) };
  };
  assert.deepEqual(await mayoresWallets(rpc, M), [[W, "c3"]]);   // con su mayor cuenta (30 > 25)
});
test("recientes: sin la clave del bot, 401", async () => {
  const r = await recientes(new Request("https://x/api/hook/recientes?desde=0"), { BALLENAS_KEY: "k", DB: falsoDB() });
  assert.equal(r.status, 401);
});

import { freno, lista, TOPE_DIA } from "./movs.js";
test("freno: pasado el tope del día borra el webhook una sola vez y lo apunta", async () => {
  let H = { id: "h1", huella: "x" }; const borrados = [];
  const DB = falsoDB((sql) => /FROM hook/.test(sql) ? Object.entries(H).map(([k, v]) => ({ k, v })) : []);
  DB.prepare = ((orig) => (sql) => { const o = orig(sql); o.first = async () => /gastoh/.test(sql) ? { c: TOPE_DIA + 1 } : null; return o; })(DB.prepare);
  DB.batch = async () => { H = { cortado: "2026-12-05" }; };
  const env = { DB, SOLANA_RPC: "https://x/?api-key=K" };
  assert.equal(await freno(env, "2026-12-05", async (u, o) => { borrados.push([u, o.method]); return new Response(""); }), true);
  assert.match(borrados[0][0], /webhooks\/h1/); assert.equal(borrados[0][1], "DELETE");
  assert.equal(await freno(env, "2026-12-05", async () => { throw new Error("no debería"); }), false);
});
test("lista: cuentas sin repetir y fuera las de wallets locas", async () => {
  const DB = falsoDB((sql) => /FROM mov/.test(sql) ? [{ w: "bot" }] : [{ w: "a", c: "ca" }, { w: "bot", c: "cb" }, { w: "a", c: "ca" }]);
  assert.deepEqual(await lista(DB, Date.now()), { ws: ["ca"], locas: 1 });
});

import { gordo } from "./movs.js";
test("gordo (Radar): ≥500 k$, o ≥100 k$ si va a un exchange o sale de él", () => {
  const f = (xn, usd) => [0, "w", -1, null, xn, 1, usd, null, null, 1, 0];
  assert.ok(gordo(f(null, 500000))); assert.ok(!gordo(f(null, 499999)));
  assert.ok(gordo(f("Gate", 100000))); assert.ok(!gordo(f("Gate", 99999)));
});
