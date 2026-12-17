import { expect, test } from "bun:test";
import { escribirCortes, leerCortes } from "./cortes";

test("lee y escribe cortes.txt conservando lo que no entiende", () => {
  const texto = "0.40-5.60,10.86-34.95\nsale 5.60-10.86: pausa larga\n# nota de Claude\n";
  const c = leerCortes(texto);
  expect(c).toEqual({ tramos: [[0.4, 5.6], [10.86, 34.95]], motivos: [{ a: 5.6, b: 10.86, texto: "pausa larga" }], otras: ["# nota de Claude"] });
  expect(escribirCortes(c)).toBe("0.4-5.6,10.86-34.95\nsale 5.6-10.86: pausa larga\n# nota de Claude\n");
});

test("rechaza tramos que se pisan o una línea 1 rota", () => {
  expect(() => leerCortes("0-5,4-6\n")).toThrow();
  expect(() => leerCortes("0-5,seis\n")).toThrow();
});
