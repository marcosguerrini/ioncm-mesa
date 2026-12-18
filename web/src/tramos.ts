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
/** Un tiempo de las tomas llevado al de radio.mp4, que solo tiene lo que queda. `t` va en el orden en que suena (ver
 *  `secuencia`): si x está en un pedazo, cuenta su primera vez; en un hueco, donde empieza el primer pedazo que sigue a x en
 *  las tomas (con todo en orden, lo mismo que sumar lo que queda antes de x); después del último, el final. */
export function aRadio(t: Tramo[], x: number) {
  let n = 0, sigue: [number, number] | undefined; // [inicio en las tomas, inicio en la radio] del pedazo más cercano después de x
  for (const [a, b] of t) {
    if (a <= x && x <= b) return n + x - a;
    if (a > x && (!sigue || a < sigue[0])) sigue = [a, n];
    n += b - a;
  }
  return sigue ? sigue[1] : n;
}
/** Dónde suena en radio.mp4 un rango [a, b] de las tomas: uno por cada pedazo de `t` que lo toca (un pedazo repetido, dos). */
export function enRadio(t: Tramo[], [a, b]: Tramo): Tramo[] {
  const out: Tramo[] = [];
  let n = 0;
  for (const [x, y] of t) {
    const [desde, hasta] = [Math.max(a, x), Math.min(b, y)];
    if (hasta - desde > CUADRO / 2) {
      const r: Tramo = [r3(n + desde - x), r3(n + hasta - x)];
      if (out.length && r[0] - out.at(-1)![1] < CUADRO) out.at(-1)![1] = r[1]; else out.push(r);
    }
    n += y - x;
  }
  return out;
}

/** Los tramos en el orden en que suenan. `orden`: los pedazos (en el tiempo de las tomas) en el orden elegido en Cortes,
 *  que puede repetir uno (duplicado). De cada pedazo suena lo que queda de él; lo que queda y ningún pedazo cubre (un
 *  tramo recuperado después) va detrás del pedazo que lo precede en el video. Sin orden, el del video. */
export function secuencia(t: Tramo[], orden?: Tramo[] | null): Tramo[] {
  if (!orden?.length) return t;
  const out: Tramo[] = [];
  for (const [a, b] of orden) for (const [x, y] of t) {
    const [desde, hasta] = [Math.max(a, x), Math.min(b, y)];
    if (hasta - desde > CUADRO / 2) out.push([r3(desde), r3(hasta)]);
  }
  const sueltos = orden.reduce((n, [a, b]) => quitar(n, a, b), t);
  for (const s of sueltos) {
    let i = -1;
    out.forEach(([, b], k) => { if (b <= s[0] + CUADRO && (i < 0 || b >= out[i][1])) i = k; });
    out.splice(i + 1, 0, s);
  }
  return out;
}
/** Junta los pedazos seguidos que también son seguidos en el video: lo que de verdad hay que cortar y pegar. */
export function unir(t: Tramo[]): Tramo[] {
  const out: Tramo[] = [];
  for (const [a, b] of t) if (out.length && Math.abs(a - out.at(-1)![1]) < CUADRO / 2) out.at(-1)![1] = b; else out.push([a, b]);
  return out;
}
/** ¿Suenan en el orden del video, sin repetir? Entonces alcanza con cortar.sh. */
export const enOrden = (t: Tramo[]) => t.every((x, i) => !i || t[i - 1][1] <= x[0] + CUADRO / 2);
/** Parte el pedazo que tiene a x en dos (para mover o duplicar solo una parte). */
export const partir = (t: Tramo[], x: number): Tramo[] =>
  t.flatMap(([a, b]): Tramo[] => (a + CUADRO < x && x < b - CUADRO ? [[a, r3(x)], [r3(x), b]] : [[a, b]]));
/** Lo opuesto: un tiempo de radio.mp4 llevado al de las tomas. */
export function deRadio(t: Tramo[], x: number) {
  let n = 0;
  for (const [a, b] of t) { if (x <= n + b - a) return a + Math.max(0, x - n); n += b - a; }
  return t.at(-1)?.[1] ?? x;
}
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

const adentro = (t: Tramo[], x: number) => t.some(([a, b]) => a <= x && x <= b);
const HOLGURA = 0.2; // los tiempos de cada palabra pueden correrse esto respecto de su sonido

/** ¿La palabra se oye en la versión radio? Por su mitad, salvo que un borde caiga cerca: ahí manda el sonido de la onda
 *  (los tiempos de la transcripción pueden correrse y tachar una palabra que se oye entera). */
export function palabraQueda(t: Tramo[], w: Palabra, picos?: number[]) {
  const [a, b] = [w.start - HOLGURA, w.end + HOLGURA];
  if (picos?.length && t.some(([x, y]) => (a < x && x < b) || (a < y && y < b))) {
    let si = 0, no = 0;
    for (let i = Math.max(0, Math.floor(a * POR_SEGUNDO)); i < Math.min(picos.length, Math.ceil(b * POR_SEGUNDO)); i++)
      if (adentro(t, i / POR_SEGUNDO)) si += picos[i]; else no += picos[i];
    if (si + no > 20) return si >= no;
  }
  return adentro(t, (w.start + w.end) / 2);
}

/** Dónde empieza el tramo de `seg` segundos con más ruido de fondo: el que tiene el piso (el promedio del 20 % más bajo
 *  de la onda) más alto. Un tramo que agarra un poco de silencio limpio baja su piso: gana el que es todo ruido. */
export function masRuido(picos: number[], seg = 10) {
  const n = seg * POR_SEGUNDO, k = Math.floor(n * 0.2);
  let mejor = 0, piso = -1;
  for (let i = 0; i + n <= picos.length; i += POR_SEGUNDO) {
    const v = picos.slice(i, i + n).sort((a, b) => a - b).slice(0, k).reduce((x, y) => x + y, 0);
    if (v > piso) { piso = v; mejor = i / POR_SEGUNDO; }
  }
  return mejor;
}

/** Lo que cuenta como voz: un sexto del pico típico del video (el percentil 90 de la onda). */
export const umbralVoz = (picos: number[]) => ([...picos].sort((x, y) => x - y)[Math.floor(picos.length * 0.9)] ?? 0) / 6;

/** ¿Un borde en x corta voz? Solo si suena de los dos lados (30 ms): justo al empezar o al apagarse una palabra no corta nada. */
export function hayVoz(picos: number[], x: number, umbral: number) {
  const i = Math.round(x * POR_SEGUNDO), suena = (p: number) => p > umbral;
  return picos.slice(Math.max(0, i - 3), i).some(suena) && picos.slice(i + 1, i + 4).some(suena);
}

/** Desde x hacia `dir` (±1), el primer silencio de al menos 50 ms, con un respiro de 30 ms; hasta 1,5 s. Sin silencio
 *  en ese trecho (habla corrida), undefined: mejor no mover el borde que dejarlo en medio de otra palabra. */
export function hastaSilencio(picos: number[], x: number, dir: 1 | -1, umbral: number) {
  let i = Math.round(x * POR_SEGUNDO), quietos = 0;
  for (let n = 0; n < 1.5 * POR_SEGUNDO && i >= 0 && i < picos.length; n++, i += dir) {
    if (picos[i] > umbral) quietos = 0;
    else if (++quietos >= 5) return r3(Math.max(0, (i - dir * 4) / POR_SEGUNDO + dir * 0.03)); // desde el primer cuadro quieto
  }
  return i < 0 || i >= picos.length ? r3(Math.max(0, Math.min(picos.length, i) / POR_SEGUNDO)) : undefined; // el borde del video es silencio
}

/** Desde un borde en silencio, pasa por encima del próximo sonido hacia `dir` (hasta 1 s) y se queda en el silencio que
 *  sigue: así se suma o se saca una palabra entera por su sonido, no por los tiempos del texto. */
export function pasarVoz(picos: number[], x: number, dir: 1 | -1, umbral: number) {
  let i = Math.round(x * POR_SEGUNDO);
  for (let n = 0; n < POR_SEGUNDO && i >= 0 && i < picos.length && picos[i] <= umbral; n++) i += dir;
  return picos[i] > umbral ? hastaSilencio(picos, i / POR_SEGUNDO, dir, umbral) : undefined;
}

/** El tramo que ocupa la palabra i, con hasta 0,25 s de la pausa de cada lado (la mitad si la pausa es corta), para
 *  que sacarla y recuperarla sean exactamente lo opuesto. */
export function rangoPalabra(w: Palabra[], i: number): Tramo {
  const borde = (pausa: number) => Math.min(pausa / 2, 0.25);
  const a = w[i].start - borde(i ? w[i].start - w[i - 1].end : 0.5);
  const b = w[i].end + borde(i < w.length - 1 ? w[i + 1].start - w[i].end : 0.5);
  return [r3(Math.max(0, a)), r3(b)];
}

/** Cada hueco se queda con el motivo que más lo cubría; `nuevos`, los de huecos que se acaban de abrir. */
export function motivosPara(t: Tramo[], dur: number, viejos: Motivo[], nuevos: Motivo[] = []): Motivo[] {
  return huecos(t, dur).flatMap(([a, b]) => {
    const cubre = (m: Motivo) => Math.min(b, m.b) - Math.max(a, m.a);
    const m = [...viejos, ...nuevos].filter((m) => cubre(m) > 0).sort((x, y) => cubre(y) - cubre(x))[0];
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

/** Los silencios de al menos `min` segundos: tramos donde la onda no pasa el umbral de voz. */
export function silencios(picos: number[], umbral: number, min = 0.15): Tramo[] {
  const out: Tramo[] = [];
  let desde = -1;
  for (let i = 0; i <= picos.length; i++) {
    const quieto = i < picos.length && picos[i] <= umbral;
    if (quieto && desde < 0) desde = i;
    if (!quieto && desde >= 0) { if (i - desde >= min * POR_SEGUNDO) out.push([r3(desde / POR_SEGUNDO), r3(i / POR_SEGUNDO)]); desde = -1; }
  }
  return out;
}

/** El imán: el punto más cercano a x si está a menos de `tol` segundos; si no, x. */
export function iman(x: number, puntos: number[], tol: number) {
  let mejor = x, d = tol;
  for (const p of puntos) if (Math.abs(p - x) < d) { d = Math.abs(p - x); mejor = p; }
  return mejor;
}

/** Deja cada pausa de adentro de un tramo en `max` segundos como mucho: saca su medio. Las pausas del borde de un tramo
 *  (pegadas a un corte) no se tocan: ya las decide ese corte. Devuelve los tramos y lo que sacó, para el motivo. */
export function acortarPausas(t: Tramo[], quietos: Tramo[], max: number): { tramos: Tramo[]; sacado: Tramo[] } {
  const sacado = quietos
    .filter(([a, b]) => b - a > max + CUADRO && t.some(([x, y]) => x < a && b < y))
    .map(([a, b]): Tramo => [r3(a + max / 2), r3(b - max / 2)]);
  return { tramos: sacado.reduce((n, [a, b]) => quitar(n, a, b), t), sacado };
}
