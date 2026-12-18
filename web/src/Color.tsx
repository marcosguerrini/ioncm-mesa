import { useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Redo2, Undo2, X } from "lucide-react";

import { api, json } from "./api";
import { colorear, curva, hornear, LOOKS, N, NEUTRO, RANGOS, sanear, type Color as Valores } from "./lut";
import { Aprobar, fechas, inicios, Marco, Reproductor, url, type Props } from "./Pasos";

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
function Visor({ video, src, lut, vista }: { video: RefObject<HTMLVideoElement | null>; src?: string; lut: Float32Array; vista: Vista }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const visor = useRef<ReturnType<typeof crearVisor>>(undefined);
  const [linea, setLinea] = useState(0.5);
  const corte = vista === "antes" ? 1 : vista === "despues" ? 0 : linea;
  const dibujar = useRef((_nuevo?: boolean) => {});
  dibujar.current = (nuevo = false) => {
    if (!video.current || !visor.current) return;
    if (nuevo) visor.current.cuadro(video.current);
    visor.current.dibujar(corte);
  };

  useEffect(() => { visor.current = crearVisor(lienzo.current!); }, []);
  useEffect(() => { visor.current!.lut(lut); dibujar.current(); }, [lut]);
  useEffect(() => dibujar.current(), [corte]);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let id = 0;
    const cuadro = () => { dibujar.current(true); id = v.requestVideoFrameCallback(cuadro); };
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
const MUESTRAS = Object.fromEntries(LOOKS.map((l) => [l.id, muestra({ ...NEUTRO, lut: l.id })]));
type Propio = { nombre: string; valores: Valores };
const igual = (a: Valores, b: Valores) => JSON.stringify(a) === JSON.stringify(b);

export function Color(props: Props) {
  const { paso, proyecto } = props;
  const ms = fechas(proyecto);
  const [v, setV] = useState<Valores>(() => sanear(paso.valores));
  const [vista, setVista] = useState<Vista>("dividido");
  const [estado, setEstado] = useState<"guardado" | "guardando" | string>("guardado");
  const video = useRef<HTMLVideoElement>(null);
  const diferido = useDeferredValue(v); // arrastrando una barra, se hornea lo último sin trabar el arrastre
  const lut = useMemo(() => hornear(diferido), [diferido]);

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
  const tecla = useRef<(e: KeyboardEvent) => void>(undefined);
  tecla.current = (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).closest("input[type=text], textarea")) return;
    e.preventDefault();
    if (e.shiftKey) rehacer(); else deshacer();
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
    api<Propio[]>("/api/looks", json("POST", { nombre: nombre.trim(), valores: v })).then((l) => { setPropios(l); setNombre(undefined); setErrorLook(undefined); setPestana("mios"); }, (e) => setErrorLook(e.message));
  };
  const borrarLook = (n: string) => api<Propio[]>(`/api/looks/${encodeURIComponent(n)}`, { method: "DELETE" }).then(setPropios, (e) => setErrorLook(e.message));

  const fuente = ms.has("radio.mp4") ? "radio.mp4" : "tomas.mp4";
  const cubo = ms.get("color.cube");
  const alDia = !!cubo && cubo >= (ms.get("radio.mp4") ?? 0);
  const poner = (x: Partial<Valores>) => cambiar({ ...v, ...x });

  return (
    <Marco {...props}
      video={
        <div className="flex min-h-0 flex-col items-center gap-3">
          <Reproductor video={video} src={url(ms, fuente)} marcas={inicios(proyecto, fuente === "radio.mp4")} lienzo={<Visor video={video} src={url(ms, fuente)} lut={lut} vista={vista} />} />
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
          <button onClick={() => cambiar({ ...NEUTRO, lut: v.lut, intensidad: v.intensidad })} className="self-start rounded-[3px] border border-raya-fuerte px-3 py-1 text-[13px] text-papel hover:bg-cuadro">Volver los ajustes a cero</button>
        </div>
        <Aprobar paso={paso} proyecto={proyecto} que="Aprobar el color" listo={alDia && estado === "guardado"} rehacer={REHACER} nota={alDia ? "Después sigue pasar a HyperFrames." : "Se aprueba con el color guardado sobre la versión radio de ahora."} />
      </>}
    >
      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto pr-1">
        <div className="flex items-center gap-1">
          <div role="tablist" aria-label="Looks" className="mr-auto flex rounded-[3px] bg-tira p-0.5 text-[13px]">
            {([["mesa", `De la Mesa (${LOOKS.length})`], ["mios", `Míos (${propios.length})`]] as const).map(([k, txt]) => (
              <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)}
                className={`rounded-[2px] px-3 py-1 transition-colors ${pestana === k ? "bg-cuadro-vivo text-papel" : "text-gris hover:text-papel"}`}>{txt}</button>
            ))}
          </div>
          <button onClick={deshacer} disabled={!atras.current.length} title="Deshacer (⌘Z)" aria-label="Deshacer" className="rounded-[3px] p-1.5 text-gris enabled:hover:bg-cuadro enabled:hover:text-papel disabled:opacity-30"><Undo2 size={16} /></button>
          <button onClick={rehacer} disabled={!adelante.current.length} title="Rehacer (⇧⌘Z)" aria-label="Rehacer" className="rounded-[3px] p-1.5 text-gris enabled:hover:bg-cuadro enabled:hover:text-papel disabled:opacity-30"><Redo2 size={16} /></button>
        </div>
        {pestana === "mesa" ? (
        <div role="radiogroup" aria-label="Look" className="grid grid-cols-3 gap-1.5">
          {LOOKS.map((l) => {
            const activo = v.lut === l.id;
            return (
              <button key={l.id} role="radio" aria-checked={activo} title={l.explica} onClick={() => poner({ lut: l.id })}
                className={`flex flex-col gap-1.5 rounded-[3px] p-2 text-left transition-colors ${activo ? "bg-cuadro-vivo outline-2 outline-papel" : "bg-cuadro hover:bg-cuadro-vivo"}`}>
                <span className="flex h-3.5 overflow-hidden rounded-[2px]">{MUESTRAS[l.id].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
                <span className="text-[13px] leading-tight">{l.nombre}</span>
              </button>
            );
          })}
        </div>
        ) : propios.length ? (
          <div role="radiogroup" aria-label="Mis looks" className="grid grid-cols-3 gap-1.5">
            {propios.map((l) => {
              const activo = igual(sanear(l.valores), v);
              return (
                <div key={l.nombre} className={`group relative rounded-[3px] transition-colors ${activo ? "bg-cuadro-vivo outline-2 outline-papel" : "bg-cuadro hover:bg-cuadro-vivo"}`}>
                  <button role="radio" aria-checked={activo} onClick={() => cambiar(sanear(l.valores))} className="flex w-full flex-col gap-1.5 p-2 text-left">
                    <span className="flex h-3.5 overflow-hidden rounded-[2px]">{muestra(sanear(l.valores)).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
                    <span className="truncate pr-4 text-[13px] leading-tight">{l.nombre}</span>
                  </button>
                  <button onClick={() => borrarLook(l.nombre)} title="Borrar este look" aria-label={`Borrar el look ${l.nombre}`}
                    className="absolute right-1 bottom-1.5 p-0.5 text-gris opacity-0 group-hover:opacity-100 hover:text-papel focus-visible:opacity-100"><X size={13} /></button>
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
        {pestana === "mesa" && <p className="-mt-2 text-[14px] text-gris">{LOOKS.find((l) => l.id === v.lut)?.explica}</p>}

        <Deslizador nombre="Intensidad del look" valor={`${Math.round(v.intensidad * 100)} %`} min={0} max={1} paso={0.01} x={v.intensidad} cambiar={(x) => poner({ intensidad: x })} />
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
