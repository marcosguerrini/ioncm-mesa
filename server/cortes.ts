import { z } from "zod";
import { linea1 } from "../web/src/tramos";

/** trabajo/cortes.txt: línea 1, los tramos que quedan («2.35-18.24,18.96-26.6»); después una línea por tramo que sale
 *  («sale 18.24-18.96: arranque en falso»). Una línea que no se entiende se conserva tal cual. */
const num = z.number().finite().nonnegative();
export const Tramo = z.tuple([num, num]).refine(([a, b]) => a < b, "el tramo termina antes de empezar");
export const Motivo = z.object({ a: num, b: num, texto: z.string().trim().min(1).max(300).regex(/^[^\n\r]*$/) });
const Tramos = z.array(Tramo).min(1).max(500)
  .refine((t) => t.every((x, i) => !i || t[i - 1][1] <= x[0]), "los tramos tienen que ir en orden y sin pisarse");
export const Cortes = z.object({ tramos: Tramos, motivos: z.array(Motivo).max(500), otras: z.array(z.string()).default([]) });
export type Cortes = z.infer<typeof Cortes>;

const RANGO = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/;

export class ArchivoMal extends Error {}

export function leerCortes(texto: string): Cortes {
  const [primera = "", ...resto] = texto.split("\n");
  const tramos = primera.split(",").map((r) => r.trim()).filter(Boolean).map((r) => {
    const m = RANGO.exec(r);
    if (!m) throw new ArchivoMal(`cortes.txt: no entiendo el tramo «${r}» de la línea 1`);
    return [Number(m[1]), Number(m[2])] as [number, number];
  });
  const motivos: Cortes["motivos"] = [], otras: string[] = [];
  for (const l of resto) {
    const m = /^sale (\d+(?:\.\d+)?)-(\d+(?:\.\d+)?):\s*(.+)$/.exec(l.trim());
    if (m) motivos.push({ a: Number(m[1]), b: Number(m[2]), texto: m[3].trim() });
    else if (l.trim()) otras.push(l);
  }
  const c = Cortes.safeParse({ tramos, motivos, otras });
  if (!c.success) throw new ArchivoMal(`cortes.txt: ${c.error.issues.map((i) => i.message).join("; ")}`);
  return c.data;
}

export function escribirCortes({ tramos, motivos, otras }: Cortes): string {
  return [
    linea1(tramos),
    ...[...motivos].sort((x, y) => x.a - y.a).map((m) => `sale ${linea1([[m.a, m.b]])}: ${m.texto}`),
    ...otras,
  ].join("\n") + "\n";
}
