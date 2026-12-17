import { useEffect, useState } from "react";

import type { Trabajo } from "../../server/procesos";
import { reloj } from "./api";

/** Un proceso largo corriendo: sus etapas, la última línea que dijo, el tiempo y el botón para cancelarlo. */
export function Proceso({ proceso, cancelar }: { proceso: Trabajo; cancelar: () => void }) {
  const [ahora, setAhora] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(i); }, []);
  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      <ol className="flex flex-col gap-1 text-[14px]">
        {proceso.etapas.map((e, i) => (
          <li key={e} className={i < proceso.etapa ? "text-gris" : i === proceso.etapa ? "text-papel" : "text-gris/60"}>
            <span className="cifras mr-2 text-[12px]">{i + 1}</span>{e}
          </li>
        ))}
      </ol>
      <div className="h-[3px] overflow-hidden rounded-full bg-cuadro"><div className="h-full bg-papel transition-[width] duration-300" style={{ width: `${((proceso.etapa + 0.5) / proceso.etapas.length) * 100}%` }} /></div>
      <p className="flex justify-between text-[12.5px] text-gris">
        <span className="truncate pr-3">{proceso.ultima ?? "…"}</span>
        <span className="cifras">{reloj((ahora - proceso.desde) / 1000).slice(0, -3)}</span>
      </p>
      <button onClick={cancelar} className="self-start rounded-[3px] border border-raya-fuerte px-3.5 py-1.5 text-[14px] hover:bg-cuadro">Cancelar</button>
    </div>
  );
}

/** Cómo terminó el último proceso de este paso, si falló o se canceló. */
export function Resultado({ proceso }: { proceso?: Trabajo }) {
  if (proceso?.estado === "falló")
    return <p role="alert" className="text-[14px] text-lapiz">Falló {proceso.etapas[proceso.etapa].toLowerCase()}: <span className="text-papel">{proceso.error}</span></p>;
  if (proceso?.estado === "cancelado") return <p className="text-[14px] text-gris">Lo cancelaste: {proceso.etapas[proceso.etapa].toLowerCase()} quedó sin terminar.</p>;
  return null;
}
