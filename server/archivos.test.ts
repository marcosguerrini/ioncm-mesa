import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { abrirCarpeta, escribirArchivo, Prohibido, ruta } from "./archivos";

const base = mkdtempSync(join(tmpdir(), "mesa-"));
mkdirSync(join(base, "video/crudos"), { recursive: true });
mkdirSync(join(base, "video/trabajo"));
writeFileSync(join(base, "afuera.txt"), "secreto");
symlinkSync(join(base, "afuera.txt"), join(base, "video/trabajo/enlace.txt"));
symlinkSync(base, join(base, "video/trabajo/carpeta-afuera"));
symlinkSync(join(base, "no-existe.txt"), join(base, "video/trabajo/roto.txt"));
const raiz = abrirCarpeta(join(base, "video"));

test("deja leer y escribir dentro de la carpeta", () => {
  expect(ruta(raiz, "trabajo/cortes.txt", { escribir: true })).toBe(join(raiz, "trabajo/cortes.txt"));
  expect(ruta(raiz, "trabajo/nueva/sub/x.json", { escribir: true })).toBe(join(raiz, "trabajo/nueva/sub/x.json"));
  expect(ruta(raiz, "crudos/IMG.MOV")).toBe(join(raiz, "crudos/IMG.MOV"));
});

test("rechaza salir de la carpeta", () => {
  for (const r of ["../afuera.txt", "trabajo/../../afuera.txt", "/etc/passwd", "trabajo/enlace.txt", "trabajo/carpeta-afuera/afuera.txt", "trabajo/carpeta-afuera/nuevo.txt"])
    expect(() => ruta(raiz, r)).toThrow(Prohibido);
});

test("crudos/ es de solo lectura", () => {
  expect(() => ruta(raiz, "crudos/IMG.MOV", { escribir: true })).toThrow(Prohibido);
  expect(() => ruta(raiz, "trabajo/../crudos/x", { escribir: true })).toThrow(Prohibido);
  // macOS y Windows no distinguen mayúsculas: ahí «Crudos/» es la misma carpeta (en Linux es otra, y se puede escribir)
  if (existsSync(join(raiz, "CRUDOS"))) expect(() => ruta(raiz, "Crudos/IMG.MOV", { escribir: true })).toThrow(Prohibido);
});

test("un enlace roto no deja escribir fuera de la carpeta", () => {
  expect(() => ruta(raiz, "trabajo/roto.txt", { escribir: true })).toThrow(Prohibido);
});

test("escribir no sigue un temporal que es un enlace afuera", () => {
  symlinkSync(join(base, "afuera.txt"), join(raiz, "trabajo/cortes.txt.tmp"));
  expect(() => escribirArchivo(raiz, "trabajo/cortes.txt", "x")).toThrow(Prohibido);
  expect(readFileSync(join(base, "afuera.txt"), "utf8")).toBe("secreto");
  escribirArchivo(raiz, "trabajo/pasos.json", "{}");
  expect(readFileSync(join(raiz, "trabajo/pasos.json"), "utf8")).toBe("{}");
});

test("un enlace a la carpeta del video no se puede escribir (ni borrar)", () => {
  symlinkSync(join(base, "video"), join(base, "video/trabajo/raiz"));
  expect(() => ruta(raiz, "trabajo/raiz", { escribir: true })).toThrow(Prohibido);
});
