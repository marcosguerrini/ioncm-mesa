/** Paso 5 Color: un look (preset) + ajustes, horneados en una LUT 33³. La misma función arma la vista en vivo (WebGL) y
 *  el trabajo/color.cube que aplica ffmpeg (lut3d, trilinear): lo que se ve es lo que sale. */

export type Rgb = [number, number, number];
export type Color = {
  lut: string; intensidad: number; // look y cuánto de él (0–1)
  temperatura: number; exposicion: number; contraste: number; saturacion: number; // −1–1, EV −2–2, 0.5–1.5, 0–2
  curvas: [number, number][]; // curva general, puntos 0–1 de izquierda a derecha
  tomas: Ajuste[]; // igualar las tomas antes del look: uno por toma, en el orden del video (vacío: ninguna se toca)
  partes: Parte[]; // partes del video con otro look (en el tiempo de las tomas); fuera de ellas, el de arriba
};
/** Una parte del video con su propio look: de `a` a `b` segundos de las tomas. Lo demás (ajustes, curva) es el de todo el video. */
export type Parte = { a: number; b: number; lut: string; intensidad: number };
export const MAX_PARTES = 24;
/** La corrección propia de una toma: se aplica antes del look, para que todas queden parejas. */
export type Ajuste = { exposicion: number; temperatura: number };
export const SIN_AJUSTE: Ajuste = { exposicion: 0, temperatura: 0 };
export const MAX_TOMAS = 30;
/** ¿Alguna toma tiene corrección? Si no, alcanza con un solo color.cube. */
export const igualadas = (v: Color) => v.tomas.some((a) => a.exposicion || a.temperatura);

/** Rango de cada ajuste: lo usan las barras y la validación del servidor. */
export const RANGOS = { temperatura: { min: -1, max: 1 }, exposicion: { min: -2, max: 2 }, contraste: { min: 0.5, max: 1.5 }, saturacion: { min: 0, max: 2 } } as const;

export const NEUTRO: Color = { lut: "neutro", intensidad: 1, temperatura: 0, exposicion: 0, contraste: 1, saturacion: 1, curvas: [[0, 0], [1, 1]], tomas: [], partes: [] };
export const N = 33;

/** Receta de un look. Todo es opcional: sin nada, deja el color igual. */
type Receta = {
  temp?: number; s?: number; sat?: number; // temperatura, contraste en S (negativo aplana), saturación
  sombras?: Rgb; luces?: Rgb; // tinte de sombras y de luces (separación de tonos)
  fade?: number; techo?: number; // negros levantados y luces bajadas (película)
  bn?: boolean;
};

// Looks propios (no copian ninguna LUT ajena): nada que licenciar.
export const LOOKS: { id: string; nombre: string; explica: string; r: Receta }[] = [
  { id: "neutro", nombre: "Neutro", explica: "Sin look: solo tus ajustes.", r: {} },
  { id: "contraste", nombre: "Neutro con contraste", explica: "Más contraste en S, color fiel.", r: { s: 0.35, sat: 1.05 } },
  { id: "calido", nombre: "Cálido suave", explica: "Un poco más cálido, piel linda.", r: { temp: 0.3, s: 0.1, sat: 1.05 } },
  { id: "dorado", nombre: "Dorado", explica: "Luces doradas, como al atardecer.", r: { temp: 0.35, s: 0.15, sat: 1.1, luces: [0.04, 0.02, -0.03] } },
  { id: "comida", nombre: "Comida", explica: "Cálido y vivo: la comida se ve rica.", r: { temp: 0.25, s: 0.2, sat: 1.25 } },
  { id: "vivo", nombre: "Vivo", explica: "Colores intensos y contraste.", r: { s: 0.25, sat: 1.35 } },
  { id: "frio", nombre: "Frío limpio", explica: "Blancos fríos, aspecto moderno.", r: { temp: -0.35, s: 0.15, sat: 0.95 } },
  { id: "cine", nombre: "Cinematográfico", explica: "Sombras verde azuladas y piel naranja.", r: { s: 0.3, sat: 0.95, sombras: [-0.04, 0.01, 0.05], luces: [0.05, 0.02, -0.04] } },
  { id: "pelicula", nombre: "Película", explica: "Negros apenas levantados y luces suaves, cálido.", r: { temp: 0.15, s: 0.2, sat: 0.9, fade: 0.05, techo: 0.96, sombras: [0, 0.015, 0.01] } },
  { id: "desvaido", nombre: "Película desvaída", explica: "Lavado y nostálgico.", r: { temp: 0.1, s: -0.1, sat: 0.75, fade: 0.1, techo: 0.93, luces: [0.03, 0.01, -0.02] } },
  { id: "bn", nombre: "Blanco y negro", explica: "Grises parejos.", r: { bn: true, s: 0.15 } },
  { id: "bn-duro", nombre: "B y N contraste", explica: "Negros profundos, blancos brillantes.", r: { bn: true, s: 0.6 } },
];

/** Valores guardados (o escritos por Claude) → un Color válido: lo que no se entiende vuelve al valor neutro, así nunca traba
 *  el guardado (el servidor rechazaría el archivo entero). */
export function sanear(x: unknown): Color {
  const o = (x ?? {}) as Record<string, unknown>;
  const num = (k: string, min: number, max: number, d: number) => (typeof o[k] === "number" && o[k] >= min && o[k] <= max ? o[k] : d);
  const p = o.curvas;
  const curvasOk = Array.isArray(p) && p.length >= 2 && p.length <= 16 && p.every((q) => Array.isArray(q) && q.length === 2 && q.every((n) => typeof n === "number" && n >= 0 && n <= 1));
  return {
    lut: LOOKS.some((l) => l.id === o.lut) ? (o.lut as string) : NEUTRO.lut,
    intensidad: num("intensidad", 0, 1, NEUTRO.intensidad),
    ...(Object.fromEntries(Object.entries(RANGOS).map(([k, r]) => [k, num(k, r.min, r.max, NEUTRO[k as keyof typeof RANGOS])])) as Pick<Color, keyof typeof RANGOS>),
    curvas: curvasOk ? (p as [number, number][]) : NEUTRO.curvas,
    tomas: Array.isArray(o.tomas) ? o.tomas.slice(0, MAX_TOMAS).map((a) => {
      const q = (a ?? {}) as Record<string, unknown>;
      const n = (k: keyof Ajuste) => (typeof q[k] === "number" && q[k] >= RANGOS[k].min && q[k] <= RANGOS[k].max ? q[k] : 0);
      return { exposicion: n("exposicion"), temperatura: n("temperatura") };
    }) : [],
    partes: Array.isArray(o.partes) ? o.partes.flatMap((x) => {
      const q = (x ?? {}) as Record<string, unknown>;
      const ok = typeof q.a === "number" && typeof q.b === "number" && q.a >= 0 && q.b > q.a && LOOKS.some((l) => l.id === q.lut) && typeof q.intensidad === "number" && q.intensidad >= 0 && q.intensidad <= 1;
      return ok ? [{ a: q.a as number, b: q.b as number, lut: q.lut as string, intensidad: q.intensidad as number }] : [];
    }).slice(0, MAX_PARTES) : [],
  };
}

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const aLineal = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const aSrgb = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.max(x, 0) ** (1 / 2.4) - 0.055);
const enS = (x: number, k: number) => x + k * (x * x * (3 - 2 * x) - x); // k > 0 más contraste, k < 0 menos
const temperatura = (c: Rgb, t: number): Rgb => [c[0] * (1 + 0.12 * t), c[1], c[2] * (1 - 0.12 * t)];
const saturar = (c: Rgb, s: number): Rgb => { const y = luma(c); return c.map((x) => y + (x - y) * s) as Rgb; };

function look(c: Rgb, r: Receta): Rgb {
  if (r.temp) c = temperatura(c, r.temp);
  if (r.s) c = c.map((x) => enS(clamp(x), r.s!)) as Rgb;
  if (r.sat !== undefined) c = saturar(c, r.sat);
  if (r.sombras || r.luces) {
    const y = clamp(luma(c));
    c = c.map((x, i) => x + (r.sombras?.[i] ?? 0) * (1 - y) ** 2 + (r.luces?.[i] ?? 0) * y * y) as Rgb;
  }
  if (r.bn) { const y = luma(c); c = [y, y, y]; }
  if (r.fade || r.techo) c = c.map((x) => (r.fade ?? 0) + clamp(x) * ((r.techo ?? 1) - (r.fade ?? 0))) as Rgb;
  return c;
}

/** Curva por puntos, monótona (Fritsch–Carlson): no hace ondas entre puntos. */
export function curva(puntos: [number, number][]): (x: number) => number {
  const p = [...puntos].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  if (n < 2) return (x) => x;
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0] || 1e-9));
  const m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Un color de entrada (sRGB 0–1) → el de salida. Con `toma`, primero su corrección propia (igualar), después lo de todas. */
export function colorear(v: Color, toma?: number): (c: Rgb) => Rgb {
  const r = LOOKS.find((l) => l.id === v.lut)?.r ?? {};
  const k = 2 ** v.exposicion;
  const cv = curva(v.curvas);
  const a = toma === undefined ? undefined : v.tomas[toma];
  const igualar = a && (a.exposicion || a.temperatura)
    ? (c: Rgb) => temperatura(c.map((x) => aLineal(clamp(x)) * 2 ** a.exposicion) as Rgb, a.temperatura).map(aSrgb) as Rgb
    : (c: Rgb) => c;
  return (c1) => {
    const c0 = igualar(c1);
    const l = look(c0, r);
    let c = c0.map((x, i) => x + (l[i] - x) * v.intensidad) as Rgb;
    c = temperatura(c.map((x) => aLineal(clamp(x)) * k) as Rgb, v.temperatura).map(aSrgb) as Rgb; // exposición y temperatura, en luz lineal
    c = c.map((x) => (clamp(x) - 0.5) * v.contraste + 0.5) as Rgb;
    c = saturar(c, v.saturacion);
    return c.map((x) => clamp(cv(clamp(x)))) as Rgb;
  };
}

/** La LUT N³ en el orden de .cube y de una textura 3D: rojo varía más rápido, después verde, después azul. */
export function hornear(v: Color, n = N, toma?: number): Float32Array {
  const f = colorear(v, toma);
  const t = new Float32Array(n * n * n * 3);
  let o = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const c = f([r / (n - 1), g / (n - 1), b / (n - 1)]);
    t[o++] = c[0]; t[o++] = c[1]; t[o++] = c[2];
  }
  return t;
}

export function aCube(t: Float32Array, n = N): string {
  const filas = [`TITLE "ionCM Mesa"`, `LUT_3D_SIZE ${n}`];
  for (let i = 0; i < t.length; i += 3) filas.push(`${t[i].toFixed(6)} ${t[i + 1].toFixed(6)} ${t[i + 2].toFixed(6)}`);
  return filas.join("\n") + "\n";
}

/** El color de una parte: su look y su intensidad sobre los ajustes de todo el video. */
export const conParte = (v: Color, p?: Parte): Color => (p ? { ...v, lut: p.lut, intensidad: p.intensidad } : v);

/** Qué color va en cada momento de radio.mp4: tramos [desde, hasta) con su toma (−1: ninguna corrección propia) y su parte
 *  (−1: el look de todo el video). `tomas` y `partes`: dónde suena cada una en radio.mp4 (una parte posterior gana). */
export function tramosDeColor(total: number, tomas: [number, number][][], partes: [number, number][][]) {
  const cortes = [...new Set([0, total, ...[...tomas, ...partes].flat(2)].filter((x) => x >= 0 && x <= total))].sort((a, b) => a - b);
  const en = (r: [number, number][][], x: number, ultima = false) => { let k = -1; r.forEach((q, i) => { if ((k < 0 || ultima) && q.some(([a, b]) => a <= x && x < b)) k = i; }); return k; };
  const out: { desde: number; hasta: number; toma: number; parte: number }[] = [];
  for (let i = 0; i + 1 < cortes.length; i++) {
    const [desde, hasta] = [cortes[i], cortes[i + 1]], m = (desde + hasta) / 2;
    const toma = tomas.length ? Math.max(0, en(tomas, m)) : -1, parte = en(partes, m, true);
    const prev = out.at(-1);
    if (prev && prev.toma === toma && prev.parte === parte) prev.hasta = hasta; else out.push({ desde, hasta, toma, parte });
  }
  return out;
}
