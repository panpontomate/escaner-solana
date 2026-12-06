// Recolector de SolFlag en Bot-Hosting (5/12/2026). Hace lo que hacían los workflows de GitHub Actions caras.yml,
// recogida.yml y ligero.yml: con el repo privado, Actions cobra los minutos (~20.000 al mes), y desde Cloudflare
// GeckoTerminal responde 429 a todo. Aquí corre como un programa encendido siempre, con su propio reloj, y lanza los
// MISMOS scripts de siempre como procesos aparte (si uno falla o se cuelga, los demás y este reloj siguen).
//
// Bot-Hosting baja la rama main en cada reinicio y arranca con: node tools/servidor/recolector.mjs (STARTUP_FILE).
// Variables del despliegue (pestaña Entorno): SOLANA_RPC, CF_API_TOKEN, CF_ACCOUNT_ID, CF_D1_ID, CF_KV_ID,
// GH_DATOS_TOKEN (contents: write en escaner-solana), RADAR_TELEGRAM_TOKEN, AVISO_TELEGRAM_TOKEN, AVISO_TELEGRAM_CHAT,
// y opcionales REG_MAX (tokens nuevos analizados por hora), APAGADO (lista: "caras,recogida,ligero" para no lanzar
// esas piezas) y PRUEBA=1 (lanza cada pieza una vez al arrancar y no sube nada a GitHub).
//
// Lo que guarda en disco (se conserva entre reinicios; fuera de git): _pub (rama datos), _recogida (rama recogida)
// y tools/caras/estado.json (la memoria de caras; copia en Cloudflare KV con nube.mjs, como antes).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listas } from "./listas.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const REPO = process.env.GH_REPO || "panpontomate/escaner-solana";
const PRUEBA = process.env.PRUEBA === "1";
const APAGADO = new Set((process.env.APAGADO || "").split(",").map((s) => s.trim()).filter(Boolean));
const MIN = 60000;
// en PRUEBA las piezas no escriben en D1, ni en Telegram, ni en KV: GitHub Actions sigue haciendo lo de verdad
const SIN_SALIDA = PRUEBA ? ["CF_API_TOKEN", "CF_ACCOUNT_ID", "CF_D1_ID", "CF_KV_ID", "RADAR_TELEGRAM_TOKEN", "AVISO_TELEGRAM_TOKEN"] : [];
const hora = () => new Date().toISOString().slice(11, 19);
const log = (...a) => console.log(hora(), ...a);

// ---------- procesos ----------
// lanza un comando y espera; lo mata si pasa de «max» ms. Devuelve el código de salida (null si lo mató)
export function correr(cmd, args, { env = {}, cwd = RAIZ, max = 30 * MIN, ocultar = [], quitar = [] } = {}) {
  return new Promise((ok) => {
    const e = Object.assign({}, process.env, env);
    for (const k of quitar) delete e[k];
    const p = spawn(cmd, args, { cwd, env: e, stdio: ["ignore", "pipe", "pipe"] });
    const limpio = (b) => { let s = b.toString(); for (const x of ocultar) if (x) s = s.split(x).join("***"); return s; };
    p.stdout.on("data", (b) => process.stdout.write(limpio(b)));
    p.stderr.on("data", (b) => process.stderr.write(limpio(b)));
    const t = setTimeout(() => { log("⏱", args.join(" ").slice(0, 80), "pasa de", max / MIN, "min: se corta"); p.kill("SIGKILL"); }, max);
    p.on("close", (c) => { clearTimeout(t); ok(c); });
    p.on("error", (e) => { clearTimeout(t); log("✖", cmd, e.message); ok(1); });
  });
}
const node = (script, opts) => correr(process.execPath, ["--import", "./tools/gasto/contador.mjs", script], Object.assign({}, opts, { quitar: [...((opts && opts.quitar) || []), ...SIN_SALIDA] }));

// ---------- git (con el token en una cabecera, nunca en la URL ni en .git/config) ----------
const TOKEN = process.env.GH_DATOS_TOKEN || "";
const URL_REPO = "https://github.com/" + REPO + ".git";
function git(dir, args, max = 5 * MIN) {
  const auth = TOKEN ? ["-c", "http.https://github.com/.extraheader=AUTHORIZATION: basic " + Buffer.from("x-access-token:" + TOKEN).toString("base64")] : [];
  return correr("git", [...auth, "-C", dir, ...args], { max, ocultar: [TOKEN], env: { GIT_TERMINAL_PROMPT: "0" } });
}
// deja «dir» con lo último de la rama (la crea en local la primera vez)
async function ramaAlDia(dir, rama) {
  if (!fs.existsSync(path.join(dir, ".git"))) {
    fs.mkdirSync(dir, { recursive: true });
    await git(dir, ["init", "-q"]);
    await git(dir, ["remote", "add", "origin", URL_REPO]);
    await git(dir, ["config", "user.name", "solflag-recolector"]);
    await git(dir, ["config", "user.email", "recolector@solflag.com"]);
  }
  if ((await git(dir, ["fetch", "-q", "--depth", "1", "origin", rama])) !== 0) return false;
  // 6/12: si una subida se quedó a medio rebase o fusión (otro subió a la vez), se deshace: manda lo que hay en GitHub
  for (const a of [["rebase", "--abort"], ["merge", "--abort"]]) await git(dir, a, MIN);
  return (await git(dir, ["checkout", "-q", "-f", "-B", rama, "FETCH_HEAD"])) === 0 && (await git(dir, ["reset", "-q", "--hard", "FETCH_HEAD"])) === 0;
}
// sube lo cambiado; si otro subió antes, reintenta encima (como el «git pull --rebase» de los workflows)
async function subir(dir, rama, mensaje) {
  if (PRUEBA) { log("PRUEBA: no se sube", rama); return false; }
  await git(dir, ["add", "-A"]);
  if ((await git(dir, ["diff", "--cached", "--quiet"])) === 0) return false;
  await git(dir, ["commit", "-q", "-m", mensaje]);
  for (let i = 0; i < 3; i++) {
    if ((await git(dir, ["push", "-q", "origin", "HEAD:" + rama])) === 0) return true;
    await git(dir, ["fetch", "-q", "--depth", "20", "origin", rama]);
    if ((await git(dir, ["rebase", "-q", "FETCH_HEAD"])) !== 0) { await git(dir, ["rebase", "--abort"]); break; }
  }
  log("✖ no se pudo subir", rama);
  return false;
}

// publica solflag.com lanzando pages.yml (el token necesita «Actions: Read and write» además de «Contents»)
async function publicar(quien = "caras") {
  try {
    const r = await fetch("https://api.github.com/repos/" + REPO + "/actions/workflows/pages.yml/dispatches", {
      method: "POST", body: JSON.stringify({ ref: "main" }),
      headers: { authorization: "Bearer " + TOKEN, accept: "application/vnd.github+json", "user-agent": "solflag-recolector" }
    });
    log(r.status === 204 ? quien + ": datos subidos, se publica la web" : "✖ no se pudo lanzar pages (" + r.status + "): ¿falta el permiso Actions en GH_DATOS_TOKEN?");
  } catch (e) { log("✖ no se pudo lanzar pages:", e && e.message); }
}

// ---------- piezas ----------
const PUB = path.join(RAIZ, "_pub"), REC = path.join(RAIZ, "_recogida");
const ESTADO_CARAS = path.join(RAIZ, "tools", "caras", "estado.json");

async function recogida() {
  if (!(await ramaAlDia(REC, "recogida"))) return log("✖ recogida: no se pudo bajar la rama");
  await node("tools/recogida/recoger.mjs", { env: { GASTO_PIEZA: "recogida", SALIDA: REC }, max: 12 * MIN });
  await subir(REC, "recogida", "recogida " + new Date().toISOString().slice(0, 16));
}

async function ligero() {
  await node("tools/ligero/ligero.mjs", { env: { GASTO_PIEZA: "ligero" }, max: 10 * MIN });
}

// _pub lo usan caras y ecosistema: de una en una (si no, una podría bajar la rama mientras la otra escribe)
let colaPub = Promise.resolve();
function conPub(fn) { const p = colaPub.then(fn, fn); colaPub = p.catch(() => {}); return p; }

const caras = () => conPub(carasSolo);
async function carasSolo() {
  if (!(await ramaAlDia(PUB, "datos"))) return log("✖ caras: no se pudo bajar la rama datos");
  // la memoria: la de Cloudflare si es más nueva que la del disco (nube.mjs elige; así el cambio desde Actions no pierde nada)
  await correr(process.execPath, ["tools/caras/nube.mjs", "bajar"], { max: 3 * MIN });
  // sin RADAR_TELEGRAM_TOKEN: el radar de lanzamientos de collect.mjs está apagado desde el 27/11 (el canal lo lleva la recogida)
  await node("tools/caras/collect.mjs", { env: { GASTO_PIEZA: "caras", PUB_DIR: PUB, REG_MAX: process.env.REG_MAX || "55" }, quitar: ["RADAR_TELEGRAM_TOKEN"], max: 40 * MIN });
  // 5/12: el mapa del momento ya no se hace (la web dejó de enseñarlo en el panel del Escáner)
  if (!PRUEBA) await correr(process.execPath, ["tools/caras/nube.mjs", "subir"], { max: 3 * MIN });
  // la memoria de una PRUEBA no vale (sin D1 ni KV): fuera del disco, para que la vuelta de verdad no la tome por
  // «más nueva» que la de Cloudflare (nube.mjs elige por fecha) y pierda lo recordado
  else fs.rmSync(ESTADO_CARAS, { force: true });
  // al subir a la rama datos se lanza pages.yml (en main): un push a datos no lo lanza, porque usaría los workflows de esa rama
  if (await subir(PUB, "datos", "caras.json, base de wallets y registro: actualizado")) await publicar();
}

// 5/12: ecosistema (antes ecosistema.yml en Actions, 1 vez al día) 4 veces al día, con las notas y el volumen normal
const ecosistema = () => conPub(async () => {
  if (!(await ramaAlDia(PUB, "datos"))) return log("✖ ecosistema: no se pudo bajar la rama datos");
  const OUT = path.join(PUB, "datos");
  await node("tools/ecosistema/datos.mjs", { env: { GASTO_PIEZA: "ecosistema", OUT_DIR: OUT, GITHUB_TOKEN: TOKEN }, max: 25 * MIN });
  await node("tools/notas/notas.mjs", { env: { GASTO_PIEZA: "notas", OUT_DIR: OUT }, max: 15 * MIN });
  await correr(process.execPath, ["tools/ecosistema/normal.mjs"], { env: { OUT_DIR: OUT }, max: 10 * MIN });
  if (await subir(PUB, "datos", "ecosistema: datos del día")) await publicar("ecosistema");
});

// ---------- reloj ----------
// minutos de cada hora (UTC) en que arranca cada pieza (y horas, si solo va en algunas); si la anterior sigue corriendo, esa vuelta se salta
export const PIEZAS = {
  recogida: { min: [3, 18, 33, 48], fn: recogida },
  ligero: { min: [3, 18, 33, 48], fn: ligero },
  caras: { min: [7], fn: caras },
  ecosistema: { horas: [0, 6, 12, 18], min: [40], fn: ecosistema },
  // 6/12: las listas de GeckoTerminal del Escáner (listas.mjs), en el mismo proceso: solo son 1–6 peticiones
  listas: { min: Array.from({ length: 60 }, (_, i) => i), callado: true, fn: () => listas(new Date().getUTCMinutes(), { log, env: PRUEBA ? {} : process.env }) },
};
const enMarcha = new Set(), hecho = {};
async function lanzar(nombre) {
  if (APAGADO.has(nombre) || enMarcha.has(nombre)) { if (enMarcha.has(nombre)) log("…", nombre, "sigue en marcha: se salta esta vuelta"); return; }
  // las piezas «calladas» (cada minuto) solo escriben en el registro cuando algo falla
  const habla = !PIEZAS[nombre].callado;
  enMarcha.add(nombre); const t0 = Date.now(); if (habla) log("▶", nombre);
  try { await PIEZAS[nombre].fn(); } catch (e) { log("✖", nombre, e && e.message); }
  finally { enMarcha.delete(nombre); if (habla) log("■", nombre, Math.round((Date.now() - t0) / 1000) + " s"); }
}
function tic() {
  const d = new Date(), clave = d.toISOString().slice(0, 16), m = d.getUTCMinutes(), h = d.getUTCHours();
  for (const [n, p] of Object.entries(PIEZAS)) if (p.min.includes(m) && (!p.horas || p.horas.includes(h)) && hecho[n] !== clave) { hecho[n] = clave; lanzar(n); }
}

async function preparar() {
  // lo que necesitan caras (su motor, versión fija) y las notas de ecosistema
  for (const d of ["tools/caras", "tools/notas"]) {
    if (!fs.existsSync(path.join(RAIZ, d, "node_modules")))
      await correr("npm", ["ci", "--prefix", d, "--no-audit", "--no-fund"], { max: 5 * MIN });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const faltan = ["SOLANA_RPC", "CF_API_TOKEN", "CF_ACCOUNT_ID", "CF_D1_ID", "CF_KV_ID", "GH_DATOS_TOKEN", "RADAR_TELEGRAM_TOKEN"].filter((k) => !process.env[k]);
  log("recolector de SolFlag", PRUEBA ? "(PRUEBA)" : "", "· apagado:", [...APAGADO].join(",") || "nada", faltan.length ? "· FALTAN: " + faltan.join(", ") : "");
  await preparar();
  // PRUEBA: cada pieza una vez (la recogida no: sin D1 no sirve de nada) y se para, sin reloj
  if (PRUEBA) { for (const n of ["ligero", "caras"]) await lanzar(n); await ramaAlDia(REC, "recogida"); log("PRUEBA terminada"); }
  else { setInterval(tic, 20000); tic(); }
}
