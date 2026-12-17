import { expect, test } from "bun:test";
import { aRadio, hastaSilencio, hayVoz, pasarVoz, huecos, motivosPara, moverBorde, palabraQueda, quitar, rangoPalabra, sumar, umbralVoz, type Tramo } from "./tramos";

const w = [
  { text: "uno", start: 0.5, end: 1 },
  { text: "dos", start: 1.1, end: 1.6 },
  { text: "tres", start: 3, end: 3.5 },
];
const t: Tramo[] = [[0.3, 1.8], [2.8, 3.7]];

test("sacar y recuperar una palabra son opuestos", () => {
  const r = rangoPalabra(w, 1);
  expect(r).toEqual([1.05, 1.85]);
  const sin = quitar(t, ...r);
  expect(palabraQueda(sin, w[1])).toBe(false);
  expect(palabraQueda(sin, w[0])).toBe(true);
  expect(sumar(sin, ...r)).toEqual([[0.3, 1.85], [2.8, 3.7]]);
});

test("un tiempo de las tomas cae en su lugar de radio.mp4", () => {
  expect(aRadio(t, 0)).toBe(0);
  expect(aRadio(t, 2.3)).toBeCloseTo(1.5); // en un hueco: donde termina el tramo anterior
  expect(aRadio(t, 3)).toBeCloseTo(1.7);
});

test("recuperar una palabra cortada une los tramos que se tocan", () => {
  expect(sumar([[0, 1], [2, 3]], 0.99, 2.01)).toEqual([[0, 3]]);
});

test("los huecos se quedan con su motivo", () => {
  expect(huecos(t, 4)).toEqual([[0, 0.3], [1.8, 2.8], [3.7, 4]]);
  const m = motivosPara(quitar(t, 1.05, 1.85), 4, [{ a: 1.8, b: 2.8, texto: "pausa" }], { a: 1.05, b: 1.85, texto: "nuevo" });
  expect(m).toEqual([{ a: 1.05, b: 2.8, texto: "pausa" }]);
});

test("un borde se mueve por cuadros y no cruza al vecino", () => {
  expect(moverBorde(t, 0, 1, 1.9, 4)[0][1]).toBe(1.9);
  expect(moverBorde(t, 0, 1, 9, 4)).toEqual([[0.3, 3.7]]); // llega al vecino: se unen
  expect(moverBorde(t, 1, 0, 2, 4)[1][0]).toBe(2);
  expect(moverBorde(t, 0, 0, 1.79, 4)[0][0]).toBeCloseTo(1.767, 3); // no menos de un cuadro
});

test("con un borde cerca, manda el sonido y no los tiempos de la transcripción", () => {
  // La palabra dice 34,16–34,80, pero suena entre 34,00 y 34,15; el borde en 34,30 cae en silencio.
  const picos = Array.from({ length: 3600 }, (_, i) => (i >= 3300 && i < 3415 ? 90 : 0));
  const esto = { text: "esto?", start: 34.16, end: 34.8 };
  const t: Tramo[] = [[30, 34.3], [37.95, 40]];
  expect(palabraQueda(t, esto)).toBe(false); // por la mitad, quedaba tachada
  expect(palabraQueda(t, esto, picos)).toBe(true); // por el sonido, se oye
  const u = umbralVoz(picos.concat(Array(400).fill(90)));
  expect(hayVoz(picos, 34.3, u)).toBe(false);
  expect(hayVoz(picos, 34.1, u)).toBe(true);
  expect(hayVoz(picos, 34.16, u)).toBe(false); // la voz recién se apagó: no corta nada
  expect(hastaSilencio(picos, 34.05, 1, u)).toBeCloseTo(34.18, 2); // fin de la voz + respiro
  expect(hastaSilencio(picos, 34.05, -1, u)).toBeCloseTo(32.96, 2);
  expect(pasarVoz(picos, 34.3, -1, u)).toBeCloseTo(32.96, 2); // sacarla: el borde pasa por encima de su sonido
  expect(pasarVoz(picos, 32.5, 1, u)).toBeCloseTo(34.18, 2); // sumarla
  expect(pasarVoz(picos, 30, 1, u)).toBeUndefined(); // nada que suene en 1 s
  const corrida = Array(600).fill(90);
  expect(hastaSilencio(corrida, 3, 1, u)).toBeUndefined(); // habla sin pausas: no mueve el borde
});
