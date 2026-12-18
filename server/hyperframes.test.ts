import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { contenido, filtroColor } from "./hyperframes";

// build.py de una plantilla de marca real, si la tenés: MESA_PLANTILLA_PRUEBA=~/…/plantilla/build.py bun test
const PLANTILLA = (process.env.MESA_PLANTILLA_PRUEBA ?? "").replace(/^~(?=\/)/, homedir());

test.skipIf(!PLANTILLA || !Bun.file(PLANTILLA).size)("copia nueva: una toma de voz, sin lo de ejemplo, el pase al final", () => {
  const py = contenido(readFileSync(PLANTILLA, "utf8"), 50.0333, true);
  expect(py).toContain("TOMAS = [\n    ('a', 'assets/clips/voz.mp4', 0.0, 50.03),\n]");
  expect(py).toContain("VOZ = 'a'");
  expect(py).toContain("TITULOS = []");
  expect(py).toContain("DATO = None");
  expect(py).toMatch(/^PASES = \[50\.03\]/m);
  expect(py).toContain("PORTADAS = ["); // lo demás queda
});

test("reel ya armado: solo cambia la duración de la voz", () => {
  const py = "TOMAS = [\n    ('a', 'assets/clips/voz.mp4', 0.0, 40.00),\n    ('b', 'assets/fotos/x.jpg', 0, 2),\n]\nTITULOS = [(1, 2, 'Hola', ['x'])]\n";
  expect(contenido(py, 38.5, false)).toBe(py.replace("40.00", "38.50"));
  expect(() => contenido("TOMAS = []\n", 3, false)).toThrow(/voz\.mp4/);
});

test("sin palabras: VOZ = None, y vuelve a la toma de voz cuando hay", () => {
  const py = "TOMAS = [\n    ('a', 'assets/clips/voz.mp4', 0.0, 4.00),\n]\nVOZ = 'a'  # x\n";
  const sin = contenido(py, 4, false, false);
  expect(sin).toMatch(/^VOZ = None/m);
  expect(contenido(sin, 4, false, true)).toMatch(/^VOZ = 'a'/m);
  const porChat = py.replace("VOZ = 'a'  # x", "VOZ = None  # sin subtítulos");
  expect(contenido(porChat, 4, false, true)).toContain("VOZ = None  # sin subtítulos");
});

test("el filtro de color cambia de LUT en el primer cuadro de cada toma", () => {
  expect(filtroColor()).toContain("lut3d=file=color.cube:interp=trilinear,");
  const f = filtroColor([90, 300]);
  expect(f).toContain("lut3d=file=color-1.cube:interp=trilinear:enable='lt(n,90)'");
  expect(f).toContain("lut3d=file=color-2.cube:interp=trilinear:enable='gte(n,90)*lt(n,300)'");
  expect(f).toContain("lut3d=file=color-3.cube:interp=trilinear:enable='gte(n,300)'");
  expect(f.indexOf("format=rgb48le")).toBeLessThan(f.indexOf("color-1.cube"));
});
