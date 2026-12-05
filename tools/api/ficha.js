// Ficha pública de cada token en https://token.solflag.com/<mint> (en inglés: /en/<mint>). Maqueta aprobada:
// maquetas/escaner/ficha-token-ejemplos.html. La sirve el mismo Worker que la API (worker.js la llama cuando la
// petición llega por token.solflag.com): HTML ya hecho, para que Google la lea y que al compartir el enlace salga la
// vista previa de ESE token.
//
// De dónde sale cada cosa:
//   · nuestra base D1 (la llena el recolector): quién pagó, creó y financió, con su historial; primeros compradores;
//     liquidez, nivel al lanzarse y resultado a 24 h; otros tokens del creador; cuántas veces se escaneó (pedidos)
//   · el registro publicado (solflag.com/datos/registro/AAAA-MM-DD.json): el resultado a los 7 días
//   · DexScreener, al abrirla: nombre, logo, capitalización y liquidez de hoy, y dónde cotiza
// Lo que no está (token grande que vimos tarde, sin compradores…) se dice en cada apartado, sin inventar.
// Solo hechos de la cadena: nunca «scam». Todo lo que viene de fuera (nombre, símbolo, logo) se escapa.
// Los textos están en la tabla T (es / en): la página es la misma en los dos idiomas.
//
//   GET /<mint>  ·  GET /en/<mint>   la ficha
//   GET /sitemap.xml                 las fichas de nuestra base (con su versión en inglés), para Google
//   GET /robots.txt
//   GET /  ·  GET /en                índice de fichas: las mismas del sitemap, con enlaces (26/11)

import { PIE_WEB, PIE_HEAD, PIE_JS } from "./pie-web.js";
import { movimientos, esExch } from "./movs.js";
import { notaHTML, NOTA_TIT, NOTA_CSS, NOTA_JS, NOTA_MAX, leer as leerNotas } from "./nota.js";

export const HOST = "token.solflag.com";
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DAY = 86400000;
const BUENAS_MAX = 300;         // del sitemap y del índice: más analizados y lanzamientos que pasaron de 100.000 $ (cada grupo)
const INDICE_MAX = 60;          // de esos dos grupos, cuántos salen en el índice
const OTHERS = 8;               // otros tokens del creador que se enseñan
const SERIE = 3;                // desde cuántos lanzamientos se habla de «en serie»
const REPITE = 10;              // un comprador que entró en el primer bloque de 10 o más lanzamientos más: repetidor
// Topes de lectura: D1 cobra por fila leída, y una wallet en serie puede tener miles de lanzamientos. Se cuenta
// hasta el tope y la ficha dice «200+» o «1.000+». (11/11: Google leyó las 21.500 fichas en horas)
export const TOPE_COMPRAS = 200, TOPE_HISTORIAL = 1000;

export const REGISTRO_DESDE = Date.UTC(2026, 9, 29);   // primer día del registro de lanzamientos
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (a) => (a ? a.slice(0, 4) + "…" + a.slice(-4) : "");
const pad = (n) => String(n).padStart(2, "0");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// números: en español con el punto de miles también en 4 cifras (2.503) y sin ceros de sobra (51 y no 51,00);
// en inglés, 2,503 y 5.64
export function nf(n, d, lang) {
  const [i, f] = Math.abs(n).toFixed(d || 0).split(".");
  const dec = f ? f.replace(/0+$/, "") : "", en = lang === "en";
  return (n < 0 ? "-" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, en ? "," : ".") + (dec ? (en ? "." : ",") + dec : "");
}
export function usd(n, lang) {
  if (n == null || !isFinite(n)) return "—";
  if (lang === "en") {
    if (n >= 1e9) return "$" + nf(n / 1e9, 2, "en") + "B";
    if (n >= 1e6) return "$" + nf(n / 1e6, n >= 1e8 ? 0 : 2, "en") + "M";
    return "$" + nf(n, 0, "en");
  }
  if (n >= 1e9) return nf(n / 1e9, 2) + " mil M$";
  if (n >= 1e6) return nf(n / 1e6, n >= 1e8 ? 0 : 2) + " M$";
  return nf(n) + " $";
}
function fechas(lang) {
  const en = lang === "en";
  const dm = (t) => { const d = new Date(t); return en ? MON[d.getUTCMonth()] + " " + d.getUTCDate() : pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1); };
  const fecha = (t) => { const d = new Date(t); return en ? dm(t) + ", " + d.getUTCFullYear() : dm(t) + "/" + d.getUTCFullYear(); };
  const hora = (t) => { const d = new Date(t); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); };
  return { dm: dm, fecha: fecha, hora: hora, fechaHora: (t) => fecha(t) + " · " + hora(t) + " UTC" };
}

// ---- textos. Las funciones reciben números ya formateados
const T = {
  es: {
    lang: "es", path: "", web: "https://solflag.com/", acierto: "https://solflag.com/acierto/", como: "https://solflag.com/como-funciona/#nivel", comoTxt: "Cómo se decide el nivel →", cc: "deed.es",
    nav: [["?v=escaner", "Escáner"], ["ecosistema/", "Ecosistema"], ["?v=lista", "Mi lista"], ["?v=confluencia", "Comparar"]], bot: "Bot de Telegram", otro: "EN", otroTit: "English version",
    niveles: { RED: ["ROJO", "ROJO"], ORANGE: ["NARANJA", "NARANJA"], YELLOW: ["AMARILLO", "AMARILLO"], GREEN: ["VERDE", "VERDE"], DIAMOND: ["DIAMANTE", "DIAMANTE"],
      HIGH: ["RIESGO ALTO", "ALTO"], MEDIUM: ["RIESGO MEDIO", "MEDIO"], LOW: ["RIESGO BAJO", "BAJO"], SPAM: ["SPAM", "SPAM"], NO_DATA: ["SIN DATOS", "SIN DATOS"], NO_MARKET: ["SIN MERCADO", "SIN MERCADO"] },
    curva: "curva de pump.fun",
    roles: { py: "pagó", cr: "creó", fu: "financió" }, y: " y ",
    motCr: (n, uno, res, dead) => "Su creador ha lanzado " + n + (uno ? " token más" : " tokens más") + (res ? ": de los " + res + " que ya cumplieron 24 h murieron " + dead + "." : "."),
    motFu: (n, res, dead) => "Quien financió al creador ha financiado " + n + " lanzamientos más" + (res ? ": murieron " + dead + " de " + res + " en 24 h." : "."),
    motNada: "Su creador no tiene más lanzamientos en nuestra base.",
    descNivel: (nv, d24) => "Riesgo " + nv.toLowerCase() + " al lanzarse" + (d24 == null ? "" : d24 ? ", murió en 24 h" : ", seguía vivo a las 24 h"),
    descHoy: (v) => "Capitalización hoy " + v, descFin: "Quién lo lanzó, quién lo financió y quién compró primero, en la ficha de SolFlag.",
    titulo: " · Quién lo lanzó y quién lo tiene · SolFlag",
    estados: { nada: "sin datos", vivo: "con mercado hoy", muerto: "muerto en 24 h", seco: "sin liquidez hoy", vivo24: "vivo a las 24 h", espera: "esperando las 24 h" },
    sinLogo: "sin logo", dir: "Dirección", lanz: "Lanzamiento", plat: "Plataforma", dex: "DEX", estado: "Estado", consultas: "Consultas en SolFlag",
    chCara: "Cara conocida", chCreador: "Creador en serie", chFin: "Financiador en serie", chRep: (n) => (n === 1 ? "Un comprador repetidor" : n + " compradores repetidores"),
    selloDef: "Lo que dijo SolFlag al verlo nacer.", tarde: "Lo vimos tarde: no lo analizamos al lanzarse, así que no entra en el registro de aciertos.", noBase: "No está en nuestra base: no lo vimos nacer.",
    ahora: "Autoridades, liquidez bloqueada y reparto de holders se calculan al momento con el motor de SolFlag.", analizar: "Analizar en vivo",
    liqIni: "Liquidez inicial", curvaSin: "en la curva o sin dato", noNacer: "no lo vimos nacer", cap24: "Capitalización a 24 h", aunNo: "aún no",
    vol: "Volumen 24 h", enPrecio: " % en precio", hoyK: "Hoy", sinMercado: "sin mercado", liqHoy: (v) => "liquidez " + v,
    antesDel: (f) => "antes del " + f, antes: "antes", finTit: "Financiación del creador", quienFin: "Quién financió", haFin: (n) => n + " lanzamientos más", haFinK: "Ha financiado",
    finNo: "No disponible: no llegamos a la primera transacción del creador", noDisp: "No disponible",
    pagoCreo: "Pagó y creó", pago: "Pagó", creo: "Creó", quienPago: "Quién pagó", noDispMin: "no disponible", creaTit: "Creación del token", liq: "Liquidez",
    mismoBloque: "mismo bloque", compTit: "Primeras compras", comp2: "Compradores en 2 bloques", bloque0: "En el bloque 0", repK: "Repetidores", repV: (n, lista) => n + " (" + lista + " lanzamientos más)",
    compNo: "No disponible: no lo analizamos al nacer o ya tenía demasiadas transacciones",
    h24Tit: "Primeras 24 horas", murio: "¿Murió?", si: "sí", no: "no", cap: "Capitalización", aun24: "Aún no han pasado 24 h", noSeguia: "No disponible: no lo seguíamos",
    d7Tit: "A los 7 días", d7k: "7 días", muerto: "¿Muerto?", salidas: "Salidas de dinero", salidasNo: "Pendiente: lo estamos estudiando",
    hoy: "hoy", actual: "Estado actual", precio24: "Precio 24 h", mercado: "Mercado", ninguno: "ninguno",
    thMom: "Momento", thVer: "Veredicto", thRes: "Resultado", alLanzarse: "Al lanzarse", a24: "A las 24 h", a7: "A los 7 días", esperando: "esperando", murioV: "murió", seguiaVivo: "seguía vivo", muertoV: "muerto", elDia: (f) => "el " + f,
    enRegistro: "Entra en el registro público de aciertos:", datosAcierto: "Datos y acierto", fueraRegistro: "Fuera del registro de aciertos: no lo analizamos al lanzarse.",
    thSitio: "Sitio", ningunMercado: "Ningún mercado activo.", costeK: "Entrar y salir", costeCon: "Con ", costeNota: "Lo que pierdes al comprar con USDC y vender enseguida, medido ahora con Jupiter.", costeTodos: "Todos los sitios →", costeNo: "Ahora no hemos podido medirlo.",
    chipCara: "cara conocida", chipFinSerie: "financiador en serie", chipSerie: "en serie", chipHist: "con historial", chipNada: "sin más lanzamientos con nosotros",
    wallet: "Wallet", otrosFin: "Otros financiados", otrosLanz: "Otros lanzamientos", muertos24: "Muertos en 24 h", de: " de ",
    detrasNo: "No llegamos a saber quién lo lanzó: tenía demasiadas transacciones cuando lo vimos.", detrasNoBase: "No está en nuestra base todavía.",
    thBloque: "Bloque", thOtros: "Otros lanz.", compNoTabla: "No disponible: no lo analizamos al nacer o tenía demasiadas transacciones.", compNoBase: "No disponible.",
    thToken: "Token", thFecha: "Fecha", thNivel: "Nivel", vivoV: "vivo", ningunoBase: "Ninguno en nuestra base.",
    avisoAntiguo: "<b>Se lanzó antes de que empezáramos a registrar lanzamientos (29/10/2026).</b> No lo vimos nacer, así que no sabemos quién lo lanzó ni quién compró primero: aquí tienes su mercado y lo que vemos hoy.",
    avisoNoBase: (link) => "<b>Aún no está en nuestra base.</b> No lo vimos nacer, así que no sabemos quién lo lanzó ni quién compró primero. " + link + " y lo analizaremos en la próxima media hora.", escanealo: "Escanéalo en SolFlag",
    avisoParcial: "<b>Ficha parcial.</b> Lo vimos tarde o ya tenía demasiadas transacciones: lo que falta se indica en cada apartado.",
    fichaTec: "Ficha técnica", historial: "historial del token", actualizada: "Actualizada", compartir: "Compartir", copiado: "Enlace copiado", vigilar: "Vigilar en Telegram",
    secciones: ["Identificación", "Veredicto al lanzarse", "Riesgo técnico ahora", "Cifras clave", "Historial cronológico", "Qué dijimos y qué pasó", "Dónde cotiza", "Quién está detrás", "Primeros compradores", "Otros tokens del mismo creador"],
    fuentes: "Fuentes", fuentesTxt: "Base de SolFlag, RugCheck, DexScreener y nodos de Solana", citar: "Citar esta ficha", datos: "datos", correccion: "Corrección", algunDato: "¿Algún dato está mal?", pide: "Pide que lo corrijamos", asunto: "Corrección ficha ",
    nota: "Nota", notaTxt: "Solo hechos de la cadena. No es consejo de inversión.",
    nfTit: "Token no encontrado · SolFlag", nfH: "No encontramos este token", nfNoBase: "No está en nuestra base ni tiene mercado en DexScreener. ", nfInval: "Esa dirección no es válida. ", nfBusca: "Búscalo en el escáner de SolFlag",
    nfFalloH: "No hemos podido cargar esta ficha", nfFallo: "Ahora mismo no nos llegan los datos del mercado. Recarga la página en un minuto o "
  },
  en: {
    lang: "en", path: "en/", web: "https://solflag.com/en/", acierto: "https://solflag.com/en/accuracy/", como: "https://solflag.com/en/how-it-works/#nivel", comoTxt: "How the level is decided →", cc: "deed.en",
    nav: [["?v=escaner", "Scanner"], ["ecosystem/", "Ecosystem"], ["?v=lista", "My list"], ["?v=confluencia", "Compare"]], bot: "Telegram bot", otro: "ES", otroTit: "Versión en español",
    niveles: { RED: ["RED", "RED"], ORANGE: ["ORANGE", "ORANGE"], YELLOW: ["YELLOW", "YELLOW"], GREEN: ["GREEN", "GREEN"], DIAMOND: ["DIAMOND", "DIAMOND"],
      HIGH: ["HIGH RISK", "HIGH"], MEDIUM: ["MEDIUM RISK", "MEDIUM"], LOW: ["LOW RISK", "LOW"], SPAM: ["SPAM", "SPAM"], NO_DATA: ["NO DATA", "NO DATA"], NO_MARKET: ["NO MARKET", "NO MARKET"] },
    curva: "pump.fun curve",
    roles: { py: "paid", cr: "created", fu: "funded" }, y: " and ",
    motCr: (n, uno, res, dead) => "Its creator has launched " + n + (uno ? " more token" : " more tokens") + (res ? ": of the " + res + " that already turned 24 h, " + dead + " died." : "."),
    motFu: (n, res, dead) => "Whoever funded the creator has funded " + n + " more launches" + (res ? ": " + dead + " of " + res + " died within 24 h." : "."),
    motNada: "Its creator has no other launches in our database.",
    descNivel: (nv, d24) => nv.charAt(0) + nv.slice(1).toLowerCase() + " risk at launch" + (d24 == null ? "" : d24 ? ", died within 24 h" : ", still alive at 24 h"),
    descHoy: (v) => "Market cap today " + v, descFin: "Who launched it, who funded it and who bought first, in its SolFlag file.",
    titulo: " · Who launched it and who holds it · SolFlag",
    estados: { nada: "no data", vivo: "trading today", muerto: "dead within 24 h", seco: "no liquidity today", vivo24: "alive at 24 h", espera: "waiting for 24 h" },
    sinLogo: "no logo", dir: "Address", lanz: "Launch", plat: "Platform", dex: "DEX", estado: "Status", consultas: "Lookups on SolFlag",
    chCara: "Known face", chCreador: "Serial creator", chFin: "Serial funder", chRep: (n) => (n === 1 ? "One repeat buyer" : n + " repeat buyers"),
    selloDef: "What SolFlag said when it was born.", tarde: "We saw it late: we didn't analyze it at launch, so it isn't in the accuracy record.", noBase: "Not in our database: we didn't see it launch.",
    ahora: "Authorities, locked liquidity and holder distribution are calculated live by the SolFlag engine.", analizar: "Analyze live",
    liqIni: "Initial liquidity", curvaSin: "on the curve or no data", noNacer: "we didn't see it launch", cap24: "Market cap at 24 h", aunNo: "not yet",
    vol: "24 h volume", enPrecio: "% in price", hoyK: "Today", sinMercado: "no market", liqHoy: (v) => "liquidity " + v,
    antesDel: (f) => "before " + f, antes: "before", finTit: "Creator funding", quienFin: "Funded by", haFin: (n) => n + " more launches", haFinK: "Has funded",
    finNo: "Not available: we couldn't reach the creator's first transaction", noDisp: "Not available",
    pagoCreo: "Paid and created", pago: "Paid", creo: "Created", quienPago: "Paid by", noDispMin: "not available", creaTit: "Token creation", liq: "Liquidity",
    mismoBloque: "same block", compTit: "First buys", comp2: "Buyers in 2 blocks", bloque0: "In block 0", repK: "Repeat buyers", repV: (n, lista) => n + " (" + lista + " more launches)",
    compNo: "Not available: we didn't analyze it at launch or it already had too many transactions",
    h24Tit: "First 24 hours", murio: "Died?", si: "yes", no: "no", cap: "Market cap", aun24: "24 h haven't passed yet", noSeguia: "Not available: we weren't following it",
    d7Tit: "After 7 days", d7k: "7 days", muerto: "Dead?", salidas: "Money outflows", salidasNo: "Pending: we're studying it",
    hoy: "today", actual: "Current status", precio24: "24 h price", mercado: "Market", ninguno: "none",
    thMom: "When", thVer: "Verdict", thRes: "Outcome", alLanzarse: "At launch", a24: "At 24 h", a7: "After 7 days", esperando: "waiting", murioV: "died", seguiaVivo: "still alive", muertoV: "dead", elDia: (f) => "on " + f,
    enRegistro: "It's part of the public accuracy record:", datosAcierto: "Data & accuracy", fueraRegistro: "Not in the accuracy record: we didn't analyze it at launch.",
    thSitio: "Where", ningunMercado: "No active market.", costeK: "Getting in and out", costeCon: "With ", costeNota: "What you lose buying with USDC and selling right away, measured now with Jupiter.", costeTodos: "All venues →", costeNo: "We could not measure it right now.",
    chipCara: "known face", chipFinSerie: "serial funder", chipSerie: "serial", chipHist: "has history", chipNada: "no other launches with us",
    wallet: "Wallet", otrosFin: "Other funded", otrosLanz: "Other launches", muertos24: "Dead within 24 h", de: " of ",
    detrasNo: "We couldn't find out who launched it: it had too many transactions when we saw it.", detrasNoBase: "Not in our database yet.",
    thBloque: "Block", thOtros: "Other launches", compNoTabla: "Not available: we didn't analyze it at launch or it had too many transactions.", compNoBase: "Not available.",
    thToken: "Token", thFecha: "Date", thNivel: "Level", vivoV: "alive", ningunoBase: "None in our database.",
    avisoAntiguo: "<b>It launched before we started recording launches (29/10/2026).</b> We did not see it launch, so we do not know who launched it or who bought first: here is its market and what we see today.",
    avisoNoBase: (link) => "<b>Not in our database yet.</b> We didn't see it launch, so we don't know who launched it or who bought first. " + link + " and we'll analyze it within the next half hour.", escanealo: "Scan it on SolFlag",
    avisoParcial: "<b>Partial file.</b> We saw it late or it already had too many transactions: what's missing is noted in each section.",
    fichaTec: "Token file", historial: "token history", actualizada: "Updated", compartir: "Share", copiado: "Link copied", vigilar: "Watch on Telegram",
    secciones: ["Identification", "Verdict at launch", "Technical risk now", "Key figures", "Timeline", "What we said and what happened", "Where it trades", "Who is behind it", "First buyers", "Other tokens by the same creator"],
    fuentes: "Sources", fuentesTxt: "SolFlag database, RugCheck, DexScreener and Solana nodes", citar: "Cite this file", datos: "data", correccion: "Correction", algunDato: "Is any data wrong?", pide: "Ask us to fix it", asunto: "Correction token file ",
    nota: "Note", notaTxt: "On-chain facts only. Not investment advice.",
    nfTit: "Token not found · SolFlag", nfH: "We couldn't find this token", nfNoBase: "It's not in our database and has no market on DexScreener. ", nfInval: "That address isn't valid. ", nfBusca: "Look it up in the SolFlag scanner",
    nfFalloH: "We couldn't load this token file", nfFallo: "The market data isn't reaching us right now. Reload the page in a minute or "
  }
};
export const NIVEL_CLASE = { RED: "hi", ORANGE: "or", YELLOW: "mi", GREEN: "lo", DIAMOND: "di", HIGH: "hi", MEDIUM: "mi", LOW: "lo", SPAM: "hi", NO_DATA: "", NO_MARKET: "" };
// cinco niveles (motor 0.6.0, 14/11): tr si el recolector ya lo guardó; si no, el nivel de siempre
export function nivelDe(r) { return r ? r.tr || r.lvl || null : null; }
const PLAT = { pump_fun: "pump.fun", pumpfun: "pump.fun", "pump-fun": "pump.fun", bonk: "LetsBonk", raydium_launchlab: "Raydium LaunchLab",
  launchlab: "Raydium LaunchLab", moonshot: "Moonshot", bags: "Bags", stonkfun: "Stonk.fun", believe: "Believe", meteora_dbc: "Meteora DBC" };
const DEXN = { pumpswap: "PumpSwap", raydium: "Raydium", meteora: "Meteora", orca: "Orca", "raydium-clmm": "Raydium CLMM", "raydium-cp": "Raydium CPMM",
  meteoradbc: "Meteora DBC", launchlab: "Raydium LaunchLab" };
const platName = (p) => PLAT[p] || p || "—";
const dexName = (d, t) => (d === "pump-fun" || d === "pumpfun" ? t.curva : DEXN[d] || d || "—");

async function all(db, sql, args) { return (await db.prepare(sql).bind(...args).all()).results || []; }
const SUM = "COUNT(*) AS n, SUM(dead24 IS NOT NULL) AS resolved, SUM(dead24 = 1) AS dead24";

// Todo lo que la base sabe del token. lanz null si no está (puede estar solo en pedidos)
export async function datosBase(db, m) {
  const r = (await all(db, "SELECT * FROM lanz WHERE m = ?1", [m]))[0] || null;
  const ped = (await all(db, "SELECT n FROM pedidos WHERE m = ?1", [m]).catch(() => []))[0];
  // 28/11: historial de la nota (tabla notas, la llena tools/notas una vez al día); si la tabla aún no existe, vacío
  const notas = await all(db, "SELECT dia, pts, tier, ap, ck FROM notas WHERE m = ?1 ORDER BY dia DESC LIMIT " + NOTA_MAX, [m]).catch(() => []);
  const out = { lanz: r, consultas: ped ? ped.n : 0, roles: [], buyers: [], others: [], notas };
  if (!r) return out;
  // quién está detrás: cada wallet una vez, con todos sus papeles en este token y su historial en el papel principal
  const seen = {};
  for (const c of ["py", "cr", "fu"]) {
    const w = r[c]; if (!w) continue;
    if (seen[w]) { seen[w].cols.push(c); continue; }
    const h = (await all(db, "SELECT " + SUM + " FROM (SELECT dead24 FROM lanz WHERE " + c + " = ?1 AND m <> ?2 LIMIT " + TOPE_HISTORIAL + ")", [w, m]))[0] || {};
    seen[w] = { wallet: w, col: c, cols: [c], n: h.n || 0, resolved: h.resolved || 0, dead24: h.dead24 || 0, tope: (h.n || 0) >= TOPE_HISTORIAL };
    out.roles.push(seen[w]);
  }
  out.buyers = await all(db, "SELECT c.w, c.d, (SELECT COUNT(*) FROM (SELECT 1 FROM compras x WHERE x.w = c.w AND x.m <> c.m LIMIT " + TOPE_COMPRAS + ")) AS otros FROM compras c WHERE c.m = ?1 ORDER BY c.d, c.w", [m]);
  if (r.cr) out.others = await all(db, "SELECT m, t, lvl, tr, dead24 FROM lanz WHERE cr = ?1 AND m <> ?2 ORDER BY t DESC LIMIT " + OTHERS, [r.cr, m]);
  return out;
}

// DexScreener: pares donde el token es la base; el principal, el de más liquidez
export function mercado(pairs, m) {
  const ps = (Array.isArray(pairs) ? pairs : []).filter((p) => p && p.baseToken && p.baseToken.address === m);
  if (!ps.length) return null;
  ps.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0));
  const p = ps[0], dexes = {};
  ps.forEach((x) => { const k = x.dexId || "?"; dexes[k] = (dexes[k] || 0) + ((x.liquidity && x.liquidity.usd) || 0); });
  const img = p.info && p.info.imageUrl;
  return { name: p.baseToken.name, symbol: p.baseToken.symbol, image: /^https:\/\//.test(img || "") ? img : null,
    mc: p.marketCap || p.fdv || null, liq: ps.reduce((s, x) => s + ((x.liquidity && x.liquidity.usd) || 0), 0),
    dex: p.dexId, created: ps.reduce((t, x) => (x.pairCreatedAt && x.pairCreatedAt < t ? x.pairCreatedAt : t), Infinity),
    vol: p.volume && p.volume.h24, ch: p.priceChange && p.priceChange.h24,
    dexes: Object.keys(dexes).map((k) => ({ dex: k, liq: dexes[k] })).sort((a, b) => b.liq - a.liq) };
}

// Respaldo con Jupiter (3/12): DexScreener a veces no contesta al Worker (Google veía 41 fichas con 5xx) y no conoce
// algunos tokens reales (USDGO 72puLt…: 4,5 M$ de liquidez y para él no existe). Mismo formato que mercado(), sin reparto por DEX
export function mercadoJup(list, m) {
  const p = (Array.isArray(list) ? list : []).find((x) => x && x.id === m);
  if (!p || !(p.liquidity > 0)) return null;
  const s = p.stats24h || {}, created = Date.parse((p.firstPool && p.firstPool.createdAt) || "");
  return { name: p.name, symbol: p.symbol, image: /^https:\/\//.test(p.icon || "") ? p.icon : null,
    mc: p.mcap || p.fdv || null, liq: p.liquidity, dex: null, created: isFinite(created) ? created : Infinity,
    vol: (s.buyVolume || 0) + (s.sellVolume || 0) || null, ch: typeof s.priceChange === "number" ? s.priceChange : undefined, dexes: [] };
}

// null = no se pudo preguntar (corte, límite, error): no es lo mismo que «no existe». Un intento más y los fallos no se guardan en la caché
async function getJSON(url, ttl) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "SolFlag/1.0 (+https://solflag.com)" }, signal: AbortSignal.timeout(4000),
        cf: { cacheTtlByStatus: { "200-299": ttl, "300-599": 0 }, cacheEverything: true } });
      if (r.ok) return await r.json();
    } catch (e) { /* otro intento */ }
    if (i === 0) await new Promise((res) => setTimeout(res, 700));
  }
  return null;
}

// Frase del veredicto: el hecho más fuerte que tenemos, en números
function motivo(d, t, n) {
  const by = (c) => d.roles.find((x) => x.cols.includes(c));
  const cr = by("cr") || by("py"), fu = by("fu");
  const nn = (x) => n(x.n) + (x.tope ? "+" : "");
  if (cr && cr.n && (cr.n >= SERIE || !(fu && fu.n >= SERIE))) return t.motCr(nn(cr), cr.n === 1, cr.resolved && !cr.tope ? n(cr.resolved) : 0, n(cr.dead24));
  if (fu && fu.n >= SERIE) return t.motFu(nn(fu), fu.resolved && !fu.tope ? n(fu.resolved) : 0, n(fu.dead24));
  if (cr) return t.motNada;
  return "";
}

// 5/12: textos del apartado de ballenas
const BALLENAS = {
  es: { tit: "Ballenas · últimos 7 días", th: ["Cuándo (UTC)", "Wallet", "Qué hizo", "Cantidad", "Valor", "% del total"],
    manda: (x) => "Envía a <b>" + x + "</b>", saca: (x) => "Saca de <b>" + x + "</b>", suelta: "Saca tokens", recibe: "Recibe tokens",
    tag: { rx: "a exchange", vx: "sale de exchange", a: "movimiento", r: "sale", v: "entra" },
    dato: (w, x, sale) => "La wallet " + w + (sale ? " ha mandado tokens a <b>" + x + "</b> más de una vez esta semana." : " ha sacado tokens de <b>" + x + "</b> más de una vez esta semana."),
    pie: "Movimientos de 25.000 $ o más de las 10 mayores wallets y de las del equipo, con 15 min de retraso. Un movimiento no es siempre una venta." },
  en: { tit: "Whales · last 7 days", th: ["When (UTC)", "Wallet", "What it did", "Amount", "Value", "% of supply"],
    manda: (x) => "Sends to <b>" + x + "</b>", saca: (x) => "Takes out of <b>" + x + "</b>", suelta: "Moves tokens out", recibe: "Receives tokens",
    tag: { rx: "to exchange", vx: "out of exchange", a: "move", r: "out", v: "in" },
    dato: (w, x, sale) => "The wallet " + w + (sale ? " has sent tokens to <b>" + x + "</b> more than once this week." : " has taken tokens out of <b>" + x + "</b> more than once this week."),
    pie: "Moves of $25,000 or more by the 10 largest wallets and the team wallets, 15 min delayed. A move is not always a sale." }
};
const card = (n, title, body, cls) => '<section class="card' + (cls ? " " + cls : "") + '"><h2><span class="n">' + n + "</span> " + title + "</h2>" + body + "</section>";
const kv = (rows) => '<table class="kv">' + rows.map(([k, v, c]) => "<tr><td>" + k + '</td><td class="val ' + (c || "") + '">' + v + "</td></tr>").join("") + "</table>";
const f = (k, v, c) => '<span class="f">' + k + "<b" + (c ? ' class="' + c + '"' : "") + ">" + v + "</b></span>";
const na = (s) => '<span class="na">' + s + "</span>";
const ev = (when, title, fields, cls) => '<div class="ev ' + (cls || "") + '"><div class="when">' + when + '</div><div class="node"></div><div class="what"><b>' + title + '</b><div class="fields">' + fields + "</div></div></div>";
export const fichaUrl = (m, lang) => "https://" + HOST + "/" + (lang === "en" ? "en/" : "") + m;

// La página entera. d = datosBase, mk = mercado, reg = entrada del registro (o null), lang = "es" | "en"
export function pagina(m, d, mk, reg, now, lang) {
  const t = T[lang] || T.es, L = t.lang, F = fechas(L);
  const n = (x, dd) => nf(x, dd, L), $ = (x) => usd(x, L);
  const wlink = (w) => '<a href="' + t.web + "?wallet=" + esc(w) + '">' + esc(short(w)) + "</a>";
  const scan = t.web + "?token=" + esc(m);
  const r = d.lanz, url = fichaUrl(m, L);
  const name = (mk && mk.name) || (reg && reg.s) || short(m), sym = (mk && mk.symbol) || (reg && reg.s) || "";
  const lv = nivelDe(r), nivel = lv && t.niveles[lv] ? t.niveles[lv] : null, ncls = lv ? NIVEL_CLASE[lv] || "" : "";
  const born = r ? r.t : mk && isFinite(mk.created) ? mk.created : null;
  const dead = r && r.dead24 === 1, vivoHoy = mk && mk.mc && mk.liq > 0;
  const parcial = !r || (!r.py && !d.buyers.length);
  const mot = r ? motivo(d, t, n) : "";
  const pct = (x) => (x > 0 ? "+" : "") + n(x, 1) + (L === "en" ? "%" : " %");

  // ---- textos para Google y la vista previa
  const descBits = [];
  if (nivel) descBits.push(t.descNivel(nivel[1], r.dead24 == null ? null : dead));
  if (mot) descBits.push(mot.replace(/\.$/, ""));
  if (mk && mk.mc) descBits.push(t.descHoy($(mk.mc)));
  const desc = (descBits.length ? descBits.join(". ") + ". " : "") + t.descFin;
  const title = name + (sym && sym !== name ? " ($" + sym + ")" : "") + t.titulo;

  // ---- 01 identificación
  const es_ = t.estados;
  const estado = !r && !mk ? [es_.nada, ""] : vivoHoy ? [es_.vivo, "lo"] : dead ? [es_.muerto, "hi"] : mk ? [es_.seco, "hi"] : r && r.dead24 === 0 ? [es_.vivo24, "lo"] : [es_.espera, ""];
  const ident = '<div class="id"><div class="avatar">' + (mk && mk.image ? '<img src="' + esc(mk.image) + '" alt="" referrerpolicy="no-referrer">' : t.sinLogo) +
    "</div><div><h1>" + esc(name) + "</h1><small>" + esc(sym ? "$" + sym : "") + "</small></div></div>" +
    kv([[t.dir, '<span class="mono" title="' + esc(m) + '">' + esc(short(m)) + "</span>"],
      [t.lanz, born ? F.fechaHora(born) : "—"],
      [t.plat, r ? esc(platName(r.plat)) : "—"],
      [t.dex, esc(dexName((mk && mk.dex) || (r && r.dex), t))],
      [t.estado, estado[0], estado[1]],
      [t.consultas, n(d.consultas)]]);

  // ---- 02 veredicto al lanzarse
  const chips = [];
  if (r && r.cara) chips.push([t.chCara, "r"]);
  const crr = d.roles.find((x) => x.cols.includes("cr")), fur = d.roles.find((x) => x.cols.includes("fu"));
  if (crr && crr.n >= SERIE) chips.push([t.chCreador, "r"]);
  if (fur && fur.n >= SERIE) chips.push([t.chFin, "r"]);
  const rep = d.buyers.filter((b) => b.otros >= REPITE);
  if (rep.length) chips.push([t.chRep(rep.length), "y"]);
  const veredicto = nivel
    ? '<div class="sello ' + esc(lv) + '"><b>' + nivel[0] + "</b><span>" + esc(mot || t.selloDef) + "</span></div>" +
      '<p class="como"><a href="' + t.como + '">' + t.comoTxt + "</a></p>" +
      (chips.length ? '<div class="alert">' + chips.map(([s, c]) => '<span class="' + c + '">' + s + "</span>").join("") + "</div>" : "")
    : '<div class="pad">' + na(r ? t.tarde : t.noBase) + "</div>";

  // ---- 03 riesgo técnico ahora: se calcula al momento en el escáner
  const ahora = '<div class="pad"><p class="muted">' + t.ahora + '</p><a class="cta" href="' + scan + '">' + t.analizar + "</a></div>";

  // ---- 04 cifras clave
  const st = (k, v, sub, cls) => '<div class="st"><span>' + k + '</span><b class="' + (v === "—" ? "" : "on ") + (cls || "") + '">' + v + "</b>" + (sub ? na(sub) : "") + "</div>";
  const cifras = '<div class="stats">' +
    st(t.liqIni, r && r.liq ? $(r.liq) : "—", r ? (r.liq ? "" : t.curvaSin) : t.noNacer) +
    st(t.cap24, r && r.mc24 != null && r.dead24 != null ? $(r.mc24) : "—", r ? (r.dead24 == null ? t.aunNo : "") : t.noNacer, dead ? "hi" : "") +
    st(t.vol, mk && mk.vol != null ? $(mk.vol) : "—", mk && mk.ch != null ? pct(mk.ch).replace(/ ?%$/, "") + t.enPrecio : "") +
    st(t.hoyK, mk && mk.mc ? $(mk.mc) : t.sinMercado, mk && mk.liq ? t.liqHoy($(mk.liq)) : "", mk && mk.mc ? "" : "hi") + "</div>";

  // ---- 05 historial
  const evs = [];
  const fu = r && r.fu, py = r && r.py, cr = r && r.cr;
  evs.push(fu ? ev(born ? t.antesDel(F.dm(born)) : t.antes, t.finTit, f(t.quienFin, wlink(fu)) + (fur ? f(t.haFinK, t.haFin(n(fur.n) + (fur.tope ? "+" : ""))) : ""))
    : ev("—", t.finTit, na(r ? t.finNo : t.noDisp), "na-ev"));
  const quien = py && cr && py === cr ? f(t.pagoCreo, wlink(py)) : (py ? f(t.pago, wlink(py)) : "") + (cr ? f(t.creo, wlink(cr)) : "") + (!py ? f(t.quienPago, t.noDispMin, "dim") : "");
  evs.push(ev(born ? F.dm(born) + " · " + F.hora(born) : "—", t.creaTit, quien + (r ? f(t.plat, esc(platName(r.plat))) : "") + (r && r.liq ? f(t.liq, $(r.liq)) : "")));
  if (d.buyers.length) {
    const b0 = d.buyers.filter((b) => b.d === 0).length;
    evs.push(ev(t.mismoBloque, t.compTit, f(t.comp2, n(d.buyers.length)) + f(t.bloque0, n(b0)) +
      (rep.length ? f(t.repK, t.repV(n(rep.length), rep.map((b) => n(b.otros) + (b.otros >= TOPE_COMPRAS ? "+" : "")).join(t.y)), "hi") : "")));
  } else evs.push(ev("—", t.compTit, na(r ? t.compNo : t.noDisp), "na-ev"));
  if (r && r.dead24 != null) evs.push(ev(born ? F.dm(born + DAY) : "24 h", t.h24Tit, f(t.murio, dead ? t.si : t.no, dead ? "hi" : "lo") + (r.mc24 != null ? f(t.cap, $(r.mc24)) : "")));
  else evs.push(ev("—", t.h24Tit, na(r && born && now - born < DAY ? t.aun24 : t.noSeguia), r ? "p" : "na-ev"));
  if (reg && reg.d7) evs.push(ev(born ? F.dm(born + 7 * DAY) : t.d7k, t.d7Tit, f(t.muerto, reg.d7.dead ? t.si : t.no, reg.d7.dead ? "hi" : "lo") + (reg.d7.mc != null ? f(t.cap, $(reg.d7.mc)) : "")));
  evs.push(ev("—", t.salidas, na(t.salidasNo), "p"));
  evs.push(ev(t.hoy, t.actual, mk ? f(t.cap, $(mk.mc)) + f(t.liq, $(mk.liq)) + (mk.ch != null ? f(t.precio24, pct(mk.ch), mk.ch >= 0 ? "lo" : "hi") : "") : f(t.mercado, t.ninguno, "hi")));

  // ---- 06 qué dijimos y qué pasó
  let dijimos = '<table class="tb"><tr><th>' + t.thMom + "</th><th>" + t.thVer + "</th><th>" + t.thRes + "</th></tr>";
  if (nivel) {
    dijimos += '<tr><td class="val">' + t.alLanzarse + '</td><td class="val ' + ncls + '">' + nivel[1] + '</td><td class="val">—</td></tr>';
    dijimos += '<tr><td class="val">' + t.a24 + '</td><td class="val">—</td><td class="val ' + (r.dead24 == null ? "" : dead ? "hi" : "lo") + '">' + (r.dead24 == null ? t.esperando : dead ? t.murioV : t.seguiaVivo) + "</td></tr>";
    dijimos += '<tr><td class="val">' + t.a7 + '</td><td class="val">—</td><td class="val ' + (reg && reg.d7 ? (reg.d7.dead ? "hi" : "lo") : "") + '">' + (reg && reg.d7 ? (reg.d7.dead ? t.muertoV : t.seguiaVivo) : born ? t.elDia(F.dm(born + 7 * DAY)) : "—") + "</td></tr>";
    dijimos += '<tr><td colspan="3" class="na">' + t.enRegistro + ' <a href="' + t.acierto + '">' + t.datosAcierto + "</a>.</td></tr>";
  } else dijimos += '<tr><td colspan="3" class="na">' + t.fueraRegistro + "</td></tr>";
  dijimos += "</table>";

  // ---- 07 dónde cotiza
  let cotiza = '<table class="tb"><tr><th>' + t.thSitio + "</th><th>" + t.liq + "</th></tr>";
  cotiza += mk && mk.dexes.length ? mk.dexes.slice(0, 5).map((x) => '<tr><td class="val">' + esc(dexName(x.dex, t)) + '</td><td class="val">' + $(x.liq) + "</td></tr>").join("")
    : '<tr><td colspan="2" class="na">' + t.ningunMercado + "</td></tr>";
  // 29/11 (maqueta maquetas/quemas/quemas-ficha.html): coste de comprar y vender al momento con 100, 1.000 y 10.000 $; las
  // cifras salen con «…» y las rellena COSTE_JS (los mismos cortes de color que el Escáner: 0,3 % y 1 %)
  if (mk && mk.dexes.length && m !== USDC) {
    const cotizaUrl = (L === "en" ? "https://solflag.com/en/markets/" : "https://solflag.com/cotiza/") + "?t=" + esc(m) + "&r=1";
    cotiza += '<tr><td colspan="2" class="ce" data-m="' + esc(m) + '" data-l="' + L + '" data-no="' + esc(t.costeNo) + '"><span class="ce-k">' + t.costeK + '</span><div class="ce-f">' +
      [100, 1000, 10000].map((u) => '<div><span>' + t.costeCon + $(u) + '</span><b data-u="' + u + '">…</b></div>').join("") + "</div>" +
      '<p class="ce-n">' + t.costeNota + ' <a href="' + cotizaUrl + '">' + t.costeTodos + "</a></p></td></tr>";
  }
  cotiza += "</table>";

  // ---- 08 quién está detrás
  const detras = d.roles.length ? d.roles.map((x) => {
    const lab = x.cols.map((c) => t.roles[c]).join(t.y), serie = x.n >= SERIE;
    const chip = r.cara && x.col !== "fu" ? '<span class="chip hi">' + t.chipCara + "</span>" : serie ? '<span class="chip hi">' + (x.col === "fu" ? t.chipFinSerie : t.chipSerie) + "</span>" : '<span class="chip">' + (x.n ? t.chipHist : t.chipNada) + "</span>";
    return '<div class="per"><div class="r"><b>' + lab.charAt(0).toUpperCase() + lab.slice(1) + "</b>" + chip + '</div><div class="fields">' + f(t.wallet, wlink(x.wallet)) +
      f(x.col === "fu" ? t.otrosFin : t.otrosLanz, n(x.n) + (x.tope ? "+" : "")) + (x.resolved && !x.tope ? f(t.muertos24, n(x.dead24) + t.de + n(x.resolved), x.dead24 === x.resolved ? "hi" : "") : "") + "</div></div>";
  }).join("") : '<div class="pad">' + na(r ? t.detrasNo : t.detrasNoBase) + "</div>";

  // ---- 09 primeros compradores
  let comp = '<table class="tb"><tr><th>#</th><th>' + t.wallet + "</th><th>" + t.thBloque + "</th><th>" + t.thOtros + "</th></tr>";
  comp += d.buyers.length ? d.buyers.map((b, i) => '<tr><td class="val">' + (i + 1) + '</td><td class="val">' + wlink(b.w) + '</td><td class="val">' + (b.d ? "+" + b.d : "0") +
    '</td><td class="val ' + (b.otros >= REPITE ? "hi" : b.otros >= 3 ? "mi" : "") + '">' + n(b.otros) + (b.otros >= TOPE_COMPRAS ? "+" : "") + "</td></tr>").join("")
    : '<tr><td colspan="4" class="na">' + (r ? t.compNoTabla : t.compNoBase) + "</td></tr>";
  comp += "</table>";

  // ---- 10 otros tokens del creador
  let otros = '<table class="tb"><tr><th>' + t.thToken + "</th><th>" + t.thFecha + "</th><th>" + t.thNivel + "</th><th>24 h</th></tr>";
  otros += d.others.length ? d.others.map((o) => { const nv = t.niveles[nivelDe(o)]; return '<tr><td class="val"><a href="' + fichaUrl(esc(o.m), L) + '">' + esc(o.m.slice(0, 6)) + "…</a></td><td class=\"val\">" + F.dm(o.t) +
    '</td><td class="val ' + (NIVEL_CLASE[nivelDe(o)] || "") + '">' + (nv ? nv[1] : "—") + '</td><td class="val ' + (o.dead24 === 1 ? "hi" : "") + '">' + (o.dead24 == null ? t.esperando : o.dead24 ? t.murioV : t.vivoV) + "</td></tr>"; }).join("")
    : '<tr><td colspan="4" class="na">' + t.ningunoBase + "</td></tr>";
  otros += "</table>";

  // 28/11: un token anterior al registro (JUP, BONK…) nunca entrará en él: no prometer que «lo analizaremos»
  const antiguo = !r && mk && mk.created < REGISTRO_DESDE;
  const aviso = antiguo ? '<div class="warn">' + t.avisoAntiguo + "</div>"
    : !r ? '<div class="warn">' + t.avisoNoBase('<a href="' + scan + '">' + t.escanealo + "</a>") + "</div>"
    : parcial ? '<div class="warn">' + t.avisoParcial + "</div>" : "";
  const hoy = F.fecha(now), S = t.secciones;
  const img = mk && mk.image ? mk.image : "https://solflag.com/" + (L === "en" ? "og-en.png" : "og.png") + "?v=2";
  const otroUrl = fichaUrl(m, L === "en" ? "es" : "en");
  // 4/12: «¿Es tu proyecto? Pon el sello» debajo del nivel, solo si hoy sale Pocas alertas o mejor (reglas en solflag.com/sello/)
  const ultNota = leerNotas(d.notas).pop();
  const sello = ultNota && (ultNota.tier === "GREEN" || ultNota.tier === "DIAMOND")
    ? '<p class="hn-pie hn-sello">' + (L === "en" ? "Is it your project? " : "¿Es tu proyecto? ") + '<a href="https://solflag.com/' + (L === "en" ? "en/badge/" : "sello/") + "?token=" + m + '">' +
      (L === "en" ? "Put the SolFlag badge on your website ›" : "Pon el sello de SolFlag en tu web ›") + "</a></p>" : "";
  const nota = notaHTML(d.notas, L, t.como) + (sello && d.notas && d.notas.length ? sello : "");
  // 5/12: «Ballenas · últimos 7 días» (solo si hay movimientos de 25.000 $ o más)
  const B = BALLENAS[L] || BALLENAS.es, mv = d.movs || [];
  let ballenas = "";
  if (mv.length) {
    const tok = (x) => x >= 1e9 ? n(x / 1e9, 1) + (L === "en" ? "B" : " mil M") : x >= 1e6 ? n(x / 1e6, 1) + " M" : x >= 1e3 ? n(x / 1e3, 0) + " k" : n(x, 0);
    const rep = mv.find((x) => x[8] && x[4]);
    ballenas = (rep ? '<p class="bl-dato">' + B.dato(wlink(rep[1]), esc(rep[4]), rep[2] < 0) + "</p>" : "") +
      '<table class="tb bl-t"><tr><th>' + B.th.join("</th><th>") + "</th></tr>" +
      mv.slice(0, 10).map((x) => { const k = x[4] ? (x[2] < 0 ? "bl-r" : "bl-v") : "bl-a", tg = x[4] ? (x[2] < 0 ? "rx" : "vx") : x[2] < 0 ? "r" : "v";
        const que = x[4] ? (x[2] < 0 ? B.manda : B.saca)(esc(x[4])) : x[2] < 0 ? B.suelta : B.recibe;
        return '<tr><td class="bl-c">' + F.dm(x[0]) + " " + F.hora(x[0]) + '</td><td class="bl-w">' + wlink(x[1]) + '</td><td class="bl-q">' + que +
          '<span class="bl-g ' + k + '">' + B.tag[tg] + "</span>" + (x[9] > 1 ? ' <small class="na">×' + x[9] + "</small>" : "") + "</td>" +
          '<td class="bl-n">' + tok(x[5]) + '</td><td class="bl-n">' + $(x[6]) + '</td><td class="bl-c">' + (x[7] != null ? n(x[7], 1) + (L === "en" ? "%" : " %") : "—") + "</td></tr>"; }).join("") +
      '</table><div class="bl-pie">' + B.pie + "</div>";
  }
  let nCard = 0;
  const C = (title, body, cls) => card(String(++nCard).padStart(2, "0"), title, body, cls);

  return '<!doctype html><html lang="' + L + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<title>" + esc(title) + '</title><meta name="description" content="' + esc(desc) + '"><link rel="canonical" href="' + url + '">' +
    '<link rel="alternate" hreflang="es" href="' + fichaUrl(m, "es") + '"><link rel="alternate" hreflang="en" href="' + fichaUrl(m, "en") + '"><link rel="alternate" hreflang="x-default" href="' + fichaUrl(m, "en") + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="SolFlag"><meta property="og:locale" content="' + (L === "en" ? "en_US" : "es_ES") + '"><meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(desc) + '"><meta property="og:url" content="' + url + '"><meta property="og:image" content="' + esc(img) + '">' +
    '<meta name="twitter:card" content="' + (mk && mk.image ? "summary" : "summary_large_image") + '"><meta name="twitter:site" content="@solflagTeam">' +
    '<link rel="icon" href="https://solflag.com/marca/solflag-icono.svg?v=1" type="image/svg+xml"><link rel="apple-touch-icon" href="https://solflag.com/marca/apple-touch-icon.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&family=Manrope:wght@400;600;700&family=Barlow+Condensed:wght@600;700&family=Unbounded:wght@700&display=swap" rel="stylesheet">' +
    "<style>" + CSS + (nota ? NOTA_CSS : "") + "</style>" + PIE_HEAD + "</head><body>" + cabecera(t, otroUrl) +
    '<div class="wrap"><header class="top"><span class="doc"><b>' + t.fichaTec + "</b> · " + t.historial + '</span><span class="num">' + HOST + "/" + t.path + esc(m) + '</span><span class="sp"></span>' +
    '<span class="doc">' + t.actualizada + " " + hoy + '</span><button class="btn" id="share" type="button">' + t.compartir + "</button>" +
    '<a class="btn" href="https://t.me/SolFlagBot">' + t.vigilar + '</a><a class="btn" href="' + scan + '">' + t.analizar + "</a></header>" + aviso +
    '<div class="grid"><div class="col">' + C(S[0], ident) + C(S[1], veredicto) + C(S[2], ahora) + C(S[6], cotiza, "mv") +
    '</div><div class="col">' + C(S[3], cifras) + (ballenas ? C(B.tit, ballenas, "bl") : "") + (nota ? C(NOTA_TIT[L], '<div class="pad">' + nota + "</div>", "hn") : "") + C(S[4], '<div class="tl">' + evs.join("") + "</div>") +
    '</div><div class="col">' + C(S[7], detras) + C(S[8], comp, "mv") + C(S[9], otros, "mv") + C(S[5], dijimos, "mv") + "</div></div>" +
    '<footer class="card"><div class="foot"><div><b>' + t.fuentes + "</b>" + t.fuentesTxt + " · " + hoy + "</div>" +
    "<div><b>" + t.citar + '</b><span class="mono">' + url + "</span> · " + t.datos + ' <a href="https://creativecommons.org/licenses/by-nc/4.0/' + t.cc + '">CC BY-NC 4.0</a></div>' +
    "<div><b>" + t.correccion + "</b>" + t.algunDato + ' <a href="mailto:solflag.team@gmail.com?subject=' + encodeURIComponent(t.asunto + m) + '">' + t.pide + "</a></div>" +
    "<div><b>" + t.nota + "</b>" + t.notaTxt + "</div></div></footer></div>" +
    '<script>document.getElementById("share").onclick=function(){var u=location.href,t=document.title;if(navigator.share)navigator.share({title:t,url:u}).catch(function(){});else if(navigator.clipboard)navigator.clipboard.writeText(u).then(function(){var b=document.getElementById("share");b.textContent=' + JSON.stringify(t.copiado) + ";setTimeout(function(){b.textContent=" + JSON.stringify(t.compartir) + "},1800)});};</script>" +
    (nota ? NOTA_JS : "") + COSTE_JS + COLS_JS + (PIE_WEB[L] || PIE_WEB.es) + PIE_JS + '<script src="https://solflag.com/fondo.js?v=20261111d" defer></script></body></html>';
}

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
// Coste de entrar y salir (29/11): comprar con 100/1.000/10.000 USDC y vender lo recibido, con la cotización de Jupiter
const COSTE_JS = '<script>(function(){var c=document.querySelector(".ce");if(!c)return;var m=c.getAttribute("data-m"),L=c.getAttribute("data-l"),U="' + USDC + '",J="https://lite-api.jup.ag/swap/v1/quote?slippageBps=50";' +
  'function q(a,b,n){return fetch(J+"&inputMint="+a+"&outputMint="+b+"&amount="+n).then(function(r){if(!r.ok)throw 0;return r.json();}).then(function(j){if(!j.outAmount)throw 0;return j.outAmount;});}' +
  'var bs=[].slice.call(c.querySelectorAll("b[data-u]")),fallo=0;' +
  'bs.reduce(function(p,b){return p.then(function(){var n=String(b.getAttribute("data-u")*1e6);return q(U,m,n).then(function(o){return q(m,U,o);}).then(function(v){var pc=Math.max(0,(1-v/n)*100);' +
  'b.textContent=pc.toLocaleString(L==="en"?"en-US":"es-ES",{minimumFractionDigits:2,maximumFractionDigits:2})+(L==="en"?"%":" %");b.className=pc<0.3?"lo":pc<1?"mi":"hi";}).catch(function(){b.textContent="—";fallo++;});});},Promise.resolve())' +
  '.then(function(){if(fallo===bs.length){var n=c.querySelector(".ce-n");n.insertBefore(document.createTextNode(c.getAttribute("data-no")+" "),n.firstChild);}});})();</script>';
// Reparto de columnas (29/11): con tres columnas, las tarjetas «mv» van una a una a la más corta para que las tres acaben a la
// vez (cada token tiene tarjetas de distinto alto); luego se vuelven a numerar en el orden en que se ven. Con una o dos
// columnas (móvil, tableta) se queda el orden del HTML.
const COLS_JS = '<script>(function(){var g=document.querySelector(".grid");if(!g)return;var cs=[].slice.call(g.children),mv=[].slice.call(g.querySelectorAll(".mv")),orig=mv.map(function(e){return [e,e.parentNode];});' +
  'function num(){var k=0;[].slice.call(document.querySelectorAll(".card h2 .n")).forEach(function(n){n.textContent=String(++k).padStart(2,"0");});}' +
  'function go(){orig.forEach(function(o){o[1].appendChild(o[0]);});if(getComputedStyle(g).gridTemplateColumns.split(" ").length===3){mv.forEach(function(e){e.remove();});' +
  'mv.forEach(function(e){var c=cs.reduce(function(a,b){return b.getBoundingClientRect().height<a.getBoundingClientRect().height?b:a;});c.appendChild(e);});}num();}' +
  'var t;window.addEventListener("resize",function(){clearTimeout(t);t=setTimeout(go,200);});go();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(go);})();</script>';

export function noEncontrado(m, lang, fallo) {
  const t = T[lang] || T.es;
  return '<!doctype html><html lang="' + t.lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + t.nfTit + "</title>" +
    '<meta name="robots" content="noindex"><link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&family=Manrope:wght@400;700&family=Unbounded:wght@700&display=swap" rel="stylesheet"><style>' + CSS + "</style>" + PIE_HEAD + "</head><body>" + cabecera(t, null) +
    '<div class="wrap"><section class="card"><div class="pad"><h1 class="nf">' + (fallo ? t.nfFalloH : t.nfH) + '</h1><p class="muted">' + (fallo ? t.nfFallo : m ? t.nfNoBase : t.nfInval) +
    '<a href="' + t.web + (m ? "?token=" + esc(m) : "") + '">' + t.nfBusca + '</a>.</p></div></section></div>' + (PIE_WEB[t.lang] || PIE_WEB.es) + PIE_JS + '<script src="https://solflag.com/fondo.js?v=20261111d" defer></script></body></html>';
}

const HTML_HEAD = { "content-type": "text/html; charset=utf-8", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" };   // 28/11: que otra web no pueda meter la ficha dentro de la suya
const page = (body, status, ttl) => new Response(body, { status: status, headers: Object.assign({}, HTML_HEAD, { "cache-control": ttl ? "public, max-age=" + ttl : "no-store" }) });

// Las fichas que valen la pena (26/11, SEO): Google conocía ~24.800 por el sitemap y no rastreaba casi ninguna (25/11
// en Search Console: «Descubierta: actualmente sin indexar»). Ahora solo unos cientos: los tokens del Ecosistema en
// Solana, los que sigue la recogida (tabla quien), los más analizados en la web (pedidos, 5 veces o más en 2 días) y los
// lanzamientos que pasaron de 100.000 $ a las 24 h. Las demás fichas siguen funcionando para quien llegue por un enlace.
async function tryAll(db, sql, args) { try { return await all(db, sql, args); } catch (e) { return []; } }
export async function fichasBuenas(db, get) {
  const eco = await get("https://solflag.com/datos/ecosistema.json", 3600);
  return {
    eco: ((eco && eco.rows) || []).filter((r) => r && !r.cad && ADDR.test(r.mint || "")),
    quien: await tryAll(db, "SELECT m, t FROM quien", []),
    // 28/11: con dos avisos (POST /api/visto) cualquiera colaba un token en el sitemap: ahora 5 o más, repartidos en
    // 2 días como mínimo (la IP no se guarda, así que no se puede contar una por persona). Los de riesgo alto se quedan:
    // su ficha avisa, y es justo la que conviene que encuentre quien lo busca
    ped: await tryAll(db, "SELECT m, n, t1 AS t FROM pedidos WHERE n >= 5 AND t1 - t0 >= 86400000 ORDER BY n DESC, t1 DESC LIMIT " + BUENAS_MAX, []),
    lz: await tryAll(db, "SELECT m, t, mc24 FROM lanz WHERE mc24 >= 100000 ORDER BY t DESC LIMIT " + BUENAS_MAX, []),
  };
}
export async function sitemap(db, get) {
  const b = await fichasBuenas(db, get), vistos = {}, hoy = Date.now();
  const mete = (m, t) => { if (ADDR.test(m || "") && !(m in vistos)) vistos[m] = t || hoy; };
  b.eco.forEach((r) => mete(r.mint, hoy)); b.quien.forEach((r) => mete(r.m, r.t)); b.ped.forEach((r) => mete(r.m, r.t)); b.lz.forEach((r) => mete(r.m, r.t));
  const alt = (u, en) => '<xhtml:link rel="alternate" hreflang="es" href="' + u + '"/><xhtml:link rel="alternate" hreflang="en" href="' + en + '"/>';
  const url = (u, en, t) => "<url><loc>" + u + "</loc><lastmod>" + new Date(t).toISOString().slice(0, 10) + "</lastmod>" + alt(u, en) + "</url>";
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    [url("https://" + HOST + "/", "https://" + HOST + "/en/", hoy)].concat(Object.entries(vistos).map(([m, t]) => url(fichaUrl(m, "es"), fichaUrl(m, "en"), t))).join("\n") + "\n</urlset>\n";
}

// Índice de fichas en token.solflag.com/ (y /en/): las fichas que valen la pena, con enlaces normales para que Google
// las encuentre desde una página. Nombres: los del Ecosistema y, para el resto, DexScreener (30 por petición, 1 h en caché).
const AP_ORDEN = ["Meme", "Activos tokenizados", "DeFi", "Juegos", "IA", "Apps y bots", "Otros"];
const AP_EN = { "Meme": "Meme", "Activos tokenizados": "Tokenized assets", "DeFi": "DeFi", "Juegos": "Games", "IA": "AI", "Apps y bots": "Apps and bots", "Otros": "Other" };
const IX = {
  es: { tit: "Fichas de tokens de Solana · SolFlag", h1: "Fichas de tokens de Solana",
    intro: "Cada ficha cuenta quién lanzó el token, quién lo financió, quién compró primero, cómo acabaron sus otros lanzamientos y dónde cotiza hoy. Son hechos de la cadena, en español y en inglés. Aquí están las de los proyectos del Ecosistema, las más consultadas y los lanzamientos que pasaron de 100.000 $.",
    desc: "Fichas públicas de tokens de Solana: quién los lanzó, quién los financió, quién compró primero y dónde cotizan.",
    eco: "Ecosistema de Solana", ped: "Los más analizados en SolFlag", lz: "Lanzamientos que pasaron de 100.000 $ en 24 h", veces: (n) => n + " análisis",
    scan: "¿No está el tuyo? Analiza cualquier token en el Escáner →" },
  en: { tit: "Solana token pages · SolFlag", h1: "Solana token pages",
    intro: "Each page tells who launched the token, who funded it, who bought first, how their other launches ended and where it trades today. On-chain facts, in English and Spanish. Here are the Ecosystem projects, the most checked tokens and the launches that went past $100,000.",
    desc: "Public pages for Solana tokens: who launched them, who funded them, who bought first and where they trade.",
    eco: "Solana Ecosystem", ped: "Most analyzed on SolFlag", lz: "Launches that went past $100,000 in 24 h", veces: (n) => n + " checks",
    scan: "Not here? Check any token in the Scanner →" },
};
async function nombres(mints, get) {
  const out = {};
  for (let i = 0; i < mints.length; i += 30) {
    const ps = await get("https://api.dexscreener.com/tokens/v1/solana/" + mints.slice(i, i + 30).join(","), 3600);
    for (const p of Array.isArray(ps) ? ps : []) if (p && p.baseToken && !out[p.baseToken.address]) out[p.baseToken.address] = { n: p.baseToken.name, s: p.baseToken.symbol };
  }
  return out;
}
export async function indice(db, get, lang) {
  const t = T[lang] || T.es, x = IX[lang] || IX.es, en = lang === "en", b = await fichasBuenas(db, get);
  const enEco = new Set(b.eco.map((r) => r.mint));
  const ped = b.ped.filter((r) => ADDR.test(r.m) && !enEco.has(r.m)).slice(0, INDICE_MAX);
  const lz = b.lz.filter((r) => ADDR.test(r.m) && !enEco.has(r.m) && !ped.some((p) => p.m === r.m)).slice(0, INDICE_MAX);
  const N = await nombres(ped.map((r) => r.m).concat(lz.map((r) => r.m)), get);
  const li = (m, nom, sim, extra) => '<li><a href="' + fichaUrl(m, lang) + '">' + esc(nom || short(m)) + (sim ? " <small>" + esc(sim) + "</small>" : "") + "</a>" + (extra ? ' <span class="ixn">' + extra + "</span>" : "") + "</li>";
  const grupo = (h, items) => items.length ? '<section class="ixg"><h2>' + h + '</h2><ul class="ixl">' + items.join("") + "</ul></section>" : "";
  const porAp = {};
  for (const r of b.eco) (porAp[r.ap] = porAp[r.ap] || []).push(r);
  const ecoHtml = AP_ORDEN.concat(Object.keys(porAp).filter((a) => !AP_ORDEN.includes(a))).filter((a) => porAp[a])
    .map((a) => grupo(x.eco + " · " + esc(en ? AP_EN[a] || a : a), porAp[a].sort((p, q) => (q.m || 0) - (p.m || 0)).map((r) => li(r.mint, r.n, r.sym)))).join("");
  const otro = "https://" + HOST + (en ? "/" : "/en/");
  return '<!doctype html><html lang="' + t.lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + x.tit + "</title>" +
    '<meta name="description" content="' + x.desc + '"><link rel="canonical" href="https://' + HOST + (en ? "/en/" : "/") + '">' +
    '<link rel="alternate" hreflang="es" href="https://' + HOST + '/"><link rel="alternate" hreflang="en" href="https://' + HOST + '/en/">' +
    '<link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&family=Manrope:wght@400;700&family=Unbounded:wght@700&display=swap" rel="stylesheet"><style>' + CSS +
    ".ix{max-width:1100px;margin:0 auto;padding:28px 24px 60px}.ix h1{font:600 34px/1.15 Fraunces,serif;margin:0 0 10px}.ix>p{color:var(--dim);max-width:760px;margin:0 0 22px}" +
    ".ixg{border-top:1px solid var(--line);padding:16px 0 8px}.ixg h2{margin:0 0 10px;font:700 12px Manrope,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--tq)}" +
    ".ixl{list-style:none;margin:0;padding:0;columns:4 210px;column-gap:24px}.ixl li{break-inside:avoid;padding:4px 0;font-size:14px}.ixl a{color:var(--txt);text-decoration:none}.ixl a:hover{color:var(--tq)}" +
    ".ixl small{color:var(--dim)}.ixn{color:var(--dim);font-size:12px}</style>" + PIE_HEAD + "</head><body>" + cabecera(t, otro) +
    '<main class="ix"><h1>' + x.h1 + "</h1><p>" + x.intro + "</p>" + ecoHtml +
    grupo(x.ped, ped.map((r) => li(r.m, N[r.m] && N[r.m].n, N[r.m] && N[r.m].s, x.veces(r.n)))) +
    grupo(x.lz, lz.map((r) => li(r.m, N[r.m] && N[r.m].n, N[r.m] && N[r.m].s, usd(r.mc24, t.lang)))) +
    '<p class="como"><a href="' + t.web + '">' + x.scan + "</a></p></main>" +
    (PIE_WEB[t.lang] || PIE_WEB.es) + PIE_JS + '<script src="https://solflag.com/fondo.js?v=20261111d" defer></script></body></html>';
}

// fetchJSON(url, ttl) se puede cambiar en los tests
export async function ficha(req, env, fetchJSON) {
  const get = fetchJSON || getJSON;
  let path = new URL(req.url).pathname.replace(/\/+$/, ""), lang = "es";
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
  if (path === "/en" || path.startsWith("/en/")) { lang = "en"; path = path.slice(3); }
  if (path === "") {
    try { return page(await indice(env.DB, get, lang), 200, 21600); }   // 6 h en la caché
    catch (e) { return Response.redirect(T[lang].web, 302); }
  }
  if (path === "/robots.txt" && lang === "es") return new Response("User-agent: *\nAllow: /\nSitemap: https://" + HOST + "/sitemap.xml\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" } });
  if (path === "/sitemap.xml" && lang === "es") {
    try { return new Response(await sitemap(env.DB, get), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } }); }
    catch (e) { return new Response("", { status: 503 }); }
  }
  const m = path.slice(1);
  if (!ADDR.test(m)) return page(noEncontrado(null, lang), 404);
  let d;
  try { d = await datosBase(env.DB, m); } catch (e) { d = { lanz: null, consultas: 0, roles: [], buyers: [], others: [] }; }
  // 5/12: ballenas de los últimos 7 días (webhooks de Helius, con 15 min de retraso; movs.js)
  try { d.movs = await movimientos(env.DB, m, Date.now(), esExch); } catch (e) { d.movs = []; }
  const day = d.lanz ? new Date(d.lanz.t).toISOString().slice(0, 10) : null;
  // pools: token-pairs da TODOS (28/11: tokens/v1 da uno por token y no siempre el más líquido; JUP salía con Orca 494 k$ y no
  // Meteora 1,6 M$), pero desde el Worker a veces no contesta: entonces, tokens/v1 como antes
  const [todos, uno, regDay] = await Promise.all([
    get("https://api.dexscreener.com/token-pairs/v1/solana/" + m, 300),
    get("https://api.dexscreener.com/tokens/v1/solana/" + m, 300),
    day && d.lanz.lvl ? get("https://solflag.com/datos/registro/" + day + ".json", 3600) : null
  ]);
  // si token-pairs contestó [] y tokens/v1 no contestó, DexScreener SÍ contestó (sin pares): [] y no null
  const pairs = Array.isArray(todos) && todos.length ? todos : uno !== null ? uno : todos;
  let mk = mercado(pairs, m), jup, deJup = false;
  const reg = regDay && regDay.tokens ? regDay.tokens[m] || null : null;
  // Jupiter solo si DexScreener no contestó o el token no está en nuestro registro: a un lanzamiento muerto (DexScreener [])
  // Jupiter le sigue dando ~2–3 k$ de la curva de pump.fun (18 de 60 muertos, medido 3/12) y la ficha diría «con mercado hoy»
  if (!mk && (pairs === null || !d.lanz)) {
    jup = await get("https://lite-api.jup.ag/tokens/v2/search?query=" + m, 300);
    mk = mercadoJup(jup, m); deJup = !!mk;
  }
  if (!d.lanz && !mk) {
    // 503 solo si nadie contestó (no es que no exista); con Retry-After, Google vuelve más tarde en vez de darlo por error
    if (pairs !== null || jup !== null) return page(noEncontrado(m, lang), 404);
    const res = page(noEncontrado(m, lang, true), 503);
    res.headers.set("retry-after", "3600");
    return res;
  }
  // 6 h en la caché de Cloudflare; si no hay mercado porque DexScreener y Jupiter NO CONTESTARON, solo 10 min: si no, la ficha
  // de JUP se quedaba 6 h sin logo ni «Dónde cotiza» (3/12). Un token muerto (contestan que no hay mercado) sigue con 6 h.
  // Con el mercado de Jupiter, 1 h: así vuelve pronto a DexScreener, que da el reparto por DEX
  const sinRespuesta = !mk && pairs === null && !jup;
  return page(pagina(m, d, mk, reg, Date.now(), lang), 200, sinRespuesta ? 600 : deJup ? 3600 : 21600);
}

const LOGO = '<img class="ico" src="https://solflag.com/marca/solflag-icono.svg?v=1" alt="" width="42" height="42">';
function cabecera(t, otroUrl) {
  return '<header class="site"><a class="logo" href="' + t.web + '" title="SolFlag">' + LOGO + '<span class="wm">Solflag</span></a>' +
    '<nav class="pnav">' + t.nav.map(([q, s]) => '<a href="' + t.web + q + '">' + s + "</a>").join("") + '<a class="pbot" href="https://t.me/SolFlagBot">' + t.bot + "</a></nav>" +
    (otroUrl ? '<a class="plang" href="' + otroUrl + '" hreflang="' + (t.lang === "en" ? "es" : "en") + '" title="' + t.otroTit + '">' + t.otro + "</a>" : "") + "</header>";
}

const CSS = ":root{\n  --bg:#05040d; --card:rgba(8,6,22,.92); --line:rgba(196,181,253,.16); --line2:rgba(196,181,253,.09);\n  --txt:#f1eeff; --dim:#a99fd6; --tq:#8ec5cf; --hi:#ff6b6b; --mid:#fbbf24; --lo:#4ade80;\n}\n*{box-sizing:border-box}\nhtml{background:var(--bg);overflow-x:clip}\nbody{margin:0;background:none;color:var(--txt);font:14px/1.45 Manrope,sans-serif;min-height:100vh}\n.wrap{max-width:1680px;margin:0 auto;padding:20px 24px 48px}\n/* barra superior tipo expediente */\n.top{display:flex;align-items:center;gap:18px;flex-wrap:wrap;border:1px solid var(--line);border-radius:14px;background:var(--card);padding:12px 18px;margin-bottom:16px}\n.logo{font:700 24px 'Barlow Condensed',sans-serif;letter-spacing:.05em;color:var(--tq)}\n.doc{font:600 13px 'Barlow Condensed',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}\n.doc b{color:var(--txt);font-size:16px;letter-spacing:.08em}\n.num{font:13px monospace;color:var(--dim);border:1px dashed var(--line);border-radius:8px;padding:4px 10px}\n.top .sp{flex:1}\n.btn{border:1px solid var(--line);border-radius:10px;padding:7px 12px;font-weight:600;font-size:13px;white-space:nowrap}\n.leg{display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:var(--dim);margin:0 4px 14px}\n.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:1px}\n.d-ya{background:var(--lo)} .d-mo{background:var(--tq)} .d-pe{background:var(--mid)}\n/* rejilla de 3 columnas */\n.grid{display:grid;grid-template-columns:320px minmax(0,1fr) 400px;gap:16px;align-items:start}\n.col{display:flex;flex-direction:column;gap:16px;min-width:0}\n.card{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}\n.card h2{margin:0;font:600 13px 'Barlow Condensed',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--tq);padding:10px 14px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px}\n.card h2 .n{color:var(--dim);font-weight:600}\n.card h2 .dot{margin:0 0 0 auto}\n.pad{padding:12px 14px}\n/* tablas campo/valor */\ntable{width:100%;border-collapse:collapse}\ntd,th{padding:7px 14px;border-bottom:1px solid var(--line2);text-align:left;vertical-align:top}\ntr:last-child td{border-bottom:0}\n.kv td:first-child{color:var(--dim);width:44%;font-size:13px}\n.v{color:var(--dim);opacity:.55;font-family:monospace}\nth{font:600 11px 'Barlow Condensed',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);background:rgba(196,181,253,.05)}\n.tb td{color:var(--dim);opacity:.55;font-family:monospace}\n/* identidad */\n.id{display:flex;gap:12px;align-items:center;padding:14px}\n.avatar{width:56px;height:56px;border-radius:50%;border:1px dashed var(--line);display:grid;place-items:center;color:var(--dim);font-size:11px;flex:none}\n.id h1{margin:0;font:600 22px Fraunces,serif}\n.id small{color:var(--dim)}\n.sello{margin:0 14px 14px;border:2px dashed var(--line);border-radius:12px;padding:14px;text-align:center}\n.sello b{display:block;font:600 18px Fraunces,serif;margin-bottom:4px}\n.sello span{color:var(--dim);font-size:12px}\n.bar{display:flex;height:8px;border-radius:99px;overflow:hidden;margin-top:10px}\n.bar i{flex:1}\n/* historial cronológico */\n.tl{position:relative;padding:6px 14px 6px 14px}\n.ev{display:grid;grid-template-columns:130px 22px minmax(0,1fr);gap:0 10px;padding:10px 0;border-bottom:1px solid var(--line2)}\n.ev:last-child{border-bottom:0}\n.when{font:12px monospace;color:var(--dim);padding-top:2px}\n.node{position:relative}\n.node:before{content:\"\";position:absolute;left:10px;top:-12px;bottom:-12px;width:2px;background:var(--line)}\n.node:after{content:\"\";position:absolute;left:5px;top:4px;width:12px;height:12px;border-radius:50%;background:var(--bg);border:2px solid var(--tq)}\n.ev.p .node:after{border-color:var(--mid)}\n.what b{display:block;margin-bottom:4px}\n.fields{display:flex;flex-wrap:wrap;gap:6px}\n.f{font-size:12px;color:var(--dim);border:1px solid var(--line2);border-radius:7px;padding:3px 8px}\n.f em{font-style:normal;opacity:.55;font-family:monospace;margin-left:6px}\n/* cifras grandes */\n.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}\n.st{padding:14px;border-right:1px solid var(--line2)}\n.st:last-child{border-right:0}\n.st span{display:block;color:var(--dim);font-size:12px}\n.st b{display:block;font:600 24px Fraunces,serif;color:var(--dim);opacity:.5;margin-top:4px}\n.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}\n/* personas */\n.per{padding:12px 14px;border-bottom:1px solid var(--line2)}\n.per:last-child{border-bottom:0}\n.per .r{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}\n.per .r b{font-size:14px}\n.chip{font-size:11px;color:var(--dim);border:1px dashed var(--line);border-radius:99px;padding:1px 8px}\nfooter.card{margin-top:16px}\n.foot{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}\n.foot div{padding:12px 14px;border-right:1px solid var(--line2);color:var(--dim);font-size:13px}\n.foot div:last-child{border-right:0}\n.foot b{display:block;color:var(--txt);margin-bottom:4px;font-size:13px}\n@media (max-width:1280px){ .grid{grid-template-columns:300px minmax(0,1fr)} .grid>.col:last-child{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr))} }\n@media (max-width:900px){ .grid{grid-template-columns:1fr} .grid>.col:last-child{grid-template-columns:1fr} .two,.foot{grid-template-columns:1fr} .stats{grid-template-columns:repeat(2,minmax(0,1fr))} .ev{grid-template-columns:96px 22px minmax(0,1fr)} .wrap{padding:16px} }\n/* cabecera de la web (como las páginas sueltas) */\n.site{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:10px 26px;min-height:68px;max-width:1680px;margin:0 auto;padding:0 24px;background:rgba(5,4,13,.6);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}\n.site .logo{display:flex;align-items:center;gap:11px;text-decoration:none}\n.site .logo svg,.site .logo .ico{width:42px;height:42px;flex:none}\n.wm{display:inline-block;font-family:Unbounded,'Arial Black',sans-serif;font-weight:700;font-size:26px;line-height:1.15;letter-spacing:-.03em;background:linear-gradient(90deg,#7fd0dc,#9fb4f2 50%,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-mask-image:linear-gradient(90deg,#000 55%,rgba(0,0,0,.3));mask-image:linear-gradient(90deg,#000 55%,rgba(0,0,0,.3))}\n.pnav{display:flex;align-items:center;gap:4px 24px;margin-left:auto;font-weight:700;font-size:.95rem}\n.pnav a{color:#d8d2f5;text-decoration:none;padding:8px 0}\n.plang{width:40px;height:40px;display:grid;place-items:center;border:1px solid rgba(196,181,253,.3);border-radius:50%;color:var(--tq);font-size:.8rem;font-weight:700;text-decoration:none;flex:none}\n@media (max-width:760px){ .pnav a:not(.pbot){display:none} .site{padding:0 16px} .site .logo svg,.site .logo .ico{width:36px;height:36px} .wm{font-size:21px} }\n@media (max-width:420px){ .pnav{display:none} .plang{margin-left:auto} }\n.btn{background:rgba(255,255,255,.04)}\n.top .logo{display:none}\n.num{max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.val{color:var(--txt);font-family:monospace;font-size:13px}\n.tb td.val, .tb td.ok{opacity:1;color:var(--txt)}\n.na{color:var(--dim);font-style:italic;font-size:12px}\n.f b{font-weight:600;color:var(--txt);margin-left:6px;font-family:monospace}\n.st b.on{opacity:1;color:var(--txt)}\n.hi{color:var(--hi)!important} .lo{color:var(--lo)!important} .mi{color:var(--mid)!important}\n.sello.HIGH{border-color:var(--hi);border-style:solid} .sello.HIGH b{color:var(--hi)}\n.sello.LOW{border-color:var(--lo);border-style:solid} .sello.LOW b{color:var(--lo)}\n.or{color:#fb923c!important}\n.di{color:#7dd3fc!important}\n.sello.RED{border-color:var(--hi);border-style:solid}\n.sello.RED b{color:var(--hi)}\n.sello.ORANGE{border-color:#fb923c;border-style:solid}\n.sello.ORANGE b{color:#fb923c}\n.sello.YELLOW{border-color:var(--mid);border-style:solid}\n.sello.YELLOW b{color:var(--mid)}\n.sello.GREEN{border-color:var(--lo);border-style:solid}\n.sello.GREEN b{color:var(--lo)}\n.sello.DIAMOND{border-color:#7dd3fc;border-style:solid}\n.sello.DIAMOND b{color:#7dd3fc}\n.warn{border:1px solid var(--mid);background:rgba(251,191,36,.08);border-radius:12px;padding:10px 14px;margin:0 0 14px;font-size:13px;color:var(--txt)}\n.warn b{color:var(--mid)}\n.ev.na-ev .node:after{border-color:var(--dim);border-style:dashed}\n.ev.na-ev .what b{color:var(--dim)}\n.alert{display:flex;gap:8px;flex-wrap:wrap;padding:0 14px 14px}\n.alert span{font-size:12px;border-radius:99px;padding:3px 10px;border:1px solid var(--line)}\n.alert .r{border-color:var(--hi);color:var(--hi)} .alert .g{border-color:var(--lo);color:var(--lo)} .alert .y{border-color:var(--mid);color:var(--mid)}\n.tb td.na,.tb td.val{opacity:1}.tb td.na{color:var(--dim)}\na{color:var(--tq)}.val a,.f a{color:inherit;text-decoration:none;border-bottom:1px dotted var(--line)}.val a:hover,.f a:hover{color:var(--tq)}\n.mono{font-family:monospace}.muted{color:var(--dim);margin:0 0 12px}.dim{opacity:.6}\n.avatar{overflow:hidden}.avatar img{width:100%;height:100%;object-fit:cover}\n.cta{display:inline-block;background:var(--tq);color:var(--bg);font-weight:700;border-radius:10px;padding:9px 14px;text-decoration:none}\nbutton.btn{font:600 13px Manrope,sans-serif;color:var(--txt);cursor:pointer}a.btn{color:var(--txt);text-decoration:none}\n.nf{margin:0 0 8px;font:600 24px Fraunces,serif}\n.foot .mono{word-break:break-all}\n.warn a{color:var(--mid)}\n.como{margin:10px 0 0;font-size:13px}.como a{color:var(--tq);font-weight:700;text-decoration:none}.como a:hover{text-decoration:underline}\n/* 29/11: coste de entrar y salir en «Dónde cotiza» */\n.tb td.ce{padding:10px 14px;font-family:Manrope,sans-serif;opacity:1}\n.ce-k{display:block;color:var(--dim);font:600 11px 'Barlow Condensed',sans-serif;letter-spacing:.12em;text-transform:uppercase;margin-bottom:6px}\n.ce-f{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}\n.ce-f span{display:block;color:var(--dim);font-size:11px}\n.ce-f b{font:600 18px Fraunces,serif;color:var(--txt)}\n.ce-n{margin:8px 0 0;font-size:12px;color:var(--dim)}\n/* 5/12: ballenas */\n.bl .bl-dato{margin:12px 14px 4px;border-left:3px solid var(--mid);padding:6px 0 6px 12px;font-size:13px;line-height:1.5}\n.bl .bl-dato b{color:var(--txt)}\n.bl .bl-t td{color:var(--txt);opacity:1;font:13px Manrope,sans-serif;vertical-align:middle}\n.bl .bl-t td.bl-w{font-family:monospace;font-size:12px}\n.bl .bl-t td.bl-n{white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}\n.bl .bl-t td.bl-c{font:12px monospace;color:var(--dim);white-space:nowrap}\n.bl-g{display:inline-block;font-size:11px;border-radius:99px;padding:1px 8px;margin-left:6px;border:1px solid}\n.bl-g.bl-r{color:var(--hi);border-color:rgba(255,107,107,.45)} .bl-g.bl-v{color:var(--lo);border-color:rgba(74,222,128,.4)} .bl-g.bl-a{color:var(--mid);border-color:rgba(251,191,36,.45)}\n.bl .bl-pie{padding:10px 14px;border-top:1px solid var(--line2);font-size:12px;color:var(--dim)}\n@media (max-width:900px){ .bl .bl-t th:nth-child(2),.bl .bl-t td:nth-child(2),.bl .bl-t th:nth-child(4),.bl .bl-t td:nth-child(4),.bl .bl-t th:nth-child(6),.bl .bl-t td:nth-child(6){display:none} .bl-g{display:block;margin:3px 0 0;width:max-content} }";
