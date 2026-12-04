import test from "node:test";
import assert from "node:assert/strict";
import { motivo, estado, lineaMotivo, cuando, corta, selloSVG, info, obtener, vuelta, PUEDE } from "./sello.js";
import { claveCache } from "./worker.js";

const M = "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R";

test("motivo: el chequeo grave antes que el que resta, y el que más resta", () => {
  assert.equal(motivo([{ k: "edad", col: "suma", p: 5 }]), null);
  assert.equal(motivo([{ k: "wallet", col: "resta", p: -10, d: 30 }, { k: "reparto", col: "resta", p: -20, d: 80 }]).k, "reparto");
  assert.equal(motivo([{ k: "reparto", col: "resta", p: -30 }, { k: "crear", col: "grave", p: -5 }]).k, "crear");
});

test("estado: trampa y sin liquidez tienen su motivo; los buenos, ninguno", () => {
  assert.equal(estado(M, { sym: "X", perfil: { tier: "RED", trap: true, checks: [] } }, 1).mot.k, "_trampa");
  assert.equal(estado(M, { perfil: { tier: "RED", dead: true, checks: [] } }, 1).mot.k, "_muerto");
  assert.equal(estado(M, { perfil: { tier: "GREEN", checks: [{ k: "wallet", col: "resta", p: -5, d: 20 }] } }, 1).mot, null);
  assert.equal(estado(M, null, 1).tier, "NONE");
});

test("lineaMotivo: el dato del chequeo, en es y en", () => {
  assert.equal(lineaMotivo({ tier: "DIAMOND" }, "es"), "✓ Proyecto verificado · ver ficha ›");
  assert.equal(lineaMotivo({ tier: "GREEN" }, "en"), "Who launched it and who holds it ›");
  assert.equal(lineaMotivo({ tier: "YELLOW", mot: { k: "wallet", col: "resta", p: -15, d: 38.2 } }, "es"), "La mayor tiene el 38,2 % ›");
  assert.equal(lineaMotivo({ tier: "YELLOW", mot: { k: "wallet", col: "resta", p: -15, d: 38.2 } }, "en"), "The largest holds 38.2% ›");
  assert.equal(lineaMotivo({ tier: "RED", mot: { k: "_trampa" } }, "es"), "Tiene una trampa ›");
});

test("cuando: minutos, horas y fecha", () => {
  const h = 3600000, ahora = Date.UTC(2026, 11, 4, 12);
  assert.equal(cuando(ahora - 30000, ahora, "es"), "ahora mismo");
  assert.equal(cuando(ahora - 25 * 60000, ahora, "es"), "hace 25 min");
  assert.equal(cuando(ahora - 3 * h, ahora, "en"), "3 h ago");
  assert.equal(cuando(Date.UTC(2026, 11, 1), ahora, "es"), "el 1/12");
});

test("corta: no se sale del recuadro", () => {
  assert.equal(corta("corto", 10), "corto");
  assert.equal(corta("una frase bastante larga de verdad", 12).length <= 12, true);
});

test("selloSVG: 250×64, colores por tema y texto escapado", () => {
  const s = selloSVG({ tier: "GREEN", t: 0, sym: "<x>" }, "claro", "es", 1000);
  assert.match(s, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="250" height="64"/);
  assert.match(s, /#1b7f50/);
  assert.match(s, /Pocas alertas/);
  assert.doesNotMatch(selloSVG({ tier: "RED", mot: { k: "_trampa" }, t: 0 }, "x", "en", 0), /#bf3128/);   // tema desconocido = oscuro
  assert.match(selloSVG({ tier: "RED", mot: { k: "_trampa" }, t: 0 }, "x", "en", 0), /Serious warning/);
});

test("info: puede llevarlo solo con Pocas alertas o mejor", () => {
  assert.deepEqual(Object.keys(PUEDE).sort(), ["DIAMOND", "GREEN"]);
  assert.equal(info({ m: M, tier: "GREEN", t: 1 }, "es").puede, true);
  const no = info({ m: M, tier: "YELLOW", mot: { k: "wallet", col: "resta", p: -15, d: 38.2 }, t: 1 }, "es");
  assert.equal(no.puede, false);
  assert.equal(no.motivo, "La mayor tiene el 38,2 %");
  assert.deepEqual(info(null), { found: false });
});

// D1 de mentira: lo justo para obtener() y vuelta()
function db(filas) {
  const t = new Map(filas.map((f) => [f.m, Object.assign({}, f)]));
  const prep = (sql) => ({ args: [], bind(...a) { this.args = a; return this; },
    async run() {
      if (/^UPDATE sello SET pide/.test(sql)) { const f = t.get(this.args[1]); if (f) f.pide = this.args[0]; }
      if (/^INSERT INTO sello/.test(sql)) { const [m, tier, ap, mot, sym, tt, pide] = this.args; const o = t.get(m) || {}; t.set(m, { m, tier, ap, mot, sym, t: tt, pide: pide == null ? o.pide : pide }); }
      if (/^DELETE FROM sello/.test(sql)) for (const [m, f] of t) if ((f.pide || f.t) < this.args[0]) t.delete(m);
      return {};
    },
    async first() { if (/COUNT/.test(sql)) return { n: t.size }; return t.get(this.args[0]) || null; },
    async all() { return { results: [...t.values()].filter((f) => f.t < this.args[0]).sort((a, b) => a.t - b.t).slice(0, this.args[1]).map((f) => ({ m: f.m })) }; } });
  return { t, prepare: prep };
}

test("obtener: si lo guardado es de la última hora no gasta nada y apunta que lo pidieron", async () => {
  const ahora = 10 * 86400000, D = db([{ m: M, tier: "GREEN", ap: "defi", mot: null, sym: "RAY", t: ahora - 600000, pide: 1 }]);
  let gastado = 0;
  const st = await obtener({ DB: D }, M, ahora, { pide: true, gasto: async () => { gastado++; return true; } });
  assert.equal(st.tier, "GREEN");
  assert.equal(gastado, 0);
  assert.equal(D.t.get(M).pide, ahora);
});

test("obtener: sin presupuesto y sin nada guardado, error (el Worker da 503 sin caché)", async () => {
  await assert.rejects(obtener({ DB: db([]) }, M, 1, { gasto: async () => false }), /presupuesto/);
});

test("vuelta: borra lo que nadie pide desde hace 30 días", async () => {
  const ahora = 100 * 86400000, D = db([{ m: "viejo", tier: "GREEN", t: ahora - 31 * 86400000, pide: ahora - 31 * 86400000 },
    { m: "nuevo", tier: "GREEN", t: ahora - 600000, pide: ahora }]);
  await vuelta({ DB: D }, ahora);
  assert.deepEqual([...D.t.keys()], ["nuevo"]);
});

test("claveCache del sello: solo tema y lang", () => {
  const k = claveCache(new Request("https://token.solflag.com/sello/" + M + ".svg?x=1&tema=claro&lang=en&y=2"));
  assert.equal(new URL(k.url).search, "?tema=claro&lang=en");
  assert.equal(new URL(claveCache(new Request("https://api.solflag.com/api/sello/" + M + "?zz=3")).url).search, "");
});
