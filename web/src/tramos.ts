/** Cuentas sobre los tramos que quedan ([a, b] en segundos, en orden y sin pisarse). Las usan la página y el servidor. */
export type Tramo = [number, number];
export type Palabra = { text: string; start: number; end: number };
export type Motivo = { a: number; b: number; texto: string };

export const CUADRO = 1 / 30;
export const POR_SEGUNDO = 100; // picos de la onda por segundo
const r3 = (t: number) => Math.round(t * 1000) / 1000;

/** La línea 1 de cortes.txt («0.4-5.6,10.86-34.95»): con ella se sabe si radio.mp4 es de los cortes de ahora. */
export const linea1 = (t: Tramo[]) => t.map(([a, b]) => `${r3(a)}-${r3(b)}`).join(",");
/** 46,6 → «0:47» */
export const minutos = (t: number) => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export const duracion = (t: Tramo[]) => t.reduce((n, [a, b]) => n + b - a, 0);
/** Un tiempo de las tomas llevado al de radio.mp4, que solo tiene lo que queda. */
export const aRadio = (t: Tramo[], x: number) => t.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, x) - a), 0);
const aCuadro = (t: number) => r3(Math.round(t / CUADRO) * CUADRO);

/** Une los tramos que se tocan o quedan a menos de un cuadro. */
function juntar(t: Tramo[]): Tramo[] {
  const out: Tramo[] = [];
  for (const [a, b] of [...t].sort((x, y) => x[0] - y[0]))
    if (out.length && a - out.at(-1)![1] < CUADRO) out.at(-1)![1] = Math.max(out.at(-1)![1], b);
    else out.push([a, b]);
  return out.map(([a, b]) => [r3(a), r3(b)] as Tramo).filter(([a, b]) => b - a > CUADRO / 2);
}

export const sumar = (t: Tramo[], a: number, b: number) => juntar([...t, [a, b]]);
export const quitar = (t: Tramo[], a: number, b: number) =>
  juntar(t.flatMap(([x, y]): Tramo[] => (y <= a || x >= b ? [[x, y]] : [...(x < a ? [[x, a] as Tramo] : []), ...(y > b ? [[b, y] as Tramo] : [])])));

/** Lo que sale: los huecos entre 0, los tramos y el final. */
export function huecos(t: Tramo[], dur: number): Tramo[] {
  const out: Tramo[] = [];
  let desde = 0;
  for (const [a, b] of t) { if (a - desde > CUADRO / 2) out.push([r3(desde), a]); desde = b; }
  if (dur - desde > CUADRO / 2) out.push([desde, r3(dur)]);
  return out;
}

export const palabraQueda = (t: Tramo[], w: Palabra) => t.some(([a, b]) => a <= (w.start + w.end) / 2 && (w.start + w.end) / 2 <= b);

/** El tramo que ocupa la palabra i, con hasta 0,25 s de la pausa de cada lado (la mitad si la pausa es corta), para
 *  que sacarla y recuperarla sean exactamente lo opuesto. */
export function rangoPalabra(w: Palabra[], i: number): Tramo {
  const borde = (pausa: number) => Math.min(pausa / 2, 0.25);
  const a = w[i].start - borde(i ? w[i].start - w[i - 1].end : 0.5);
  const b = w[i].end + borde(i < w.length - 1 ? w[i + 1].start - w[i].end : 0.5);
  return [r3(Math.max(0, a)), r3(b)];
}

/** Cada hueco se queda con el motivo que más lo cubría; `nuevo` es el motivo de un hueco que se acaba de abrir. */
export function motivosPara(t: Tramo[], dur: number, viejos: Motivo[], nuevo?: Motivo): Motivo[] {
  return huecos(t, dur).flatMap(([a, b]) => {
    const cubre = (m: Motivo) => Math.min(b, m.b) - Math.max(a, m.a);
    const m = [...viejos, ...(nuevo ? [nuevo] : [])].filter((m) => cubre(m) > 0).sort((x, y) => cubre(y) - cubre(x))[0];
    return m ? [{ a, b, texto: m.texto }] : [];
  });
}

/** Mueve un borde (tramo i, lado 0 = inicio, 1 = fin) sin cruzar el tramo vecino ni dejar uno de menos de un cuadro. */
export function moverBorde(t: Tramo[], i: number, lado: 0 | 1, x: number, dur: number): Tramo[] {
  const min = lado ? t[i][0] + CUADRO : (t[i - 1]?.[1] ?? 0);
  const max = lado ? (t[i + 1]?.[0] ?? dur) : t[i][1] - CUADRO;
  const n = t.map((y) => [...y] as Tramo);
  n[i][lado] = r3(Math.min(max, Math.max(min, aCuadro(x))));
  return juntar(n);
}
