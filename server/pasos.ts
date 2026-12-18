import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Trabajo } from "./procesos";
import { escribirArchivo, ruta } from "./archivos";

/** Los pasos en orden: qué hace cada uno, qué archivos de trabajo/ deja (una lista = vale el primero que exista;
 *  por chat preparar.sh deja tomas.mp4 directo), qué video muestra y qué se va a poder tocar. Única fuente: la página
 *  los recibe de /api/proyecto. */
type PasoDef = { id: string; nombre: string; ok?: string; hace: string; archivos: (string | string[])[]; video: string[]; pedido: string; tocar: string[] };

export const PASOS: PasoDef[] = [
  {
    id: "tomas", nombre: "Tomas", hace: "Une las tomas, pasa el HDR del iPhone a SDR y las lleva a 30 fps.",
    archivos: [["tomas-original.mp4", "tomas.mp4"]], video: ["tomas-original.mp4", "tomas.mp4"], pedido: "prepará las tomas",
    tocar: ["Elegir qué audio usa el video: voz, música y voz, o sin audio.", "Ver las tomas en orden, con su duración y dónde empieza cada una.", "Reordenarlas, sacar una o sacarle el audio a una."],
  },
  {
    id: "audio", nombre: "Audio", hace: "Limpia la voz: reducción de ruido, ecualización, compresión y −20 LUFS.",
    archivos: ["tomas.mp4"], video: ["tomas.mp4"], pedido: "limpiá la voz",
    tocar: ["Elegir entre original, suave, fuerte o sin audio.", "Mover las barras de reducción y de retoque y comparar 10 s contra el original."],
  },
  {
    id: "transcripcion", nombre: "Transcripción", hace: "Transcribe palabra por palabra con Parakeet y aplica las correcciones de la marca.",
    archivos: ["tomas.json"], video: ["tomas.mp4"], pedido: "transcribí las tomas",
    tocar: ["Leer el texto con sus tiempos.", "Corregir una palabra; si es un nombre propio, se suma a las correcciones de la marca.", "Seguir sin transcripción si el video no tiene voz."],
  },
  {
    id: "cortes", nombre: "Cortes", ok: "1.ª aprobación", hace: "Propone qué queda y qué sale de la versión radio, con un motivo por corte.",
    archivos: ["cortes.txt", "radio.mp4", "radio.json"], video: ["radio.mp4", "tomas.mp4"], pedido: "proponé los cortes",
    tocar: ["Ver lo que sale tachado, con su motivo.", "Tocar una palabra para recuperarla y mover los bordes cuadro a cuadro.", "Silenciar un tramo, y mover, partir o duplicar pedazos.", "Armar la versión radio y ver las advertencias de la verificación en su lugar."],
  },
  {
    id: "color", nombre: "Color", hace: "Un preset y ajustes de color, en vivo sobre el video cortado.",
    archivos: ["color.cube"], video: ["radio.mp4"], pedido: "proponé el color",
    tocar: ["Elegir un preset y ajustar temperatura, exposición, contraste, saturación y curvas.", "Darle otro look a un pedazo del video, en la misma tira de Cortes.", "Comparar antes y después en vivo."],
  },
  {
    id: "hyperframes", nombre: "HyperFrames", ok: "2.ª aprobación", hace: "Pasa el corte con su color y la transcripción a la plantilla de la marca.",
    archivos: ["radio.mp4", "radio.json", "color.cube"], video: [], pedido: "pasalo a HyperFrames",
    tocar: ["Ver el resumen de lo elegido en cada paso.", "Pasarlo a la plantilla y abrir la vista previa de HyperFrames."],
  },
];

const Estado = z.enum(["pendiente", "propuesto", "cambiado", "aprobado", "desactualizado"]);
const Paso = z.object({ estado: Estado.default("pendiente"), propuesta: z.string().optional(), motivos: z.array(z.string()).default([]), valores: z.record(z.string(), z.unknown()).optional() });
const Cambio = z.looseObject({ paso: z.string(), cuando: z.string(), quien: z.string(), que: z.string() });
const Archivo = z.looseObject({ version: z.literal(1), pasos: z.record(z.string(), Paso).default({}), cambios: z.array(Cambio).default([]) });
const vacio = Paso.parse({});
export const textoZod = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");

export type Estado = z.infer<typeof Estado>;

/** Lee trabajo/pasos.json. Si no existe, todos los pasos quedan pendientes; si está mal, se informa sin romper. */
export function leerPasos(raiz: string) {
  const p = join(raiz, "trabajo", "pasos.json");
  let datos: z.infer<typeof Archivo> = { version: 1, pasos: {}, cambios: [] };
  let error: string | undefined;
  if (existsSync(p)) {
    try {
      datos = Archivo.parse(JSON.parse(readFileSync(p, "utf8")));
    } catch (e) {
      error = e instanceof z.ZodError ? textoZod(e) : (e as Error).message;
    }
  }
  const pasos = PASOS.map((d) => ({ ...d, ...(datos.pasos[d.id] ?? vacio) })); // Paso descarta claves de más: no pisa la definición
  // Un video sin audio (elegido en el Paso 1) no necesita limpiar la voz ni transcribirla: esos pasos no frenan a los otros.
  const sinAudio = pasos.find((p) => p.id === "tomas")?.valores?.audio === "sin";
  return { error, cambios: datos.cambios, pasos: pasos.map((p) => ({ ...p, sobra: sinAudio && (p.id === "audio" || p.id === "transcripcion") })) };
}

export type Proyecto = ReturnType<typeof leerPasos> & { nombre: string; carpeta: string; marca: string; archivos: { nombre: string; bytes: number; ms: number }[]; crudos: string[]; proceso?: Trabajo };

/** La Mesa anota en pasos.json: cambia el estado (y los valores) de un paso y suma una línea a «cambios» si dice `que`. Si el paso
 *  quedó «cambiado» (o rehízo su archivo: `siguientes`), los siguientes que ya tenían algo pasan a «desactualizado». Conserva todo lo que no toca. */
/** La marca del video, guardada en su pasos.json: así cada proyecto se abre con la suya. */
export function marcaGuardada(raiz: string): string | undefined {
  const p = join(raiz, "trabajo", "pasos.json");
  try { const m = existsSync(p) && JSON.parse(readFileSync(p, "utf8")).marca; return typeof m === "string" ? m : undefined; } catch { return undefined; }
}
export function guardarMarca(raiz: string, marca: string) {
  const p = ruta(raiz, "trabajo/pasos.json", { escribir: true });
  const datos = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : { version: 1 };
  Archivo.parse(datos); // roto: no se pisa
  escribirArchivo(raiz, "trabajo/pasos.json", JSON.stringify({ ...datos, marca }, null, 1) + "\n");
}

export function anotarPaso(raiz: string, id: string, { estado, valores, que, siguientes = estado === "cambiado" }: { estado?: Estado; valores?: Record<string, unknown>; que?: string; siguientes?: boolean }) {
  const p = ruta(raiz, "trabajo/pasos.json", { escribir: true });
  // Si pasos.json existe pero está roto no se pisa: se pierde lo que escribió Claude.
  // Se valida, pero se escribe el original para no perder claves que la Mesa no conoce.
  const datos = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : { version: 1 };
  Archivo.parse(datos);
  const pasos: Record<string, Record<string, unknown>> = (datos.pasos ??= {});
  pasos[id] = { ...pasos[id], ...(estado && { estado }), ...(valores && { valores: { ...(pasos[id]?.valores as object), ...valores } }) };
  if (siguientes)
    for (const d of PASOS.slice(PASOS.findIndex((x) => x.id === id) + 1))
      if (pasos[d.id] && pasos[d.id].estado !== "pendiente") pasos[d.id].estado = "desactualizado";
  const cuando = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  if (que) (datos.cambios ??= []).push({ paso: id, cuando, quien: "Mesa", que });
  escribirArchivo(raiz, "trabajo/pasos.json", JSON.stringify(datos, null, 1) + "\n");
}
