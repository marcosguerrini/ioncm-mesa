import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Magnet, Maximize2, Pause, Play, Redo2, Scissors, StickyNote, Undo2, X, ZoomIn, ZoomOut } from "lucide-react";

import type { Proyecto } from "../../server/pasos";
import { api, json, reloj } from "./api";
import { siguiente } from "./Pasos";
import { Proceso, Resultado } from "./Proceso";
import { alternar as alternarVideo, JKL, transporte } from "./transporte";
import { acortarPausas, iman as imanar, silencios, aRadio, deRadio, CUADRO, duracion, huecos, linea1, minutos, motivosPara, hastaSilencio, hayVoz, moverBorde, pasarVoz, palabraQueda, POR_SEGUNDO, umbralVoz, quitar, rangoPalabra, sumar, type Motivo, type Palabra, type Tramo } from "./tramos";

type Paso = Proyecto["pasos"][number];
type Datos = { palabras: Palabra[]; cortes: { tramos: Tramo[]; motivos: Motivo[] } | null; dur: number };
type Borde = { i: number; lado: 0 | 1 };
type Estado = { tramos: Tramo[]; motivos: Motivo[] };
/** Lo que va a cortes.txt, para saber si lo que llega del archivo es distinto de lo que hay en pantalla. */
const firma = (c: { tramos: Tramo[]; motivos: Motivo[] }) => [linea1(c.tramos), ...c.motivos.map((m) => `${linea1([[m.a, m.b]])} ${m.texto}`)].join("\n");
type Nota = { t: number; texto: string };
type Zoom = "mas" | "menos" | "todo";
type Modo = "corte" | "todo" | "radio"; // qué se escucha: las tomas salteando lo que sale, las tomas enteras o radio.mp4

const seg = (t: number) => t.toFixed(2).replace(".", ",");
const SIN_ACORTAR = 1.6; // la barra de pausas al máximo: no acorta nada


export function Cortes({ paso, proyecto }: { paso: Paso; proyecto: Proyecto }) {
  const ms = new Map(proyecto.archivos.map((a) => [a.nombre, a.ms]));
  const [palabras, setPalabras] = useState<Palabra[]>();
  const [picos, setPicos] = useState<number[]>([]);
  const [tramos, setTramos] = useState<Tramo[]>([]);
  const [motivos, setMotivos] = useState<Motivo[]>([]);
  const [falla, setFalla] = useState<string>();
  const [sel, setSel] = useState<Borde>();
  const [modo, setModo] = useState<Modo>("corte");
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [andando, setAndando] = useState(false);
  const [alto, setAlto] = useState(() => Number(localStorage.getItem("mesa-alto-texto")) || 120); // alto de la transcripción
  useEffect(() => localStorage.setItem("mesa-alto-texto", String(alto)), [alto]);
  const video = useRef<HTMLVideoElement>(null);
  const guardando = useRef<Timer>(undefined);
  const enPantalla = useRef({ tramos, motivos });
  enPantalla.current = { tramos, motivos };

  // Se relee cuando cambia cortes.txt o tomas.json (lo escriba Claude o la Mesa) y al terminar de guardar, por si Claude
  // escribió mientras tanto. Sin cortes.txt, queda todo.
  const leer = useCallback(() => {
    if (guardando.current) return;
    api<Datos>("/api/cortes").then((d) => {
      setPalabras(d.palabras);
      const fin = d.palabras.length ? Math.min(d.palabras.at(-1)!.end + 0.5, d.dur || Infinity) : d.dur; // sin palabras, queda todo
      const c = d.cortes ?? { tramos: [[0, fin]] as Tramo[], motivos: [] };
      // Lo que acaba de guardar la Mesa vuelve igual: solo un cambio de afuera suelta el borde elegido.
      if (firma(c) !== firma(enPantalla.current)) { setTramos(c.tramos); setMotivos(c.motivos); setSel(undefined); atras.current = []; adelante.current = []; }
    }, (e) => setFalla(e.message));
  }, []);
  const version = `${ms.get("cortes.txt")}-${ms.get("tomas.json")}`;
  useEffect(leer, [version, leer]);
  const versionVideo = ms.get("tomas.mp4");
  useEffect(() => { api<number[]>("/api/onda").then(setPicos, (e) => setFalla(e.message)); }, [versionVideo]);

  const total = dur || (palabras?.at(-1)?.end ?? 0) + 0.5;
  const salen = useMemo(() => huecos(tramos, total), [tramos, total]);
  const motivo = (a: number, b: number) => motivos.find((m) => m.a < b && m.b > a)?.texto;

  /** Deshacer y rehacer: lo que hizo la Mesa en esta pantalla. Un cambio de afuera (Claude por chat) vacía el historial. */
  const atras = useRef<Estado[]>([]);
  const adelante = useRef<Estado[]>([]);

  /** Cambia los tramos en pantalla al instante y los guarda en cortes.txt un momento después. */
  const cambiar = useCallback((nuevos: Tramo[], nuevo?: Motivo | Motivo[]) => {
    if (!nuevos.length) return setFalla("Tiene que quedar al menos una palabra.");
    atras.current = [...atras.current.slice(-99), enPantalla.current];
    adelante.current = [];
    poner(nuevos, motivosPara(nuevos, total, motivos, nuevo ? [nuevo].flat() : []));
  }, [total, motivos]); // poner solo usa refs, setters y leer, que no cambian
  const volver = (de: typeof atras, a: typeof atras) => {
    const e = de.current.at(-1);
    if (!e) return;
    de.current = de.current.slice(0, -1);
    a.current = [...a.current, enPantalla.current];
    poner(e.tramos, e.motivos);
    setPausa(SIN_ACORTAR); setAhorro([]);
  };
  const deshacer = () => volver(atras, adelante);
  const rehacer = () => volver(adelante, atras);
  const recuperar = (a: number, b: number) => cambiar(sumar(tramos, a, b));

  // Acortar pausas: la barra prueba en vivo desde los cortes de cuando se la tocó; todo el ajuste es un solo deshacer.
  const quietos = useMemo(() => (picos.length ? silencios(picos, umbralVoz(picos)) : []), [picos]);
  const [pausa, setPausa] = useState(SIN_ACORTAR);
  const [ahorro, setAhorro] = useState<Tramo[]>([]); // lo que sacó la barra la última vez
  const basePausa = useRef<Estado>(undefined);
  const empezarPausa = () => {
    if (basePausa.current) return;
    basePausa.current = enPantalla.current;
    atras.current = [...atras.current.slice(-99), enPantalla.current];
    adelante.current = [];
  };
  const acortar = (max: number) => {
    setPausa(max);
    const base = basePausa.current;
    if (!base) return;
    const { tramos: n, sacado } = max >= SIN_ACORTAR ? { tramos: base.tramos, sacado: [] } : acortarPausas(base.tramos, quietos, max);
    setAhorro(sacado);
    poner(n, motivosPara(n, total, base.motivos, sacado.map(([a, b]) => ({ a, b, texto: "pausa acortada" }))));
  };

  // El imán: los bordes y los tramos marcados se pegan a silencios y a bordes de palabras. N lo apaga; Alt, mientras se arrastra.
  const [conIman, setConIman] = useState(() => localStorage.getItem("mesa-iman") !== "no");
  useEffect(() => localStorage.setItem("mesa-iman", conIman ? "si" : "no"), [conIman]);
  const puntos = useMemo(() => [...quietos.flat(), ...(palabras ?? []).flatMap((w) => [w.start, w.end])].sort((a, b) => a - b), [quietos, palabras]);

  // Notas para el agente: M en cualquier momento; quedan en pasos.json y el agente las lee antes de proponer.
  const guardadas = ((paso.valores ?? {}) as { notas?: Nota[] }).notas;
  const [notas, setNotas] = useState<Nota[]>(guardadas ?? []);
  useEffect(() => setNotas(guardadas ?? []), [JSON.stringify(guardadas)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [nueva, setNueva] = useState<number>(); // escribiendo una nota en ese tiempo
  const guardarNotas = (n: Nota[]) => {
    setNotas(n);
    api("/api/cortes/notas", json("PUT", { notas: n })).catch((e) => setFalla(`No pude guardar la nota: ${e.message}`));
  };
  const zoom = useRef<(z: Zoom) => void>(undefined);

  function poner(nuevos: Tramo[], m: Motivo[]) {
    if (nuevos.length !== enPantalla.current.tramos.length) setSel(undefined); // los índices de los bordes cambiaron
    setTramos(nuevos);
    setMotivos(m);
    clearTimeout(guardando.current);
    guardando.current = setTimeout(() => {
      api("/api/cortes", json("PUT", { tramos: nuevos, motivos: m }))
        .then(() => setFalla(undefined), (e) => setFalla(`No pude guardar cortes.txt: ${e.message}`))
        .finally(() => { guardando.current = undefined; leer(); });
    }, 350);
  }

  /** Saca o recupera la palabra i; con Mayús, todas desde la última que se tocó. Lo decide la palabra tocada. */
  const ultimaTocada = useRef<number>(undefined);
  /** Devuelve false si tocarla no cambiaría lo que se oye (los tiempos del texto no coinciden con el sonido): ahí pregunta Texto. */
  const tocarPalabra = (i: number, tramo: boolean): boolean => {
    if (!palabras) return true;
    const desde = tramo && ultimaTocada.current !== undefined ? Math.min(i, ultimaTocada.current) : i;
    const hasta = tramo && ultimaTocada.current !== undefined ? Math.max(i, ultimaTocada.current) : i;
    ultimaTocada.current = i;
    const [a] = rangoPalabra(palabras, desde), [, b] = rangoPalabra(palabras, hasta);
    const queda = palabraQueda(tramos, palabras[i], picos);
    const nuevos = queda ? quitar(tramos, a, b) : sumar(tramos, a, b);
    if (!tramo && nuevos.length && palabraQueda(nuevos, palabras[i], picos) === queda) return false;
    if (queda) cortar(a, b); else cambiar(nuevos);
    return true;
  };
  const cortar = (a: number, b: number) => cambiar(quitar(tramos, a, b), { a, b, texto: "la sacaste vos" });

  const irVideo = (x: number) => { const v = video.current; if (v) { v.currentTime = Math.max(0, Math.min(v.duration || total, x)); setT(v.currentTime); } };
  const ir = (x: number) => irVideo(modo === "radio" ? aRadio(tramos, x) : x); // x siempre en el tiempo de las tomas
  const pausar = () => video.current?.pause();
  const alternar = () => { hasta.current = undefined; alternarVideo(video.current); };
  /** Escucha de `desde` a `hasta` (tiempo de las tomas) salteando lo que sale, y frena sola: así se revisa un corte. */
  const hasta = useRef<number>(undefined);
  const escucharEntre = (desde: number, fin: number) => {
    if (modo === "todo") setModo("corte"); // mismo video: solo cambia que se saltea lo que sale
    ir(Math.max(0, desde));
    hasta.current = fin;
    const v = video.current;
    if (v) { v.playbackRate = 1; void v.play(); }
  };
  const escucharCorte = (a: number, b: number) => escucharEntre(a - 2, b + 2);
  /** El tiempo del cabezal en las tomas, también escuchando radio.mp4. */
  const enTomas = () => (modo === "radio" ? deRadio(tramos, t) : t);
  const pasoCuadro = (d: number) => { pausar(); irVideo((video.current?.currentTime ?? 0) + d * CUADRO); };
  const elegirBorde = (b: Borde | undefined) => { setSel(b); if (b) { pausar(); ir(tramos[b.i][b.lado]); } };
  const empujar = (cuadros: number) => {
    if (!sel || !tramos[sel.i]) return;
    const x = tramos[sel.i][sel.lado] + cuadros * CUADRO;
    const n = moverBorde(tramos, sel.i, sel.lado, x, total);
    cambiar(n);
    if (n.length === tramos.length) ir(n[sel.i][sel.lado]);
  };

  // Reproducción: con «con cortes» saltea lo que sale, así cada ajuste se oye al instante sin renderizar.
  useEffect(() => {
    const v = video.current;
    if (!v || !andando) return;
    let id = 0;
    const cuadro = () => {
      if (hasta.current !== undefined && v.currentTime >= (modo === "radio" ? aRadio(tramos, hasta.current) : hasta.current)) { hasta.current = undefined; v.pause(); }
      if (modo === "corte" && !tramos.some(([a, b]) => a <= v.currentTime && v.currentTime < b)) {
        const sig = tramos.find(([a]) => a > v.currentTime);
        if (sig) v.currentTime = sig[0]; else v.pause();
      }
      setT(v.currentTime);
      id = v.requestVideoFrameCallback(cuadro);
    };
    id = v.requestVideoFrameCallback(cuadro);
    return () => v.cancelVideoFrameCallback(id);
  }, [andando, modo, tramos]);

  // Teclado: espacio reproduce; ← → un cuadro (con un borde elegido, lo mueven); Mayús ×10; Esc suelta el borde.
  const tecla = useRef<(e: KeyboardEvent) => void>(undefined);
  tecla.current = (e) => {
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [role=separator]")) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") { e.preventDefault(); return e.shiftKey ? rehacer() : deshacer(); }
    // Zoom de la onda: ⌘+ y ⌘− (no los del navegador), ⇧Z vuelve a ver todo.
    if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+" || e.key === "-")) { e.preventDefault(); return zoom.current?.(e.key === "-" ? "menos" : "mas"); }
    if (e.shiftKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "z") { e.preventDefault(); return zoom.current?.("todo"); }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const d = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1);
    if (e.key === " ") alternar(); // también con una palabra enfocada: no la saca
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") sel ? empujar(d) : pasoCuadro(d);
    else if (e.key === "Escape" && sel) setSel(undefined);
    else if (e.key.toLowerCase() === "m" && !e.shiftKey) { pausar(); setNueva(enTomas()); }
    else if (e.key.toLowerCase() === "n" && !e.shiftKey) setConIman((x) => !x);
    else if (JKL.has(e.key.toLowerCase()) && !e.shiftKey && video.current) { hasta.current = undefined; transporte(video.current, e.key.toLowerCase()); }
    else if (e.key === "/" && salen.length) {
      // El corte más cercano al cabezal
      const x = enTomas(), [a, b] = salen.reduce((m, h) => (Math.min(Math.abs(h[0] - x), Math.abs(h[1] - x)) < Math.min(Math.abs(m[0] - x), Math.abs(m[1] - x)) ? h : m));
      escucharCorte(a, b);
    }
    else return;
    e.preventDefault(); // la Mesa no cambia de paso con las flechas (mira defaultPrevented)
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => tecla.current!(e);
    addEventListener("keydown", f, true); // en captura: antes que el de la Mesa, que se vuelve a registrar en cada render
    return () => removeEventListener("keydown", f, true);
  }, []);

  const valores = (paso.valores ?? {}) as { radio?: string | null; verificar?: string[]; variaciones?: string[] };
  const radioAlDia = !!valores.radio && valores.radio === linea1(tramos) && ms.has("radio.mp4");
  const advertencias = (radioAlDia ? valores.verificar ?? [] : []).map((v) => ({ texto: v, t: parseFloat(v.replace(",", ".")) }));
  const queda = duracion(tramos);
  useEffect(() => { if (!radioAlDia) setModo((m) => (m === "radio" ? "corte" : m)); }, [radioAlDia]);

  if (!palabras) {
    return (
      <main className="grid flex-1 place-items-center px-6 text-center text-gris">
        {falla ? <p className="max-w-[60ch]">{falla.includes("tomas.json") ? <>Para cortar hace falta la transcripción. Pedile al agente de IA por chat <span className="text-papel">«transcribí las tomas»</span>.</> : falla}</p> : <p>Leyendo la transcripción…</p>}
      </main>
    );
  }

  return (
    <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto]">
      <div className="grid min-h-0 grid-cols-[minmax(300px,1fr)_fit-content(30%)_minmax(320px,1fr)] gap-8 px-6 pt-5 pb-4 bajo:pt-3 bajo:pb-2">
        {/* Izquierda: lo que sale, con su motivo */}
        <section className="flex min-h-0 flex-col gap-4 bajo:gap-2">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <h1 className="cartel text-[48px] 2xl:text-[72px] bajo:text-[30px]">{paso.nombre}</h1>
            <span className="pb-1.5 text-[14px] text-gris bajo:hidden">Paso 4 de 6 · 1.ª aprobación</span>
          </div>
          <p className="text-[15px] text-gris">
            Queda <span className="cifras text-[22px] text-papel">{minutos(queda)}</span> de <span className="cifras text-papel">{minutos(total)}</span> en {tramos.length} tramos.
          </p>
          <div className="flex min-h-0 flex-col">
            <div className="mb-1 flex items-center gap-1">
              <h2 className="mr-auto text-[13px] font-semibold text-gris">Lo que sale ({salen.length})</h2>
              <button onClick={deshacer} disabled={!atras.current.length} title="Deshacer (⌘Z)" aria-label="Deshacer" className="rounded-[3px] p-1.5 text-gris enabled:hover:bg-cuadro enabled:hover:text-papel disabled:opacity-30"><Undo2 size={16} /></button>
              <button onClick={rehacer} disabled={!adelante.current.length} title="Rehacer (⇧⌘Z)" aria-label="Rehacer" className="rounded-[3px] p-1.5 text-gris enabled:hover:bg-cuadro enabled:hover:text-papel disabled:opacity-30"><Redo2 size={16} /></button>
            </div>
            <label className="flex items-center gap-3 border-t border-raya py-2 text-[13px] text-gris">
              <span className="shrink-0">Pausas, como mucho</span>
              <input type="range" min={0.2} max={SIN_ACORTAR} step={0.05} value={pausa} aria-label="Largo máximo de las pausas"
                onPointerDown={empezarPausa} onKeyDown={empezarPausa} onBlur={() => (basePausa.current = undefined)} onPointerUp={() => (basePausa.current = undefined)}
                onChange={(e) => acortar(Number(e.target.value))} className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--color-papel)]" />
              <span className="cifras w-[9.5em] shrink-0 text-right text-papel">
                {pausa < SIN_ACORTAR ? `${seg(pausa)} s · ${ahorro.length ? `−${seg(duracion(ahorro))} s` : "ninguna"}` : "sin acortar"}
              </span>
            </label>
            <ol className="min-h-0 overflow-y-auto pr-1">
              {salen.map(([a, b]) => {
                const m = motivo(a, b);
                return (
                  <li key={a} className="group flex items-stretch border-t border-raya hover:bg-tira">
                    <button onClick={() => { pausar(); ir(Math.max(0, a - 1.5)); }} className="grid flex-1 grid-cols-[104px_1fr] gap-3 py-2 text-left text-[14px]">
                      <span className="cifras text-[12.5px] leading-6 text-gris">{seg(a)}–{seg(b)}</span>
                      <span className={m ? "text-papel/90" : "text-gris"}>{m ?? `pausa de ${seg(b - a)} s`}</span>
                    </button>
                    <button onClick={() => escucharCorte(a, b)} title="Escuchar este corte: 2 s antes y 2 s después (/)" aria-label={`Escuchar el corte ${seg(a)}–${seg(b)}`}
                      className="px-1.5 text-gris opacity-40 group-hover:opacity-100 hover:text-papel focus-visible:opacity-100"><Play size={14} /></button>
                    <button onClick={() => recuperar(a, b)} title="Quitar este corte (vuelve ese tramo)" aria-label={`Quitar el corte ${seg(a)}–${seg(b)}`}
                      className="px-2 text-gris opacity-40 group-hover:opacity-100 hover:text-papel focus-visible:opacity-100"><X size={15} /></button>
                  </li>
                );
              })}
            </ol>
            <Notas notas={notas} nueva={nueva} ir={(x) => { pausar(); ir(x); }} guardar={guardarNotas} cerrar={() => setNueva(undefined)} />
          </div>
        </section>

        {/* Centro: el video con controles de la Mesa */}
        <section aria-label="Video" className="flex min-h-0 flex-col items-center gap-3">
          <div className="flex aspect-[9/16] min-h-0 flex-1 items-center justify-center rounded-md bg-neutro p-2.5">
            <video
              ref={video}
              key={modo === "radio" ? "radio" : "tomas"}
              src={modo === "radio" ? `/api/archivo/trabajo/radio.mp4?v=${ms.get("radio.mp4")}` : `/api/archivo/trabajo/tomas.mp4?v=${versionVideo}`}
              preload="auto"
              onLoadedMetadata={(e) => modo !== "radio" && setDur(e.currentTarget.duration)}
              onPlay={() => setAndando(true)}
              onPause={() => setAndando(false)}
              onSeeked={(e) => setT(e.currentTarget.currentTime)}
              onClick={alternar}
              className="max-h-full max-w-full cursor-pointer rounded-[3px] bg-base"
            />
          </div>
          <Controles
            andando={andando} t={t} total={modo === "radio" ? queda : total} alternar={alternar} paso={pasoCuadro} />
          <div role="group" aria-label="Qué se escucha" className="flex rounded-[3px] bg-tira p-0.5 text-[13px]">
            {([["corte", "Con los cortes"], ["todo", "Todo"], ["radio", "radio.mp4"]] as const).filter(([k]) => k !== "radio" || radioAlDia).map(([k, txt]) => {
              const activo = modo === k;
              return (
                <button key={k} aria-pressed={activo} onClick={() => setModo(k)}
                  className={`rounded-[2px] px-3 py-1 transition-colors ${activo ? "bg-cuadro-vivo text-papel" : "text-gris hover:text-papel"} ${k === "radio" ? "cifras text-[12px]" : ""}`}>
                  {txt}
                </button>
              );
            })}
          </div>
        </section>

        {/* Derecha: propuesta de Claude, versión radio y aprobación */}
        <Lateral paso={paso} proyecto={proyecto} radioAlDia={radioAlDia} queda={queda} variaciones={valores.variaciones ?? []}
          advertencias={advertencias} ir={(x) => { pausar(); ir(x - 1); }} escuchar={(x) => escucharEntre(x - 2, x + 2)} falla={falla} tramos={tramos}
          salen={salen.length} conMotivo={salen.filter(([a, b]) => motivo(a, b)).length} />
      </div>

      {/* Abajo, de borde a borde: la onda con los tramos y la transcripción */}
      <Linea
        picos={picos} total={total} tramos={tramos} motivo={motivo} t={modo === "radio" ? undefined : t}
        sel={sel} elegir={elegirBorde} ir={(x) => { setSel(undefined); ir(x); }} advertencias={advertencias} cambiar={cambiar} cortar={cortar} recuperar={recuperar} escuchar={escucharCorte} mirar={modo === "radio" ? () => {} : ir /* radio.mp4 no tiene lo que se está sumando */}
        notas={notas} puntos={conIman ? puntos : []} conIman={conIman} setConIman={setConIman} zoom={zoom}
      />
      <Separador alto={alto} setAlto={setAlto} />
      <Texto alto={alto} palabras={palabras} tramos={tramos} salen={salen} motivo={motivo} t={modo === "radio" ? -1 : t} tocar={tocarPalabra} picos={picos}
        mover={(b, x) => cambiar(moverBorde(tramos, b.i, b.lado, x, total))} />
    </main>
  );
}

export function Controles({ andando, t, total, alternar, paso }: { andando: boolean; t: number; total: number; alternar: () => void; paso: (d: number) => void }) {
  const boton = "grid size-9 place-items-center rounded-[3px] text-papel transition-colors hover:bg-cuadro";
  return (
    <div className="flex items-center gap-1">
      <button className={boton} onClick={() => paso(-1)} aria-label="Un cuadro atrás" title="Un cuadro atrás (←)"><ChevronLeft size={18} /></button>
      <button className={`${boton} size-10 bg-cuadro`} onClick={alternar} aria-label={andando ? "Pausa" : "Reproducir"} title="Reproducir o pausar (espacio)">
        {andando ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
      <button className={boton} onClick={() => paso(1)} aria-label="Un cuadro adelante" title="Un cuadro adelante (→)"><ChevronRight size={18} /></button>
      <span className="cifras ml-3 text-[15px]">{reloj(t)}</span>
      <span className="cifras text-[13px] text-gris">&nbsp;/ {reloj(total)}</span>
    </div>
  );
}

/** «38.00 s: «—» → «esto»» → qué pasó, dicho para quien edita. */
function explicar(texto: string) {
  const m = texto.match(/«(.*)» → «(.*)»$/);
  if (!m) return texto;
  const [, era, es] = m;
  if (era === "—") return <>Se oye <b className="font-semibold">«{es}»</b>, que según los tiempos de la transcripción quedaba afuera (suelen correrse un poco). Si la querés ahí, está bien así; si no, mové el borde para que salga.</>;
  if (es === "—") return <>No se oye <b className="font-semibold">«{era}»</b>: el corte se la come. Si la querés, mové el borde; si no, está bien así.</>;
  return <>Donde iba <b className="font-semibold">«{era}»</b> se oye <b className="font-semibold">«{es}»</b>: puede ser un corte a mitad de palabra.</>;
}

function Lateral({ paso, proyecto, radioAlDia, queda, variaciones, advertencias, ir, escuchar, falla, tramos, salen, conMotivo }: {
  paso: Paso; proyecto: Proyecto; radioAlDia: boolean; queda: number; variaciones: string[]; tramos: Tramo[]; salen: number; conMotivo: number;
  advertencias: { texto: string; t: number }[]; ir: (t: number) => void; escuchar: (t: number) => void; falla?: string;
}) {
  // Los avisos que ya escuchaste y diste por buenos: siguen aceptados si al armarla de nuevo vuelve el mismo aviso.
  const [aceptadas, setAceptadas] = useState<Set<string>>(() => new Set());
  const pendientes = advertencias.filter((a) => !aceptadas.has(a.texto));
  const proceso = proyecto.proceso?.paso === "cortes" ? proyecto.proceso : undefined;
  const corriendo = proyecto.proceso?.estado === "corriendo";
  const [error, setError] = useState<string>();
  const pedir = (path: string) => { setError(undefined); api(path, { method: "POST" }).catch((e) => setError(e.message)); };
  // Sin cortes.txt (no hizo falta cortar nada) se guarda primero lo que está en pantalla: el video entero o hasta la última palabra.
  const hayCortes = proyecto.archivos.some((a) => a.nombre === "cortes.txt");
  const armar = () => (hayCortes ? Promise.resolve() : api("/api/cortes", json("PUT", { tramos, motivos: [] }))).then(() => pedir("/api/cortes/radio"), (e) => setError(e.message));
  const aprobado = paso.estado === "aprobado";

  return (
    <aside aria-label="Propuesta del agente de IA" className="flex min-h-0 flex-col gap-4">
      <h2 className="text-[13px] font-semibold text-gris">Propuesta del agente de IA</h2>
      {paso.propuesta ? (
        <div className="min-h-0 overflow-y-auto">
          <p className="text-[16px] leading-snug">{paso.propuesta}</p>
          {paso.motivos.map((m, i) => <p key={i} className="mt-1.5 text-[14px] leading-snug text-gris">{m}</p>)}
        </div>
      ) : (
        hayCortes && salen ? (
          // cortes.txt ya tiene cortes (del agente o tuyos) aunque pasos.json no traiga un resumen: no se dice que no hay propuesta.
          <p className="text-[16px] leading-snug">
            {salen === 1 ? "Sale 1 tramo" : `Salen ${salen} tramos`}, queda <span className="cifras">{minutos(queda)}</span>.
            <span className="mt-1.5 block text-[14px] text-gris">{conMotivo === salen ? "Cada corte tiene su motivo" : conMotivo ? `${conMotivo} con su motivo` : "Sin motivos escritos"}: están en «Lo que sale», a la izquierda.</span>
          </p>
        ) : (
          <p className="text-[15px] text-gris">El agente de IA todavía no propuso cortes. Pedíselo por chat: <span className="text-papel">«proponé los cortes»</span>.</p>
        )
      )}

      <div className="mt-auto flex shrink-0 flex-col gap-3 border-t border-raya pt-4">
        <h2 className="text-[13px] font-semibold text-gris">Versión radio</h2>
        {corriendo && proceso ? (
          <Proceso proceso={proceso} cancelar={() => pedir("/api/cancelar")} />
        ) : (
          <>
            <Resultado proceso={proceso} />
            {radioAlDia ? (
              advertencias.length ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[14px]">
                    {pendientes.length ? <span className="text-lapiz">La verificación volvió a escuchar la versión radio y {advertencias.length === 1 ? "algo no coincide" : `${advertencias.length} cosas no coinciden`} con el texto. Escuchalo: si suena bien, dalo por bueno.</span>
                      : <span><span className="cifras">radio.mp4</span> lista, <span className="cifras">{minutos(queda)}</span>. Revisaste {advertencias.length === 1 ? "el aviso" : "los avisos"} de la verificación.</span>}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {advertencias.map((a) => {
                      const ok = aceptadas.has(a.texto);
                      return (
                        <li key={a.texto} className={`rounded-[3px] bg-cuadro p-2.5 text-[13.5px] leading-snug ${ok ? "opacity-60" : ""}`}>
                          <button onClick={() => ir(a.t)} className="cifras mr-1.5 text-gris hover:text-papel">{reloj(a.t)}</button>
                          {explicar(a.texto)}
                          <span className="mt-2 flex gap-2">
                            <button onClick={() => escuchar(a.t)} className="inline-flex items-center gap-1 rounded-[3px] border border-raya-fuerte px-2.5 py-1 text-[13px] hover:bg-cuadro-vivo"><Play size={12} />Escuchar</button>
                            <button aria-pressed={ok} onClick={() => setAceptadas((x) => { const n = new Set(x); if (ok) n.delete(a.texto); else n.add(a.texto); return n; })}
                              className={`rounded-[3px] px-2.5 py-1 text-[13px] ${ok ? "text-gris hover:text-papel" : "bg-papel font-semibold text-base hover:bg-white"}`}>{ok ? "✓ Está bien así · deshacer" : "Está bien así"}</button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <p className="text-[14px]"><span className="cifras">radio.mp4</span> lista, <span className="cifras">{minutos(queda)}</span>. La verificación no encontró palabras perdidas en los cortes.
                  {variaciones.length > 0 && <span className="text-gris"> {variaciones.length} dudas de la transcripción lejos de los cortes: <span title={variaciones.join("\n")} className="cifras underline decoration-dotted underline-offset-4">ver</span>.</span>}
                </p>
              )
            ) : (
              <p className="text-[14px] text-gris">Corta las tomas, transcribe el corte y revisa que no se haya perdido ninguna palabra. Tarda unos segundos.</p>
            )}
            <button disabled={!tramos.length} onClick={armar}
              className={`self-start rounded-[3px] px-3.5 py-1.5 text-[14px] font-semibold disabled:opacity-40 ${radioAlDia ? "border border-raya-fuerte hover:bg-cuadro" : "bg-papel text-base hover:bg-white"}`}>
              {radioAlDia ? "Armarla de nuevo" : "Armar versión radio"}
            </button>
          </>
        )}
        {(error || falla) && <p role="alert" className="text-[13px] text-lapiz">{error ?? falla}</p>}
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-raya pt-4">
        {aprobado ? (
          <p className="text-[15px]"><b className="text-lapiz">Aprobado.</b> <span className="text-gris">Si cambiás un corte, vuelve a quedar para aprobar.</span></p>
        ) : (
          <>
            <button disabled={!radioAlDia || corriendo || pendientes.length > 0} onClick={() => { setError(undefined); api("/api/cortes/aprobar", { method: "POST" }).then(() => siguiente(proyecto, proyecto.pasos.findIndex((p) => p.id === "cortes")), (e) => setError(e.message)); }}
              className="rounded-[3px] bg-papel px-4 py-2.5 text-[15px] font-semibold text-base hover:bg-white disabled:bg-cuadro disabled:text-gris">
              Aprobar la versión radio
            </button>
            <p className="text-[13px] text-gris">{radioAlDia ? (pendientes.length ? "Primero revisá los avisos de la verificación: corregí el borde y armala de nuevo, o dalos por buenos." : "Es tu 1.ª aprobación: después sigue el color.") : "Se aprueba después de armar la versión radio con los cortes de ahora."}</p>
          </>
        )}
      </div>
    </aside>
  );
}

/** Las notas para el agente: dónde y qué. Se escriben con M; tocar una lleva el video ahí. */
function Notas({ notas, nueva, ir, guardar, cerrar }: { notas: Nota[]; nueva?: number; ir: (t: number) => void; guardar: (n: Nota[]) => void; cerrar: () => void }) {
  const [texto, setTexto] = useState("");
  useEffect(() => setTexto(""), [nueva]);
  if (!notas.length && nueva === undefined) return <p className="mt-3 border-t border-raya pt-2 text-[13px] text-gris">Para dejarle una nota al agente en un momento del video, tocá <span className="cifras text-papel">M</span>.</p>;
  return (
    <div className="mt-3 flex min-h-0 flex-col">
      <h2 className="mb-1 text-[13px] font-semibold text-gris">Notas para el agente ({notas.length})</h2>
      {nueva !== undefined && (
        <form className="flex items-center gap-2 border-t border-raya py-1.5" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) guardar([...notas, { t: Math.round(nueva * 100) / 100, texto: texto.trim() }].sort((a, b) => a.t - b.t)); cerrar(); }}>
          <span className="cifras w-[52px] shrink-0 text-[12.5px] text-gris">{reloj(nueva).slice(0, -3)}</span>
          <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === "Escape" && cerrar()} maxLength={500}
            placeholder="Qué querés que haga acá (Enter guarda, Esc cancela)" aria-label="Nota para el agente"
            className="min-w-0 flex-1 rounded-[3px] border border-raya-fuerte bg-base px-2 py-1 text-[14px] text-papel placeholder:text-gris focus:border-papel focus:outline-none" />
        </form>
      )}
      <ol className="min-h-0 overflow-y-auto pr-1">
        {notas.map((n, k) => (
          <li key={`${n.t}-${k}`} className="group flex items-stretch border-t border-raya hover:bg-tira">
            <button onClick={() => ir(n.t)} className="grid flex-1 grid-cols-[52px_1fr] gap-3 py-2 text-left text-[14px]">
              <span className="cifras text-[12.5px] leading-6 text-gris">{reloj(n.t).slice(0, -3)}</span>
              <span className="text-papel/90">{n.texto}</span>
            </button>
            <button onClick={() => guardar(notas.filter((_, x) => x !== k))} title="Borrar esta nota" aria-label={`Borrar la nota de ${reloj(n.t)}`}
              className="px-2 text-gris opacity-40 group-hover:opacity-100 hover:text-papel focus-visible:opacity-100"><X size={15} /></button>
          </li>
        ))}
      </ol>
    </div>
  );
}

const ZOOM_MAX = 64;
const BOTON_ONDA = "grid size-6 place-items-center rounded-[3px] text-gris hover:bg-cuadro hover:text-papel disabled:opacity-30 disabled:hover:bg-transparent";

/** La onda del video: lo que sale, oscuro y tachado con lápiz; los bordes de cada tramo se arrastran. Con zoom, la onda
 *  se desplaza y el lienzo dibuja solo lo que se ve. */
function Linea({ picos, total, tramos, motivo, t, sel, elegir, ir, advertencias, cambiar, cortar, recuperar, escuchar, mirar, notas, puntos, conIman, setConIman, zoom: mando }: {
  picos: number[]; total: number; tramos: Tramo[]; motivo: (a: number, b: number) => string | undefined; t?: number;
  sel?: Borde; elegir: (b?: Borde) => void; ir: (t: number) => void; advertencias: { texto: string; t: number }[];
  cambiar: (t: Tramo[]) => void; cortar: (a: number, b: number) => void; recuperar: (a: number, b: number) => void; escuchar: (a: number, b: number) => void; mirar: (t: number) => void;
  notas: Nota[]; puntos: number[]; conIman: boolean; setConIman: (f: (x: boolean) => boolean) => void; zoom: RefObject<((z: Zoom) => void) | undefined>;
}) {
  const [regla, setRegla] = useState(false); // arrastrando sobre la regla: mueve el video
  const [puntero, setPuntero] = useState<number>(); // dónde está el mouse, para mostrar su tiempo
  const visor = useRef<HTMLDivElement>(null); // lo que se ve; adentro, `caja` mide zoom × su ancho
  const caja = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [ventana, setVentana] = useState({ izq: 0, ancho: 0 }); // en px de la caja: qué parte se ve
  const ancla = useRef<{ t: number; x: number }>(undefined); // al cambiar el zoom, este tiempo queda en este x del visor
  const [arrastre, setArrastre] = useState<{ b: Borde; base: Tramo[]; vista: Tramo[] }>();
  const [marca, setMarca] = useState<[number, number]>(); // arrastrar sobre la onda (fuera de un borde) marca un tramo para cortar
  const soltarMarca = () => {
    if (!marca) return;
    const [a, b] = [Math.min(...marca), Math.max(...marca)];
    if (b - a >= 0.1) cortar(Math.max(0, a), Math.min(total, b)); else ir(marca[0]); // un clic sin arrastrar: ir ahí
    setMarca(undefined);
  };
  const ver = arrastre?.vista ?? tramos;
  const pct = (x: number) => `${(x / total) * 100}%`;
  const tiempo = (clientX: number) => { const r = caja.current!.getBoundingClientRect(); return ((clientX - r.left) / r.width) * total; };
  const porSegundo = (ventana.ancho * zoom) / (total || 1);
  /** Con el imán, a menos de 8 px de un silencio o del borde de una palabra, se pega ahí. Alt lo suelta. */
  const pegar = (x: number, alt: boolean) => (alt || !puntos.length ? x : imanar(x, puntos, 8 / (porSegundo || 1)));

  const cambiarZoom = (z: number, t0?: number, x0?: number) => {
    const v = visor.current!, nz = Math.max(1, Math.min(ZOOM_MAX, z));
    const x = x0 ?? v.clientWidth / 2;
    const en = t0 ?? ((v.scrollLeft + x) / (v.clientWidth * zoom)) * total;
    ancla.current = { t: en, x };
    setZoom(nz);
  };
  const enVista = (x?: number) => x !== undefined && x >= (ventana.izq / (ventana.ancho * zoom)) * total && x <= ((ventana.izq + ventana.ancho) / (ventana.ancho * zoom)) * total;
  mando.current = (z) => cambiarZoom(z === "todo" ? 1 : z === "mas" ? zoom * 2 : zoom / 2, z !== "todo" && enVista(t) ? t : undefined, z !== "todo" && enVista(t) && t !== undefined ? (t / total) * visor.current!.clientWidth * zoom - visor.current!.scrollLeft : undefined);
  useLayoutEffect(() => {
    const v = visor.current!, a = ancla.current;
    if (!a) return;
    ancla.current = undefined;
    v.scrollLeft = (a.t / total) * v.clientWidth * zoom - a.x;
    setVentana({ izq: v.scrollLeft, ancho: v.clientWidth });
  }, [zoom, total]);
  useEffect(() => {
    const v = visor.current!;
    const medir = () => setVentana({ izq: v.scrollLeft, ancho: v.clientWidth });
    medir();
    const o = new ResizeObserver(medir);
    o.observe(v);
    v.addEventListener("scroll", medir, { passive: true });
    // Pellizco del trackpad (llega como rueda con ctrl): zoom alrededor del puntero. No pasivo: si no, el navegador hace zoom de la página.
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const x = e.clientX - v.getBoundingClientRect().left;
      setZoom((z) => {
        const nz = Math.max(1, Math.min(ZOOM_MAX, z * Math.exp(-e.deltaY * 0.01)));
        ancla.current = { t: ((v.scrollLeft + x) / (v.clientWidth * z)) * total, x };
        return nz;
      });
    };
    v.addEventListener("wheel", rueda, { passive: false });
    return () => { o.disconnect(); v.removeEventListener("scroll", medir); v.removeEventListener("wheel", rueda); };
  }, [total]);
  // Con zoom, el cabezal no se va de la vista: al salirse (reproduciendo o al saltar), la onda lo sigue.
  useEffect(() => {
    const v = visor.current!;
    if (zoom === 1 || t === undefined || arrastre || regla) return;
    const x = (t / total) * v.clientWidth * zoom;
    if (x < v.scrollLeft || x > v.scrollLeft + v.clientWidth - 20) v.scrollLeft = x - v.clientWidth * 0.1;
  }, [t, zoom, total, arrastre, regla]);

  useEffect(() => {
    const c = lienzo.current!;
    const { izq, ancho } = ventana;
    if (!ancho) return;
    const height = c.getBoundingClientRect().height, k = devicePixelRatio;
    c.width = ancho * k; c.height = height * k;
    const g = c.getContext("2d")!;
    g.scale(k, k);
    g.fillStyle = "#f2f0ea";
    const n = Math.floor(ancho / 2), todo = ancho * zoom;
    for (let i = 0; i < n; i++) {
      const desde = Math.floor(((izq + i * 2) / todo) * total * POR_SEGUNDO), hasta = Math.max(desde + 1, Math.floor(((izq + i * 2 + 2) / todo) * total * POR_SEGUNDO));
      let m = 0;
      for (let j = desde; j < hasta && j < picos.length; j++) m = Math.max(m, picos[j]);
      const h = Math.max(1, (m / 255) * (height - 8));
      g.fillRect(i * 2, (height - h) / 2, 1.2, h);
    }
  }, [picos, total, ventana, zoom]);

  // Una marca de la regla cada tanto, que no queden a menos de 64 px.
  const cada = [1, 2, 5, 10, 15, 30, 60].find((c) => c * porSegundo >= 64) ?? 120;
  return (
    <div className="flex gap-2 border-t border-raya bg-tira pt-2 pb-1 pl-6 pr-2">
      <div ref={visor} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
        <div style={{ width: `${zoom * 100}%` }}>
          {/* La regla: clic o arrastre mueven el video, como en cualquier editor. Sobre la onda, arrastrar corta. */}
          <div className="relative h-5 cursor-pointer select-none" title="Clic o arrastrá para mover el video"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setRegla(true); ir(Math.max(0, Math.min(total, tiempo(e.clientX)))); }}
            onPointerMove={(e) => { const x = Math.max(0, Math.min(total, tiempo(e.clientX))); setPuntero(x); if (regla) ir(x); }}
            onPointerUp={() => setRegla(false)} onPointerCancel={() => setRegla(false)} onPointerLeave={() => setPuntero(undefined)}>
            {Array.from({ length: Math.floor(total / cada) + 1 }, (_, i) => (
              <span key={i} className="cifras absolute top-0 -translate-x-1/2 text-[10.5px] text-gris" style={{ left: pct(i * cada) }}>{minutos(i * cada)}</span>
            ))}
            {t !== undefined && <span aria-hidden className="pointer-events-none absolute bottom-0 z-10 h-0 w-0 -translate-x-1/2 border-x-[6px] border-t-[8px] border-x-transparent border-t-white" style={{ left: pct(t) }} />}
            {puntero !== undefined && <span className="cifras pointer-events-none absolute top-0 z-20 -translate-x-1/2 rounded-[2px] bg-papel px-1 text-[10.5px] leading-4 text-base" style={{ left: pct(puntero) }}>{reloj(puntero)}</span>}
          </div>
          <div
            ref={caja}
            className="relative h-[76px] cursor-text select-none"
            onPointerDown={(e) => {
              if ((e.target as Element).closest("button")) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const x = pegar(tiempo(e.clientX), e.altKey);
              setMarca([x, x]);
            }}
            onPointerMove={(e) => { setPuntero(tiempo(e.clientX)); if (marca) setMarca([marca[0], pegar(tiempo(e.clientX), e.altKey)]); }}
            onPointerUp={soltarMarca}
            onPointerCancel={() => setMarca(undefined)}
            onPointerLeave={() => setPuntero(undefined)}
          >
            <canvas ref={lienzo} className="absolute inset-y-0 h-full opacity-80" style={{ left: ventana.izq, width: ventana.ancho }} />
            {huecos(ver, total).map(([a, b]) => (
              <div key={a} title={motivo(a, b) ?? "pausa"} className="group absolute inset-y-0 bg-tira/80" style={{ left: pct(a), width: pct(b - a) }}>
                <svg aria-hidden className="tachar absolute inset-0 h-full w-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 10">
                  <path d="M0 5.6 L100 4.4" stroke="var(--color-lapiz)" strokeWidth={2.4} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                </svg>
                {!arrastre && (
                  <span className="absolute top-1 left-1/2 z-10 flex -translate-x-1/2 gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    <button onClick={() => escuchar(a, b)} title="Escuchar este corte: 2 s antes y 2 s después (/)" aria-label={`Escuchar el corte ${reloj(a)}–${reloj(b)}`}
                      className="grid size-5 place-items-center rounded-full bg-base text-papel ring-1 ring-raya-fuerte"><Play size={10} fill="currentColor" /></button>
                    <button onClick={() => recuperar(a, b)} title="Quitar este corte" aria-label={`Quitar el corte ${reloj(a)}–${reloj(b)}`}
                      className="grid size-5 place-items-center rounded-full bg-base text-papel ring-1 ring-raya-fuerte"><X size={12} /></button>
                  </span>
                )}
              </div>
            ))}
            {marca && Math.abs(marca[1] - marca[0]) >= 0.1 && (
              <div className="pointer-events-none absolute inset-y-0 z-20 border-x-2 border-lapiz bg-lapiz/20" style={{ left: pct(Math.min(...marca)), width: pct(Math.abs(marca[1] - marca[0])) }}>
                <span className="cifras absolute -top-5 left-0 whitespace-nowrap text-[11px] text-lapiz">cortar {reloj(Math.abs(marca[1] - marca[0]))}</span>
              </div>
            )}
            {advertencias.map((a) => (
              <span key={a.texto} title={a.texto} className="absolute -top-1 size-2.5 -translate-x-1/2 rotate-45 bg-lapiz" style={{ left: pct(a.t) }} />
            ))}
            {notas.map((n, k) => (
              <button key={`${n.t}-${k}`} onClick={() => ir(n.t)} title={`Nota: ${n.texto}`} aria-label={`Nota en ${reloj(n.t)}: ${n.texto}`}
                className="absolute bottom-0 z-20 grid size-4 -translate-x-1/2 place-items-center rounded-t-[2px] bg-papel text-base" style={{ left: pct(n.t) }}><StickyNote size={10} /></button>
            ))}
            {ver.flatMap(([a, b], i) => ([[a, 0], [b, 1]] as const).map(([x, lado]) => {
              const elegido = sel?.i === i && sel.lado === lado;
              return (
                <button
                  key={`${i}-${lado}`}
                  aria-label={`${lado ? "Fin" : "Inicio"} del tramo ${i + 1}: ${reloj(x)}. Flechas para mover un cuadro.`}
                  aria-pressed={elegido}
                  onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); elegir({ i, lado }); setArrastre({ b: { i, lado }, base: tramos, vista: tramos }); }}
                  onPointerMove={(e) => {
                    if (!arrastre) return;
                    const vista = moverBorde(arrastre.base, arrastre.b.i, arrastre.b.lado, pegar(tiempo(e.clientX), e.altKey), total);
                    setArrastre({ ...arrastre, vista });
                    // El video muestra el cuadro donde queda el borde, como en un editor (si el tramo se juntó con otro, donde está el puntero).
                    mirar(vista.length === arrastre.base.length ? vista[arrastre.b.i][arrastre.b.lado] : tiempo(e.clientX));
                  }}
                  onPointerUp={() => { if (arrastre && linea1(arrastre.vista) !== linea1(arrastre.base)) cambiar(arrastre.vista); setArrastre(undefined); }}
                  onFocus={() => !elegido && elegir({ i, lado })}
                  className="group absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-ew-resize focus-visible:outline-none"
                  style={{ left: pct(x) }}
                >
                  <span className={`absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 ${elegido ? "bg-papel" : "bg-papel/45 group-hover:bg-papel"}`} />
                  <span className={`absolute top-0 h-3 w-2 ${lado ? "right-1/2 rounded-l-[2px]" : "left-1/2 rounded-r-[2px]"} ${elegido ? "bg-papel" : "bg-papel/45 group-hover:bg-papel"}`} />
                  {elegido && <span className={`cifras absolute bottom-0 whitespace-nowrap rounded-[2px] bg-papel px-1 text-[11px] text-base ${lado ? "right-2" : "left-2"}`}>{reloj(x)}</span>}
                </button>
              );
            }))}
            {puntero !== undefined && !arrastre && <span className="pointer-events-none absolute inset-y-0 z-10 w-px bg-papel/30" style={{ left: pct(puntero) }} />}
            {t !== undefined && <span className="pointer-events-none absolute inset-y-0 z-20 w-px bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.5)]" style={{ left: pct(t) }} />}
          </div>
        </div>
      </div>
      {/* Zoom e imán, al costado de la onda */}
      <div role="toolbar" aria-label="Onda" className="grid shrink-0 grid-cols-2 content-start gap-0.5">
        <button onClick={() => mando.current?.("mas")} disabled={zoom >= ZOOM_MAX} title="Acercar (⌘+ o pellizco)" aria-label="Acercar" className={BOTON_ONDA}><ZoomIn size={15} /></button>
        <button onClick={() => mando.current?.("menos")} disabled={zoom <= 1} title="Alejar (⌘−)" aria-label="Alejar" className={BOTON_ONDA}><ZoomOut size={15} /></button>
        <button onClick={() => mando.current?.("todo")} disabled={zoom <= 1} title="Ver todo (⇧Z)" aria-label="Ver todo" className={BOTON_ONDA}><Maximize2 size={14} /></button>
        <button onClick={() => setConIman((x) => !x)} aria-pressed={conIman} title={`Imán ${conIman ? "prendido" : "apagado"}: los bordes se pegan a silencios y palabras (N; Alt al arrastrar lo suelta)`} aria-label="Imán"
          className={`${BOTON_ONDA} ${conIman ? "bg-cuadro-vivo text-papel" : ""}`}><Magnet size={14} /></button>
        <span className="cifras col-span-2 text-center text-[10.5px] text-gris">{zoom > 1 ? `×${zoom < 10 ? zoom.toFixed(1).replace(".0", "") : Math.round(zoom)}` : ""}</span>
      </div>
    </div>
  );
}

/** La transcripción: lo que sale tachado con lápiz y, donde empieza cada corte, su motivo. Tocar una palabra la saca o
 *  la recupera. */
/** El borde de arriba de la transcripción: se arrastra (o con ↑ ↓) para darle más alto. */
function Separador({ alto, setAlto }: { alto: number; setAlto: (n: number) => void }) {
  const desde = useRef<{ y: number; alto: number }>(undefined);
  const max = () => Math.round(innerHeight * 0.5);
  const poner = (n: number) => setAlto(Math.max(80, Math.min(max(), Math.round(n))));
  return (
    <div role="separator" aria-orientation="horizontal" aria-label="Alto de la transcripción" aria-valuenow={alto} aria-valuemin={80} aria-valuemax={max()} tabIndex={0}
      title="Arrastrá para agrandar la transcripción"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desde.current = { y: e.clientY, alto }; }}
      onPointerMove={(e) => desde.current && poner(desde.current.alto + desde.current.y - e.clientY)}
      onPointerUp={() => (desde.current = undefined)}
      onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); poner(alto + (e.key === "ArrowUp" ? 40 : -40)); } }}
      className="group flex h-2.5 cursor-row-resize items-center justify-center bg-tira">
      <span className="h-[3px] w-10 rounded-full bg-raya-fuerte group-hover:bg-gris" />
    </div>
  );
}

function Texto({ alto, palabras, tramos, salen, motivo, t, tocar, mover, picos }: {
  alto: number; palabras: Palabra[]; tramos: Tramo[]; salen: Tramo[]; motivo: (a: number, b: number) => string | undefined; t: number;
  tocar: (i: number, tramo: boolean) => boolean; mover: (b: Borde, x: number) => void; picos: number[];
}) {
  const marcas = new Map<number, string>(); // índice de la palabra → motivo del corte que empieza justo antes
  for (const [a, b] of salen) {
    const i = palabras.findIndex((w) => w.end > a);
    const m = motivo(a, b);
    if (i >= 0 && m && !marcas.has(i)) marcas.set(i, m);
  }
  const umbral = useMemo(() => umbralVoz(picos), [picos]);
  /** El borde más cerca de la palabra (dentro de su holgura) y si corta voz. Los tiempos del texto pueden correrse. */
  const cercano = (w: Palabra) => {
    const medio = (w.start + w.end) / 2;
    let mejor: { b: Borde; d: number } | undefined;
    tramos.forEach(([a, b], i) => ([[a, 0], [b, 1]] as const).forEach(([x, lado]) => {
      if (w.start - 0.2 < x && x < w.end + 0.2 && (!mejor || Math.abs(x - medio) < mejor.d)) mejor = { b: { i, lado }, d: Math.abs(x - medio) };
    }));
    if (!mejor) return undefined;
    const x = tramos[mejor.b.i][mejor.b.lado];
    return { borde: mejor.b, corta: picos.length ? hayVoz(picos, x, umbral) : w.start < x && x < w.end };
  };
  // Una palabra cortada por la mitad pregunta al tocarla; también una cuyo toque no cambiaría nada por el sonido.
  const [duda, setDuda] = useState<number>();
  const [vistas, setVistas] = useState<Set<number>>(() => new Set()); // «dejar el corte así»: dejan de subrayarse
  const [aviso, setAviso] = useState<string>();
  const w = duda !== undefined ? palabras[duda] : undefined;
  const c = w && cercano(w);
  const oye = w ? palabraQueda(tramos, w, picos) : false;
  const decidir = (oir: boolean) => {
    if (!w || !c) return;
    const x0 = tramos[c.borde.i][c.borde.lado];
    const afuera = c.borde.lado === 1 ? 1 : -1; // hacia lo que se corta
    const dir = oir ? afuera : (-afuera as 1 | -1);
    // Cortando voz: hasta el silencio más cercano. En silencio: pasa por encima del sonido de la palabra.
    const x = !picos.length ? (dir > 0 ? w.end + 0.05 : w.start - 0.05) : c.corta ? hastaSilencio(picos, x0, dir, umbral) : pasarVoz(picos, x0, dir, umbral);
    if (x === undefined) return setAviso("No encontré un silencio cerca: arrastrá ese borde en la onda hasta donde quieras.");
    mover(c.borde, Math.max(0, x));
    setDuda(undefined);
  };
  const cerrar = () => { if (duda !== undefined) setVistas((v) => new Set(v).add(duda)); setDuda(undefined); };
  // La palabra que suena queda a la vista: si se fue de la caja, la caja la sigue.
  const caja = useRef<HTMLDivElement>(null);
  const sonando = palabras.findIndex((w) => w.start <= t && t < w.end);
  useEffect(() => {
    const c = caja.current, w = c?.querySelector<HTMLElement>(`[data-i="${sonando}"]`);
    if (!c || !w) return;
    const arriba = w.offsetTop, tapa = 30; // la línea de ayuda queda pegada arriba
    if (arriba < c.scrollTop + tapa || arriba + w.offsetHeight > c.scrollTop + c.clientHeight) c.scrollTop = arriba - tapa - c.clientHeight / 4;
  }, [sonando]);
  return (
    <div ref={caja} style={{ height: alto }} className="relative shrink-0 overflow-y-auto bg-tira px-6 pt-1 pb-4 text-[16px] leading-[1.85]">
      {w && c ? (
        <div role="dialog" aria-label={`Corte junto a «${w.text}»`} className="sticky top-0 z-10 -mx-6 mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 bg-tira px-6 pt-1 text-[13px] leading-6">
          <span className="text-papel">
            {c.corta ? <>El corte de <span className="cifras">{reloj(tramos[c.borde.i][c.borde.lado])}</span> cae dentro de «{w.text}». ¿Cómo la querés?</>
              : <>Acá el texto y el sonido no coinciden: «{w.text}» {oye ? "se oye" : "no se oye"}. ¿La querés?</>}
          </span>
          {(c.corta || !oye) && <button onClick={() => decidir(true)} className="rounded-[3px] border border-raya-fuerte px-2.5 leading-6 hover:bg-cuadro-vivo">Que se oiga entera</button>}
          {(c.corta || oye) && <button onClick={() => decidir(false)} className="rounded-[3px] border border-raya-fuerte px-2.5 leading-6 hover:bg-cuadro-vivo">Que salga entera</button>}
          <button onClick={cerrar} className="rounded-[3px] bg-papel px-2.5 font-semibold leading-6 text-base hover:bg-white">Dejar el corte así</button>
          <span className={aviso ? "text-lapiz" : "text-gris"}>{aviso ?? "La Mesa mueve el borde hasta el silencio, por el sonido de la onda: guiate por lo que escuchás."}</span>
        </div>
      ) : (
        <p className="sticky top-0 z-10 -mx-6 mb-1 bg-tira px-6 pt-1 text-[12.5px] leading-6 text-gris">
          {palabras.length ? <>Para cortar: tocá una palabra (otra vez la recupera) · <span className="text-papel">Mayús</span> + clic saca todo desde la última que tocaste · arrastrá sobre la onda para cortar una pausa o un tramo · <span className="text-papel underline decoration-lapiz decoration-dotted decoration-2 underline-offset-4">subrayada</span>: el corte cae dentro de esa palabra, tocala para decidir.</>
            : <>No se detectaron palabras en este video: cortá arrastrando sobre la onda. Si tiene voz, volvé al Paso 3 y transcribilo de nuevo.</>}
        </p>
      )}
      {palabras.map((w, i) => {
        const cruza = !vistas.has(i) && !!cercano(w)?.corta;
        const sale = !palabraQueda(tramos, w, picos);
        const suena = w.start <= t && t < w.end;
        const abrir = () => { setAviso(undefined); setDuda(i); };
        return (
          <span key={i}>
            {marcas.has(i) && (
              <span className="mx-1 inline-flex items-baseline gap-1 text-[13px] text-lapiz"><Scissors size={12} className="translate-y-[1px]" />{marcas.get(i)}</span>
            )}
            <button data-i={i}
              onClick={(e) => (cruza && !e.shiftKey ? abrir() : tocar(i, e.shiftKey) ? setDuda(undefined) : abrir())}
              title={cruza ? `${reloj(w.start)} · el corte cae dentro de esta palabra: tocala para decidir` : `${reloj(w.start)} · tocá para ${sale ? "recuperarla" : "sacarla"} (Mayús: hasta la última que tocaste)`}
              className={`-mx-[2px] rounded-[2px] px-[2px] transition-colors hover:bg-cuadro-vivo ${suena || duda === i ? "bg-cuadro-vivo text-papel" : ""} ${sale ? "text-gris line-through decoration-lapiz decoration-2" : ""} ${cruza ? "underline decoration-lapiz decoration-dotted decoration-2 underline-offset-4" : ""}`}
            >
              {w.text}
            </button>{" "}
          </span>
        );
      })}
    </div>
  );
}
