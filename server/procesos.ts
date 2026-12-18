import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";

export const WIN = process.platform === "win32";
// Python en Windows lee y escribe en cp1252: el «·» del resumen de palabras.py llegaba roto y la «→» de sus avisos lo tiraba.
if (WIN) process.env.PYTHONUTF8 = "1";
// En Windows «bash» del PATH suele ser el de WSL (otro sistema de archivos): se busca el de Git for Windows.
const BASH = process.env.MESA_BASH ?? ["C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files (x86)\\Git\\bin\\bash.exe"].find(existsSync) ?? "bash";

/** Adapta un comando al sistema: `env A=1 cmd` pasa a variables de entorno (Windows no tiene `env`), y en Windows los scripts
 *  de la skill (sin shebang que valga) van por bash y python3 es python. */
export function paraEsteSistema(cmd: string[], win = WIN): { cmd: string[]; env?: NodeJS.ProcessEnv } {
  let env: NodeJS.ProcessEnv | undefined;
  if (cmd[0] === "env") {
    env = { ...process.env };
    cmd = cmd.slice(1);
    while (/^\w+=/.test(cmd[0] ?? "")) { const [k, ...v] = cmd.shift()!.split("="); env[k] = v.join("="); }
  }
  // cortar.sh, limpiar-voz…; con C:/… en vez de C:\… porque dirname y basename de bash solo parten en «/».
  if (win && /[\\/][^\\/.]+(\.sh)?$/.test(cmd[0])) cmd = [BASH, ...cmd.map((a) => a.replaceAll("\\", "/"))];
  if (win && cmd[0] === "python3") cmd = ["python", ...cmd.slice(1)];
  return { cmd, env };
}

/** Un proceso largo por vez (cortar, transcribir…), con sus etapas a la vista y cancelable. */
export type Trabajo = {
  paso: string; etapas: string[]; etapa: number; desde: number;
  estado: "corriendo" | "listo" | "falló" | "cancelado"; ultima?: string; error?: string;
};

let actual: Trabajo | undefined;
let hijo: ChildProcess | undefined;
export const avisos = new Set<() => void>();
const avisar = () => avisos.forEach((a) => a());

export const trabajo = () => actual;

class Cancelado extends Error {}

/** Corre un comando (lista de argumentos, sin shell) en su propio grupo de procesos (en Unix). Devuelve la salida estándar;
 *  un código de salida que no esté en `ok` es un error con las últimas líneas de la salida de error. */
function correr(t: Trabajo, cmd: string[], cwd: string, ok = [0]): Promise<string> {
  return new Promise((listo, mal) => {
    if (t.estado === "cancelado") return mal(new Cancelado());
    const c = paraEsteSistema(cmd);
    // detached en Windows abriría una consola aparte; ahí los hijos se cortan con taskkill /T.
    const p = (hijo = spawn(c.cmd[0], c.cmd.slice(1), { cwd, env: c.env, detached: !WIN, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }));
    let sal = "", err = "";
    const linea = (txt: string) => {
      const u = txt.trim().split("\n").at(-1)?.trim();
      if (u) { t.ultima = u.slice(0, 200); avisar(); }
    };
    p.stdout!.on("data", (d) => { sal += d; linea(String(d)); });
    p.stderr!.on("data", (d) => { err = (err + d).slice(-4000); linea(String(d)); });
    p.on("error", mal);
    p.on("close", (codigo) => {
      if (hijo === p) hijo = undefined;
      if (t.estado === "cancelado") mal(new Cancelado());
      else if (codigo !== null && ok.includes(codigo)) listo(sal);
      else mal(new Error(err.trim().split("\n").slice(-3).join("\n") || `${cmd[0]} terminó con código ${codigo}`));
    });
  });
}

type Etapa = (i: number, cmd: string[], ok?: number[], carpeta?: string) => Promise<string>;

/** Arranca el trabajo de un paso con sus etapas. `fn` recibe `etapa(i, cmd, ok, carpeta)` para correr cada una en orden
 *  (en `cwd`, o en `carpeta` si la etapa la necesita). */
export function empezar(paso: string, etapas: string[], cwd: string, fn: (etapa: Etapa) => Promise<void>) {
  if (actual?.estado === "corriendo" || hijo) return false; // un proceso cancelado sigue vivo hasta que termina de cerrarse
  const t: Trabajo = (actual = { paso, etapas, etapa: 0, desde: Date.now(), estado: "corriendo" });
  avisar();
  fn((i, cmd, ok, carpeta = cwd) => { t.etapa = i; t.ultima = undefined; avisar(); return correr(t, cmd, carpeta, ok); })
    .then(() => { t.estado = "listo"; })
    .catch((e) => { if (!(e instanceof Cancelado)) Object.assign(t, { estado: "falló", error: (e as Error).message }); })
    .finally(avisar);
  return true;
}

/** Corta el proceso que corre y todos sus hijos (node, ffmpeg…). */
export function cancelar() {
  if (actual?.estado !== "corriendo") return false;
  actual.estado = "cancelado";
  if (hijo?.pid) try {
    if (WIN) spawn("taskkill", ["/pid", String(hijo.pid), "/T", "/F"], { windowsHide: true }).on("error", () => {});
    else process.kill(-hijo.pid, "SIGTERM");
  } catch { /* ya terminó */ }
  avisar();
  return true;
}

for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { cancelar(); process.exit(0); });
