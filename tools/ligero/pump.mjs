// Registro ligero (3/12/2026): lee de un tirón las creaciones de Pump.fun y saca de cada una el token, quién lo creó y
// quién pagó, sin pasar por el motor. Todas las creaciones de Pump.fun tocan su autoridad de mint (medido 3/12: 50 de 50).
import { createHash } from "node:crypto";

export const PUMP_AUTORIDAD = "TSLvdd1pWpHVjahSpsvCXUbgwsL3JAcvokwaKt1eokM";
const DISC = createHash("sha256").update("event:CreateEvent").digest().subarray(0, 8);
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function b58(buf) {
  let n = BigInt("0x" + (buf.toString("hex") || "0")), s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = "1" + s; else break; }
  return s;
}

// El evento CreateEvent del log: nombre, símbolo, uri y luego mint, curva, usuario y creador (32 bytes cada uno)
export function leerEvento(buf) {
  if (!buf || buf.length < 8 + 12 + 128 || !buf.subarray(0, 8).equals(DISC)) return null;
  let o = 8;
  const str = () => { const n = buf.readUInt32LE(o); o += 4; const s = buf.subarray(o, o + n).toString("utf8"); o += n; return s; };
  const name = str(), sym = str(); str();
  const key = () => { const k = b58(buf.subarray(o, o + 32)); o += 32; return k; };
  if (o + 128 > buf.length) return null;
  const m = key(); key(); const user = key(), creator = key();
  return { m, name, sym, user, creator };
}

// Una transacción de creación → fila del registro ligero, o null si no es una creación de Pump.fun
export function filaPump(tx) {
  if (!tx || !tx.meta || tx.meta.err) return null;
  for (const l of tx.meta.logMessages || []) {
    if (!l.startsWith("Program data: ")) continue;
    const ev = leerEvento(Buffer.from(l.slice(14), "base64"));
    if (!ev) continue;
    const k0 = tx.transaction && tx.transaction.message && tx.transaction.message.accountKeys && tx.transaction.message.accountKeys[0];
    const py = k0 && (k0.pubkey || k0);
    return { m: ev.m, t: (tx.blockTime || 0) * 1000, plat: "pump_fun", cr: ev.creator || ev.user, py: py || ev.user, sym: ev.sym.slice(0, 32) };
  }
  return null;
}
