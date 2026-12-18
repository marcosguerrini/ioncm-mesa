import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import type { Proyecto } from "../../server/pasos";
import { api, json, reloj } from "./api";

type Item = { carpeta: string; nombre: string; marca: string; reciente: boolean; actual: boolean; pasos: { nombre: string; estado: string; sobra?: boolean }[] };

/** En qué anda un proyecto: el primer paso sin aprobar. */
function enQue(p: Item["pasos"]) {
  const i = p.findIndex((x) => x.estado !== "aprobado" && !x.sobra);
  if (i < 0) return "Todo aprobado";
  if (i === 0 && p[0].estado === "pendiente") return "Sin empezar";
  return `Paso ${i + 1} · ${p[i].nombre}${p[i].estado === "desactualizado" ? " (desactualizado)" : ""}`;
}

/** Cambiar de video: los recientes y las carpetas de videos de cada marca. Con un proceso corriendo, primero hay que cancelarlo. */
export function Proyectos({ proyecto, abierto, cerrar }: { proyecto: Proyecto; abierto: boolean; cerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [lista, setLista] = useState<Item[]>();
  const [conVideos, setConVideos] = useState(true);
  const [falla, setFalla] = useState<string>();
  const [yendo, setYendo] = useState<string>();
  useEffect(() => {
    const d = ref.current!;
    if (abierto && !d.open) { d.showModal(); setFalla(undefined); api<{ proyectos: Item[]; conVideos: boolean }>("/api/proyectos").then((r) => { setLista(r.proyectos); setConVideos(r.conVideos); }, (e) => setFalla(e.message)); }
    if (!abierto && d.open) d.close();
  }, [abierto]);
  const p = proyecto.proceso, corriendo = p?.estado === "corriendo";
  const abrir = (carpeta: string) => {
    setYendo(carpeta);
    api("/api/proyectos/abrir", json("POST", { carpeta })).then(
      () => { location.hash = ""; location.reload(); }, // otro proyecto: la página arranca de cero, sin nada del anterior
      (e) => { setFalla(e.message); setYendo(undefined); },
    );
  };
  const grupo = (titulo: string, items: Item[]) => items.length > 0 && (
    <section>
      <h3 className="mb-1.5 text-[13px] font-semibold text-gris">{titulo}</h3>
      <ul>
        {items.map((x) => (
          <li key={x.carpeta} className="border-t border-raya">
            <button onClick={() => abrir(x.carpeta)} disabled={x.actual || corriendo || !!yendo} title={x.carpeta}
              className="flex w-full items-center gap-3 py-2 text-left enabled:hover:bg-cuadro disabled:cursor-default">
              <img src={`/api/proyectos/foto?carpeta=${encodeURIComponent(x.carpeta)}`} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                className="h-12 w-[27px] shrink-0 rounded-[2px] bg-cuadro object-cover" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[15px] font-semibold leading-tight">{x.nombre}</b>
                <span className="text-[13px] text-gris">{x.marca} · {enQue(x.pasos)}</span>
              </span>
              <span className="shrink-0 pr-2 text-[13px] text-gris">{x.actual ? "Abierto" : yendo === x.carpeta ? "Abriendo…" : ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <dialog ref={ref} onClose={cerrar} onClick={(e) => e.target === ref.current && cerrar()} aria-labelledby="proyectos-titulo"
      className="m-auto max-h-[80vh] w-[min(640px,92vw)] rounded-md bg-tira p-0 text-papel backdrop:bg-base/70">
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-center">
          <h2 id="proyectos-titulo" className="cartel mr-auto text-[36px]">Proyectos</h2>
          <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-[3px] text-gris hover:bg-cuadro hover:text-papel"><X size={18} /></button>
        </div>
        {corriendo && (
          <div role="status" className="flex items-center gap-3 rounded-[3px] bg-cuadro px-3 py-2.5 text-[14px]">
            <span className="mr-auto">Hay un proceso corriendo en {proyecto.nombre}: <span className="text-gris">{p.etapas[p.etapa]}… {reloj((Date.now() - p.desde) / 1000).slice(0, -3)}</span>. Para cambiar de proyecto, esperá a que termine o cancelalo.</span>
            <button onClick={() => api("/api/cancelar", json("POST", {}))} className="shrink-0 rounded-[3px] border border-raya-fuerte px-3 py-1 text-[13px] hover:bg-cuadro-vivo">Cancelarlo</button>
          </div>
        )}
        {falla && <p role="alert" className="text-[14px] text-lapiz">{falla}</p>}
        {!lista && !falla && <p className="text-[14px] text-gris">Buscando proyectos…</p>}
        {lista && grupo("Recientes", lista.filter((x) => x.reciente))}
        {lista && grupo("Otros videos de tus marcas", lista.filter((x) => !x.reciente))}
        {lista && !conVideos && (
          <p className="text-[13px] text-gris">Para ver acá todos los videos de una marca, poné en marcas.json la carpeta donde están (<span className="cifras">"videos"</span>).</p>
        )}
      </div>
    </dialog>
  );
}
