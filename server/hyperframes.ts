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
  // Con o sin palabras según la última transcripción; si por chat se eligió otra toma de voz, queda.
  if (!conVoz) return py.replace(/^VOZ = .*$/m, SIN_VOZ);
  // Solo se deshace el None que puso la Mesa: uno puesto por chat (reel sin subtítulos a propósito) queda.
  return py.replace(SIN_VOZ, `VOZ = '${m[1]}'  # toma a la que corresponde assets/transcript.json (la arma la Mesa)`);
}

const AL_ARCHIVO = "scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb48le";
const AL_VIDEO = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p";
/** El filtro de color del encode. Sin `cortes`, color.cube para todo. Con las tomas igualadas, color-1.cube… color-N.cube,
 *  cada uno prendido solo en los cuadros de su toma: `cortes` son los cuadros de radio.mp4 donde empieza cada toma desde
 *  la segunda (N − 1 números). Un solo encode, sin partir el video. */
export function filtroColor(cortes?: number[]): string {
  if (!cortes) return `${AL_ARCHIVO},lut3d=file=color.cube:interp=trilinear,${AL_VIDEO}`;
  const luts = [0, ...cortes].map((desde, i) => {
    const hasta = cortes[i];
    const cuando = [i ? `gte(n,${desde})` : "", hasta !== undefined ? `lt(n,${hasta})` : ""].filter(Boolean).join("*") || "1";
    return `lut3d=file=color-${i + 1}.cube:interp=trilinear:enable='${cuando}'`;
  });
  return [AL_ARCHIVO, ...luts, AL_VIDEO].join(",");
}
