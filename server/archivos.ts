import { lstatSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export class Prohibido extends Error {}

const dentro = (raiz: string, p: string) => p === raiz || p.startsWith(raiz + sep);

/** La carpeta del video, con los enlaces resueltos. */
export function abrirCarpeta(dir: string): string {
  const raiz = realpathSync.native(resolve(dir));
  if (!statSync(raiz).isDirectory()) throw new Error(`no es una carpeta: ${dir}`);
  return raiz;
}

/** Ruta absoluta de `rel` dentro de `raiz`. Rechaza `..`, rutas absolutas y enlaces que salen de la carpeta;
 *  para escribir, además rechaza `crudos/` (solo lectura). */
export function ruta(raiz: string, rel: string, { escribir = false } = {}): string {
  const abs = resolve(raiz, rel);
  if (!dentro(raiz, abs)) throw new Prohibido(`fuera de la carpeta del video: ${rel}`);
  // Un archivo nuevo todavía no existe: se resuelve lo más profundo que exista, enlaces rotos incluidos (lstat no los sigue).
  let real = abs;
  while (!lstatSync(real, { throwIfNoEntry: false })) real = dirname(real);
  try {
    // .native devuelve el nombre como está en el disco: en macOS «Crudos/» y «crudos/» son la misma carpeta
    real = join(realpathSync.native(real), relative(real, abs));
  } catch {
    throw new Prohibido(`enlace roto: ${rel}`);
  }
  if (!dentro(raiz, real)) throw new Prohibido(`el enlace sale de la carpeta del video: ${rel}`);
  if (escribir && dentro(join(raiz, "crudos"), real)) throw new Prohibido(`crudos/ es de solo lectura: ${rel}`);
  if (escribir && real === raiz) throw new Prohibido(`no se escribe sobre la carpeta del video: ${rel}`); // un enlace a la raíz
  return real;
}

/** Escribe `rel` dentro de la carpeta sin dejar el archivo a medias: primero un temporal nuevo (si ya había uno, se
 *  borra; con «wx» nunca se sigue un enlace puesto ahí) y después se renombra encima. */
export function escribirArchivo(raiz: string, rel: string, texto: string) {
  ruta(raiz, `${rel}.tmp`, { escribir: true });
  reemplazar(ruta(raiz, rel, { escribir: true }), texto);
}

/** Lo mismo para una ruta absoluta ya revisada: el temporal va al lado, con el mismo nombre más «.tmp». */
export function reemplazar(p: string, texto: string) {
  const tmp = `${p}.tmp`;
  rmSync(tmp, { force: true });
  writeFileSync(tmp, texto, { flag: "wx" });
  renameSync(tmp, p);
}
