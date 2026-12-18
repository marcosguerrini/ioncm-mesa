import { useCallback, useEffect, useId, useRef, useState } from "react";

import type { Estado, Proyecto } from "../../server/pasos";
import { Cortes } from "./Cortes";
import { Audio, ESTADO, Tomas, Transcripcion } from "./Pasos";
import { Color } from "./Color";
import { HyperFrames } from "./HyperFrames";
import { Atajos } from "./Atajos";
import { Proyectos } from "./Proyectos";
import { ChevronDown } from "lucide-react";
import { reloj } from "./api";

const PANTALLA = { tomas: Tomas, audio: Audio, transcripcion: Transcripcion, cortes: Cortes, color: Color, hyperframes: HyperFrames };

type Paso = Proyecto["pasos"][number];


const peso = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const hora = (d: Date) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export function App() {
  const [proyecto, setProyecto] = useState<Proyecto>();
  const [falla, setFalla] = useState<string>();
  const [vivo, setVivo] = useState(false);
  const [actualizado, setActualizado] = useState<Date>();
  const [actual, setActual] = useState(() => location.hash.slice(1) || "tomas");
  const [ayuda, setAyuda] = useState(false);
  const [cambiando, setCambiando] = useState(false);

  const ultimo = useRef(0);
  const cargar = useCallback(async () => {
    const n = ++ultimo.current; // una respuesta vieja que llega tarde no pisa a una nueva
    try {
      const r = await fetch("/api/proyecto");
      if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
      const datos = await r.json();
      if (n !== ultimo.current) return;
      setProyecto(datos);
      setActualizado(new Date());
      setFalla(undefined);
    } catch (e) {
      setFalla((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void cargar();
    const ev = new EventSource("/api/eventos");
    ev.onopen = () => { setVivo(true); void cargar(); };
    ev.onerror = () => setVivo(false);
    ev.addEventListener("cambio", () => void cargar());
    return () => ev.close();
  }, [cargar]);

  useEffect(() => {
    const ir = () => setActual(location.hash.slice(1) || "tomas");
    addEventListener("hashchange", ir);
    return () => removeEventListener("hashchange", ir);
  }, []);

  const pasos = proyecto?.pasos ?? [];
  const elegir = (id: string) => { setActual(id); history.replaceState(null, "", `#${id}`); };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // Las flechas son del video en todos los pasos; los pasos van con los números y con [ ].
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || t.isContentEditable || t.closest("input:not([data-tiempo]), textarea, select")) return;
      const i = pasos.findIndex((p) => p.id === actual);
      const n = Number(e.key);
      if (e.key === "?") setAyuda((a) => !a);
      else if (n >= 1 && n <= pasos.length) elegir(pasos[n - 1].id);
      else if (e.key === "]" && i < pasos.length - 1) elegir(pasos[i + 1].id);
      else if (e.key === "[" && i > 0) elegir(pasos[i - 1].id);
    };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  });

  usarTitulo(proyecto);

  if (!proyecto) {
    return (
      <div className="grid h-screen place-items-center text-gris">
        {falla ? <p>No pude conectar con la Mesa ({falla}). ¿Sigue corriendo <span className="cifras">bun run mesa</span>?</p> : <p>Abriendo el proyecto…</p>}
      </div>
    );
  }

  const paso = pasos.find((p) => p.id === actual) ?? pasos[0];
  const Pantalla = PANTALLA[paso.id as keyof typeof PANTALLA] ?? Hoja;
  return (
    <div className="flex h-screen min-h-[620px] min-w-[1180px] flex-col overflow-hidden">
      <Encabezado proyecto={proyecto} vivo={vivo} actualizado={actualizado} ayuda={() => setAyuda(true)} proyectos={() => setCambiando(true)} />
      <Proyectos proyecto={proyecto} abierto={cambiando} cerrar={() => setCambiando(false)} />
      <Atajos paso={paso.id} abierto={ayuda} cerrar={() => setAyuda(false)} />
      {proyecto.error && (
        <p role="alert" className="border-b border-lapiz/40 bg-lapiz-tinta px-6 py-2.5 text-sm text-papel">
          <b className="text-lapiz">No pude leer trabajo/pasos.json.</b> {proyecto.error}. Muestro todo pendiente hasta que se arregle.
        </p>
      )}
      <Tira pasos={pasos} actual={paso.id} elegir={elegir} />
      <Pantalla key={paso.id} paso={paso} indice={pasos.indexOf(paso)} proyecto={proyecto} />
    </div>
  );
}

/** El título de la pestaña cuenta el proceso que corre y, si terminó mientras mirabas otra pestaña, cómo terminó. */
function usarTitulo(proyecto?: Proyecto) {
  const p = proyecto?.proceso;
  const [, setSeg] = useState(0);
  const [aviso, setAviso] = useState<string>();
  const antes = useRef(p?.estado);
  useEffect(() => {
    if (antes.current === "corriendo" && p && p.estado !== "corriendo" && document.hidden)
      setAviso(p.estado === "listo" ? "✓ Listo" : p.estado === "falló" ? "✕ Falló" : undefined);
    antes.current = p?.estado;
  }, [p?.estado, p]);
  useEffect(() => {
    if (p?.estado !== "corriendo") return;
    const i = setInterval(() => setSeg((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, [p?.estado]);
  useEffect(() => {
    const volver = () => !document.hidden && setAviso(undefined);
    addEventListener("visibilitychange", volver);
    return () => removeEventListener("visibilitychange", volver);
  }, []);
  const base = proyecto ? `${proyecto.nombre} · ionCM Mesa` : "ionCM Mesa";
  document.title = p?.estado === "corriendo" ? `${p.etapas[p.etapa]}… ${reloj((Date.now() - p.desde) / 1000).slice(0, -3)} · ${base}` : aviso ? `${aviso} · ${base}` : base;
}

function Encabezado({ proyecto, vivo, actualizado, ayuda, proyectos }: { proyecto: Proyecto; vivo: boolean; actualizado?: Date; ayuda: () => void; proyectos: () => void }) {
  return (
    <header className="flex h-[52px] shrink-0 items-center bajo:h-10 gap-5 border-b border-raya px-6">
      <b className="text-[15px] font-bold tracking-[0.01em]">ionCM Mesa</b>
      <span className="h-4 w-px bg-raya-fuerte" />
      <button onClick={proyectos} title={`${proyecto.carpeta}\nCambiar de proyecto`} aria-haspopup="dialog" aria-label={`Cambiar de proyecto (abierto: ${proyecto.nombre}, ${proyecto.marca})`}
        className="-mx-2 flex min-w-0 items-center gap-2 rounded-[3px] px-2 py-1 hover:bg-cuadro">
        <span className="truncate font-semibold">{proyecto.nombre}</span>
        <span className="text-gris">{proyecto.marca}</span>
        <ChevronDown size={14} className="shrink-0 text-gris" />
      </button>
      <span className="ml-auto flex items-center gap-2 text-[13px] text-gris" aria-live="polite">
        <span className={`size-2 rounded-full ${vivo ? "bg-papel" : "bg-tenue"}`} />
        {vivo ? "En vivo con trabajo/" : "Reconectando…"}
        {actualizado && <span className="cifras">{hora(actualizado)}</span>}
      </span>
      <button onClick={ayuda} title="Atajos y gestos (?)" className="rounded-[3px] border border-raya-fuerte px-2.5 py-1 text-[13px] text-gris hover:bg-cuadro hover:text-papel">Atajos <span className="cifras">?</span></button>
    </header>
  );
}

function Tira({ pasos, actual, elegir }: { pasos: Paso[]; actual: string; elegir: (id: string) => void }) {
  return (
    <nav aria-label="Pasos" className="tira relative shrink-0 border-b border-raya bg-tira px-6 py-[18px] bajo:py-[13px]">
      <ol className="grid gap-3" style={{ gridTemplateColumns: `repeat(${pasos.length}, 1fr)` }}>
        {pasos.map((p, i) => {
          const vivo = p.id === actual;
          return (
            <li key={p.id}>
              <button
                onClick={() => elegir(p.id)}
                aria-current={vivo ? "step" : undefined}
                className={`group relative flex h-[88px] w-full flex-col justify-between bajo:h-11 bajo:flex-row bajo:items-center bajo:justify-start bajo:gap-3 bajo:py-1.5 rounded-[3px] px-3.5 py-2.5 text-left transition-colors duration-150 ${
                  vivo ? "bg-cuadro-vivo shadow-[inset_0_0_28px_rgb(242_240_234/0.07)] outline-2 outline-papel" : "bg-cuadro hover:bg-cuadro-vivo"
                } ${p.sobra && !vivo ? "opacity-50 hover:opacity-100" : ""}`}
              >
                <span className="flex items-baseline justify-between bajo:contents">
                  <span className={`cartel text-[30px] bajo:text-[24px] ${vivo ? "text-papel" : "text-tenue"}`}>{i + 1}</span>
                  {p.ok && <span className="text-[11.5px] text-gris bajo:hidden">{p.ok}</span>}
                </span>
                <span>
                  <b className="block text-[15px] font-semibold leading-tight bajo:text-[14px]">{p.nombre}</b>
                  <small className={`block text-[12.5px] leading-tight ${p.estado === "desactualizado" && !p.sobra ? "text-lapiz" : "text-gris"}`}>{p.sobra ? "No hace falta" : ESTADO[p.estado]}</small>
                </span>
                {p.estado === "aprobado" && !p.sobra && <Circulo />}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Las cifras de un texto en tabulares («1:03», «8,3», «−20»); la unidad queda en la letra del texto. */
function conCifras(texto: string) {
  return texto.split(/(−?\d+(?:[:.,]\d+)*)/).map((t, i) => (i % 2 ? <span key={i} className="cifras text-[0.92em]">{t}</span> : t));
}

/** Círculo de lápiz graso alrededor de un cuadro aprobado. Se dibuja al tamaño real del cuadro: estirar el SVG
 *  rompe el trazo animado en Chrome. */
function Circulo() {
  const ref = useRef<SVGSVGElement>(null);
  const cera = useId();
  const [t, setT] = useState<[number, number]>();
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setT([e.contentRect.width, e.contentRect.height]));
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  const [w, h] = t ?? [0, 0];
  const x = (f: number) => (f * w).toFixed(1), y = (f: number) => (f * h).toFixed(1);
  return (
    <svg ref={ref} aria-hidden className="pointer-events-none absolute -inset-2 h-[calc(100%+16px)] w-[calc(100%+16px)] overflow-visible">
      <filter id={cera}>
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={3} />
        <feDisplacementMap in="SourceGraphic" scale={2.2} />
      </filter>
      {t && (
        <path filter={`url(#${cera})`}
          className="trazo" pathLength={1} fill="none" stroke="var(--color-lapiz)" strokeWidth={2.6} strokeLinecap="round"
          d={`M${x(0.17)} ${y(0.08)} C${x(0.45)} ${y(-0.02)} ${x(0.9)} ${y(0)} ${x(0.97)} ${y(0.3)} C${x(1.02)} ${y(0.58)} ${x(0.86)} ${y(0.95)} ${x(0.5)} ${y(0.97)} C${x(0.18)} ${y(0.99)} ${x(0.01)} ${y(0.8)} ${x(0.03)} ${y(0.48)} C${x(0.05)} ${y(0.2)} ${x(0.28)} ${y(0.05)} ${x(0.62)} ${y(0.07)}`}
        />
      )}
    </svg>
  );
}

function Hoja({ paso, indice, proyecto }: { paso: Paso; indice: number; proyecto: Proyecto }) {
  const d = paso;
  const hay = new Map(proyecto.archivos.map((a) => [a.nombre, a.bytes]));
  const version = new Map(proyecto.archivos.map((a) => [a.nombre, a.ms]));
  const video = d.video.find((v) => hay.has(v));
  const cambios = proyecto.cambios.filter((c) => c.paso === paso.id).reverse();

  return (
    <main className="grid min-h-0 flex-1 grid-cols-[minmax(340px,1fr)_fit-content(30%)_minmax(320px,1fr)] gap-8 px-6 py-6 bajo:py-3">
      <section className="flex min-h-0 flex-col gap-5 overflow-y-auto pr-1 bajo:gap-3">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <h1 className="cartel text-[56px] 2xl:text-[72px]">{paso.nombre}</h1>
          <span className="pb-1.5 text-[14px] text-gris bajo:hidden">Paso {indice + 1} de {proyecto.pasos.length}</span>
        </div>
        <p className="max-w-[62ch] text-[17px] text-papel/90">{conCifras(d.hace)}</p>
        {d.ok && <p className="-mt-2 max-w-[62ch] text-[14px] text-gris">Es tu {d.ok}: sin tu OK el video no sigue al paso siguiente.</p>}

        <div>
          <h2 className="mb-2 text-[13px] font-semibold text-gris">En trabajo/</h2>
          <ul>
            {d.archivos.map((opciones) => {
              const alt = typeof opciones === "string" ? [opciones] : opciones;
              const a = alt.find((x) => hay.has(x)) ?? alt[0];
              return (
                <li key={a} className="flex items-center justify-between border-t border-raya py-2.5 text-[14px]">
                  <span className={`cifras ${hay.has(a) ? "text-papel" : "text-gris"}`}>{a}</span>
                  <span className="cifras text-[12.5px] text-gris">{hay.has(a) ? peso(hay.get(a)!) : "todavía no está"}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-md border border-dashed border-raya-fuerte px-5 py-4">
          <h2 className="mb-2 text-[13px] font-semibold text-gris">Lo que vas a poder hacer acá</h2>
          <ul className="flex flex-col gap-1.5 text-[14px] text-papel/80">
            {d.tocar.map((t) => <li key={t}>{conCifras(t)}</li>)}
          </ul>
        </div>
      </section>

      <section aria-label="Video" className="flex aspect-[9/16] h-full min-h-0 items-center justify-center justify-self-center rounded-md bg-neutro p-3">
        {video ? (
          <video key={`${video}${version.get(video)}`} src={`/api/archivo/trabajo/${video}?v=${version.get(video)}`} controls preload="metadata" className="max-h-full max-w-full rounded-[3px] bg-base" />
        ) : (
          <div className="flex aspect-[9/16] max-h-full w-full max-w-[340px] flex-col items-center justify-center gap-2 rounded-[3px] bg-base/60 px-6 text-center text-sm text-gris">
            <span className="cartel text-[22px] text-tenue">Sin video</span>
            {d.video.length ? `Aparece cuando exista ${d.video.at(-1)}.` : "Este paso muestra la vista previa de HyperFrames."}
          </div>
        )}
      </section>

      <aside aria-label="Propuesta del agente de IA" className="flex min-h-0 flex-col gap-4 overflow-y-auto">
        <h2 className="text-[13px] font-semibold text-gris">Propuesta del agente de IA</h2>
        {paso.propuesta ? (
          <>
            <p className="text-[17px] leading-snug">{conCifras(paso.propuesta)}</p>
            {paso.motivos.length > 0 && (
              <ul>
                {paso.motivos.map((m, i) => (
                  <li key={i} className="border-t border-raya py-2.5 text-[14px] leading-snug text-papel/90">{conCifras(m)}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-[15px] leading-relaxed text-gris">
            El agente de IA todavía no propuso este paso. Pedíselo por chat, por ejemplo: <span className="text-papel">«{d.pedido}»</span>, y aparece acá solo.
          </p>
        )}
        <p className="text-[13px] text-gris">Estado: <span className={paso.estado === "desactualizado" ? "text-lapiz" : "text-papel"}>{ESTADO[paso.estado]}</span></p>

        <div className="mt-auto flex flex-col gap-4">
          {cambios.length > 0 && (
            <div>
              <h2 className="mb-2 text-[13px] font-semibold text-gris">Cambios</h2>
              <ul>
                {cambios.map((c, i) => (
                  <li key={i} className="grid grid-cols-[auto_1fr] gap-3 border-t border-raya py-2 text-[13px]">
                    <span className="cifras text-gris">{c.cuando.slice(11, 16) || c.cuando}</span>
                    <span>{c.que} <span className="text-gris">· {c.quien}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(paso.estado === "propuesto" || paso.estado === "cambiado") && (
            <p className="rounded-md bg-tira px-4 py-3 text-[14px] leading-snug text-gris">
              Para aprobarlo, por ahora decíselo al agente por chat: <span className="text-papel">«aprobá {paso.nombre.toLowerCase()}»</span>.
            </p>
          )}
        </div>
      </aside>
    </main>
  );
}
