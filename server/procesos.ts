import { spawn, type ChildProcess } from "node:child_process";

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

/** Corre un comando (lista de argumentos, sin shell) en su propio grupo de procesos. Devuelve la salida estándar;
 *  un código de salida que no esté en `ok` es un error con las últimas líneas de la salida de error. */
function correr(t: Trabajo, cmd: string[], cwd: string, ok = [0]): Promise<string> {
  return new Promise((listo, mal) => {
    if (t.estado === "cancelado") return mal(new Cancelado());
    const p = (hijo = spawn(cmd[0], cmd.slice(1), { cwd, detached: true, stdio: ["ignore", "pipe", "pipe"] }));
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
  if (hijo?.pid) try { process.kill(-hijo.pid, "SIGTERM"); } catch { /* ya terminó */ }
  avisar();
  return true;
}

for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { cancelar(); process.exit(0); });
