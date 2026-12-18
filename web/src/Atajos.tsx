import { useEffect, useRef } from "react";
import { X } from "lucide-react";

type Fila = [string, string];
const VIDEO: Fila[] = [
  ["Espacio", "Reproducir o pausar"],
  ["← →", "Un cuadro atrás o adelante (con ⇧, diez)"],
  ["J  K  L", "Hacia atrás, frenar, hacia adelante (otra vez: más rápido)"],
];
const MESA: Fila[] = [
  ["1 a 6", "Ir a ese paso"],
  ["[  ]", "Paso anterior o siguiente"],
  ["?", "Esta ayuda"],
];
const PASOS: Record<string, { titulo: string; filas: Fila[] }> = {
  tomas: { titulo: "Tomas", filas: [["↑ ↓ en cada toma", "Cambiar el orden; × la saca del video"], ["Altavoz en cada toma", "Sacarle el audio a esa toma (la imagen queda)"], ["⌘Z  ⇧⌘Z", "Deshacer y rehacer el orden"]] },
  audio: { titulo: "Audio", filas: [["Soltar una barra", "Prueba 10 s con ese ajuste"], ["A  B", "Escuchar sin limpiar o limpia"]] },
  transcripcion: { titulo: "Transcripción", filas: [["Clic en una palabra", "Escucharla y corregirla"], ["⌘Z  ⇧⌘Z", "Deshacer y rehacer una corrección"]] },
  cortes: {
    titulo: "Cortes",
    filas: [
      ["Clic en una palabra", "Sacarla o recuperarla"],
      ["⇧ + clic", "Todo desde la última palabra que tocaste"],
      ["Arrastrar sobre la onda", "Cortar ese tramo (o silenciarlo, con S)"],
      ["S", "Arrastrar sobre la onda corta o silencia"],
      ["P", "Partir en dos el pedazo del cabezal (en la tira «Orden»)"],
      ["Arrastrar un pedazo", "Moverlo de lugar en la tira «Orden» (o Alt ← →); «Duplicar» suma una copia"],
      ["Clic o arrastre en la regla", "Mover el video"],
      ["Arrastrar un borde", "Mover el corte; elegido, ← → lo mueven de a un cuadro"],
      ["/", "Escuchar el corte más cercano: 2 s antes y 2 s después"],
      ["⌘+  ⌘−  ⇧Z", "Acercar, alejar y ver toda la onda (también pellizcando)"],
      ["N", "Prender o apagar el imán; Alt mientras arrastrás lo suelta"],
      ["M", "Dejarle una nota al agente en ese momento"],
      ["Esc", "Soltar el borde elegido"],
      ["⌘Z  ⇧⌘Z", "Deshacer y rehacer"],
    ],
  },
  color: { titulo: "Color", filas: [["Tocar un pedazo de la tira", "Darle su look (P parte el pedazo en el cabezal)"], ["Doble clic en una barra", "Volverla a cero"], ["Clic en la curva", "Sumar un punto; doble clic o clic derecho lo saca"], ["⌘Z  ⇧⌘Z", "Deshacer y rehacer"]] },
  hyperframes: { titulo: "HyperFrames", filas: [] },
};

/** Los atajos y gestos: los de siempre y los del paso que se ve. */
export function Atajos({ paso, abierto, cerrar }: { paso: string; abierto: boolean; cerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  const propio = PASOS[paso];
  const grupo = (titulo: string, filas: Fila[]) => filas.length > 0 && (
    <section>
      <h3 className="mb-1.5 text-[13px] font-semibold text-gris">{titulo}</h3>
      <dl className="grid grid-cols-[minmax(0,13em)_1fr] gap-x-5">
        {filas.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="cifras border-t border-raya py-2 text-[13px] text-papel">{k}</dt>
            <dd className="border-t border-raya py-2 text-[14px] text-papel/90">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <dialog ref={ref} onClose={cerrar} onClick={(e) => e.target === ref.current && cerrar()} aria-labelledby="atajos-titulo"
      className="m-auto w-[min(720px,92vw)] rounded-md bg-tira p-0 text-papel backdrop:bg-base/70">
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-center">
          <h2 id="atajos-titulo" className="cartel mr-auto text-[36px]">Atajos</h2>
          <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-[3px] text-gris hover:bg-cuadro hover:text-papel"><X size={18} /></button>
        </div>
        {propio && grupo(`En ${propio.titulo}`, propio.filas)}
        {grupo("Video, en todos los pasos", VIDEO)}
        {grupo("La Mesa", MESA)}
      </div>
    </dialog>
  );
}
