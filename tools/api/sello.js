// Sello de SolFlag para webs de proyectos (4/12/2026; maquetas aprobadas en maquetas/sello/).
// Un SVG de 250×64 que cualquier proyecto pone en su web dentro de un enlace a su ficha (token.solflag.com/<mint>).
// Va en directo: el nivel lo calcula el MISMO motor que la web (analyzeToken + perfil del apartado) dentro del Worker,
// cada hora para los tokens cuyo sello se ha pedido en los últimos 30 días (tabla sello de D1).
// Reglas (públicas en /sello/ y Cómo funciona): lo puede llevar cualquier token que hoy salga «Sin alertas importantes»
// o «Pocas alertas»; si empeora NO desaparece: enseña el nivel nuevo y el motivo principal. Nunca se compra.
//
//   GET token.solflag.com/sello/<mint>.svg[?tema=claro][&lang=en]   el sello (15 min en caché)
//   GET api.solflag.com/api/sello/<mint>[?lang=en]                    para la página /sello/: si puede llevarlo y por qué

import { createScanner, setIssuers } from "solana-risk-engine";
import { dato } from "./nota.js";
import ICONO from "./sello-icono.js";

export const TABLA = "CREATE TABLE IF NOT EXISTS sello (m TEXT PRIMARY KEY, tier TEXT, ap TEXT, mot TEXT, sym TEXT, t INTEGER, pide INTEGER)";
export const PUEDE = { DIAMOND: 1, GREEN: 1 };   // los niveles que pueden llevarlo
export const DIAS_VIVO = 30;                     // sin pedir el sello en 30 días, sale de la tabla
export const POR_HORA = 40;                      // tokens recalculados como mucho en cada vuelta del reloj
export const MAX_TABLA = 500;                    // tope de tokens vigilados (que nadie llene la tabla)
const HORA = 3600000, DIA = 86400000;
export const ESPERA = 20000;   // como mucho 20 s por token: un sello no puede dejar la web de un proyecto esperando
export const ESPERA_VUELTA = 60000;   // en la vuelta de cada hora nadie espera: los tokens grandes (USDC, ORCA…) necesitan más

const NIV = {
  es: { DIAMOND: "Sin alertas importantes", GREEN: "Pocas alertas", YELLOW: "Revisar", ORANGE: "Muchas alertas", RED: "Alerta grave", NONE: "Sin mercado" },
  en: { DIAMOND: "No major warnings", GREEN: "Few warnings", YELLOW: "Check", ORANGE: "Many warnings", RED: "Serious warning", NONE: "No market" },
};
const TXT = {
  es: { rev: "revisado", hace: (n, u) => "hace " + n + (u === "m" ? " min" : " h"), ahora: "ahora mismo", el: (f) => "el " + f,
    verif: "✓ Proyecto verificado · ver ficha ›", bien: "Quién lo lanzó y quién lo tiene ›", sinMercado: "No tiene mercado ahora ›",
    trampa: "Tiene una trampa ›", muerto: "Sin liquidez ›", alt: "Sello de SolFlag" },
  en: { rev: "checked", hace: (n, u) => n + (u === "m" ? " min" : " h") + " ago", ahora: "just now", el: (f) => "on " + f,
    verif: "✓ Verified project · view profile ›", bien: "Who launched it and who holds it ›", sinMercado: "No market right now ›",
    trampa: "It has a trap ›", muerto: "No liquidity ›", alt: "SolFlag badge" },
};
// colores de nivel: en oscuro los de la web; en claro, más oscuros para que se lean sobre blanco (maqueta)
const COL = {
  osc: { DIAMOND: "#7dd3fc", GREEN: "#4ade80", YELLOW: "#fbbf24", ORANGE: "#fb923c", RED: "#ff6b6b", NONE: "#c9c1ea" },
  cla: { DIAMOND: "#0369a1", GREEN: "#1b7f50", YELLOW: "#a96a14", ORANGE: "#c2410c", RED: "#bf3128", NONE: "#5b6472" },
};
const BORDE = {
  osc: { YELLOW: "rgba(251,191,36,.45)", ORANGE: "rgba(251,146,60,.5)", RED: "rgba(255,107,107,.55)", def: "rgba(196,181,253,.28)" },
  cla: { YELLOW: "#f0d49c", ORANGE: "#fdc9a3", RED: "#f1b5b0", def: "#d9e0e8" },
};
const FONDO = { osc: ["#0c0a1c", "#f1eeff"], cla: ["#ffffff", "#131a23"] };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// una línea que no se salga del recuadro (sin medir el texto: por número de letras)
export function corta(s, n) { s = String(s || ""); return s.length <= n ? s : s.slice(0, n - 1).replace(/[\s·,]+$/, "") + "…"; }

// el motivo principal: el chequeo que más resta (grave antes que resta); null si no hay ninguno
export function motivo(checks) {
  const malos = (checks || []).filter((c) => c && (c.col === "grave" || c.col === "resta"));
  if (!malos.length) return null;
  malos.sort((a, b) => (a.col === "grave" ? 0 : 1) - (b.col === "grave" ? 0 : 1) || (a.p || 0) - (b.p || 0));
  const c = malos[0];
  return { k: c.k, col: c.col, p: c.p, d: c.d === undefined ? null : c.d };
}

// lo que se guarda de un resultado del motor
export function estado(m, res, ahora) {
  const p = res && res.perfil;
  const tier = p && p.tier ? p.tier : "NONE";
  let mot = null;
  if (p && p.trap) mot = { k: "_trampa" };
  else if (p && p.dead) mot = { k: "_muerto" };
  else if (p && !PUEDE[tier]) mot = motivo(p.checks);
  return { m, tier, ap: (p && p.ap) || null, mot, sym: (res && res.sym) || "", t: ahora };
}

// el motivo en una línea, con el nombre y el dato del chequeo como en la ficha
const NOMBRE = {
  es: { copia: "Es una copia", oficial: "Emisor sin revisar", claves: "Claves del emisor cambiadas", precio: "Precio lejos del real", reservas: "Reservas",
    liquidez: "Poca liquidez", mover: "El emisor puede mover tokens", comision: "Cobra al transferir", control: "Control del creador",
    reparto: "Pocos lo tienen casi todo", wallet: "Una wallet grande", lp: "Liquidez sin bloquear", volumen: "Poco volumen", edad: "Muy nuevo",
    creador: "Historial del creador", crear: "Se puede crear más", congelar: "Puede congelar saldos", desbloqueos: "Desbloqueos", hackeo: "Hackeo",
    puente: "Depende del puente", organico: "Pocos compradores reales", traders: "Poca actividad real", titulares: "Pocos titulares" },
  en: { copia: "It is a copy", oficial: "Issuer not reviewed", claves: "Issuer keys changed", precio: "Price far from the real one", reservas: "Reserves",
    liquidez: "Low liquidity", mover: "The issuer can move tokens", comision: "Charges on transfers", control: "Creator control",
    reparto: "A few hold almost all", wallet: "One big wallet", lp: "Liquidity not locked", volumen: "Low volume", edad: "Very new",
    creador: "Creator track record", crear: "More can be minted", congelar: "Can freeze balances", desbloqueos: "Unlocks", hackeo: "Hack",
    puente: "Depends on the bridge", organico: "Few real buyers", traders: "Little real activity", titulares: "Few holders" },
};
export function lineaMotivo(st, L) {
  const x = TXT[L] || TXT.es;
  if (st.tier === "DIAMOND") return x.verif;
  if (st.tier === "GREEN") return x.bien;
  if (st.tier === "NONE") return x.sinMercado;
  const mo = st.mot;
  if (!mo) return x.bien;
  if (mo.k === "_trampa") return x.trampa;
  if (mo.k === "_muerto") return x.muerto;
  const nom = (NOMBRE[L] || NOMBRE.es)[mo.k] || "";
  let d = "";
  try { d = dato(mo, L); } catch (e) {}
  // el dato ya lo dice todo («La mayor tiene el 38,2 %»); si es largo o no hay, el nombre del chequeo
  return (d && d.length <= 34 ? d : nom || d || x.bien.replace(/ ›$/, "")) + " ›";
}

export function cuando(t, ahora, L) {
  const x = TXT[L] || TXT.es, d = ahora - t;
  if (!t || d < 0) return x.ahora;
  if (d < 2 * 60000) return x.ahora;
  if (d < HORA) return x.hace(Math.floor(d / 60000), "m");
  if (d < DIA) return x.hace(Math.floor(d / HORA), "h");
  const f = new Date(t);
  return x.el(L === "en" ? f.getUTCMonth() + 1 + "/" + f.getUTCDate() : f.getUTCDate() + "/" + (f.getUTCMonth() + 1));
}

// el icono de SolFlag (pirámide de cubos) metido dentro del sello: un <img> con SVG no puede cargar nada de fuera
const icono = (x, y, s) => String(ICONO).replace(/^<svg /, '<svg x="' + x + '" y="' + y + '" width="' + s + '" height="' + s + '" ').replace(/ width="512" height="512"/, "");

export function selloSVG(st, tema, L, ahora) {
  const T = tema === "claro" ? "cla" : "osc", x = TXT[L] || TXT.es;
  const tier = st && st.tier ? st.tier : "NONE";
  const [bg, fg] = FONDO[T], col = COL[T][tier] || COL[T].NONE, borde = BORDE[T][tier] || BORDE[T].def;
  const niv = (NIV[L] || NIV.es)[tier] || "";
  const arriba = x.rev + " " + cuando(st && st.t, ahora, L);
  const linea = corta(lineaMotivo(st || { tier }, L).replace(/ ›$/, ""), 34) + " ›";
  const fam = "Manrope,'Segoe UI',system-ui,-apple-system,Helvetica,Arial,sans-serif";
  const titulo = "SolFlag: " + niv + " · " + linea.replace(/ ›$/, "");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="64" viewBox="0 0 250 64" role="img" aria-label="' + esc(titulo) + '">' +
    "<title>" + esc(titulo) + "</title>" +
    '<rect x=".5" y=".5" width="249" height="63" rx="12" fill="' + bg + '" stroke="' + borde + '"/>' +
    icono(11, 15, 34) +
    '<g font-family="' + esc(fam) + '" fill="' + fg + '">' +
    '<text x="56" y="21" font-size="10.5" opacity=".75"><tspan font-weight="800">SolFlag</tspan> · ' + esc(arriba) + "</text>" +
    '<circle cx="60" cy="33.5" r="4" fill="' + col + '"/>' +
    '<text x="70" y="38.5" font-size="15" font-weight="800" fill="' + col + '">' + esc(niv) + "</text>" +
    '<text x="56" y="53" font-size="10.5" opacity=".85">' + esc(linea) + "</text>" +
    "</g></svg>";
}

// ---------- cálculo con el motor ----------
let base = null, baseT = 0;   // perfiles.json y emisores.json, una vez por hora y aislamiento
async function datos(fetchFn) {
  if (base && Date.now() - baseT < HORA) return base;
  const j = async (u) => { try { const r = await fetchFn(u); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  const [perf, emi] = await Promise.all([j("https://solflag.com/datos/perfiles.json"), j("https://solflag.com/emisores.json")]);
  if (emi && emi.emisores) setIssuers(emi.emisores);
  base = { perf: (perf && perf.t) || {} }; baseT = Date.now();
  return base;
}

// analiza un token con el motor (como notas.mjs: analyzeToken + perfil). Sin GeckoTerminal: da 429 a las IPs de Cloudflare.
export async function calcular(env, m, ahora, fetchFn, espera) {
  fetchFn = fetchFn || ((u, i) => fetch(u, i));
  const d = await datos(fetchFn);
  const sc = createScanner({ rpcUrl: env.SOLANA_RPC, fetch: fetchFn, signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(espera || ESPERA) : undefined });
  let res = null;
  try { res = await sc.analyzeToken(m, { perfil: d.perf[m] || null, noGecko: true }); }
  catch (e) { if (e && (e.code === "IS_NFT" || e.code === "INVALID_ADDRESS")) return null; throw e; }
  return estado(m, res, ahora);
}

const fila = (r) => r ? { m: r.m, tier: r.tier, ap: r.ap, mot: r.mot ? JSON.parse(r.mot) : null, sym: r.sym, t: r.t, pide: r.pide } : null;

export async function leer(db, m) {
  await db.prepare(TABLA).run();
  return fila(await db.prepare("SELECT * FROM sello WHERE m = ?").bind(m).first());
}

export async function guardar(db, st, pide) {
  await db.prepare("INSERT INTO sello (m, tier, ap, mot, sym, t, pide) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) " +
    "ON CONFLICT(m) DO UPDATE SET tier = ?2, ap = ?3, mot = ?4, sym = ?5, t = ?6, pide = COALESCE(?7, pide)")
    .bind(st.m, st.tier, st.ap, st.mot ? JSON.stringify(st.mot) : null, st.sym || "", st.t, pide || null).run();
}

// el estado de un token para el sello: el guardado si es de la última hora; si no, se calcula (y se guarda si
// puede llevarlo o si ya estaba en la tabla). nuevo = false: no calcular, solo lo guardado (para no gastar Helius).
export async function obtener(env, m, ahora, opts) {
  opts = opts || {};
  const g = await leer(env.DB, m);
  if (g && ahora - g.t < HORA + 10 * 60000) {
    // se apunta que alguien lo pidió (una vez al día como mucho: no escribir en D1 con cada visita)
    if (opts.pide && (!g.pide || ahora - g.pide > DIA)) await env.DB.prepare("UPDATE sello SET pide = ? WHERE m = ?").bind(ahora, m).run();
    return g;
  }
  if (opts.nuevo === false) return g;
  if (opts.gasto && !(await opts.gasto())) { if (g) return g; throw new Error("presupuesto"); }   // tope diario de Helius
  const st = await calcular(env, m, ahora, opts.fetch);
  if (!st) return null;
  const cabe = g || (PUEDE[st.tier] && (await env.DB.prepare("SELECT COUNT(*) AS n FROM sello").first()).n < MAX_TABLA);
  if (cabe) await guardar(env.DB, st, opts.pide ? ahora : null);
  return Object.assign({ pide: g && g.pide }, st);
}

// la vuelta de cada hora: borra los que nadie pide desde hace 30 días y recalcula los demás, los más viejos primero
export async function vuelta(env, ahora, fetchFn) {
  await env.DB.prepare(TABLA).run();
  await env.DB.prepare("DELETE FROM sello WHERE COALESCE(pide, t) < ?").bind(ahora - DIAS_VIVO * DIA).run();
  const filas = (await env.DB.prepare("SELECT m FROM sello WHERE t < ? ORDER BY t LIMIT ?").bind(ahora - 30 * 60000, POR_HORA).all()).results || [];
  let ok = 0, mal = 0;
  for (let i = 0; i < filas.length; i += 3) {   // de 3 en 3, como notas.mjs
    await Promise.all(filas.slice(i, i + 3).map(async ({ m }) => {
      try { const st = await calcular(env, m, ahora, fetchFn, ESPERA_VUELTA); if (st) { await guardar(env.DB, st, null); ok++; } else mal++; }
      catch (e) { mal++; console.log("sello:", m.slice(0, 6), e && e.message); }
    }));
  }
  if (filas.length) console.log("sello: " + ok + " recalculados, " + mal + " fallos");
  return { ok, mal };
}

// respuesta para la página /sello/ (comprobar un token)
export function info(st, L) {
  L = L === "en" ? "en" : "es";
  if (!st) return { found: false };
  return { found: true, mint: st.m, sym: st.sym || "", tier: st.tier, nivel: (NIV[L] || NIV.es)[st.tier] || "", puede: !!PUEDE[st.tier],
    verificado: st.tier === "DIAMOND", motivo: PUEDE[st.tier] ? "" : lineaMotivo(st, L).replace(/ ›$/, ""), t: st.t };
}
