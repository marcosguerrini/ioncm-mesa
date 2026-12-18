import { expect, test } from "bun:test";
import { acortarPausas, iman, silencios, aRadio, deRadio, masRuido, hastaSilencio, hayVoz, pasarVoz, huecos, motivosPara, moverBorde, palabraQueda, quitar, rangoPalabra, sumar, umbralVoz, type Tramo } from "./tramos";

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
  expect(deRadio(t, 1.7)).toBeCloseTo(3); // y de vuelta
  expect(deRadio(t, 0.2)).toBeCloseTo(0.5);
});

test("recuperar una palabra cortada une los tramos que se tocan", () => {
  expect(sumar([[0, 1], [2, 3]], 0.99, 2.01)).toEqual([[0, 3]]);
});

test("los huecos se quedan con su motivo", () => {
  expect(huecos(t, 4)).toEqual([[0, 0.3], [1.8, 2.8], [3.7, 4]]);
  const m = motivosPara(quitar(t, 1.05, 1.85), 4, [{ a: 1.8, b: 2.8, texto: "pausa" }], [{ a: 1.05, b: 1.85, texto: "nuevo" }]);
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

test("el tramo con más ruido es el de piso más alto, no el de voz más fuerte", () => {
  const seg = (n: number, f: (i: number) => number) => Array.from({ length: n * 100 }, (_, i) => f(i));
  // 0–10 s: voz fuerte en silencio · 10–20 s: voz más baja sobre ruido parejo · 20–30 s: silencio
  const picos = [...seg(10, (i) => (i % 50 < 25 ? 200 : 2)), ...seg(10, (i) => (i % 50 < 25 ? 120 : 30)), ...seg(10, () => 1)];
  expect(masRuido(picos)).toBe(10);
  expect(masRuido(seg(5, () => 9))).toBe(0); // más corto que 10 s: desde el principio
});

test("silencios, imán y acortar pausas", () => {
  // voz 0–1 s, silencio 1–2,5 s, voz 2,5–3 s, silencio corto 3–3,1 s, voz 3,1–4 s
  const picos = Array.from({ length: 400 }, (_, i) => ((i >= 100 && i < 250) || (i >= 300 && i < 310) ? 2 : 100));
  const q = silencios(picos, 10);
  expect(q).toEqual([[1, 2.5]]); // los 0,1 s no llegan a pausa
  expect(iman(1.04, [1, 2.5], 0.1)).toBe(1);
  expect(iman(1.3, [1, 2.5], 0.1)).toBe(1.3);
  const { tramos, sacado } = acortarPausas([[0, 4]], q, 0.5);
  expect(sacado).toEqual([[1.25, 2.25]]);
  expect(tramos).toEqual([[0, 1.25], [2.25, 4]]);
  // una pausa pegada a un corte no se toca
  expect(acortarPausas([[0, 1.5], [3, 4]], q, 0.5).sacado).toEqual([]);
});

test("orden: mover, duplicar y lo que queda suelto", async () => {
  const { secuencia, unir, enOrden, partir, enRadio } = await import("./tramos");
  const t: Tramo[] = [[0, 4], [6, 10]];
  expect(secuencia(t, null)).toEqual(t);
  // El chiste (7–9) primero y también en su lugar: duplicado
  const o: Tramo[] = [[7, 9], [0, 4], [6, 7], [7, 9], [9, 10]];
  const s = secuencia(t, o);
  expect(s).toEqual(o);
  expect(enOrden(s)).toBe(false);
  expect(unir(s)).toEqual([[7, 9], [0, 4], [6, 10]]);
  expect(enRadio(s, [7.5, 8])).toEqual([[0.5, 1], [7.5, 8]]); // suena dos veces
  expect(aRadio(s, 8)).toBeCloseTo(1); // la primera
  expect(deRadio(s, 2.5)).toBeCloseTo(0.5);
  // Un corte nuevo adentro de un pedazo lo achica en todas sus copias
  expect(secuencia([[0, 4], [6, 8.5], [8.8, 10]], o)).toEqual([[7, 8.5], [8.8, 9], [0, 4], [6, 7], [7, 8.5], [8.8, 9], [9, 10]]);
  // Un tramo recuperado que ningún pedazo cubre va detrás del que lo precede en el video
  expect(secuencia([[0, 4], [4.5, 5], [6, 10]], [[6, 10], [0, 4]])).toEqual([[6, 10], [0, 4], [4.5, 5]]);
  expect(partir([[0, 4], [6, 10]], 2)).toEqual([[0, 2], [2, 4], [6, 10]]);
  expect(enOrden(partir(t, 2))).toBe(true);
});

test("aRadio en un hueco con pedazos movidos: donde empieza el pedazo que sigue en las tomas", () => {
  expect(aRadio([[0, 4], [6, 10]], 5)).toBe(4); // en orden: lo que queda antes
  expect(aRadio([[6, 10], [0, 4]], 5)).toBe(0); // movido: el de 6 suena primero
  expect(aRadio([[6, 10], [0, 4]], 11)).toBe(8);
});
