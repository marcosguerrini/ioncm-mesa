import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, Pause, Play, Plus, Redo2, Undo2, Volume2, VolumeX, X } from "lucide-react";

import type { Proyecto } from "../../server/pasos";
import { api, json, reloj } from "./api";
import { Controles } from "./Cortes";
import { Proceso, Resultado } from "./Proceso";
import { aRadio, CUADRO, type Palabra, type Tramo } from "./tramos";
import { alternar, JKL, transporte } from "./transporte";

type Paso = Proyecto["pasos"][number];
export type Props = { paso: Paso; indice: number; proyecto: Proyecto };
export const ESTADO: Record<Paso["estado"], string> = {
  pendiente: "Pendiente", propuesto: "Propuesto por el agente", cambiado: "Cambiado por vos", aprobado: "Aprobado", desactualizado: "Desactualizado",
};
export const fechas = (p: Proyecto) => new Map(p.archivos.map((a) => [a.nombre, a.ms]));
/** La dirección de un archivo de trabajo/ con su fecha, para que el navegador no muestre uno viejo; sin archivo, nada. */
export const url = (ms: Map<string, number>, n?: string) => (n && ms.has(n) ? `/api/archivo/trabajo/${n}?v=${ms.get(n)}` : undefined);

/** Las tres columnas de un paso: el trabajo a la izquierda, el video al centro y, a la derecha, la propuesta de Claude
 *  con las acciones abajo. */
export function Marco({ paso, indice, proyecto, video, acciones, children, pie }: Props & { video: ReactNode; acciones: ReactNode; children: ReactNode; pie?: ReactNode }) {
  return (<>
    <main className="grid min-h-0 flex-1 grid-cols-[minmax(340px,1fr)_fit-content(30%)_minmax(320px,1fr)] gap-8 px-6 pt-5 pb-5">
      <section className="flex min-h-0 flex-col gap-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <h1 className="cartel text-[48px] 2xl:text-[72px] bajo:text-[30px]">{paso.nombre}</h1>
          <span className="pb-1.5 text-[14px] text-gris bajo:hidden">Paso {indice + 1} de {proyecto.pasos.length}</span>
        </div>
        <p className="max-w-[62ch] text-[15px] text-gris">{paso.hace}</p>
        {paso.sobra && (
          <p role="status" className="max-w-[62ch] border-l-2 border-raya-fuerte pl-3 text-[14px] text-gris">
            <b className="font-semibold text-papel">No hace falta.</b> En el Paso 1 elegiste «Sin audio»: el video sale mudo y no frena a los otros pasos.
            {paso.id === "transcripcion" ? " Si querés cortar por palabras, podés transcribir igual." : " Para usar el audio, cambialo en el Paso 1."}
          </p>
        )}
        {children}
      </section>
      {video}
      <aside aria-label="Propuesta del agente de IA" className="flex min-h-0 flex-col gap-4">
        <h2 className="text-[13px] font-semibold text-gris">Propuesta del agente de IA</h2>
        {paso.propuesta ? (
          <div className="min-h-0 overflow-y-auto">
            <p className="text-[16px] leading-snug">{paso.propuesta}</p>
            {paso.motivos.map((m, i) => <p key={i} className="mt-1.5 text-[14px] leading-snug text-gris">{m}</p>)}
          </div>
        ) : (
          <p className="text-[15px] text-gris">El agente de IA no dejó una propuesta para este paso. Podés hacerlo acá, o pedírselo por chat: <span className="text-papel">«{paso.pedido}»</span>.</p>
        )}
        <div className="mt-auto flex shrink-0 flex-col gap-4">{acciones}</div>
      </aside>
    </main>
    {pie}
  </>);
}

/** El video del paso con los controles de la Mesa: espacio, ← → de a un cuadro (⇧ diez), J/K/L y una barra de tiempo.
 *  `lienzo`: lo que se ve en lugar del video (el visor de color). El video sigue ahí, invisible, para sonar y dar cuadros.
 *  `marcas`: dónde empieza cada toma, en segundos de este video. */
export function Reproductor({ src, video, alTiempo, lienzo, marcas = [] }: { src?: string; video: RefObject<HTMLVideoElement | null>; alTiempo?: (t: number) => void; lienzo?: ReactNode; marcas?: number[] }) {
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [andando, setAndando] = useState(false);
  const marcar = useCallback((x: number) => { setT(x); alTiempo?.(x); }, [alTiempo]);
  useEffect(() => {
    const v = video.current;
    if (!v || !andando) return;
    let id = 0;
    const cuadro = () => { marcar(v.currentTime); id = v.requestVideoFrameCallback(cuadro); };
    id = v.requestVideoFrameCallback(cuadro);
    return () => v.cancelVideoFrameCallback(id);
  }, [andando, marcar, video]);
  const play = () => alternar(video.current);
  // La barra de tiempo mide lo mismo que el marco del video, que sale de su alto (9:16).
  const marco = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState<number>();
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setAncho(e.borderBoxSize[0].inlineSize));
    o.observe(marco.current!);
    return () => o.disconnect();
  }, []);
  const paso = (d: number) => { const v = video.current; if (v) { v.pause(); v.currentTime = Math.max(0, v.currentTime + d * CUADRO); } };
  const tecla = useRef<(e: KeyboardEvent) => void>(undefined);
  tecla.current = (e) => {
    const v = video.current, k = e.key.toLowerCase();
    // La barra de tiempo es del video; las otras barras usan sus flechas.
    if (!v || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input:not([data-tiempo]), textarea, select")) return;
    if (e.key === " ") play(); // también con un botón enfocado: no lo aprieta
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") paso((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
    else if (JKL.has(k) && !e.shiftKey) transporte(v, k);
    else return;
    e.preventDefault();
  };
  useEffect(() => { const f = (e: KeyboardEvent) => tecla.current!(e); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);

  return (
    <section aria-label="Video" className="flex min-h-0 flex-col items-center gap-3">
      <div className="flex min-h-0 flex-1 flex-col items-center gap-2">
      <div ref={marco} className="relative flex aspect-[9/16] min-h-0 flex-1 items-center justify-center rounded-md bg-neutro p-2.5">
        {src ? (
          <video
            ref={video} key={src} src={src} preload="auto" onClick={play}
            onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onSeeked={(e) => marcar(e.currentTarget.currentTime)}
            onPlay={() => setAndando(true)} onPause={() => setAndando(false)}
            className={lienzo ? "pointer-events-none absolute size-px opacity-0" : "max-h-full max-w-full cursor-pointer rounded-[3px] bg-base"}
          />
        ) : null}
        {src && lienzo}
        {!src && (
          <>
            {/* Ocupa lo mismo que un video vertical: sin esto la columna no sabe su ancho y el recuadro tapa la de al lado. */}
            <svg width="1080" height="1920" aria-hidden className="max-h-full max-w-full" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-sm text-gris">
              <span className="cartel text-[22px] text-tenue">Sin video</span>
              Aparece cuando este paso arme su archivo.
            </div>
          </>
        )}
      </div>
      {src && <Progreso ancho={ancho} t={t} total={dur} marcas={marcas} ir={(x) => { const v = video.current; if (v) v.currentTime = x; marcar(x); }} />}
      </div>
      {src && <Controles andando={andando} t={t} total={dur} alternar={play} paso={paso} />}
    </section>
  );
}

/** Barra para ir a cualquier momento del video, con una raya donde empieza cada toma. */
function Progreso({ ancho, t, total, marcas, ir }: { ancho?: number; t: number; total: number; marcas: number[]; ir: (t: number) => void }) {
  return (
    <div className="relative flex h-4 shrink-0 items-center" style={{ width: ancho }}>
      <input type="range" data-tiempo min={0} max={total || 0} step={CUADRO} value={Math.min(t, total)} onChange={(e) => ir(Number(e.target.value))}
        aria-label="Tiempo del video" aria-valuetext={reloj(t)} className="h-1.5 w-full cursor-pointer accent-[var(--color-papel)]" />
      {total > 0 && marcas.filter((m) => m > 0 && m < total).map((m) => (
        <span key={m} title={`Empieza una toma: ${reloj(m)}`} className="pointer-events-none absolute top-0.5 h-1.5 w-[2px] -translate-x-1/2 rounded-full bg-gris" style={{ left: `${(m / total) * 100}%` }} />
      ))}
    </div>
  );
}

/** Dónde empieza cada toma: en tomas.mp4 o, con `enRadio`, en radio.mp4 (las que caen en un tramo que sale, donde retoma). */
export function inicios(proyecto: Proyecto, enRadio = false): number[] {
  const t = (proyecto.pasos.find((p) => p.id === "tomas")?.valores ?? {}) as { inicios?: number[] | null };
  if (!t.inicios) return [];
  if (!enRadio) return t.inicios;
  const radio = sonando(proyecto);
  return radio ? t.inicios.map((x) => aRadio(radio, x)) : [];
}
/** Lo que suena en la radio.mp4 de ahora, en su orden (la línea «radio» de pasos.json); sin versión radio, undefined. */
export function sonando(proyecto: Proyecto): Tramo[] | undefined {
  const radio = (proyecto.pasos.find((p) => p.id === "cortes")?.valores ?? {}).radio;
  return typeof radio === "string" && radio ? radio.split(",").map((r) => r.split("-").map(Number) as Tramo) : undefined;
}

/** ¿Qué audio usa el video? Se elige en el Paso 1 y orienta Audio y Transcripción. */
export type ModoAudio = "voz" | "mixto" | "sin";
export const modoAudio = (p: Proyecto): ModoAudio => {
  const a = (p.pasos.find((x) => x.id === "tomas")?.valores ?? {}).audio;
  return a === "mixto" || a === "sin" ? a : "voz";
};
const MODOS: { id: ModoAudio; nombre: string; explica: string }[] = [
  { id: "voz", nombre: "Voz", explica: "Se habla: se limpia la voz y se transcribe, como siempre." },
  { id: "mixto", nombre: "Música y voz", explica: "Música con algún momento hablado: queda el audio original (la limpieza se come la música) y en Cortes silenciás lo que no va." },
  { id: "sin", nombre: "Sin audio", explica: "Sale mudo, sin limpiar ni transcribir: la música va en HyperFrames. En Cortes se corta mirando la onda." },
];

/** Deshacer y rehacer de una pantalla: los botones y ⌘Z / ⇧⌘Z (salvo escribiendo un texto). */
export function Historial({ puede, deshacer, rehacer, teclas = true }: { puede: [boolean, boolean]; deshacer: () => void; rehacer: () => void; teclas?: boolean }) {
  const tecla = useRef<(e: KeyboardEvent) => void>(undefined);
  tecla.current = (e) => {
    if (!teclas || !(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).closest("input[type=text], input:not([type]), textarea")) return;
    e.preventDefault();
    if (e.shiftKey) rehacer(); else deshacer();
  };
  useEffect(() => { const f = (e: KeyboardEvent) => tecla.current!(e); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);
  // Con su nombre y al lado del resumen de lo que se edita: se lee como «deshacer el último cambio de esto».
  const b = "inline-flex items-center gap-1 rounded-[3px] px-1.5 py-1 text-[12.5px] text-gris enabled:hover:bg-cuadro enabled:hover:text-papel disabled:opacity-30";
  return (
    <span role="group" aria-label="Cambios" className="flex shrink-0">
      <button onClick={deshacer} disabled={!puede[0]} title="Deshacer el último cambio (⌘Z)" className={b}><Undo2 size={14} />Deshacer</button>
      <button onClick={rehacer} disabled={!puede[1]} title="Rehacer (⇧⌘Z)" className={b}><Redo2 size={14} />Rehacer</button>
    </span>
  );
}

const ir = (v: RefObject<HTMLVideoElement | null>, t: number) => { if (v.current) { v.current.pause(); v.current.currentTime = t; } };

/** La acción que arma el archivo del paso: el botón, o el proceso con su avance mientras corre. */
export function Accion({ paso, proyecto, titulo, explica, boton, primario, hacer, puede = true }: {
  paso: Paso; proyecto: Proyecto; titulo: string; explica: ReactNode; boton: string; primario: boolean; hacer: () => Promise<unknown>; puede?: boolean;
}) {
  const [error, setError] = useState<string>();
  const proceso = proyecto.proceso?.paso === paso.id ? proyecto.proceso : undefined;
  const pedir = (f: () => Promise<unknown>) => { setError(undefined); f().catch((e) => setError(e.message)); };
  return (
    <div className="flex flex-col gap-3 border-t border-raya pt-4">
      <h2 className="text-[13px] font-semibold text-gris">{titulo}</h2>
      {proceso?.estado === "corriendo" ? (
        <Proceso proceso={proceso} cancelar={() => pedir(() => api("/api/cancelar", { method: "POST" }))} />
      ) : (
        <>
          <Resultado proceso={proceso} />
          <div className="text-[14px] text-gris">{explica}</div>
          <button disabled={!puede} onClick={() => pedir(hacer)}
            className={`self-start rounded-[3px] px-3.5 py-1.5 text-[14px] font-semibold disabled:opacity-40 ${primario ? "bg-papel text-base hover:bg-white" : "border border-raya-fuerte hover:bg-cuadro"}`}>
            {boton}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-lapiz">{error}</p>}
    </div>
  );
}

/** Tu OK del paso. `listo`: su archivo está al día con el del paso anterior. */
/** Aprobado un paso, la Mesa pasa sola al que sigue. */
export const siguiente = (proyecto: Proyecto, i: number) => { const p = proyecto.pasos[i + 1]; if (p) location.hash = p.id; };

/** `rehacer`: el botón que rehace este paso, para decir cuál tocar si quedó desactualizado. */
export function Aprobar({ paso, proyecto, que, listo, nota, rehacer }: { paso: Paso; proyecto: Proyecto; que: string; listo: boolean; nota: string; rehacer: string }) {
  const [error, setError] = useState<string>();
  const i = proyecto.pasos.findIndex((p) => p.id === paso.id);
  const antes = proyecto.pasos.slice(0, i).filter((p) => p.estado !== "aprobado" && !p.sobra);
  const enOrden = paso.estado !== "desactualizado" && !antes.length;
  if (!enOrden) nota = antes.length ? `Se aprueba después de ${antes.map((p) => p.nombre).join(", ")}.` : `Cambió un paso anterior: tocá «${rehacer}» y después aprobalo.`;
  if (paso.estado === "aprobado")
    return <p className="border-t border-raya pt-4 text-[15px]"><b className="text-lapiz">Aprobado.</b> <span className="text-gris">Si lo cambiás, vuelve a quedar para aprobar.</span></p>;
  return (
    <div className="flex flex-col gap-2 border-t border-raya pt-4">
      <button disabled={!listo || !enOrden} onClick={() => api(`/api/pasos/${paso.id}/aprobar`, { method: "POST" }).then(() => { setError(undefined); siguiente(proyecto, i); }, (e) => setError(e.message))}
        className="rounded-[3px] bg-papel px-4 py-2.5 text-[15px] font-semibold text-base hover:bg-white disabled:bg-cuadro disabled:text-gris">
        {que}
      </button>
      <p className="text-[13px] text-gris">{nota}</p>
      {error && <p role="alert" className="text-[13px] text-lapiz">{error}</p>}
    </div>
  );
}

function Espera({ texto }: { texto: string }) {
  return <main className="grid flex-1 place-items-center px-6 text-center text-gris"><p className="max-w-[60ch]">{texto}</p></main>;
}

// ——— Paso 1 Tomas ———

type Toma = { nombre: string; dur: number; cuadro: string | null };

export function Tomas(props: Props) {
  const { paso, proyecto } = props;
  const [datos, setDatos] = useState<{ tomas: Toma[]; orden: string[] }>();
  const [falla, setFalla] = useState<string>();
  const video = useRef<HTMLVideoElement>(null);
  const atras = useRef<string[][]>([]), adelante = useRef<string[][]>([]);
  const v = (paso.valores ?? {}) as { orden?: string[]; inicios?: number[] | null; mudas?: string[] };
  const modo = modoAudio(proyecto);
  const [mudas, setMudas] = useState<string[]>(v.mudas ?? []);
  useEffect(() => setMudas(v.mudas ?? []), [JSON.stringify(v.mudas)]); // eslint-disable-line react-hooks/exhaustive-deps
  const silenciar = (n: string) => {
    const m = mudas.includes(n) ? mudas.filter((x) => x !== n) : [...mudas, n];
    setMudas(m);
    api("/api/tomas/mudas", json("PUT", { mudas: m })).then(() => setFalla(undefined), (e) => setFalla(`No pude guardar el audio de la toma: ${e.message}`));
  };
  const elegirModo = (audio: ModoAudio) => api("/api/tomas/audio", json("PUT", { audio })).then(() => setFalla(undefined), (e) => setFalla(`No pude guardarlo: ${e.message}`));
  const clave = JSON.stringify(v.orden);
  const hay = proyecto.crudos.join("\n"); // un video nuevo en crudos/ también relee
  useEffect(() => { api<{ tomas: Toma[]; orden: string[] }>("/api/tomas").then(setDatos, (e) => setFalla(e.message)); }, [clave, hay]);
  const ms = fechas(proyecto);

  if (!datos) return <Espera texto={falla ?? "Leyendo las tomas de crudos/…"} />;
  if (!datos.tomas.length) return <Espera texto="No hay videos en crudos/. Copiá ahí las tomas (.mov o .mp4) y aparecen solas." />;

  const por = new Map(datos.tomas.map((t) => [t.nombre, t]));
  const { orden } = datos;
  const fuera = datos.tomas.filter((t) => !orden.includes(t.nombre));
  // Preparadas en este orden: por la Mesa (tomas-original.mp4) o por chat (solo tomas.mp4, con la voz ya limpia).
  const preparadas = v.inicios?.length === orden.length && v.orden?.join("\n") === orden.join("\n") && (ms.has("tomas-original.mp4") || ms.has("tomas.mp4"));
  let total = 0;
  const sumados = orden.map((n) => (total += por.get(n)!.dur) - por.get(n)!.dur);
  const inicios = preparadas ? v.inicios! : sumados;
  const poner = (o: string[]) => {
    setDatos({ ...datos, orden: o });
    api("/api/tomas", json("PUT", { orden: o })).then(() => setFalla(undefined), (e) => setFalla(`No pude guardar el orden: ${e.message}`));
  };
  const guardar = (o: string[]) => { atras.current = [...atras.current.slice(-99), orden]; adelante.current = []; poner(o); };
  const volver = (de: typeof atras, a: typeof atras) => {
    const o = de.current.at(-1)?.filter((n) => por.has(n)); // una toma que ya no está en crudos/ no vuelve
    if (!o?.length) return;
    de.current = de.current.slice(0, -1);
    a.current = [...a.current, orden];
    poner(o);
  };
  const mover = (i: number, d: number) => { const o = [...orden]; [o[i], o[i + d]] = [o[i + d], o[i]]; guardar(o); };
  const archivo = ["tomas-original.mp4", "tomas.mp4"].find((n) => ms.has(n));
  const despues = proyecto.pasos.slice(props.indice + 1).some((p) => p.estado !== "pendiente");

  return (
    <Marco {...props}
      video={<Reproductor video={video} src={url(ms, archivo)} marcas={preparadas ? inicios : []} />}
      acciones={<>
        <Accion paso={paso} proyecto={proyecto} titulo="Preparar" primario={!preparadas} boton={preparadas ? "Prepararlas de nuevo" : "Preparar las tomas"}
          hacer={() => api("/api/tomas/preparar", { method: "POST" })}
          explica={<>
            Pasa el HDR a SDR, lleva todo a 30 fps y une las tomas en este orden, con el audio original, en <span className="cifras text-papel">tomas-original.mp4</span>. Tarda un par de minutos.
            {despues && <span className="mt-1.5 block">Audio, transcripción y cortes quedan desactualizados hasta rehacerlos.</span>}
          </>}
        />
        <Aprobar paso={paso} proyecto={proyecto} que="Aprobar las tomas" listo={preparadas} rehacer="Prepararlas de nuevo" nota={preparadas ? "Después sigue el audio." : "Se aprueba después de prepararlas en este orden."} />
      </>}
    >
      <div className="flex items-baseline gap-1">
        <p className="mr-auto text-[15px] text-gris">
          <span className="cifras text-[22px] text-papel">{reloj(total).slice(0, -3)}</span> en {orden.length} {orden.length === 1 ? "toma" : "tomas"}
          {!preparadas && <span className="text-lapiz"> · sin preparar en este orden</span>}
        </p>
        <Historial puede={[atras.current.length > 0, adelante.current.length > 0]} deshacer={() => volver(atras, adelante)} rehacer={() => volver(adelante, atras)} />
      </div>
      <section aria-label="Audio del video" className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold text-gris">¿Qué audio usa este video?</h2>
        <div role="radiogroup" aria-label="Audio del video" className="grid grid-cols-3 gap-1 rounded-[3px] bg-tira p-1">
          {MODOS.map((m) => (
            <button key={m.id} role="radio" aria-checked={modo === m.id} onClick={() => elegirModo(m.id)}
              className={`rounded-[2px] px-2 py-1.5 text-[14px] transition-colors ${modo === m.id ? "bg-papel font-semibold text-base" : "text-gris hover:bg-cuadro hover:text-papel"}`}>{m.nombre}</button>
          ))}
        </div>
        <p className="text-[13px] text-gris">{MODOS.find((m) => m.id === modo)!.explica}</p>
      </section>
      <ol className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-1">
        {orden.map((n, i) => (
          <li key={n} className="grid grid-cols-[54px_1fr_auto] items-center gap-3.5 rounded-[3px] bg-cuadro p-2 pr-2.5">
            <button disabled={!preparadas} onClick={() => ir(video, inicios[i])} title={preparadas ? "Ir a esta toma" : undefined} aria-label={`Ir a ${n}`} className="rounded-[2px] enabled:hover:opacity-80">
              <Cuadro toma={por.get(n)!} />
            </button>
            <div className="min-w-0">
              <p className="flex items-baseline gap-2.5">
                <span className="cartel text-[28px] text-tenue">{i + 1}</span>
                <b className="cifras truncate text-[14px] font-normal">{n}</b>
              </p>
              <p className="text-[13px] text-gris">
                dura <span className="cifras text-papel">{reloj(por.get(n)!.dur)}</span> · empieza en <span className="cifras text-papel">{reloj(inicios[i])}</span>
                {modo !== "sin" && mudas.includes(n) && <span className="text-lapiz"> · sin audio</span>}
              </p>
            </div>
            <div className="flex">
              {modo !== "sin" && (
                <button onClick={() => silenciar(n)} aria-pressed={mudas.includes(n)} aria-label={`Audio de ${n}`}
                  title={mudas.includes(n) ? "Esta toma sale sin audio: tocá para devolvérselo" : "Sacarle el audio a esta toma (la imagen queda)"}
                  className={`grid size-8 place-items-center rounded-[3px] transition-colors hover:bg-cuadro-vivo ${mudas.includes(n) ? "text-lapiz" : "text-gris hover:text-papel"}`}>
                  {mudas.includes(n) ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
              )}
              <Icono etiqueta="Subir" disabled={!i} onClick={() => mover(i, -1)}><ArrowUp size={16} /></Icono>
              <Icono etiqueta="Bajar" disabled={i === orden.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={16} /></Icono>
              <Icono etiqueta="Sacar del video" disabled={orden.length === 1} onClick={() => guardar(orden.filter((x) => x !== n))}><X size={16} /></Icono>
            </div>
          </li>
        ))}
      </ol>
      {fuera.length > 0 && (
        <div>
          <h2 className="mb-2 text-[13px] font-semibold text-gris">Fuera del video ({fuera.length})</h2>
          <ul className="flex flex-col gap-2">
            {fuera.map((t) => (
              <li key={t.nombre} className="grid grid-cols-[54px_1fr_auto] items-center gap-3.5 rounded-[3px] border border-raya p-2 pr-2.5">
                <span className="opacity-40"><Cuadro toma={t} /></span>
                <span className="cifras truncate text-[14px] text-gris line-through decoration-lapiz decoration-2">{t.nombre}</span>
                <Icono etiqueta="Volver a ponerla al final" onClick={() => guardar([...orden, t.nombre])}><Plus size={16} /></Icono>
              </li>
            ))}
          </ul>
        </div>
      )}
      {falla && <p role="alert" className="text-[13px] text-lapiz">{falla}</p>}
    </Marco>
  );
}

function Cuadro({ toma }: { toma: Toma }) {
  return toma.cuadro
    ? <img src={`/api/archivo/${toma.cuadro}`} alt="" className="aspect-[9/16] w-[54px] rounded-[2px] bg-base object-cover" />
    : <span className="block aspect-[9/16] w-[54px] rounded-[2px] bg-base" />;
}

function Icono({ etiqueta, children, ...resto }: { etiqueta: string; children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button {...resto} aria-label={etiqueta} title={etiqueta} className="grid size-8 place-items-center rounded-[3px] text-gris transition-colors enabled:hover:bg-cuadro-vivo enabled:hover:text-papel disabled:opacity-30">
      {children}
    </button>
  );
}

// ——— Paso 2 Audio ———

type Limpieza = { original: boolean; sin?: boolean; reduccion: number; retoque: number };
const PRESETS = [
  { id: "original", nombre: "Original", l: { original: true, reduccion: 0, retoque: 0 }, explica: "El audio tal como se grabó, sin tocar." },
  { id: "suave", nombre: "Suave", l: { original: false, reduccion: 12, retoque: 1 }, explica: "Baja el ruido hasta 12 dB y pule la voz: queda algo del ambiente." },
  { id: "fuerte", nombre: "Fuerte", l: { original: false, reduccion: 100, retoque: 1 }, explica: "Saca todo el ruido que puede y pule la voz: queda la voz sola." },
  { id: "sin", nombre: "Sin audio", l: { original: true, sin: true, reduccion: 0, retoque: 0 }, explica: "El video sale sin sonido, para ponerle música en HyperFrames. tomas.mp4 guarda el audio original nivelado: en Cortes la onda sirve para cortar." },
] as const;
const DB = [0, 3, 6, 9, 12, 15, 18, 24, 30, 40, 50, 70, 100]; // la barra va más fina donde más se nota
const cerca = (db: number) => DB.reduce((m, x, i) => (Math.abs(x - db) < Math.abs(DB[m] - db) ? i : m), 0);
const mismo = (a: Limpieza, b: Limpieza) => !!a.sin === !!b.sin && a.original === b.original && (a.original || (a.reduccion === b.reduccion && a.retoque === b.retoque));
const cual = (l: Limpieza) => PRESETS.find((p) => mismo(p.l, l));
const fuerte = PRESETS.find((p) => p.id === "fuerte")!.l;
const pct = (r: number) => `${Math.round(r * 100)} %`;
type Prueba = { desde: number; reduccion: number; retoque: number; ms: number };

export function Audio(props: Props) {
  const { paso, proyecto } = props;
  const ms = fechas(proyecto);
  const hayOriginal = ms.has("tomas-original.mp4");
  const v = (paso.valores ?? {}) as { preset?: string | null; reduccion_db?: number; retoque?: number };
  // Sin tomas-original.mp4, tomas.mp4 lo armó preparar.sh por chat: siempre con la limpieza fuerte.
  // preset sin números: lo escribió Claude por chat («suave», «fuerte», «original»).
  const aplicada: Limpieza | undefined = v.preset !== "original" && v.preset !== "sin" && typeof v.reduccion_db === "number" ? { original: false, reduccion: v.reduccion_db, retoque: v.retoque ?? 1 }
    : PRESETS.find((p) => p.id === v.preset)?.l ?? (!hayOriginal && ms.has("tomas.mp4") ? fuerte : undefined);
  const propuesta = PRESETS.find((p) => paso.propuesta?.toLowerCase().startsWith(p.id));
  // Lo que eligió en el Paso 1: sin audio, o música (que la limpieza se comería), parte del audio original.
  const modo = modoAudio(proyecto);
  const porModo = PRESETS.find((p) => p.id === (modo === "sin" ? "sin" : modo === "mixto" ? "original" : ""))?.l;
  const [l, setL] = useState<Limpieza>(aplicada ?? porModo ?? propuesta?.l ?? fuerte);
  const video = useRef<HTMLVideoElement>(null);
  const alDia = ms.has("tomas.mp4") && ms.get("tomas.mp4")! >= (ms.get("tomas-original.mp4") ?? 0);
  const igual = (a?: Limpieza) => !!a && mismo(a, l);
  // «Última»: lo último que aprobaste en la Mesa para esta marca. Si coincide con un preset, se marca ese.
  const [ultima, setUltima] = useState<Limpieza | null>(null);
  useEffect(() => { api<Limpieza | null>("/api/audio/ultimo").then(setUltima, () => setUltima(null)); }, [paso.estado]);
  const enPreset = ultima && cual(ultima);
  const opciones = [...PRESETS, ...(ultima && !enPreset ? [{ id: "ultima", nombre: "Última", l: ultima, explica: `La última que aprobaste en ${proyecto.marca}: ${ultima.sin ? "sin audio" : ultima.original ? "el audio original" : `${ultima.reduccion} dB de reducción y ${pct(ultima.retoque)} de retoque`}.` }] : [])];
  const preset = opciones.find((p) => mismo(p.l, l));

  // A/B: se pide al soltar una barra, 10 s alrededor de donde está el video.
  const [prueba, setPrueba] = useState<Prueba | null>(null);
  const [error, setError] = useState<string>();
  const proceso = proyecto.proceso?.paso === "audio-prueba" ? proyecto.proceso : undefined;
  const corriendo = proyecto.proceso?.estado === "corriendo";
  const corriendoRef = useRef(corriendo);
  corriendoRef.current = corriendo;
  const enEspera = useRef<Limpieza>(undefined); // soltaste una barra mientras se limpiaba otro tramo: va apenas termine
  const probar = (x: Limpieza = l, en?: number) => {
    if (x.original || !hayOriginal) return;
    if (corriendo) { enEspera.current = x; return; }
    const desde = en ?? Math.max(0, (video.current?.currentTime ?? 0) - 5);
    if (prueba && mismo({ ...prueba, original: false }, x) && Math.abs(prueba.desde - desde) < 0.5) return; // ya suena eso
    setError(undefined);
    // El aviso de que corre llega por eventos, un poco tarde: si el servidor está ocupado (423), queda en espera. Si acá no se
    // ve nada corriendo (un proceso cancelado que todavía se cierra), no va a llegar aviso: se reintenta en un momento.
    api("/api/audio/prueba", json("POST", { ...x, desde })).catch((e) =>
      e.status !== 423 ? setError(e.message) : corriendoRef.current ? (enEspera.current = x) : setTimeout(() => probar(x, en), 500));
  };
  useEffect(() => {
    api<Prueba | null>("/api/audio/prueba").then(setPrueba, () => setPrueba(null));
    if (!corriendo && enEspera.current) { probar(enEspera.current); enEspera.current = undefined; }
  }, [corriendo, proyecto.proceso?.desde]);

  // Sin audio (Paso 1): el reel sale mudo igual, no hay nada que limpiar ni elegir acá.
  if (paso.sobra)
    return (
      <Marco {...props} video={<Reproductor video={video} src={url(ms, ms.has("tomas.mp4") ? "tomas.mp4" : "tomas-original.mp4")} marcas={inicios(proyecto)} />}
        acciones={<button onClick={() => (location.hash = "tomas")} className="self-start rounded-[3px] border border-raya-fuerte px-3.5 py-1.5 text-[14px] text-papel hover:bg-cuadro">Cambiar el audio en el Paso 1</button>}>
        {null}
      </Marco>
    );

  return (
    <Marco {...props}
      video={<Reproductor video={video} src={url(ms, alDia ? "tomas.mp4" : "tomas-original.mp4")} marcas={inicios(proyecto)} />}
      acciones={<>
        {/* Sin tomas-original.mp4 (las preparó el agente por chat) no hay audio sin limpiar de donde partir: se dice y se lleva al Paso 1. */}
        <Accion paso={paso} proyecto={proyecto} titulo="Limpieza de voz" primario={!hayOriginal || !igual(aplicada) || !alDia || paso.estado === "desactualizado"}
          boton={!hayOriginal ? "Ir al Paso 1 a prepararlas" : preset ? `Aplicar «${preset.nombre}»` : "Aplicar este ajuste"}
          hacer={hayOriginal ? () => api("/api/audio", json("POST", l)) : async () => { location.hash = "tomas"; }}
          explica={hayOriginal
            ? <>Arma <span className="cifras text-papel">tomas.mp4</span> con {l.sin ? "el audio original nivelado (al final sale mudo)" : l.original ? "el audio original" : "la voz limpia"}, sin recomprimir el video. {l.original ? "Tarda unos segundos." : "Tarda un par de minutos."}
              {modo === "mixto" && !l.original && <span className="mt-1.5 block text-lapiz">Elegiste «Música y voz»: la limpieza saca la música junto con el ruido.</span>}
</>
            : <>Falta <span className="cifras text-papel">tomas-original.mp4</span>: el agente preparó las tomas por chat y dejó <span className="cifras text-papel">tomas.mp4</span> con la limpieza fuerte. Para elegir otra (o sin audio), preparalas en el Paso 1 con «Preparar las tomas».</>}
        />
        <Aprobar paso={paso} proyecto={proyecto} que="Aprobar el audio" listo={alDia} rehacer={preset ? `Aplicar «${preset.nombre}»` : "Aplicar este ajuste"} nota={alDia ? "Después sigue la transcripción." : "Se aprueba después de aplicar una limpieza sobre las tomas de ahora."} />
      </>}
    >
      <div role="radiogroup" aria-label="Punto de partida" className="grid grid-cols-[repeat(auto-fit,minmax(92px,1fr))] gap-2">
        {opciones.map((p) => {
          const activa = preset?.id === p.id;
          return (
            <button key={p.id} role="radio" aria-checked={activa} onClick={() => { setL(p.l); probar(p.l); }}
              className={`flex flex-col items-start gap-1 rounded-[3px] px-3.5 py-2.5 text-left transition-colors ${activa ? "bg-cuadro-vivo outline-2 outline-papel" : "bg-cuadro hover:bg-cuadro-vivo"}`}>
              <b className="cartel text-[26px]">{p.nombre}</b>
              <span className="text-[12px] text-gris">{igual(aplicada) && activa && alDia ? "en tomas.mp4" : propuesta?.id === p.id ? "propone el agente" : p.id === "ultima" ? (p.l.sin ? "sin audio" : p.l.original ? "original" : `${p.l.reduccion} dB · ${pct(p.l.retoque)}`) : activa && enPreset?.id === p.id ? "la última aprobada" : "\u00a0"}</span>
            </button>
          );
        })}
      </div>
      <p className="-mt-1 text-[14px] text-gris">{preset?.explica ?? <>A medida: {l.reduccion} dB de reducción y {pct(l.retoque)} de retoque.{igual(aplicada) && alDia && <span className="text-papel"> Está en tomas.mp4.</span>}</>}</p>

      <fieldset disabled={l.original || !hayOriginal} className="flex flex-col gap-4 disabled:opacity-40">
        <Barra nombre="Reducción de ruido" valor={l.original ? "—" : `${l.reduccion} dB`} min="nada" max="todo lo que puede"
          posicion={cerca(l.reduccion)} pasos={DB.length - 1} mover={(i) => setL({ ...l, original: false, reduccion: DB[i] })} soltar={() => probar()} />
        <Barra nombre="Retoque de la voz" valor={l.original ? "—" : pct(l.retoque)} min="sin pulir" max="el de siempre"
          posicion={Math.round(l.retoque * 20)} pasos={20} mover={(i) => setL({ ...l, original: false, retoque: i / 20 })} soltar={() => probar()} />
      </fieldset>

      <AB prueba={prueba} limpieza={l} hayOriginal={hayOriginal} proceso={proceso} probar={(en) => probar(l, en)} video={video} />
      {error && <p role="alert" className="text-[13px] text-lapiz">{error}</p>}
    </Marco>
  );
}

const TECLAS = /^(Arrow|Home$|End$|Page)/; // las que mueven una barra
function Barra({ nombre, valor, min, max, posicion, pasos, mover, soltar }: {
  nombre: string; valor: string; min: string; max: string; posicion: number; pasos: number; mover: (i: number) => void; soltar: () => void;
}) {
  const ultimo = useRef(soltar);
  ultimo.current = soltar;
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between text-[14px]"><span>{nombre}</span><span className="cifras text-[15px]">{valor}</span></span>
      <input type="range" min={0} max={pasos} step={1} value={posicion} aria-valuetext={valor}
        onChange={(e) => mover(Number(e.target.value))} onKeyUp={(e) => TECLAS.test(e.key) && soltar()}
        // Se suelta donde sea, también fuera de la barra; se llama al último soltar (con el valor que quedó).
        onPointerDown={() => addEventListener("pointerup", () => ultimo.current(), { once: true })}
        className="h-1.5 w-full cursor-pointer accent-[var(--color-papel)]" />
      <span className="flex justify-between text-[12px] text-gris"><span>{min}</span><span>{max}</span></span>
    </label>
  );
}

/** Los mismos 10 s sin limpiar (A) y limpios (B), sonando juntos: cambiar de lado es silenciar uno, así nunca se pierde el punto. */
function AB({ prueba, limpieza, hayOriginal, proceso, probar, video }: {
  prueba: Prueba | null; limpieza: Limpieza; hayOriginal: boolean; proceso?: Proyecto["proceso"]; probar: (en?: number) => void; video: RefObject<HTMLVideoElement | null>;
}) {
  const a = useRef<HTMLAudioElement>(null), b = useRef<HTMLAudioElement>(null);
  // El tramo de 10 s con más ruido de fondo, para comparar sin tener que buscarlo.
  const [ruido, setRuido] = useState<number | null>(null);
  useEffect(() => { if (hayOriginal) api<{ desde: number | null }>("/api/audio/ruido").then((r) => setRuido(r.desde), () => setRuido(null)); }, [hayOriginal]);
  const donde = (
    <span className="flex flex-wrap gap-2">
      <button onClick={() => probar()} className="rounded-[3px] border border-raya-fuerte px-2.5 py-1 text-[13px] hover:bg-cuadro-vivo">Probar donde está el video</button>
      {ruido !== null && <button onClick={() => probar(ruido)} className="rounded-[3px] border border-raya-fuerte px-2.5 py-1 text-[13px] hover:bg-cuadro-vivo">Probar donde hay más ruido (<span className="cifras">{reloj(ruido).slice(0, -3)}</span>)</button>}
    </span>
  );
  const [lado, setLado] = useState<"a" | "b">("b");
  const [andando, setAndando] = useState(false);
  const [t, setT] = useState(0);
  const vieja = prueba && (prueba.reduccion !== limpieza.reduccion || prueba.retoque !== limpieza.retoque);
  const elegir = (x: "a" | "b") => {
    setLado(x);
    if (a.current && b.current) { a.current.currentTime = b.current.currentTime; a.current.muted = x !== "a"; b.current.muted = x !== "b"; }
  };
  const alternar = () => {
    if (!a.current || !b.current) return;
    if (andando) { a.current.pause(); b.current.pause(); return; }
    video.current?.pause();
    a.current.currentTime = b.current.currentTime;
    void Promise.all([a.current.play(), b.current.play()]);
  };
  const tecla = useRef<(e: KeyboardEvent) => void>(undefined);
  tecla.current = (e) => {
    const k = e.key.toLowerCase();
    if ((k !== "a" && k !== "b") || e.metaKey || e.ctrlKey || (e.target as HTMLElement).closest("input, textarea, select") || !prueba) return;
    elegir(k);
  };
  useEffect(() => { const f = (e: KeyboardEvent) => tecla.current!(e); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);
  const src = (n: string) => `/api/archivo/trabajo/.mesa/prueba-${n}.wav?v=${prueba?.ms}`;
  const lados = [["a", "A", "sin limpiar"], ["b", "B", "limpia"]] as const;

  return (
    <section aria-label="Comparar 10 segundos" className="flex flex-col gap-3 rounded-md bg-tira p-4">
      <h2 className="flex items-baseline justify-between text-[13px] font-semibold text-gris">
        <span>Comparar 10 s</span>
        {prueba && <span className="cifras font-normal">{reloj(prueba.desde).slice(0, -3)} – {reloj(prueba.desde + 10).slice(0, -3)}</span>}
      </h2>
      {proceso?.estado === "corriendo" ? (
        <Proceso proceso={proceso} cancelar={() => void api("/api/cancelar", { method: "POST" })} />
      ) : prueba ? (
        <>
          <Resultado proceso={proceso} />
          <audio ref={a} key={`a${prueba.ms}`} src={src("a")} loop muted={lado !== "a"} preload="auto" />
          <audio ref={b} key={`b${prueba.ms}`} src={src("b")} loop muted={lado !== "b"} preload="auto" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPlay={() => setAndando(true)} onPause={() => setAndando(false)} onEmptied={() => setAndando(false)} />
          <div className="flex items-center gap-2">
            <button onClick={alternar} aria-label={andando ? "Pausa" : "Escuchar"} className="grid size-10 shrink-0 place-items-center rounded-[3px] bg-cuadro text-papel hover:bg-cuadro-vivo">
              {andando ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <div role="radiogroup" aria-label="Qué se escucha" className="grid flex-1 grid-cols-2 gap-1 rounded-[3px] bg-base p-1">
              {lados.map(([k, letra, txt]) => (
                <button key={k} role="radio" aria-checked={lado === k} onClick={() => elegir(k)} title={`Tecla ${letra}`}
                  className={`flex items-baseline justify-center gap-2 rounded-[2px] py-1.5 transition-colors ${lado === k ? "bg-papel text-base" : "text-gris hover:text-papel"}`}>
                  <b className="cartel text-[22px]">{letra}</b><span className="text-[13px]">{txt}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="h-[3px] overflow-hidden rounded-full bg-base"><div className="h-full bg-gris" style={{ width: `${(t / 10) * 100}%` }} /></div>
          {vieja
            ? <p className="text-[13px] text-gris">Lo que suena es el ajuste anterior ({prueba.reduccion} dB, {pct(prueba.retoque)}): probá este.</p>
            : <p className="text-[13px] text-gris">Los dos lados van a −20 LUFS, para que gane el sonido y no el volumen. Teclas A y B.</p>}
          {!limpieza.original && donde}
        </>
      ) : (
        <div className="flex flex-col gap-2.5 text-[14px] text-gris">
          <Resultado proceso={proceso} />
          {!hayOriginal ? "Hace falta tomas-original.mp4 (Paso 1)." : limpieza.sin ? "Sin audio no hay nada que comparar." : limpieza.original ? "Con el audio original no hay nada que comparar." : <>Se limpian 10 s y suenan al lado del original. También se prueba solo al soltar una barra.{donde}</>}
        </div>
      )}
    </section>
  );
}


// ——— Paso 3 Transcripción ———

export function Transcripcion(props: Props) {
  const { paso, proyecto } = props;
  const ms = fechas(proyecto);
  const [palabras, setPalabras] = useState<Palabra[]>();
  const [falla, setFalla] = useState<string>();
  const [suena, setSuena] = useState(-1); // la palabra que suena: cambia por palabra, no en cada cuadro
  const [sel, setSel] = useState<number>();
  const [texto, setTexto] = useState("");
  const [propio, setPropio] = useState(false);
  const [error, setError] = useState<string>();
  const video = useRef<HTMLVideoElement>(null);
  const version = ms.get("tomas.json");
  useEffect(() => {
    if (!version) return setPalabras(undefined);
    api<Palabra[]>("/api/palabras").then((p) => { setPalabras(p); setFalla(undefined); }, (e) => setFalla(e.message));
  }, [version]);

  const alTiempo = useCallback((t: number) => setSuena(palabras?.findIndex((w) => w.start <= t && t < w.end) ?? -1), [palabras]);
  const elegir = (i: number) => { setSel(i); setTexto(palabras![i].text); setPropio(false); setError(undefined); ir(video, palabras![i].start); };
  // Deshacer: cada corrección es {i, de, a}; deshacerla es escribir «de» donde ahora dice «a». Lo sumado a la marca queda.
  type Correccion = { i: number; de: string; a: string };
  const atras = useRef<Correccion[]>([]), adelante = useRef<Correccion[]>([]);
  const [errorHistoria, setErrorHistoria] = useState<string>();
  const corregir = (i: number, de: string, a: string, prop: boolean) => api("/api/transcripcion/palabra", json("PUT", { i, antes: de, texto: a, propio: prop }));
  const guardar = () => {
    if (sel === undefined || !palabras) return;
    const c = { i: sel, de: palabras[sel].text, a: texto.trim() };
    corregir(c.i, c.de, c.a, propio).then(() => { atras.current = [...atras.current.slice(-99), c]; adelante.current = []; setSel(undefined); }, (e) => setError(e.message));
  };
  const volver = (de: typeof atras, a: typeof atras, hacia: "de" | "a") => {
    const c = de.current.at(-1);
    if (!c) return;
    setErrorHistoria(undefined);
    corregir(c.i, hacia === "de" ? c.a : c.de, c[hacia], false).then(() => { de.current = de.current.slice(0, -1); a.current = [...a.current, c]; setSel(undefined); },
      (e) => { atras.current = []; adelante.current = []; setErrorHistoria(`No pude deshacer: ${e.message}`); }); // la transcripción cambió: el historial ya no vale
  };
  // Renglones: se corta en cada pausa de más de 0,6 s, como se habla.
  const renglones: number[][] = [];
  palabras?.forEach((w, i) => (i && w.start - palabras[i - 1].end < 0.6 ? renglones.at(-1)!.push(i) : renglones.push([i])));
  const alDia = !!version && version >= (ms.get("tomas.mp4") ?? 0);
  const sinVoz = modoAudio(proyecto) === "sin";

  return (
    <Marco {...props}
      video={<Reproductor video={video} alTiempo={alTiempo} src={url(ms, "tomas.mp4")} marcas={inicios(proyecto)} />}
      acciones={<>
        {sel !== undefined && palabras && (
          <form onSubmit={(e) => { e.preventDefault(); guardar(); }} className="flex flex-col gap-2.5 rounded-md bg-tira p-4">
            <h2 className="text-[13px] font-semibold text-gris">Corregir «{palabras[sel].text}» · <span className="cifras">{reloj(palabras[sel].start)}</span></h2>
            <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSel(undefined)} aria-label="Palabra corregida"
              className="rounded-[3px] border border-raya-fuerte bg-base px-3 py-2 text-[16px] outline-none focus:border-papel" />
            <label className="flex items-start gap-2 text-[14px] text-gris">
              <input type="checkbox" checked={propio} onChange={(e) => setPropio(e.target.checked)} className="mt-1 accent-[var(--color-lapiz)]" />
              <span>Es un nombre propio: sumarlo a las correcciones de {proyecto.marca}, así sale bien en la próxima transcripción.</span>
            </label>
            <div className="flex gap-2">
              <button disabled={!texto.trim() || texto.trim() === palabras[sel].text} className="rounded-[3px] bg-papel px-3.5 py-1.5 text-[14px] font-semibold text-base hover:bg-white disabled:opacity-40">Guardar</button>
              <button type="button" onClick={() => setSel(undefined)} className="rounded-[3px] px-3.5 py-1.5 text-[14px] text-gris hover:text-papel">Cancelar</button>
            </div>
            {error && <p role="alert" className="text-[13px] text-lapiz">{error}</p>}
          </form>
        )}
        {paso.sobra ? (
          // Sin audio: la transcripción es opcional, solo para cortar por palabras (no sale en el reel). No se aprueba.
          <Accion paso={paso} proyecto={proyecto} titulo="Opcional" puede={ms.has("tomas.mp4")} primario={false}
            boton={palabras?.length ? "Transcribir de nuevo" : "Transcribir igual con Parakeet"} hacer={() => api("/api/transcripcion", { method: "POST" })}
            explica={<>{palabras?.length ? "Las palabras sirven para cortar tocándolas en Cortes. Como el video sale mudo, no van de subtítulos." : "Sin transcripción, en Cortes se corta mirando la onda. Si alguien habla en las tomas, transcribir ayuda a encontrar los momentos."}
              {!!palabras?.length && <button disabled={proyecto.proceso?.estado === "corriendo"} onClick={() => void api("/api/transcripcion/sin", { method: "POST" })}
                className="mt-1.5 block text-[13px] underline decoration-raya-fuerte underline-offset-4 enabled:hover:text-papel disabled:opacity-40">Sacar la transcripción</button>}</>}
          />
        ) : sinVoz ? (
          <Accion paso={paso} proyecto={proyecto} titulo="Sin voz" puede={ms.has("tomas.mp4")} primario={!alDia || paso.estado === "desactualizado"}
            boton="Seguir sin transcripción" hacer={() => api("/api/transcripcion/sin", { method: "POST" })}
            explica={<>Elegiste «Sin audio» en el Paso 1: no hace falta transcribir. En Cortes se corta mirando la onda.
              <button onClick={() => void api("/api/transcripcion", { method: "POST" })} className="mt-1.5 block text-[13px] underline decoration-raya-fuerte underline-offset-4 hover:text-papel">Transcribir igual con Parakeet</button></>}
          />
        ) : (
          <Accion paso={paso} proyecto={proyecto} titulo="Parakeet" puede={ms.has("tomas.mp4")} primario={!alDia || paso.estado === "desactualizado"}
            boton={version ? "Transcribir de nuevo" : "Transcribir"} hacer={() => api("/api/transcripcion", { method: "POST" })}
            explica={<>
              {version ? "Volver a transcribir descarta lo que corregiste a mano, salvo los nombres propios que sumaste a la marca."
                : <>Transcribe <span className="cifras text-papel">tomas.mp4</span> palabra por palabra con las correcciones de {proyecto.marca}. Tarda unos segundos.</>}
              <button disabled={!ms.has("tomas.mp4") || proyecto.proceso?.estado === "corriendo"} onClick={() => void api("/api/transcripcion/sin", { method: "POST" })}
                className="mt-1.5 block text-[13px] underline decoration-raya-fuerte underline-offset-4 enabled:hover:text-papel disabled:opacity-40">No tiene voz: seguir sin transcripción</button>
            </>}
          />
        )}
        {!paso.sobra && <Aprobar paso={paso} proyecto={proyecto} que="Aprobar la transcripción" listo={alDia} rehacer="Transcribir de nuevo" nota={alDia ? "Después siguen los cortes." : "Se aprueba después de transcribir el audio de ahora."} />}
      </>}
    >
      {palabras ? (
        <>
          {palabras.length ? (
            <div className="flex items-baseline gap-1">
              <p className="mr-auto text-[15px] text-gris"><span className="cifras text-[22px] text-papel">{palabras.length}</span> palabras · tocá una para escucharla y corregirla.</p>
              <Historial puede={[atras.current.length > 0, adelante.current.length > 0]} deshacer={() => volver(atras, adelante, "de")} rehacer={() => volver(adelante, atras, "a")} />
            </div>
          ) : (
            <div role="status" className="flex max-w-[62ch] flex-col gap-1 border-l-2 border-lapiz pl-3">
              <p className="text-[16px]">No se detectaron palabras en este video.</p>
              <p className="text-[14px] text-gris">{(paso.valores as { sin?: boolean } | undefined)?.sin ? "Seguiste sin transcripción: aprobalo así y en Cortes se corta mirando la onda." : "Si tiene voz, escuchalo y transcribí de nuevo: la detección puede fallar. Si no tiene (música, imágenes), aprobalo así y en Cortes se corta sobre la onda."}</p>
            </div>
          )}
          {errorHistoria && <p role="alert" className="text-[13px] text-lapiz">{errorHistoria}</p>}
          <div className="min-h-0 overflow-y-auto pr-1 text-[17px] leading-[1.75]">
            {renglones.map((r) => (
              <p key={r[0]} className="grid grid-cols-[64px_1fr] gap-3 border-t border-raya py-1.5">
                <button onClick={() => ir(video, palabras[r[0]].start)} className="cifras self-start pt-[5px] text-left text-[12.5px] text-gris hover:text-papel">{reloj(palabras[r[0]].start).slice(0, -3)}</button>
                <span>
                  {r.map((i) => {
                    const w = palabras[i];
                    return (
                      <span key={i}>
                        <button onClick={() => elegir(i)}
                          className={`-mx-[2px] rounded-[2px] px-[2px] transition-colors hover:bg-cuadro-vivo ${sel === i ? "bg-papel text-base hover:bg-papel" : suena === i ? "bg-cuadro-vivo" : ""}`}>
                          {w.text}
                        </button>{" "}
                      </span>
                    );
                  })}
                </span>
              </p>
            ))}
          </div>
        </>
      ) : (
        <p className="text-[15px] text-gris">{falla ?? <>Todavía no hay transcripción: transcribí <span className="cifras text-papel">tomas.mp4</span> con el botón de la derecha.</>}</p>
      )}
    </Marco>
  );
}
