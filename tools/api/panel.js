// /api/panel (5/12/2026): lo que el Escáner como PANEL necesita del registro de SolFlag, en una sola petición.
//   nacidosHora   creaciones de la última hora (registro ligero: Pump.fun + Meteora DBC)
//   analizados24  lanzamientos analizados por el motor en 24 h
//   imitadores    tickers de tokens o marcas conocidos repetidos en las creaciones de 24 h
//   ayer          de los lanzamientos con alerta grave de hace 24–48 h, cuántos estaban muertos a las 24 h
//   peq           «Top 3 de menos de 100 k$»: analizados al nacer hace 7–60 días, vivos a las 24 h, sin alerta
//                 grave, y hoy entre 20 k$ y 100 k$ de capitalización con algo de volumen (DexScreener)
// Los creadores en serie ya salen de /api/portada.

export const CONOCIDOS = ["BTC", "SOL", "ETH", "USDT", "USDC", "JUP", "BONK", "WIF", "TRUMP", "MELANIA", "PUMP", "SPACEX", "TESLA",
  "NVIDIA", "OPENAI", "GROK", "XRP", "DOGE", "PEPE", "RAY", "JTO", "PYTH", "HYPE", "ELON", "APPLE"];
const H = 3600e3, D = 24 * H;

async function all(db, sql, args) { return (await db.prepare(sql).bind(...(args || [])).all()).results || []; }

// Del lote de DexScreener, el par con más liquidez de cada token
export function mejorPar(pares, m) {
  const ps = (pares || []).filter((p) => p && p.baseToken && p.baseToken.address === m);
  return ps.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0))[0] || null;
}

export function elegirPeq(cand, pares, now) {
  const out = [];
  for (const c of cand) {
    const p = mejorPar(pares, c.m); if (!p) continue;
    const cap = p.marketCap || p.fdv || 0, vol = (p.volume && p.volume.h24) || 0;
    if (cap > 20000 && cap < 100000 && vol > 2000) out.push({ m: c.m, sym: p.baseToken.symbol, cap: Math.round(cap), vol: Math.round(vol), dias: Math.round((now - c.t) / D), img: (p.info && p.info.imageUrl) || null });
  }
  return out.sort((a, b) => b.vol - a.vol).slice(0, 3);
}

export async function panelData(db, fetchFn, now = Date.now()) {
  const [nh, an, imi, ay, cand, ayL] = await Promise.all([
    all(db, "SELECT COUNT(*) AS n FROM lanzl WHERE t > ?1", [now - H]),
    all(db, "SELECT COUNT(*) AS n FROM lanz WHERE lvl IS NOT NULL AND t > ?1", [now - D]),
    all(db, "SELECT UPPER(sym) AS s, COUNT(*) AS n FROM lanzl WHERE t > ?1 AND UPPER(sym) IN (" + CONOCIDOS.map((_, i) => "?" + (i + 2)).join(",") + ") GROUP BY UPPER(sym) ORDER BY n DESC LIMIT 5", [now - D, ...CONOCIDOS]),
    all(db, "SELECT COUNT(*) AS n, SUM(dead24 = 1) AS muertos FROM lanz WHERE lvl = 'HIGH' AND dead24 IS NOT NULL AND t BETWEEN ?1 AND ?2", [now - 2 * D, now - D]),
    all(db, "SELECT m, t FROM lanz WHERE t BETWEEN ?1 AND ?2 AND dead24 = 0 AND lvl = 'MEDIUM' ORDER BY mc24 DESC LIMIT 90", [now - 60 * D, now - 7 * D]),
    // ejemplos de «Ayer avisamos»: los 3 con más liquidez al nacer que marcamos en rojo y murieron
    all(db, "SELECT m, liq, mc24 FROM lanz WHERE lvl = 'HIGH' AND dead24 = 1 AND t BETWEEN ?1 AND ?2 ORDER BY liq DESC LIMIT 3", [now - 2 * D, now - D]),
  ]);
  let pares = [];
  const todos = cand.concat(ayL.map((r) => ({ m: r.m })));
  for (let i = 0; i < todos.length; i += 30) {
    // como la ficha: con user-agent, 4 s y otro intento (desde Cloudflare DexScreener a veces no contesta).
    // Sin caché de Cloudflare (5/12): una respuesta mala quedaba guardada 10 min y el Top 3 salía vacío; el panel ya va 10 min en caché
    let r = null;
    for (let k = 0; k < 3 && !Array.isArray(r); k++) {
      r = await fetchFn("https://api.dexscreener.com/tokens/v1/solana/" + todos.slice(i, i + 30).map((c) => c.m).join(","), { headers: { "user-agent": "SolFlag/1.0 (+https://solflag.com)" },
        signal: AbortSignal.timeout(4000) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (!Array.isArray(r) && k < 2) await new Promise((res) => setTimeout(res, 700));
    }
    if (Array.isArray(r)) pares = pares.concat(r);
  }
  return {
    v: 1, t: now,
    nacidosHora: (nh[0] || {}).n || 0,
    analizados24: (an[0] || {}).n || 0,
    imitadores: imi.map((r) => ({ s: r.s, n: r.n })),
    ayer: { n: (ay[0] || {}).n || 0, muertos: (ay[0] || {}).muertos || 0,
      l: ayL.map((r) => { const p = mejorPar(pares, r.m); return { m: r.m, sym: p ? p.baseToken.symbol : null, img: (p && p.info && p.info.imageUrl) || null, liq: Math.round(r.liq || 0), mc24: Math.round(r.mc24 || 0) }; }) },
    peq: elegirPeq(cand, pares, now),
  };
}
