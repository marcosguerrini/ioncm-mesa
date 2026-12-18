const SIN_VOZ = "VOZ = None  # sin palabras: reel sin voz ni subtítulos (lo puso la Mesa)";

/** Paso 6: la parte «CONTENIDO» de build.py de la plantilla. Solo se tocan las líneas que dependen del corte; el resto
 *  (títulos, dato, portadas) lo arma Claude por chat como hasta ahora. */
const VOZ_TOMA = /\('(\w+)', 'assets\/clips\/voz\.mp4', ([\d.]+), ([\d.]+)\)/;

/** conVoz: false si la transcripción no tiene palabras (un video sin voz): VOZ = None arma el reel sin subtítulos. */
export function contenido(py: string, dur: number, nueva: boolean, conVoz = true): string {
  const d = dur.toFixed(2);
  const linea = (re: RegExp, nuevo: string) => {
    if (!re.test(py)) throw new Error(`build.py no tiene ${nuevo.split(" =")[0]} donde lo espero: revisá la plantilla`);
    py = py.replace(re, nuevo);
  };
  if (nueva) {
    // Copia recién hecha: lo de ejemplo de la plantilla (títulos, dato) no va en este reel.
    linea(/^TOMAS = \[[\s\S]*?^\]/m, `TOMAS = [\n    ('a', 'assets/clips/voz.mp4', 0.0, ${d}),\n]`);
    linea(/^VOZ = .*$/m, conVoz ? `VOZ = 'a'  # toma a la que corresponde assets/transcript.json (la arma la Mesa)` : SIN_VOZ);
    linea(/^TITULOS = \[[\s\S]*?^\]/m, "TITULOS = []");
    linea(/^DATO = .*$/m, "DATO = None");
    linea(/^PASES = .*$/m, `PASES = [${d}]  # momento exacto de cada corte tapado; uno o dos por video. El del cierre lo funde en amarillo.`);
    return py;
  }
  // Reel ya armado: solo la duración de la voz, sin pisar lo que se hizo por chat.
  const m = py.match(VOZ_TOMA);
  if (!m) throw new Error("build.py no tiene la toma de assets/clips/voz.mp4: ponela en TOMAS o borrá reel/ para empezar de la plantilla");
  py = py.replace(VOZ_TOMA, `('${m[1]}', 'assets/clips/voz.mp4', ${m[2]}, ${d})`);
  // El pase del cierre va al final de la voz: si estaba en el final de antes, se corre al de ahora (si no, build.py se cae).
  py = py.replace(/^PASES = \[([^\]]*)\]/m, (linea, lista: string) => {
    const p = lista.split(",").map((x) => x.trim()).filter(Boolean);
    if (p.length && Math.abs(Number(p.at(-1)) - Number(m[3])) < 0.01) p[p.length - 1] = d;
    return `PASES = [${p.join(", ")}]`;
  });
  // Con o sin palabras según la última transcripción; si por chat se eligió otra toma de voz, queda.
  if (!conVoz) return py.replace(/^VOZ = .*$/m, SIN_VOZ);
  // Solo se deshace el None que puso la Mesa: uno puesto por chat (reel sin subtítulos a propósito) queda.
  return py.replace(SIN_VOZ, `VOZ = '${m[1]}'  # toma a la que corresponde assets/transcript.json (la arma la Mesa)`);
}

const AL_ARCHIVO = "scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb48le";
const AL_VIDEO = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p";
/** Un tramo de radio.mp4 (en cuadros, `hasta` sin incluir) y la LUT que lleva. */
export type Segmento = { archivo: string; desde: number; hasta: number };
/** El filtro de color del encode. Sin `segmentos`, color.cube para todo. Con tomas igualadas o partes con otro look, cada
 *  LUT prendida solo en sus cuadros (una vez por archivo, con todos sus tramos). Un solo encode, sin partir el video. */
export function filtroColor(segmentos?: Segmento[]): string {
  if (!segmentos?.length) return `${AL_ARCHIVO},lut3d=file=color.cube:interp=trilinear,${AL_VIDEO}`;
  const por = new Map<string, string[]>();
  for (const s of segmentos) por.set(s.archivo, [...(por.get(s.archivo) ?? []), `between(n,${s.desde},${s.hasta - 1})`]);
  const luts = [...por].map(([f, cuando]) => `lut3d=file=${f}:interp=trilinear:enable='${cuando.join("+")}'`);
  return [AL_ARCHIVO, ...luts, AL_VIDEO].join(",");
}
