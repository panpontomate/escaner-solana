// Registro ligero de otras lanzaderas (5/12/2026): Meteora DBC y Raydium LaunchLab. No tienen una dirección que solo
// toquen las creaciones (como la autoridad de Pump.fun), así que se lee todo su programa y se quedan las creaciones.
// Medido 5/12: DBC ~3.700 tx/h y ~68 creaciones/h; LaunchLab ~780 tx/h y ~10 creaciones/h (~450 créditos/h las dos).
// Cuentas de la instrucción (vistas en transacciones reales del 5/12):
//   DBC InitializeVirtualPoolWith{SplToken,Token2022}: [0] config, [1] autoridad, [2] creador, [3] token, [4] moneda…
//   LaunchLab InitializeV2 (o Initialize):             [0] quien paga, [1] creador, … [6] token, [7] moneda…
// Encendidas: LIGERO_PLATS (por comas). 5/12 noche: las dos (LaunchLab, ~0,2 M/mes, encendida por el usuario)
export const ENCENDIDAS = () => (process.env.LIGERO_PLATS || "meteora_dbc,raydium_launchlab").split(",").map((x) => x.trim()).filter((x) => OTRAS[x]);
export const OTRAS = {
  meteora_dbc: { id: "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN", ins: /^InitializeVirtualPool/, cr: 2, m: 3 },
  raydium_launchlab: { id: "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj", ins: /^Initialize(V2)?$/, cr: 1, m: 6 }
};

// Nombre de la PRIMERA instrucción del programa en la transacción (por los logs) y sus cuentas, en orden de ejecución
function primera(tx, id) {
  const logs = (tx.meta && tx.meta.logMessages) || [];
  const i = logs.findIndex((l) => l.startsWith("Program " + id + " invoke"));
  if (i < 0) return null;
  const nombre = (/^Program log: Instruction: (\w+)/.exec(logs[i + 1] || "") || [])[1];
  const msg = tx.transaction && tx.transaction.message, inner = (tx.meta && tx.meta.innerInstructions) || [];
  for (let k = 0; k < ((msg && msg.instructions) || []).length; k++) {
    const top = msg.instructions[k];
    if (top.programId === id) return { nombre, cuentas: top.accounts || [] };
    const dentro = inner.find((x) => x.index === k);
    const ins = dentro && dentro.instructions.find((x) => x.programId === id);
    if (ins) return { nombre, cuentas: ins.accounts || [] };
  }
  return null;
}

// Una transacción del programa → fila del registro ligero si es una creación, o null
export function filaOtra(tx, plat) {
  const P = OTRAS[plat];
  if (!P || !tx || !tx.meta || tx.meta.err) return null;
  const x = primera(tx, P.id);
  if (!x || !x.nombre || !P.ins.test(x.nombre) || x.cuentas.length <= Math.max(P.cr, P.m)) return null;
  const k0 = tx.transaction.message.accountKeys && tx.transaction.message.accountKeys[0];
  const py = k0 && (k0.pubkey || k0);
  return { m: x.cuentas[P.m], t: (tx.blockTime || 0) * 1000, plat, cr: x.cuentas[P.cr], py: py || x.cuentas[P.cr], sym: null };
}
