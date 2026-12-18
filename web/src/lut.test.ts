import { expect, test } from "bun:test";
import { aCube, colorear, curva, hornear, LOOKS, N, NEUTRO, sanear } from "./lut";

test("neutro deja cada color igual", () => {
  const t = hornear(NEUTRO, 5);
  for (let i = 0, b = 0; b < 5; b++) for (let g = 0; g < 5; g++) for (let r = 0; r < 5; r++, i += 3)
    expect([t[i], t[i + 1], t[i + 2]].map((x) => +x.toFixed(5))).toEqual([r / 4, g / 4, b / 4]);
});

test("la curva pasa por sus puntos y no hace ondas", () => {
  const f = curva([[0, 0], [0.25, 0.1], [0.75, 0.9], [1, 1]]);
  expect(f(0.25)).toBeCloseTo(0.1);
  let antes = -1;
  for (let x = 0; x <= 1; x += 0.01) { expect(f(x)).toBeGreaterThanOrEqual(antes); antes = f(x); }
});

test("todos los looks quedan dentro de 0–1 y el blanco y negro no tiene color", () => {
  for (const l of LOOKS) for (const x of hornear({ ...NEUTRO, lut: l.id }, 9)) expect(x >= 0 && x <= 1).toBe(true);
  const [r, g, b] = colorear({ ...NEUTRO, lut: "bn" })([0.8, 0.3, 0.1]);
  expect(r).toBeCloseTo(g, 6); expect(g).toBeCloseTo(b, 6);
});

test(".cube con su tamaño y N³ filas", () => {
  const txt = aCube(hornear(NEUTRO));
  expect(txt).toContain(`LUT_3D_SIZE ${N}`);
  expect(txt.trim().split("\n").length).toBe(2 + N ** 3);
});

test("sanear deja lo válido y vuelve a neutro lo que no entiende", () => {
  expect(sanear({ lut: "calido", temperatura: 0.4, curvas: [[0, 0.1], [1, 0.9]] })).toEqual({ ...NEUTRO, lut: "calido", temperatura: 0.4, curvas: [[0, 0.1], [1, 0.9]] });
  expect(sanear({ lut: "calido-suave", intensidad: 1.2, contraste: "x", curvas: [[0, 0]] })).toEqual(NEUTRO);
  expect(sanear(undefined)).toEqual(NEUTRO);
});

test("igualar una toma va antes del look; sin corrección, la toma queda como el resto", () => {
  const v = sanear({ lut: "dorado", intensidad: 1, contraste: 1.2, tomas: [{ exposicion: 0, temperatura: 0 }, { exposicion: 1, temperatura: 0 }] });
  const c: [number, number, number] = [0.3, 0.4, 0.5];
  expect(colorear(v, 0)(c)).toEqual(colorear(v)(c));
  // +1 EV en luz lineal, a mano, y después el mismo color de siempre
  const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), srgb = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
  const antes = c.map((x) => srgb(Math.min(1, lin(x) * 2))) as [number, number, number];
  colorear(v, 1)(c).forEach((x, i) => expect(x).toBeCloseTo(colorear(v)(antes)[i], 6));
  expect(sanear({ tomas: [{ exposicion: 9, temperatura: "x" }] }).tomas).toEqual([{ exposicion: 0, temperatura: 0 }]);
});

test("tramos de color: tomas y partes se combinan, una parte posterior gana", async () => {
  const { tramosDeColor } = await import("./lut");
  const t = tramosDeColor(10, [[[0, 4]], [[4, 10]]], [[[2, 6]], [[5, 7]]]);
  expect(t).toEqual([
    { desde: 0, hasta: 2, toma: 0, parte: -1 }, { desde: 2, hasta: 4, toma: 0, parte: 0 }, { desde: 4, hasta: 5, toma: 1, parte: 0 },
    { desde: 5, hasta: 7, toma: 1, parte: 1 }, { desde: 7, hasta: 10, toma: 1, parte: -1 },
  ]);
  expect(tramosDeColor(10, [], [])).toEqual([{ desde: 0, hasta: 10, toma: -1, parte: -1 }]);
});
