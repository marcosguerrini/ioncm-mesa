import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { RotateCcw, SplitSquareHorizontal, X } from "lucide-react";

import { api, json, reloj } from "./api";
import { colorear, conParte, curva, hornear, igualadas, LOOKS, MAX_PARTES, N, NEUTRO, RANGOS, sanear, SIN_AJUSTE, tramosDeColor, type Ajuste, type Color as Valores, type Parte } from "./lut";
import { aRadio, deRadio, enRadio, type Tramo } from "./tramos";
import { Aprobar, fechas, Historial, inicios, Marco, Reproductor, sonando, url, type Props } from "./Pasos";

const REHACER = "Aplicar el color a la versión radio de ahora";

// ——— Visor: el video pasa por la LUT en la placa de video (WebGL2, textura 3D con filtrado trilineal, como lut3d) ———

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = vec2(p.x, -p.y) * 0.5 + 0.5; gl_Position = vec4(p, 0, 1); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D video; uniform sampler3D lut; uniform float corte, n;
in vec2 uv; out vec4 o;
// Chrome muestra un video BT.709 pasando su curva a sRGB; ffmpeg (y la LUT) trabajan con los valores del archivo. Se
// deshace para aplicar la LUT sobre lo mismo que ve ffmpeg y se rehace para mostrar el resultado como se va a ver.
vec3 lineal(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 l) { return mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l)); }
vec3 a709(vec3 l) { return mix(l * 4.5, 1.099 * pow(l, vec3(0.45)) - 0.099, step(0.018, l)); }
vec3 de709(vec3 v) { return mix(v / 4.5, pow((v + 0.099) / 1.099, vec3(1.0 / 0.45)), step(0.081, v)); }
void main() {
  vec3 c = texture(video, uv).rgb;
  if (uv.x < corte) { o = vec4(c, 1); return; }
  // centro de cada celda, igual que ffmpeg lut3d: 0 → primer valor, 1 → último
  o = vec4(srgb(de709(texture(lut, a709(lineal(c)) * (n - 1.0) / n + 0.5 / n).rgb)), 1);
}`;

function crearVisor(lienzo: HTMLCanvasElement) {
  const gl = lienzo.getContext("webgl2", { preserveDrawingBuffer: true })!; // preserve: la prueba lee el cuadro con readPixels
  const sh = (tipo: number, src: string) => { const s = gl.createShader(tipo)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? "shader");
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const textura = (unidad: number, tipo: number) => {
    gl.activeTexture(gl.TEXTURE0 + unidad);
    const t = gl.createTexture(); gl.bindTexture(tipo, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(tipo, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(tipo, p, gl.CLAMP_TO_EDGE);
  };
  textura(0, gl.TEXTURE_2D); textura(1, gl.TEXTURE_3D);
  gl.uniform1i(gl.getUniformLocation(pr, "video"), 0); gl.uniform1i(gl.getUniformLocation(pr, "lut"), 1);
  gl.uniform1f(gl.getUniformLocation(pr, "n"), N);
  const corte = gl.getUniformLocation(pr, "corte");
  return {
    lut(t: Float32Array) { gl.activeTexture(gl.TEXTURE1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, N, N, N, 0, gl.RGB, gl.FLOAT, t); },
    /** Sube un cuadro nuevo del video (8 MB): solo cuando cambia el cuadro, no al mover la LUT o la línea. */
    cuadro(v: HTMLVideoElement) {
      if (!v.videoWidth) return;
      if (lienzo.width !== v.videoWidth) { lienzo.width = v.videoWidth; lienzo.height = v.videoHeight; }
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
    },
    dibujar(x: number) { gl.viewport(0, 0, lienzo.width, lienzo.height); gl.uniform1f(corte, x); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
  };
}

type Vista = "despues" | "dividido" | "antes";

/** El cuadro del video con el color, a tamaño real (se achica por CSS). En «dividido» se arrastra la línea. */
/** `luts`: una por cada combinación de toma igualada y parte con otro look que aparece; `cual(t)`: cuál va en ese momento
 *  del video. En cada cuadro se usa la suya, como hace después el encode. */
function Visor({ video, src, luts, cual, vista }: { video: RefObject<HTMLVideoElement | null>; src?: string; luts: Float32Array[]; cual: (t: number) => number; vista: Vista }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const visor = useRef<ReturnType<typeof crearVisor>>(undefined);
  const [linea, setLinea] = useState(0.5);
  const corte = vista === "antes" ? 1 : vista === "despues" ? 0 : linea;
  const puesta = useRef(-1); // la LUT que tiene la placa ahora
  const dibujar = useRef((_nuevo?: boolean, _t?: number) => {});
  dibujar.current = (nuevo = false, t) => {
    if (!video.current || !visor.current) return;
    if (nuevo) visor.current.cuadro(video.current);
    const i = luts.length > 1 ? Math.min(luts.length - 1, Math.max(0, cual(t ?? video.current.currentTime))) : 0;
    if (i !== puesta.current) { visor.current.lut(luts[i]); puesta.current = i; }
    visor.current.dibujar(corte);
  };

  useEffect(() => { visor.current = crearVisor(lienzo.current!); }, []);
  useEffect(() => { puesta.current = -1; dibujar.current(); }, [luts, cual]);
  useEffect(() => dibujar.current(), [corte]);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let id = 0;
    const cuadro: VideoFrameRequestCallback = (_, m) => { dibujar.current(true, m.mediaTime); id = v.requestVideoFrameCallback(cuadro); };
    id = v.requestVideoFrameCallback(cuadro);
    const quieto = () => dibujar.current(true); // en pausa no llegan cuadros nuevos: al cargar y al saltar
    v.addEventListener("loadeddata", quieto); v.addEventListener("seeked", quieto);
    return () => { v.cancelVideoFrameCallback(id); v.removeEventListener("loadeddata", quieto); v.removeEventListener("seeked", quieto); };
  }, [video, src]); // un video nuevo (otra radio.mp4) es otro elemento: hay que escucharlo a él

  const mover = (e: React.PointerEvent) => {
    if (vista !== "dividido" || !e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    setLinea(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  return (
    <div className="relative max-h-full max-w-full" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mover(e); }} onPointerMove={mover}>
      <canvas ref={lienzo} width={1080} height={1920} data-visor-color className={`block max-h-full max-w-full rounded-[3px] bg-base ${vista === "dividido" ? "cursor-ew-resize" : ""}`}
        style={{ maxHeight: "calc(100dvh - 300px)" }} />
      {vista === "dividido" && (
        <>
          <div className="pointer-events-none absolute inset-y-0 w-px bg-papel/80" style={{ left: `${linea * 100}%` }} />
          <span className="pointer-events-none absolute top-2 left-2 rounded-[2px] bg-base/70 px-1.5 py-0.5 text-[11px] text-papel">antes</span>
          <span className="pointer-events-none absolute top-2 right-2 rounded-[2px] bg-base/70 px-1.5 py-0.5 text-[11px] text-papel">después</span>
        </>
      )}
    </div>
  );
}

// ——— Curva general: arrastrar puntos; clic en un lugar vacío suma uno, doble clic lo saca ———

function Curvas({ puntos, cambiar }: { puntos: [number, number][]; cambiar: (p: [number, number][]) => void }) {
  const caja = useRef<SVGSVGElement>(null);
  const [tomado, setTomado] = useState<number>();
  const L = 200;
  const f = curva(puntos);
  const camino = Array.from({ length: 65 }, (_, i) => `${i ? "L" : "M"}${(i / 64) * L},${(1 - f(i / 64)) * L}`).join("");
  const lugar = (e: React.PointerEvent): [number, number] => {
    const r = caja.current!.getBoundingClientRect();
    const c = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000;
    return [c((e.clientX - r.left) / r.width), c(1 - (e.clientY - r.top) / r.height)];
  };
  const mover = (e: React.PointerEvent) => {
    if (tomado === undefined) return;
    const [x, y] = lugar(e);
    const p = [...puntos] as [number, number][];
    const borde = tomado === 0 || tomado === p.length - 1; // los extremos solo suben o bajan
    const min = p[tomado - 1]?.[0] ?? 0, max = p[tomado + 1]?.[0] ?? 1;
    p[tomado] = [borde ? p[tomado][0] : Math.min(max - 0.02, Math.max(min + 0.02, x)), y];
    cambiar(p);
  };
  const sacar = (i: number) => { if (i && i < puntos.length - 1) cambiar(puntos.filter((_, j) => j !== i)); }; // los extremos quedan
  const sumar = (e: React.PointerEvent) => {
    if (e.button !== 0) return; // el clic derecho saca, no suma
    const [x] = lugar(e);
    const i = puntos.findIndex((q) => q[0] > x);
    if (i <= 0 || x - puntos[i - 1][0] < 0.03 || puntos[i][0] - x < 0.03 || puntos.length >= 16) return;
    cambiar([...puntos.slice(0, i), [x, Math.round(f(x) * 1000) / 1000], ...puntos.slice(i)]);
    setTomado(i);
    caja.current!.setPointerCapture(e.pointerId);
  };
  return (
    <svg ref={caja} viewBox={`-6 -6 ${L + 12} ${L + 12}`} role="img" aria-label="Curva general"
      className="aspect-square w-full max-w-[260px] touch-none select-none rounded-[3px] bg-base"
      onPointerDown={sumar} onPointerMove={mover} onPointerUp={() => setTomado(undefined)}>
      {[0.25, 0.5, 0.75].map((g) => <g key={g} className="stroke-raya"><line x1={g * L} x2={g * L} y1={0} y2={L} /><line y1={g * L} y2={g * L} x1={0} x2={L} /></g>)}
      <line x1={0} y1={L} x2={L} y2={0} className="stroke-raya-fuerte" strokeDasharray="3 4" />
      <path d={camino} fill="none" className="stroke-papel" strokeWidth={1.5} />
      {puntos.map(([x, y], i) => (
        <circle key={i} cx={x * L} cy={(1 - y) * L} r={5} className="cursor-grab fill-base stroke-papel" strokeWidth={1.5}
          onPointerDown={(e) => { e.stopPropagation(); if (e.button) return; setTomado(i); caja.current!.setPointerCapture(e.pointerId); }}
          onDoubleClick={() => sacar(i)} onContextMenu={(e) => { e.preventDefault(); sacar(i); }} />
      ))}
    </svg>
  );
}

// ——— Paso 5 Color ———

const AJUSTES = [
  { k: "temperatura", nombre: "Temperatura", ...RANGOS.temperatura, paso: 0.05, ver: (x: number) => (x > 0 ? `+${Math.round(x * 100)} cálido` : x < 0 ? `${Math.round(-x * 100)} frío` : "0") },
  { k: "exposicion", nombre: "Exposición", ...RANGOS.exposicion, paso: 0.05, ver: (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(2)} EV` },
  { k: "contraste", nombre: "Contraste", ...RANGOS.contraste, paso: 0.01, ver: (x: number) => `${Math.round(x * 100)} %` },
  { k: "saturacion", nombre: "Saturación", ...RANGOS.saturacion, paso: 0.01, ver: (x: number) => `${Math.round(x * 100)} %` },
] as const;

/** Muestra del look sobre colores de prueba: piel, cielo, verde, sombra y luz. */
const MUESTRA: [number, number, number][] = [[0.85, 0.62, 0.5], [0.45, 0.62, 0.85], [0.4, 0.6, 0.3], [0.15, 0.13, 0.12], [0.92, 0.9, 0.86]];
const hex = (c: number[]) => `rgb(${c.map((x) => Math.round(x * 255)).join(",")})`;
const muestra = (v: Valores) => MUESTRA.map((c) => hex(colorear(v)(c)));
type Propio = { nombre: string; valores: Valores };

// ——— Miniaturas: cada look sobre una franja del cuadro que se ve, con la misma cuenta que el visor (en la CPU, es chica) ———
const [MW, MH] = [384, 128]; // ~1,25× el ancho de la tarjeta en pantallas retina: 12 looks se calculan en ~0,2 s
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.max(l, 0) ** (1 / 2.4) - 0.055);
const a709 = (l: number) => (l < 0.018 ? l * 4.5 : 1.099 * l ** 0.45 - 0.099);
const de709 = (x: number) => (x < 0.081 ? x / 4.5 : ((Math.max(x, 0) + 0.099) / 1.099) ** (1 / 0.45));

/** Una franja del cuadro (a la altura de la cara) en los valores del archivo; se renueva al cargar, saltar y pausar. */
function usarFranja(video: RefObject<HTMLVideoElement | null>, src?: string) {
  const [franja, setFranja] = useState<Float32Array>();
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const c = new OffscreenCanvas(MW, MH), g = c.getContext("2d", { willReadFrequently: true })!;
    g.imageSmoothingQuality = "high";
    const tomar = () => {
      if (!v.videoWidth) return;
      const h = (v.videoWidth * MH) / MW;
      g.drawImage(v, 0, v.videoHeight * 0.22, v.videoWidth, h, 0, 0, MW, MH);
      const d = g.getImageData(0, 0, MW, MH).data, f = new Float32Array(MW * MH * 3);
      for (let i = 0; i < MW * MH; i++) for (let k = 0; k < 3; k++) f[i * 3 + k] = a709(lin(d[i * 4 + k] / 255));
      setFranja(f);
    };
    tomar();
    for (const e of ["loadeddata", "seeked", "pause"]) v.addEventListener(e, tomar);
    return () => { for (const e of ["loadeddata", "seeked", "pause"]) v.removeEventListener(e, tomar); };
  }, [video, src]);
  return franja;
}

function Miniatura({ franja, v, toma }: { franja?: Float32Array; v: Valores; toma?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!franja) return;
    const f = colorear(v, toma), img = new ImageData(MW, MH);
    for (let i = 0; i < MW * MH; i++) {
      const c = f([franja[i * 3], franja[i * 3 + 1], franja[i * 3 + 2]]);
      for (let k = 0; k < 3; k++) img.data[i * 4 + k] = Math.round(srgb(de709(c[k])) * 255);
      img.data[i * 4 + 3] = 255;
    }
    ref.current!.getContext("2d")!.putImageData(img, 0, 0);
  }, [franja, v, toma]);
  if (!franja) return <span className="flex aspect-[3/1] w-full">{muestra(v).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>;
  return <canvas ref={ref} width={MW} height={MH} aria-hidden className="block aspect-[3/1] w-full bg-base" />;
}
const igual = (a: Valores, b: Valores) => JSON.stringify(a) === JSON.stringify(b);

export function Color(props: Props) {
  const { paso, proyecto } = props;
  const ms = fechas(proyecto);
  const [v, setV] = useState<Valores>(() => sanear(paso.valores));
  const [vista, setVista] = useState<Vista>("dividido");
  const [estado, setEstado] = useState<"guardado" | "guardando" | string>("guardado");
  const video = useRef<HTMLVideoElement>(null);
  const diferido = useDeferredValue(v); // arrastrando una barra, se hornea lo último sin trabar el arrastre


  // Se guarda solo, medio segundo después del último cambio: el servidor hornea el mismo color.cube.
  // Solo cuenta la respuesta del último guardado: una vieja que llega tarde no habilita aprobar ni muestra un error que ya no vale.
  const guardando = useRef<Timer>(undefined);
  const ultimo = useRef(0), enVuelo = useRef(false);
  // Deshacer y rehacer: cambios seguidos (arrastrar una barra o un punto) cuentan como uno solo.
  const atras = useRef<Valores[]>([]), adelante = useRef<Valores[]>([]), ultimoCambio = useRef(0);
  const cambiar = (x: Valores, historia = true) => {
    if (historia) {
      if (Date.now() - ultimoCambio.current > 600) atras.current = [...atras.current.slice(-99), v];
      ultimoCambio.current = Date.now();
      adelante.current = [];
    }
    setV(x);
    setEstado("guardando");
    clearTimeout(guardando.current);
    const n = ++ultimo.current;
    enVuelo.current = true;
    guardando.current = setTimeout(() => api("/api/color", json("PUT", x)).then(() => "guardado", (e: Error) => e.message).then((r) => {
      if (n === ultimo.current) { setEstado(r); enVuelo.current = false; }
    }), 500);
  };
  // Lo que escriba Claude por chat se ve en las barras, salvo mientras guardás lo tuyo.
  const delServidor = JSON.stringify(paso.valores ?? null);
  useEffect(() => {
    if (enVuelo.current) return;
    const x = sanear(paso.valores);
    if (!igual(x, v)) { setV(x); atras.current = []; adelante.current = []; } // un cambio de afuera vacía el historial
  }, [delServidor]); // eslint-disable-line react-hooks/exhaustive-deps
  const volver = (de: typeof atras, a: typeof atras) => {
    const x = de.current.at(-1);
    if (!x) return;
    de.current = de.current.slice(0, -1);
    a.current = [...a.current, v];
    ultimoCambio.current = 0;
    cambiar(x, false);
  };
  const deshacer = () => volver(atras, adelante), rehacer = () => volver(adelante, atras);
  const tecla = useRef<(e: KeyboardEvent) => void>(undefined), partir = useRef(() => {});
  tecla.current = (e) => {
    if ((e.target as HTMLElement).closest("input[type=text], textarea")) return;
    if (e.key.toLowerCase() === "p" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); partir.current(); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => tecla.current!(e); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);

  // Looks propios (de todos los videos): pestaña «Míos».
  const [propios, setPropios] = useState<Propio[]>([]);
  const [pestana, setPestana] = useState<"mesa" | "mios">("mesa");
  const [nombre, setNombre] = useState<string>(); // definido: se está escribiendo el nombre del look nuevo
  const [errorLook, setErrorLook] = useState<string>();
  useEffect(() => { api<Propio[]>("/api/looks").then(setPropios, (e) => setErrorLook(e.message)); }, []);
  const guardarLook = () => {
    if (!nombre?.trim()) return;
    api<Propio[]>("/api/looks", json("POST", { nombre: nombre.trim(), valores: { ...v, partes: [] } })).then((l) => { setPropios(l); setNombre(undefined); setErrorLook(undefined); setPestana("mios"); }, (e) => setErrorLook(e.message));
  };
  const borrarLook = (n: string) => api<Propio[]>(`/api/looks/${encodeURIComponent(n)}`, { method: "DELETE" }).then(setPropios, (e) => setErrorLook(e.message));

  const fuente = ms.has("radio.mp4") ? "radio.mp4" : "tomas.mp4";
  const franja = usarFranja(video, url(ms, fuente));
  // Lo que se ve es radio.mp4 (en su orden, con lo duplicado) o tomas.mp4 entero: las tomas y las partes, que van en el tiempo
  // de las tomas, se llevan a este video.
  const radio = fuente === "radio.mp4" ? sonando(proyecto) : undefined;
  const claveRadio = JSON.stringify(radio ?? null);
  const aVideo = useCallback((r: Tramo): Tramo[] => (radio ? enRadio(radio, r) : [r]), [claveRadio]); // eslint-disable-line react-hooks/exhaustive-deps
  const deVideo = (x: number) => (radio ? deRadio(radio, x) : x);
  // Igualar las tomas: una LUT por toma (su corrección y después lo de todas); la toma que se ve es la que se ajusta.
  // Partes: otro look de tal a tal momento. Cada combinación que aparece es una LUT.
  const ini = inicios(proyecto), cuantas = ini.length, claveIni = ini.join(",");
  const porToma = useMemo(() => (igualadas(diferido) && cuantas > 1 ? ini.map((x, i) => aVideo([x, ini[i + 1] ?? 1e6])) : []), [diferido, claveIni, aVideo]); // eslint-disable-line react-hooks/exhaustive-deps
  const porParte = useMemo(() => diferido.partes.map((q) => aVideo([q.a, q.b])), [diferido, aVideo]);
  const tramosColor = useMemo(() => tramosDeColor(1e6, porToma, porParte), [porToma, porParte]);
  const claves = useMemo(() => [...new Set(tramosColor.map((x) => `${x.toma}|${x.parte}`))], [tramosColor]);
  const luts = useMemo(() => claves.map((k) => { const [tm, pt] = k.split("|").map(Number); return hornear(conParte(diferido, diferido.partes[pt]), N, tm < 0 ? undefined : tm); }), [claves, diferido]);
  const cual = useCallback((x: number) => { const g = tramosColor.find((q) => q.desde <= x && x < q.hasta) ?? tramosColor.at(-1)!; return claves.indexOf(`${g.toma}|${g.parte}`); }, [tramosColor, claves]);
  const [toma, setToma] = useState(0);
  const tomaDe = (x: number) => Math.max(0, ini.filter((i) => deVideo(x) >= i - 0.001).length - 1);
  const alTiempo = useCallback((x: number) => setToma(Math.min(cuantas - 1, tomaDe(x))), [claveIni, claveRadio, cuantas]); // eslint-disable-line react-hooks/exhaustive-deps
  // Los pedazos de Cortes, en el orden en que suenan, partidos donde empieza o termina un look propio. Elegido uno, los
  // looks y la intensidad van a él (una «parte», en el tiempo de las tomas); sin elegir, a todo el video.
  const pedazos = useMemo(() => cortarPedazos(radio ?? [], v.partes), [claveRadio, v.partes]); // eslint-disable-line react-hooks/exhaustive-deps
  const [elegido, setElegido] = useState<Tramo>();
  const [pieza, setPieza] = useState<number>(); // el pedazo de Cortes abierto en detalle (su índice en la radio)
  const elegir = (r?: Tramo, k?: number) => { setElegido(r); setPieza(r ? k : undefined); };
  useEffect(() => elegir(undefined), [claveRadio, proyecto.carpeta]); // eslint-disable-line react-hooks/exhaustive-deps -- otra versión radio u otro proyecto: vuelve a todo el video
  const parteDe = (r: Tramo) => cubre(v.partes, (r[0] + r[1]) / 2);
  const kParte = elegido ? parteDe(elegido) : -1;
  const parte: Parte | undefined = elegido ? (v.partes[kParte] ?? { a: elegido[0], b: elegido[1], lut: v.lut, intensidad: v.intensidad }) : undefined;
  const [aviso, setAviso] = useState<string>();
  const lleno = () => (setAviso(`Llegaste al máximo de ${MAX_PARTES} partes con otro look: devolvé alguna a «Como todo el video» o uní partes.`), false);
  const entra = (n: Parte[]) => (n.length <= MAX_PARTES ? (setAviso(undefined), true) : lleno());
  const ponerParte = (x: Partial<Parte>) => { const n = conPedazo(v.partes, { ...parte!, ...x, a: elegido![0], b: elegido![1] }); if (entra(n)) poner({ partes: n }); };
  // El look de todo el video: las partes que lo llevaban igual (partidas o marcadas sin cambiarles el look) lo siguen.
  const ponerGeneral = (x: Pick<Parte, "lut"> | Pick<Parte, "intensidad">) =>
    poner({ ...x, partes: v.partes.map((q) => (q.lut === v.lut && q.intensidad === v.intensidad ? { ...q, ...x } : q)) });
  const comoTodo = () => poner({ partes: recortar(v.partes, elegido![0], elegido![1]) });
  // Marcar una parte de un pedazo (arrastrando sobre sus cuadros): queda con el look que ya tenía y elegida para cambiarlo.
  const marcar = (a: number, b: number, k: number) => {
    const base = v.partes[cubre(v.partes, (a + b) / 2)] ?? { lut: v.lut, intensidad: v.intensidad };
    const n = conPedazo(v.partes, { a: r3(a), b: r3(b), lut: base.lut, intensidad: base.intensidad });
    if (!entra(n)) return;
    poner({ partes: n });
    elegir([r3(a), r3(b)], k);
  };
  // Correr el borde entre dos partes (o entre una parte y el look de todo el video).
  const correr = (de: number, a: number) => {
    poner({ partes: v.partes.map((q) => ({ ...q, ...(Math.abs(q.b - de) < 0.002 && { b: r3(a) }), ...(Math.abs(q.a - de) < 0.002 && { a: r3(a) }) })).filter((q) => q.b - q.a > 0.05) });
    if (elegido) setElegido([Math.abs(elegido[0] - de) < 0.002 ? r3(a) : elegido[0], Math.abs(elegido[1] - de) < 0.002 ? r3(a) : elegido[1]]);
  };
  const partirAca = () => {
    const el = video.current;
    if (!el || !radio) return;
    const t = el.currentTime, p = pedazos.find((q) => q.desde <= t && t < q.desde + q.b - q.a);
    const x = p && r3(p.a + t - p.desde);
    if (!p || x === undefined || x < p.a + 0.1 || x > p.b - 0.1) return;
    // La mitad de después queda elegida con el look que ya tenía: tocás otro y cambia solo esa mitad.
    const k = cubre(v.partes, (p.a + p.b) / 2), base = v.partes[k] ?? { lut: v.lut, intensidad: v.intensidad };
    const n = conPedazo(v.partes, { a: x, b: p.b, lut: base.lut, intensidad: base.intensidad });
    if (!entra(n)) return;
    poner({ partes: n });
    elegir([x, p.b], p.k);
  };
  const ajuste = v.tomas[toma] ?? SIN_AJUSTE;
  const ponerToma = (x: Partial<Ajuste>) => {
    const tomas = Array.from({ length: cuantas }, (_, i) => v.tomas[i] ?? SIN_AJUSTE);
    tomas[toma] = { ...tomas[toma], ...x };
    poner({ tomas: tomas.some((a) => a.exposicion || a.temperatura) ? tomas : [] });
  };
  const irToma = (i: number) => { const el = video.current; if (el) el.currentTime = (radio ? aRadio(radio, ini[i]) : ini[i]) + 0.5; setToma(i); };
  const cubo = ms.get("color.cube");
  const alDia = !!cubo && cubo >= (ms.get("radio.mp4") ?? 0);
  const poner = (x: Partial<Valores>) => cambiar({ ...v, ...x });
  partir.current = partirAca;

  return (
    <Marco {...props}
      pie={radio && <>
        {pieza !== undefined && radio[pieza] && (
          <Detalle k={pieza} pieza={radio[pieza]} pedazos={pedazos.filter((q) => q.k === pieza)} partes={v.partes} general={v.lut} intensidad={v.intensidad} video={video} src={url(ms, fuente)}
            elegido={elegido} elegir={elegir} marcar={marcar} correr={correr} cerrar={() => elegir(undefined)} lleno={v.partes.length >= MAX_PARTES} />
        )}
        <TiraColor pedazos={pedazos} partes={v.partes} general={v.lut} intensidad={v.intensidad} video={video} elegido={elegido} elegir={elegir}
          partir={partirAca} comoTodo={kParte >= 0 ? comoTodo : undefined} lleno={v.partes.length >= MAX_PARTES} />
      </>}
      video={
        <div className="flex min-h-0 flex-col items-center gap-3">
          <Reproductor video={video} src={url(ms, fuente)} marcas={inicios(proyecto, fuente === "radio.mp4")} alTiempo={alTiempo} lienzo={<Visor video={video} src={url(ms, fuente)} luts={luts} cual={cual} vista={vista} />} />
          <div role="radiogroup" aria-label="Qué se ve" className="flex rounded-[3px] bg-tira p-0.5 text-[13px]">
            {([["antes", "Antes"], ["dividido", "Antes | después"], ["despues", "Después"]] as const).map(([k, txt]) => (
              <button key={k} role="radio" aria-checked={vista === k} onClick={() => setVista(k)}
                className={`rounded-[2px] px-3 py-1 transition-colors ${vista === k ? "bg-cuadro-vivo text-papel" : "text-gris hover:text-papel"}`}>{txt}</button>
            ))}
          </div>
        </div>
      }
      acciones={<>
        <div className="flex flex-col gap-2 border-t border-raya pt-4 text-[14px] text-gris">
          <h2 className="text-[13px] font-semibold">color.cube</h2>
          <p>
            {estado === "guardando" ? "Guardando…" : estado === "guardado" ? (cubo ? "Guardado: lo que ves es lo que sale. Se aplica una sola vez, al pasar a HyperFrames." : "Todavía sin guardar: tocá un look o un ajuste.") : <span role="alert" className="text-lapiz">No pude guardar: {estado}</span>}
          </p>
          {estado !== "guardando" && (!alDia || paso.estado === "desactualizado") && cubo !== undefined && (
            <button onClick={() => cambiar(v)} className="self-start rounded-[3px] bg-papel px-3.5 py-1.5 text-[14px] font-semibold text-base hover:bg-white">{REHACER}</button>
          )}
          {fuente !== "radio.mp4" && <p className="text-lapiz">Falta la versión radio (Paso 4): muestro tomas.mp4 entero.</p>}
          <button onClick={() => cambiar({ ...NEUTRO, lut: v.lut, intensidad: v.intensidad, tomas: v.tomas, partes: v.partes })} className="self-start rounded-[3px] border border-raya-fuerte px-3 py-1 text-[13px] text-papel hover:bg-cuadro">Volver los ajustes a cero</button>
        </div>
        <Aprobar paso={paso} proyecto={proyecto} que="Aprobar el color" listo={alDia && estado === "guardado"} rehacer={REHACER} nota={alDia ? "Después sigue pasar a HyperFrames." : "Se aprueba con el color guardado sobre la versión radio de ahora."} />
      </>}
    >
      <div className="flex items-baseline gap-1">
        <p className="mr-auto text-[15px] text-gris">
          <span className="text-papel">{LOOKS.find((l) => l.id === v.lut)?.nombre}</span> al <span className="cifras text-papel">{Math.round(v.intensidad * 100)} %</span>
          {v.partes.length > 0 && <> · {v.partes.length} {v.partes.length === 1 ? "parte" : "partes"} con otro look</>}
        </p>
        <Historial puede={[atras.current.length > 0, adelante.current.length > 0]} deshacer={deshacer} rehacer={rehacer} />
      </div>
      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto pr-1">
        {cuantas > 1 && (
          <section aria-label="Igualar las tomas" className="flex flex-col gap-3 rounded-[3px] bg-tira p-3">
            <div className="flex items-center gap-3">
              <h2 className="mr-auto text-[14px]">Igualar las tomas <span className="text-gris">· antes del look</span></h2>
              <div role="radiogroup" aria-label="Toma" className="flex rounded-[3px] bg-base p-0.5 text-[13px]">
                {Array.from({ length: cuantas }, (_, i) => {
                  const a = v.tomas[i], tocada = !!a && (a.exposicion || a.temperatura);
                  return (
                    <button key={i} role="radio" aria-checked={toma === i} onClick={() => irToma(i)} title={tocada ? "Tiene su propia corrección" : undefined}
                      className={`flex items-center gap-1.5 rounded-[2px] px-2.5 py-1 transition-colors ${toma === i ? "bg-cuadro-vivo text-papel" : "text-gris hover:text-papel"}`}>
                      Toma {i + 1}{tocada && <span aria-label="con corrección" className="size-1.5 rounded-full bg-papel" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <Deslizador nombre={`Exposición de la toma ${toma + 1}`} valor={AJUSTES[1].ver(ajuste.exposicion)} min={RANGOS.exposicion.min} max={RANGOS.exposicion.max} paso={0.05} x={ajuste.exposicion} cambiar={(x) => ponerToma({ exposicion: x })} cero={0} />
            <Deslizador nombre={`Temperatura de la toma ${toma + 1}`} valor={AJUSTES[0].ver(ajuste.temperatura)} min={RANGOS.temperatura.min} max={RANGOS.temperatura.max} paso={0.01} x={ajuste.temperatura} cambiar={(x) => ponerToma({ temperatura: x })} cero={0} />
            <p className="text-[12px] text-gris">Se ajusta la toma que se ve. Dejá cada una pareja con las otras; el look y los ajustes de abajo van después, iguales para todas.</p>
          </section>
        )}
        {radio && (
          <p className="-mb-2 text-[13px] text-gris">
            {aviso && <span role="alert" className="mb-1 block text-lapiz">{aviso}</span>}
            {elegido && radio && radio.filter(([a, b]) => Math.min(b, elegido[1]) - Math.max(a, elegido[0]) > 0.01).length > 1 && (
              <span className="mb-1 block">Este momento suena más de una vez (un pedazo duplicado): el look va a todas sus copias.</span>
            )}
            {elegido ? <>El look va a <span className="cifras text-papel">{reloj(elegido[0]).slice(0, -3)}–{reloj(elegido[1]).slice(0, -3)}</span> <button onClick={() => elegir(undefined)} className="underline decoration-raya-fuerte underline-offset-4 hover:text-papel">elegir todo el video</button></> : "El look va a todo el video. Para cambiar un pedazo, elegilo en la tira de abajo."}
          </p>
        )}
        <div className="flex items-center gap-1">
          <div role="tablist" aria-label="Looks" className="mr-auto flex rounded-[3px] bg-tira p-0.5 text-[13px]">
            {([["mesa", `De la Mesa (${LOOKS.length})`], ["mios", `Míos (${propios.length})`]] as const).map(([k, txt]) => (
              <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)}
                className={`rounded-[2px] px-3 py-1 transition-colors ${pestana === k ? "bg-cuadro-vivo text-papel" : "text-gris hover:text-papel"}`}>{txt}</button>
            ))}
          </div>
        </div>
        {pestana === "mesa" ? (
        <div role="radiogroup" aria-label="Look" className="grid grid-cols-3 gap-1.5">
          {LOOKS.map((l) => {
            const activo = (parte ?? v).lut === l.id;
            return (
              <button key={l.id} role="radio" aria-checked={activo} title={l.explica} onClick={() => (parte ? ponerParte({ lut: l.id }) : ponerGeneral({ lut: l.id }))}
                className={`relative overflow-hidden rounded-[3px] text-left transition-[filter] ${activo ? "outline-2 outline-offset-1 outline-papel" : "hover:brightness-110"}`}>
                <Miniatura franja={franja} v={{ ...diferido, lut: l.id, ...(parte && { intensidad: parte.intensidad }) }} toma={toma} />
                <span className={`absolute inset-x-0 bottom-0 px-2 py-0.5 text-[13px] leading-tight ${activo ? "bg-papel text-base" : "bg-base/75"}`}>{l.nombre}</span>
              </button>
            );
          })}
        </div>
        ) : propios.length ? (
          <div role="radiogroup" aria-label="Mis looks" className="grid grid-cols-3 gap-1.5">
            {propios.map((l) => {
              const activo = parte ? l.valores.lut === parte.lut && l.valores.intensidad === parte.intensidad : igual({ ...sanear(l.valores), tomas: v.tomas, partes: v.partes }, v);
              return (
                <div key={l.nombre} className={`group relative overflow-hidden rounded-[3px] ${activo ? "outline-2 outline-offset-1 outline-papel" : "hover:brightness-110"}`}>
                  <button role="radio" aria-checked={activo} onClick={() => (parte ? ponerParte({ lut: sanear(l.valores).lut, intensidad: sanear(l.valores).intensidad }) : cambiar({ ...sanear(l.valores), tomas: v.tomas, partes: v.partes }))} className="block w-full text-left">
                    <Miniatura franja={franja} v={{ ...sanear(l.valores), tomas: diferido.tomas }} toma={toma} />
                    <span className={`absolute inset-x-0 bottom-0 truncate px-2 py-0.5 pr-6 text-[13px] leading-tight ${activo ? "bg-papel text-base" : "bg-base/75"}`}>{l.nombre}</span>
                  </button>
                  <button onClick={() => borrarLook(l.nombre)} title="Borrar este look" aria-label={`Borrar el look ${l.nombre}`}
                    className="absolute right-1 bottom-0.5 z-10 p-0.5 text-papel opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><X size={13} /></button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-[14px] text-gris">Todavía no guardaste looks. Ajustá el color a tu gusto y tocá «Guardar como look»: queda acá para cualquier video.</p>
        )}
        {nombre === undefined ? (
          <button onClick={() => setNombre("")} className="-mt-2 self-start text-[13px] text-gris underline decoration-raya-fuerte underline-offset-4 hover:text-papel">Guardar como look</button>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); guardarLook(); }} className="-mt-2 flex items-center gap-2">
            <input autoFocus type="text" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNombre(undefined)}
              placeholder="Nombre del look" aria-label="Nombre del look" className="min-w-0 flex-1 rounded-[3px] border border-raya-fuerte bg-base px-2.5 py-1 text-[14px] text-papel placeholder:text-tenue focus:border-papel focus:outline-none" />
            <button type="submit" disabled={!nombre.trim()} className="rounded-[3px] bg-papel px-3 py-1 text-[13px] font-semibold text-base hover:bg-white disabled:opacity-40">Guardar</button>
            <button type="button" onClick={() => setNombre(undefined)} className="text-[13px] text-gris hover:text-papel">Cancelar</button>
          </form>
        )}
        {errorLook && <p role="alert" className="-mt-2 text-[13px] text-lapiz">{errorLook}</p>}
        {pestana === "mesa" && <p className="-mt-2 text-[14px] text-gris">{parte && <span className="text-papel">Esta parte: </span>}{LOOKS.find((l) => l.id === (parte ?? v).lut)?.explica}</p>}

        <Deslizador nombre={parte ? "Intensidad del look en esta parte" : "Intensidad del look"} valor={`${Math.round((parte ?? v).intensidad * 100)} %`} min={0} max={1} paso={0.01} x={(parte ?? v).intensidad}
          cambiar={(x) => (parte ? ponerParte({ intensidad: x }) : ponerGeneral({ intensidad: x }))} />
        {parte && <p className="-mt-2 text-[12px] text-gris">Los ajustes y la curva de abajo son para todo el video, también para esta parte.</p>}
        {AJUSTES.map((a) => (
          <Deslizador key={a.k} nombre={a.nombre} valor={a.ver(v[a.k])} min={a.min} max={a.max} paso={a.paso} x={v[a.k]} cambiar={(x) => poner({ [a.k]: x })}
            cero={NEUTRO[a.k]} />
        ))}

        <div className="flex flex-col gap-2">
          <h2 className="flex items-baseline justify-between text-[14px]">
            <span>Curva</span>
            <button onClick={() => poner({ curvas: NEUTRO.curvas })} className="text-[12px] text-gris hover:text-papel">recta</button>
          </h2>
          <Curvas puntos={v.curvas} cambiar={(curvas) => poner({ curvas })} />
          <p className="text-[12px] text-gris">Clic para sumar un punto y arrastrar para moverlo. Para sacarlo: doble clic o clic derecho sobre el punto. ⌘Z deshace.</p>
        </div>
      </div>
    </Marco>
  );
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** La última parte que tiene a x (la que manda, como en el encode); -1 si ninguna. */
const cubre = (partes: Parte[], x: number) => partes.findLastIndex((q) => q.a <= x && x < q.b);
/** Las partes sin lo que cae entre a y b (una que lo cruza queda en sus dos puntas). */
const recortar = (partes: Parte[], a: number, b: number): Parte[] =>
  partes.flatMap((q) => (q.b <= a || q.a >= b ? [q] : [...(q.a < a ? [{ ...q, b: a }] : []), ...(q.b > b ? [{ ...q, a: b }] : [])]));
/** Las partes con `p` puesta en su lugar (sin pisarse con otras), en orden. */
const conPedazo = (partes: Parte[], p: Parte) => [...recortar(partes, p.a, p.b), p].sort((x, y) => x.a - y.a);
type Pedazo = { a: number; b: number; desde: number; k: number };
/** Cada pedazo de la radio (en el tiempo de las tomas, con dónde empieza en radio.mp4), partido en los bordes de las partes. */
function cortarPedazos(radio: Tramo[], partes: Parte[]): Pedazo[] {
  const out: Pedazo[] = [];
  let n = 0;
  radio.forEach(([a, b], k) => {
    const bordes = [...new Set([a, ...partes.flatMap((q) => [q.a, q.b]).filter((x) => x > a + 0.05 && x < b - 0.05), b])].sort((x, y) => x - y);
    for (let i = 0; i + 1 < bordes.length; i++) out.push({ a: bordes[i], b: bordes[i + 1], desde: n + bordes[i] - a, k });
    n += b - a;
  });
  return out;
}
if (import.meta.env?.DEV) {
  const p = conPedazo([{ a: 0, b: 10, lut: "bn", intensidad: 1 }], { a: 4, b: 6, lut: "vivo", intensidad: 1 });
  console.assert(JSON.stringify(p.map((q) => [q.a, q.b, q.lut])) === '[[0,4,"bn"],[4,6,"vivo"],[6,10,"bn"]]', "conPedazo", p);
  console.assert(cortarPedazos([[2, 8], [20, 22]], p).map((q) => q.desde).join() === "0,2,4,6", "cortarPedazos");
}

/** Los cuadros de un tramo de `src` (de `desde`, `largo` segundos), a lo ancho: se sacan de un video aparte, de a uno. */
function Cuadros({ src, desde, largo }: { src?: string; desde: number; largo: number }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = lienzo.current;
    if (!c || !src) return;
    let vivo = true;
    const v = document.createElement("video");
    v.muted = true; v.preload = "auto"; v.src = src;
    const dibujar = async () => {
      const r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      const g = c.getContext("2d")!;
      await new Promise((ok) => { if (v.readyState >= 1) return ok(0); v.addEventListener("loadedmetadata", ok, { once: true }); v.addEventListener("error", ok, { once: true }); });
      if (v.error || !v.videoHeight) return;
      const ancho = Math.max(8, (c.height * v.videoWidth) / v.videoHeight), n = Math.max(1, Math.ceil(c.width / ancho));
      for (let i = 0; i < n && vivo; i++) {
        v.currentTime = desde + ((i + 0.5) / n) * largo;
        await new Promise((ok) => { v.addEventListener("seeked", ok, { once: true }); v.addEventListener("error", ok, { once: true }); });
        if (v.error) return;
        if (vivo) g.drawImage(v, i * ancho, 0, ancho, c.height);
      }
    };
    dibujar();
    return () => { vivo = false; v.removeAttribute("src"); v.load(); };
  }, [src, desde, largo]);
  return <canvas ref={lienzo} aria-hidden className="absolute inset-0 size-full opacity-80" />;
}

/** Un pedazo de Cortes abierto: sus cuadros a lo ancho, para darle otro look a una parte. Clic lleva el video ahí; arrastrar
 *  marca una parte (como cortar sobre la onda); los bordes entre partes se corren. */
function Detalle({ k, pieza, pedazos, partes, general, intensidad, video, src, elegido, elegir, marcar, correr, cerrar, lleno }: {
  k: number; pieza: Tramo; pedazos: Pedazo[]; partes: Parte[]; general: string; intensidad: number; video: RefObject<HTMLVideoElement | null>; src?: string;
  elegido?: Tramo; elegir: (r?: Tramo, k?: number) => void; marcar: (a: number, b: number, k: number) => void; correr: (de: number, a: number) => void; cerrar: () => void; lleno: boolean;
}) {
  const [a0, b0] = pieza, largo = b0 - a0, desde = pedazos[0]?.desde ?? 0;
  const zona = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  const [marca, setMarca] = useState<[number, number]>();
  const [borde, setBorde] = useState<{ de: number; a: number; min: number; max: number }>();
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const mover = () => setT(v.currentTime);
    mover();
    for (const e of ["timeupdate", "seeked"]) v.addEventListener(e, mover);
    return () => { for (const e of ["timeupdate", "seeked"]) v.removeEventListener(e, mover); };
  }, [video]);
  const enTomas = (x: number) => { const r = zona.current!.getBoundingClientRect(); return a0 + Math.max(0, Math.min(1, (x - r.left) / r.width)) * largo; };
  const pct = (x: number) => `${((x - a0) / largo) * 100}%`;
  const ir = (x: number) => { const v = video.current; if (v) { v.pause(); v.currentTime = desde + x - a0; } };
  const nombre = (id: string) => LOOKS.find((l) => l.id === id)?.nombre ?? id;
  const es = (q: Pedazo) => !!elegido && Math.abs(q.a - elegido[0]) < 0.002 && Math.abs(q.b - elegido[1]) < 0.002;
  const cabezal = t >= desde && t <= desde + largo ? a0 + t - desde : undefined;
  const soltar = (x: number) => {
    if (!marca) return;
    const [a, b] = [Math.min(marca[0], x), Math.max(marca[0], x)];
    setMarca(undefined);
    if (b - a >= 0.15 && !lleno) { ir(a); return marcar(a, b, k); }
    ir(marca[0]); // un clic: el video va ahí y se elige lo que tiene debajo
    const q = pedazos.find((p) => p.a <= marca[0] && marca[0] < p.b);
    if (q) elegir([q.a, q.b], k);
  };
  return (
    <section aria-label={`Pedazo ${k + 1} en detalle`} className="flex shrink-0 items-stretch gap-3 border-t border-raya bg-tira py-2 pr-3 pl-6">
      <div className="flex w-[148px] shrink-0 flex-col justify-center text-[12px] leading-snug text-gris">
        <span className="font-semibold text-papel">Pedazo {k + 1} <span className="cifras font-normal text-gris">{reloj(a0).slice(0, -3)}–{reloj(b0).slice(0, -3)}</span></span>
        <span>{lleno ? "Llegaste al máximo de partes." : "Arrastrá sobre los cuadros para darle otro look a una parte."}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div ref={zona} className="relative h-14 cursor-crosshair touch-none overflow-hidden rounded-[2px] bg-base select-none bajo:h-11"
          onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); const x = enTomas(e.clientX); setMarca([x, x]); }}
          onPointerMove={(e) => marca && setMarca([marca[0], enTomas(e.clientX)])}
          onPointerUp={(e) => soltar(enTomas(e.clientX))} onPointerCancel={() => setMarca(undefined)}>
          <Cuadros src={src} desde={desde} largo={largo} />
          {elegido && elegido[1] > a0 && elegido[0] < b0 && (
            <span className="pointer-events-none absolute inset-y-0 border-x-2 border-papel bg-papel/10" style={{ left: pct(Math.max(a0, elegido[0])), width: pct(a0 + Math.min(b0, elegido[1]) - Math.max(a0, elegido[0])) }} />
          )}
          {marca && Math.abs(marca[1] - marca[0]) >= 0.15 && (
            <span className="pointer-events-none absolute inset-y-0 border-x-2 border-lapiz bg-lapiz/25" style={{ left: pct(Math.min(...marca)), width: pct(a0 + Math.abs(marca[1] - marca[0])) }} />
          )}
          {cabezal !== undefined && <span className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.5)]" style={{ left: pct(cabezal) }} />}
        </div>
        <ol aria-label="Partes del pedazo" className="relative flex h-6 gap-px">
          {pedazos.map((q, i) => {
            const j = cubre(partes, (q.a + q.b) / 2), propio = j >= 0 && (partes[j].lut !== general || partes[j].intensidad !== intensidad);
            return (
              <li key={i} style={{ flexGrow: q.b - q.a, flexBasis: 0 }} className="min-w-0">
                <button aria-pressed={es(q)} onClick={() => { elegir([q.a, q.b], k); ir(q.a + 0.05); }} title={`${reloj(q.a)}–${reloj(q.b)} · ${nombre(j >= 0 ? partes[j].lut : general)}`}
                  className={`relative h-full w-full overflow-hidden rounded-[2px] px-1.5 text-left text-[11.5px] whitespace-nowrap ${es(q) ? "bg-papel text-base" : propio ? "bg-cuadro-vivo text-papel" : "bg-cuadro text-gris hover:text-papel"}`}>
                  {propio && !es(q) && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-lapiz" />}
                  <span className="truncate">{nombre(j >= 0 ? partes[j].lut : general)}</span>
                </button>
              </li>
            );
          })}
          {pedazos.slice(1).map((q, i) => {
            const de = q.a, min = pedazos[i].a + 0.1, max = q.b - 0.1, x = borde?.de === de ? borde.a : de;
            return (
              <span key={`b${i}`} role="slider" aria-label="Borde entre dos partes" aria-valuenow={Math.round(x * 100) / 100} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
                title="Arrastrá para correr el borde (← → de a un cuadro)"
                onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); correr(de, Math.max(min, Math.min(max, de + (e.key === "ArrowLeft" ? -1 : 1) / 30))); } }}
                onPointerDown={(e) => { if (e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setBorde({ de, a: de, min, max }); }}
                onPointerMove={(e) => borde?.de === de && setBorde({ ...borde, a: Math.max(min, Math.min(max, enTomas(e.clientX))) })}
                onPointerUp={() => { if (borde?.de === de && Math.abs(borde.a - de) > 0.001) correr(de, borde.a); setBorde(undefined); }}
                className="absolute -top-[60px] bottom-0 z-10 w-3 -translate-x-1/2 cursor-col-resize touch-none bajo:-top-[48px] focus-visible:outline-2 focus-visible:outline-papel" style={{ left: pct(x) }}>
                <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-lapiz" />
              </span>
            );
          })}
        </ol>
      </div>
      <button onClick={cerrar} title="Cerrar el detalle: los looks vuelven a ir a todo el video" aria-label="Cerrar el detalle del pedazo" className="self-start rounded-[3px] p-1.5 text-gris hover:bg-cuadro hover:text-papel"><X size={15} /></button>
    </section>
  );
}

/** La tira de pedazos de Cortes, en Color: cada uno con su look. Elegir uno hace que los looks vayan a él. */
function TiraColor({ pedazos, partes, general, intensidad, video, elegido, elegir, partir, comoTodo, lleno }: {
  pedazos: Pedazo[]; partes: Parte[]; general: string; intensidad: number; video: RefObject<HTMLVideoElement | null>; elegido?: Tramo;
  elegir: (r?: Tramo, k?: number) => void; partir: () => void; comoTodo?: () => void; lleno: boolean;
}) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const mover = () => setT(v.currentTime);
    for (const e of ["timeupdate", "seeked"]) v.addEventListener(e, mover);
    return () => { for (const e of ["timeupdate", "seeked"]) v.removeEventListener(e, mover); };
  }, [video]);
  const nombre = (id: string) => LOOKS.find((l) => l.id === id)?.nombre ?? id;
  const es = (q: Pedazo) => !!elegido && Math.abs(q.a - elegido[0]) < 0.002 && Math.abs(q.b - elegido[1]) < 0.002;
  const boton = "inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[12.5px] text-gris enabled:hover:bg-cuadro enabled:hover:text-papel disabled:opacity-35";
  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-raya bg-base py-1.5 pr-3 pl-6">
      <button aria-pressed={!elegido} onClick={() => elegir(undefined)} title="Los looks van a todo el video"
        className={`h-8 shrink-0 rounded-[2px] px-2.5 text-[12px] font-semibold transition-colors bajo:h-7 ${!elegido ? "bg-papel text-base" : "bg-cuadro text-gris hover:text-papel"}`}>Todo el video</button>
      <ol aria-label="Pedazos del video" className="flex min-w-0 flex-1 gap-[3px] overflow-x-auto [scrollbar-width:thin]">
        {pedazos.map((q, i) => {
          const k = cubre(partes, (q.a + q.b) / 2), propio = k >= 0 && (partes[k].lut !== general || partes[k].intensidad !== intensidad);
          const suena = t >= q.desde && t < q.desde + q.b - q.a;
          return (
            <li key={i} style={{ flexGrow: q.b - q.a, flexBasis: 0 }} className="min-w-[44px]">
              <button aria-pressed={es(q)} onClick={() => { elegir([q.a, q.b], q.k); const v = video.current; if (v) v.currentTime = q.desde + 0.05; }}
                title={`${reloj(q.a)}–${reloj(q.b)} de las tomas · ${k >= 0 ? nombre(partes[k].lut) : "el look de todo el video"}`}
                className={`relative flex h-8 w-full items-center gap-1.5 overflow-hidden rounded-[2px] px-1.5 text-left text-[11.5px] whitespace-nowrap transition-colors bajo:h-7 ${
                  suena ? "bg-cuadro-vivo text-papel" : "bg-cuadro text-gris hover:text-papel"} ${es(q) ? "outline-2 -outline-offset-2 outline-papel" : ""}`}>
                {propio && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-lapiz" />}
                <span className="cifras shrink-0">{q.k + 1}</span>
                <span className={`truncate ${propio ? "text-papel" : ""}`}>{nombre(k >= 0 ? partes[k].lut : general)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div role="toolbar" aria-label="Color por pedazos" className="flex shrink-0 items-center">
        <button disabled={lleno} onClick={partir} title="Partir el pedazo donde está el cabezal (P): la mitad de después queda elegida para darle otro look" className={boton}><SplitSquareHorizontal size={14} />Partir</button>
        {comoTodo && <button onClick={comoTodo} title="Este pedazo vuelve a llevar el look de todo el video" className={boton}><RotateCcw size={13} />Como todo el video</button>}
      </div>
    </div>
  );
}

function Deslizador({ nombre, valor, min, max, paso, x, cambiar, cero }: {
  nombre: string; valor: string; min: number; max: number; paso: number; x: number; cambiar: (x: number) => void; cero?: number;
}) {
  return (
    <label className="flex flex-col gap-1.5" onDoubleClick={() => cero !== undefined && cambiar(cero)} title={cero !== undefined ? "Doble clic: volver a cero" : undefined}>
      <span className="flex items-baseline justify-between text-[14px]"><span>{nombre}</span><span className="cifras">{valor}</span></span>
      <input type="range" min={min} max={max} step={paso} value={x} aria-valuetext={valor} onChange={(e) => cambiar(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[var(--color-papel)]" />
    </label>
  );
}
