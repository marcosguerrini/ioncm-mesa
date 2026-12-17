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
