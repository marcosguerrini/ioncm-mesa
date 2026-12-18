import { useRef, useState } from "react";

import { api } from "./api";
import type { Proyecto } from "../../server/pasos";
import { Accion, Aprobar, ESTADO, inicios, Marco, Reproductor, type Props } from "./Pasos";

/** Lo último que quedó en cada paso, tal como lo anotó quien lo hizo (la Mesa o Claude por chat). */
const elegido = (p: Proyecto, id: string) => p.cambios.filter((c) => c.paso === id && c.que !== "aprobado").at(-1)?.que ?? "—";

export function HyperFrames(props: Props) {
  const { paso, proyecto } = props;
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string>();
  const v = (paso.valores ?? {}) as { voz_s?: number; voz_ms?: number; color?: boolean; mudo?: boolean; silencios?: number; palabras?: number; partes?: number };
  const pasado = !!v.voz_ms;
  const anteriores = proyecto.pasos.slice(0, props.indice);
  const faltan = anteriores.filter((p) => p.estado !== "aprobado" && !p.sobra);
  const vista = () => {
    setError(undefined);
    const w = window.open("", "_blank"); // ya, dentro del clic: si no, el navegador la bloquea
    api<{ url: string }>("/api/hyperframes/vista", { method: "POST" }).then(({ url }) => { if (w) w.location.href = url; }, (e) => { w?.close(); setError(e.message); });
  };

  return (
    <Marco {...props}
      video={<Reproductor video={video} marcas={inicios(proyecto, true)} src={pasado ? `/api/archivo/reel/assets/clips/voz.mp4?v=${v.voz_ms}` : undefined} />}
      acciones={<>
        <Accion paso={paso} proyecto={proyecto} titulo="Plantilla de la marca" primario={!pasado || paso.estado === "desactualizado"}
          boton={pasado ? "Pasarlo de nuevo" : "Pasar a HyperFrames"} hacer={() => api("/api/hyperframes", { method: "POST" })}
          explica={<>
            {pasado ? "Rehace la voz y la transcripción del reel; los títulos y lo demás que se armó por chat quedan." : <>Copia la plantilla de {proyecto.marca} a <span className="cifras text-papel">reel/</span>, aplica el color a la versión radio en un solo encode y deja la transcripción oficial. Tarda un par de minutos.</>}
            {faltan.length > 0 && <span className="mt-1.5 block text-lapiz">Sin aprobar: {faltan.map((p) => p.nombre).join(", ")}.</span>}
          </>}
        />
        {pasado && (
          <div className="flex flex-col gap-2 border-t border-raya pt-4">
            <button onClick={vista} className="self-start rounded-[3px] bg-papel px-3.5 py-1.5 text-[14px] font-semibold text-base hover:bg-white">Abrir la vista previa</button>
            <p className="text-[13px] text-gris">Se abre en otra pestaña y queda corriendo; los gráficos siguen por chat.</p>
            {error && <p role="alert" className="text-[13px] text-lapiz">{error}</p>}
          </div>
        )}
        <Aprobar paso={paso} proyecto={proyecto} que="Aprobar la vista previa" listo={pasado} rehacer="Pasarlo de nuevo" nota={pasado ? "Es la 2.ª aprobación: después, render final por chat." : "Se aprueba después de pasarlo y mirarlo en la vista previa."} />
      </>}
    >
      <h2 className="text-[13px] font-semibold text-gris">Lo que va al reel</h2>
      <ol className="flex flex-col">
        {anteriores.map((p, i) => (
          <li key={p.id} className="grid grid-cols-[28px_1fr_auto] items-baseline gap-3 border-t border-raya py-2.5">
            <span className="cartel text-[24px] text-tenue">{i + 1}</span>
            <span className="min-w-0">
              <b className="block text-[15px] font-semibold">{p.nombre}</b>
              <span className="block truncate text-[13.5px] text-gris">{elegido(proyecto, p.id)}</span>
            </span>
            <span className={`text-[12.5px] ${p.sobra ? "text-gris" : p.estado === "aprobado" ? "text-papel" : "text-lapiz"}`}>{p.sobra ? "no hace falta" : ESTADO[p.estado].toLowerCase()}</span>
          </li>
        ))}
      </ol>
      {pasado && (
        <p className="text-[14px] text-gris">
          En <span className="cifras text-papel">reel/</span>: el video de <span className="cifras text-papel">{v.voz_s?.toFixed(2)} s</span> {v.color ? (v.partes ? `con el color y ${v.partes} ${v.partes === 1 ? "parte" : "partes"} con otro look` : "con el color aplicado") : "sin color"}
          {v.mudo ? ", mudo (la música va en HyperFrames)" : v.silencios ? `, con ${v.silencios} ${v.silencios === 1 ? "tramo" : "tramos"} sin sonido` : ""}
          {v.palabras === 0 ? ", sin subtítulos" : ", la transcripción"} y <span className="cifras text-papel">build.py</span> armado.
        </p>
      )}
    </Marco>
  );
}
