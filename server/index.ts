import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { serveStatic } from "hono/bun";
import { parseArgs } from "node:util";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { cp } from "node:fs/promises";
import { homedir } from "node:os";
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, watch, type FSWatcher } from "node:fs";
import { z } from "zod";
import { abrirCarpeta, escribirArchivo, Prohibido, reemplazar, ruta } from "./archivos";
import { anotarPaso, guardarMarca, leerPasos, marcaGuardada, textoZod, type Proyecto } from "./pasos";
import { aRadio, deRadio, duracion, enOrden, enRadio, linea1, masRuido, minutos, secuencia, sumar, unir, type Tramo as T } from "../web/src/tramos";
import { aCube, conParte, hornear, igualadas, LOOKS, MAX_PARTES, MAX_TOMAS, N, RANGOS, tramosDeColor } from "../web/src/lut";
import { ArchivoMal, Cortes, escribirCortes, leerCortes, Tramo } from "./cortes";
import { onda } from "./onda";
import { contenido, filtroColor, type Segmento } from "./hyperframes";
import { avisos, cancelar, empezar, trabajo as proceso, WIN } from "./procesos";

const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), allowPositionals: true, options: { marca: { type: "string" } } });
if (positionals.length > 1) {
  console.error("Uso: bun run mesa [<carpeta-del-video>] [--marca <marca de marcas.json>]  (sin carpeta, abre el último proyecto)");
  process.exit(2);
}
const casa = (p: string) => p.replace(/^~(?=\/)/, homedir());
// `videos` (opcional): la carpeta donde están los videos de la marca, para elegirlos desde la Mesa.
const Marca = z.object({ nombre: z.string(), plantilla: z.string().transform(casa), correcciones: z.string().transform(casa), videos: z.string().transform(casa).optional() });
// La configuración de cada persona vive fuera del repo (el plugin se reemplaza al actualizarse): marcas.json y ultimo-audio.json.
const CONFIG = casa(process.env.MESA_CONFIG ?? "~/.config/ioncm-mesa");
const MARCAS = join(CONFIG, "marcas.json");
if (!existsSync(MARCAS)) {
  console.error(`Falta ${MARCAS}: copiá marcas.example.json de la Mesa ahí y poné la plantilla y las correcciones de tus marcas.`);
  process.exit(2);
}
const marcas = z.record(z.string(), Marca).parse(JSON.parse(readFileSync(MARCAS, "utf8")));

// ——— El proyecto abierto. Se cambia desde la página (solo a carpetas de las listas de abajo) o al arrancar. ———
let raiz!: string;
let marca!: z.infer<typeof Marca>;
// Los proyectos abiertos hace poco, el último primero, con su marca. Es de la Mesa, no del video: vive junto a marcas.json.
const PROYECTOS = join(CONFIG, "proyectos.json");
const Reciente = z.object({ carpeta: z.string(), marca: z.string() });
const recientes = () => {
  const r = existsSync(PROYECTOS) && z.array(Reciente).safeParse(JSON.parse(readFileSync(PROYECTOS, "utf8")));
  return r && r.success ? r.data : [];
};
/** Las carpetas que la página puede abrir: las recientes y las de `videos` de cada marca. Nunca una ruta escrita en la página. */
function elegibles() {
  const vistos = new Set<string>(), lista: { carpeta: string; marca: string; reciente: boolean }[] = [];
  const sumar = (dir: string, m: string, reciente: boolean) => {
    const carpeta = existsSync(dir) ? realpathSync.native(dir) : ""; // la misma ruta que guarda abrirProyecto
    if (carpeta && !vistos.has(carpeta) && marcas[m]) { vistos.add(carpeta); lista.push({ carpeta, marca: m, reciente }); }
  };
  for (const r of recientes()) sumar(r.carpeta, r.marca, true);
  for (const [id, m] of Object.entries(marcas))
    if (m.videos && existsSync(m.videos))
      for (const d of readdirSync(m.videos, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name)))
        sumar(join(m.videos, d.name), id, false);
  return lista;
}
/** Abre una carpeta: su marca es la pedida, la que quedó en su pasos.json o la de la última vez. Lanza un Error explicado. */
function abrirProyecto(carpeta: string, pedida?: string) {
  const r = abrirCarpeta(carpeta);
  const id = pedida ?? marcaGuardada(r) ?? recientes().find((x) => x.carpeta === r)?.marca;
  if (!id) throw new Error(`¿De qué marca es ${basename(r)}? Abrila con --marca (marcas en marcas.json: ${Object.keys(marcas).join(", ")})`);
  if (!marcas[id]) throw new Error(`No conozco la marca «${id}». Marcas en marcas.json: ${Object.keys(marcas).join(", ")}`);
  mkdirSync(join(r, "trabajo"), { recursive: true });
  if (marcaGuardada(r) !== id) guardarMarca(r, id);
  [raiz, marca] = [r, marcas[id]];
  mkdirSync(CONFIG, { recursive: true });
  reemplazar(PROYECTOS, JSON.stringify([{ carpeta: r, marca: id }, ...recientes().filter((x) => x.carpeta !== r)].slice(0, 20), null, 1) + "\n");
  vigilar();
}

const PUERTO = Number(process.env.MESA_PORT ?? 4848);
const DEV = !!process.env.MESA_DEV; // con Vite en 5199 delante (bun run dev)
const hosts = new Set([PUERTO, ...(DEV ? [5199] : [])].flatMap((p) => [`127.0.0.1:${p}`, `localhost:${p}`]));
const origenes = new Set([...hosts].map((h) => `http://${h}`));

const app = new Hono();

// Contra DNS rebinding: solo pedidos dirigidos a este servidor local y desde su propia página. Sec-Fetch-Site frena
// también a una página ajena que pide un archivo con <video src> o <img src>, que no mandan Origin. Abrir la Mesa
// desde un enlace sí se deja: es una navegación de página completa y el otro sitio no puede leerla.
const sitios = new Set(["same-origin", "none", undefined]);
app.use(async (c, next) => {
  const origen = c.req.header("origin");
  const ajeno = !sitios.has(c.req.header("sec-fetch-site")) && !(c.req.header("sec-fetch-mode") === "navigate" && c.req.header("sec-fetch-dest") === "document");
  if (!hosts.has(c.req.header("host") ?? "") || (origen && !origenes.has(origen)) || ajeno) return c.text("prohibido", 403, { "Cache-Control": "no-store" });
  await next();
});
app.onError((e, c) =>
  e instanceof Prohibido ? c.json({ error: e.message }, 403)
  : e instanceof z.ZodError ? c.json({ error: textoZod(e) }, 400)
  : e instanceof ArchivoMal ? c.json({ error: e.message }, 409)
  : (console.error(e), c.json({ error: "error interno" }, 500)));

// Un temporal puede desaparecer entre readdir y stat, o ser un enlace roto: se saltea.
const trabajo = () =>
  readdirSync(join(raiz, "trabajo")).flatMap((n) => {
    const st = !n.startsWith(".") && statSync(join(raiz, "trabajo", n), { throwIfNoEntry: false });
    return st ? [{ nombre: n, bytes: st.size, ms: Math.round(st.mtimeMs) }] : [];
  });

app.get("/api/proyecto", (c) => c.json<Proyecto>({ nombre: basename(raiz), carpeta: raiz, marca: marca.nombre, archivos: trabajo(), crudos: crudos(), proceso: proceso(), ...leerPasos(raiz) }));

// Archivos de la carpeta del video (solo lectura), p. ej. /api/archivo/trabajo/tomas.mp4
app.get("/api/archivo/*", (c) => {
  const rel = decodeURIComponent(c.req.path.slice("/api/archivo/".length));
  const p = ruta(raiz, rel);
  return statSync(p, { throwIfNoEntry: false })?.isFile() ? new Response(Bun.file(p)) : c.json({ error: "no existe" }, 404);
});

// Paso 4 Cortes. Los scripts de flujo-video se llaman tal cual, con lista de argumentos y rutas fijas dentro de trabajo/.
const S = casa(process.env.MESA_SCRIPTS ?? resolve(import.meta.dir, "../skills/flujo-video/scripts")); // los de la skill que viene con la Mesa
const enTrabajo = (n: string) => ruta(raiz, `trabajo/${n}`);
/** tomas.json es una lista de palabras o {"words": [...]}, según quién lo escribió. */
const lista = (d: unknown): { text: string }[] => (Array.isArray(d) ? d : (d as { words: { text: string }[] }).words);
const palabras = (d: unknown) => z.array(z.object({ text: z.string(), start: z.number(), end: z.number() })).parse(lista(d));
const cortesActuales = () => (existsSync(enTrabajo("cortes.txt")) ? leerCortes(readFileSync(enTrabajo("cortes.txt"), "utf8")) : undefined);
const queda = (t: Cortes["tramos"]) => minutos(duracion(t));
const correcciones = () => (existsSync(marca.correcciones) ? [marca.correcciones] : []);
const valores = (id: string) => (leerPasos(raiz).pasos.find((p) => p.id === id)?.valores ?? {}) as Record<string, unknown>;
// pasos.json lo puede escribir cualquiera (un agente, una carpeta compartida) y estos números terminan dentro de filtros de ffmpeg.
const Inicios = z.array(z.number().nonnegative().finite()).min(1).max(MAX_TOMAS);
const inicios = () => { const r = Inicios.safeParse(valores("tomas").inicios); return r.success ? r.data : undefined; };
const corriendo = (c: Context) => (proceso()?.estado === "corriendo" ? c.json({ error: "esperá a que termine el proceso que corre" }, 423) : undefined); // 423: ocupado, distinto de los demás 409
const arrancado = (c: Context, ok: boolean) => (ok ? c.json({ ok }) : c.json({ error: "ya hay un proceso corriendo" }, 423));

// Orden de los tramos (Cortes): los pedazos en el orden en que suenan, con repetidos si se duplicó uno. Sin orden, el del video.
const Pedazos = z.array(Tramo).max(100);
const leidos = (x: unknown) => { const r = Pedazos.safeParse(x); return r.success ? r.data : []; };
const ordenCortes = () => leidos(valores("cortes").orden);
/** Lo que suena en radio.mp4, en orden y con los pedazos seguidos ya unidos. Su línea es la «radio» de pasos.json. */
const sonando = (tramos: T[]) => unir(secuencia(tramos, ordenCortes()));
/** Si un paso ya tenía algo, queda para rehacer (lo que cambió solo lo afecta a él, no a los del medio). */
const desactualizar = (id: string) => {
  if ((leerPasos(raiz).pasos.find((p) => p.id === id)?.estado ?? "pendiente") !== "pendiente") anotarPaso(raiz, id, { estado: "desactualizado" });
};
const INF = 1e6; // la última toma va hasta el final
/** Dónde no suena nada en radio.mp4: todo el video («Sin audio» en el Paso 2), las tomas silenciadas en el Paso 1 y los
 *  tramos silenciados en Cortes. Se aplica al pasar a HyperFrames, como el color. */
function mudos(s: T[]): T[] {
  if (valores("audio").preset === "sin" || valores("tomas").audio === "sin") return [[0, duracion(s)]];
  // Las tomas como están en tomas.mp4: si después se reordenaron sin prepararlas de nuevo, valen las de «preparadas».
  const t = valores("tomas") as { orden?: unknown; mudas?: unknown; preparadas?: { orden?: unknown; inicios?: unknown } };
  const prep = inicios() ? { orden: t.orden, inicios: inicios() } : t.preparadas;
  const p = Inicios.safeParse(prep?.inicios), ini = p.success && p.data ? p.data : [];
  const orden = Array.isArray(prep?.orden) ? prep.orden : [], mudas = Array.isArray(t.mudas) ? t.mudas : [];
  const tomas = orden.flatMap((n, i): T[] => (mudas.includes(n) && ini[i] !== undefined ? [[ini[i], ini[i + 1] ?? INF]] : []));
  return [...tomas, ...leidos(valores("cortes").silencios)].flatMap((r) => enRadio(s, r)).reduce<T[]>((n, [a, b]) => sumar(n, a, b), []);
}

app.get("/api/palabras", (c) => {
  if (!existsSync(enTrabajo("tomas.json"))) return c.json({ error: "falta trabajo/tomas.json (Paso 3)" }, 404);
  return c.json(palabras(JSON.parse(readFileSync(enTrabajo("tomas.json"), "utf8"))));
});

app.get("/api/cortes", async (c) => {
  if (!existsSync(enTrabajo("tomas.json"))) return c.json({ error: "falta trabajo/tomas.json (Paso 3)" }, 404);
  // dur: sin palabras (un video sin voz), lo que queda por defecto es el video entero.
  return c.json({ palabras: palabras(JSON.parse(readFileSync(enTrabajo("tomas.json"), "utf8"))), cortes: cortesActuales() ?? null, dur: existsSync(enTrabajo("tomas.mp4")) ? await duracionDe(enTrabajo("tomas.mp4")) : 0 });
});

app.get("/api/onda", async (c) => {
  if (!existsSync(enTrabajo("tomas.mp4"))) return c.json({ error: "falta trabajo/tomas.mp4 (Paso 1)" }, 404);
  return c.json(await onda(enTrabajo("tomas.mp4"), enTrabajo(".mesa/onda.json")));
});

app.put("/api/cortes", async (c) => {
  const nuevo = Cortes.omit({ otras: true }).parse(await c.req.json());
  const antes = cortesActuales();
  const texto = escribirCortes({ ...nuevo, otras: antes?.otras ?? [] });
  if (antes && texto === escribirCortes(antes)) return c.json({ ok: true }); // nada cambió: no se pierde la aprobación
  escribirArchivo(raiz, "trabajo/cortes.txt", texto);
  anotarPaso(raiz, "cortes", { estado: "cambiado", que: `queda ${queda(nuevo.tramos)} en ${nuevo.tramos.length} tramos` });
  return c.json({ ok: true });
});

// Notas para el agente (tecla M en Cortes), en el tiempo de las tomas. No cambian el estado del paso: no son un corte.
const Nota = z.object({ t: z.number().min(0), texto: z.string().trim().min(1).max(500) });
app.put("/api/cortes/notas", async (c) => {
  const { notas } = z.object({ notas: z.array(Nota).max(200) }).parse(await c.req.json());
  anotarPaso(raiz, "cortes", { valores: { notas: notas.sort((a, b) => a.t - b.t) } });
  return c.json({ ok: true });
});

app.put("/api/cortes/orden", async (c) => {
  const espera = corriendo(c); // al terminar, la versión radio anotaría el orden de antes
  if (espera) return espera;
  const { orden } = z.object({ orden: Pedazos }).parse(await c.req.json());
  if (JSON.stringify(orden) === JSON.stringify(ordenCortes())) return c.json({ ok: true });
  anotarPaso(raiz, "cortes", { estado: "cambiado", valores: { orden }, que: orden.length ? `ordenó ${orden.length} pedazos` : "volvió al orden del video" });
  return c.json({ ok: true });
});

// Tramos que quedan en el video pero sin sonido (el chiste se oye, el resto va con la música de HyperFrames).
app.put("/api/cortes/silencios", async (c) => {
  const espera = corriendo(c); // al terminar, HyperFrames taparía el «desactualizado»
  if (espera) return espera;
  const { silencios } = z.object({ silencios: Pedazos }).parse(await c.req.json());
  const n = silencios.sort((x, y) => x[0] - y[0]).reduce<T[]>((m, [a, b]) => sumar(m, a, b), []);
  anotarPaso(raiz, "cortes", { valores: { silencios: n }, que: n.length ? `${n.length} ${n.length === 1 ? "tramo" : "tramos"} sin sonido` : "sin tramos silenciados" });
  desactualizar("hyperframes");
  return c.json({ ok: true });
});

app.post("/api/cortes/radio", (c) => {
  const cortes = cortesActuales();
  if (!cortes) return c.json({ error: "todavía no hay cortes.txt" }, 409);
  const tramos = linea1(cortes.tramos), s = sonando(cortes.tramos), reordenar = !enOrden(s);
  // Rutas absolutas y ya revisadas (las que se escriben, con permiso de escritura: un enlace a crudos/ o afuera se rechaza).
  // Los scripts corren desde su carpeta, no desde la del video: cortar.sh busca transcript-cut también en ./.claude/.
  const [tomas, tomasJson] = [enTrabajo("tomas.mp4"), enTrabajo("tomas.json")];
  const [radio, radioJson] = [ruta(raiz, "trabajo/radio.mp4", { escribir: true }), ruta(raiz, "trabajo/radio.json", { escribir: true })];
  // Con otro orden (o un pedazo duplicado): cortar.sh arma el corte en el orden del video para transcribirlo y verificarlo,
  // y después la Mesa pega los pedazos en su orden desde tomas.mp4 (un solo encode del video que queda).
  const [corte, corteJson, ordenado] = ["trabajo/.mesa/corte.mp4", "trabajo/.mesa/corte.json", "trabajo/.mesa/radio.mp4"].map((r) => ruta(raiz, r, { escribir: true }));
  mkdirSync(dirname(corte), { recursive: true });
  // Sin palabras (música, un video sin voz) no hay nada que transcribir ni verificar.
  const conVoz = palabras(JSON.parse(readFileSync(tomasJson, "utf8"))).length > 0;
  const etapas = [...(conVoz || !reordenar ? ["Cortando"] : []), ...(conVoz ? ["Transcribiendo el corte", "Verificando"] : []), ...(reordenar ? ["Pegando los pedazos en su orden"] : [])];
  const ok = empezar("cortes", etapas, S, async (etapa) => {
    let i = 0;
    anotarPaso(raiz, "cortes", { valores: { radio: null, verificar: [], variaciones: [] } }); // si se corta a mitad, radio.mp4 no vale
    const [video, json] = reordenar ? [corte, corteJson] : [radio, radioJson];
    if (conVoz || !reordenar) await etapa(i++, [`${S}/cortar.sh`, tomas, tomasJson, tramos, video]);
    let verificar: string[] = [], variaciones: string[] = [];
    if (conVoz) {
      await etapa(i++, [`${S}/transcribir.sh`, video, json, ...correcciones()]);
      const sal = await etapa(i++, ["python3", `${S}/palabras.py`, "verificar", tomasJson, tramos, json], [0, 1]);
      // palabras.py sale con 1 si encontró palabras perdidas, pero también si se cayó: sin su resumen no hay verificación.
      if (!/esperadas \d+ · en el corte \d+/.test(sal)) throw new Error("la verificación no terminó (palabras.py no dio su resumen)");
      const tras = (clave: string) => sal.split("\n").filter((l) => l.includes(clave)).map((l) => l.slice(l.indexOf(clave) + clave.length).trim());
      [verificar, variaciones] = [tras("corregir el tramo:"), tras("si hay dudas):")];
    } else escribirArchivo(raiz, `trabajo/${reordenar ? ".mesa/corte.json" : "radio.json"}`, JSON.stringify({ words: [] }) + "\n");
    if (reordenar) {
      // Una entrada por pedazo (con -ss, que es exacto al recodificar): con una sola, ffmpeg guardaría en memoria cada cuadro
      // de lo que suena después hasta llegarle el turno (gigas con un pedazo del final puesto al principio).
      const entradas = s.flatMap(([a, b]) => ["-ss", String(a), "-t", String(Math.round((b - a) * 1000) / 1000), "-i", tomas]);
      const partes = s.map((_, k) => `[${k}:v]setpts=PTS-STARTPTS[v${k}];[${k}:a]asetpts=PTS-STARTPTS[a${k}]`);
      const grafo = `${partes.join(";")};${s.map((_, k) => `[v${k}][a${k}]`).join("")}concat=n=${s.length}:v=1:a=1[v][a]`;
      await etapa(i, ["ffmpeg", "-v", "error", "-y", ...entradas, "-filter_complex", grafo, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", ordenado]);
      // Las palabras del corte en orden, llevadas a su lugar en cada pedazo (en todas sus copias).
      const enTomas = palabras(JSON.parse(readFileSync(corteJson, "utf8"))).map((w) => ({ text: w.text, start: deRadio(cortes.tramos, w.start), end: deRadio(cortes.tramos, w.end) }));
      let n = 0;
      const words = s.flatMap(([a, b]) => {
        const aca = enTomas.filter((w) => a <= (w.start + w.end) / 2 && (w.start + w.end) / 2 < b).map((w) => ({ text: w.text, start: n + Math.max(0, w.start - a), end: n + Math.min(b, w.end) - a }));
        n += b - a;
        return aca;
      });
      escribirArchivo(raiz, "trabajo/radio.json", JSON.stringify({ words }) + "\n");
      renameSync(ordenado, radio);
    }
    anotarPaso(raiz, "cortes", { valores: { radio: linea1(s), verificar, variaciones }, que: `armó la versión radio (${minutos(duracion(s))}${reordenar ? ", en otro orden" : ""})` });
  });
  return arrancado(c, ok);
});

// Paso 1 Tomas: los videos de crudos/ en el orden de pasos.json (los que no están, fuera del video).
const VIDEO = /^[^.].*\.(mov|mp4|m4v)$/i;
const crudos = () => (existsSync(join(raiz, "crudos")) ? readdirSync(join(raiz, "crudos")).filter((n) => VIDEO.test(n)).sort() : []);
const orden = () => {
  const o = valores("tomas").orden, hay = crudos();
  return Array.isArray(o) ? o.filter((n): n is string => hay.includes(n)) : hay;
};
const TONEMAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";
const salida = async (cmd: string[]) => {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "ignore" });
  const t = await new Response(p.stdout).text();
  return (await p.exited) === 0 ? t : "";
};
const durs = new Map<string, number>(); // por ruta y fecha del archivo
const duracionDe = async (p: string) => {
  const k = `${p}:${statSync(p).mtimeMs}`;
  if (!durs.has(k)) durs.set(k, Number(await salida(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p])) || 0);
  return durs.get(k)!;
};
app.get("/api/tomas", async (c) => {
  const tomas = crudos().map((nombre) => ({ nombre, p: ruta(raiz, `crudos/${nombre}`) }));
  // En macOS el cuadro lo saca qlmanage, que pasa el HDR del iPhone a SDR como en Fotos; en los demás, ffmpeg con el mismo
  // tone-mapping que preparar.sh (zscale) si el video es HDR; si no lo es, o falta zscale, un cuadro tal cual.
  const cuadros = ruta(raiz, "trabajo/.mesa/cuadros", { escribir: true });
  const png = (p: string) => join(cuadros, `${basename(p)}.png`);
  const faltan = tomas.filter((t) => !existsSync(png(t.p))).map((t) => t.p);
  if (faltan.length) mkdirSync(cuadros, { recursive: true });
  if (faltan.length && process.platform === "darwin") await salida(["qlmanage", "-t", "-s", "360", "-o", cuadros, ...faltan]);
  else for (const p of faltan) {
    const cuadro = (vf: string) => salida(["ffmpeg", "-v", "error", "-y", "-i", p, "-frames:v", "1", "-vf", `${vf}scale=360:-2`, png(p)]);
    const hdr = /smpte2084|arib-std-b67/.test(await salida(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", p]));
    if (hdr) await cuadro(`${TONEMAP},`);
    if (!existsSync(png(p))) await cuadro("");
  }
  return c.json({
    orden: orden(),
    tomas: await Promise.all(tomas.map(async ({ nombre, p }) => ({ nombre, dur: await duracionDe(p), cuadro: existsSync(png(p)) ? `trabajo/.mesa/cuadros/${basename(p)}.png` : null }))),
  });
});

app.put("/api/tomas", async (c) => {
  const espera = corriendo(c); // al terminar, el proceso anotaría su orden encima
  if (espera) return espera;
  const { orden: nuevo } = z.object({ orden: z.array(z.string()).min(1).max(200) }).parse(await c.req.json());
  const hay = crudos();
  if (new Set(nuevo).size !== nuevo.length || nuevo.some((n) => !hay.includes(n))) return c.json({ error: "esas tomas no están en crudos/" }, 400);
  if (nuevo.join("\n") === orden().join("\n")) return c.json({ ok: true });
  // Volver al orden con que se prepararon (deshacer) recupera dónde empieza cada toma: no hace falta prepararlas de nuevo.
  // (Si las preparó una versión anterior de la Mesa, sin «preparadas», vale el orden y los inicios de ahora.)
  type Prep = { orden?: string[]; inicios?: number[] | null };
  const v = valores("tomas") as Prep & { preparadas?: Prep };
  const prep = v.preparadas ?? (v.inicios?.length && v.orden ? { orden: v.orden, inicios: v.inicios } : undefined);
  const inicios = prep?.orden?.join("\n") === nuevo.join("\n") ? prep.inicios : null;
  anotarPaso(raiz, "tomas", { estado: "cambiado", valores: { orden: nuevo, inicios, ...(prep && { preparadas: prep }) }, que: `orden: ${nuevo.join(", ")}` });
  return c.json({ ok: true });
});

// ¿Qué audio usa el video? Lo elige quien edita (o el agente por chat) y orienta los Pasos 2 y 3; no cambia ningún archivo.
const MODOS = ["voz", "mixto", "sin"] as const;
app.put("/api/tomas/audio", async (c) => {
  const espera = corriendo(c); // al terminar, HyperFrames taparía el «desactualizado»
  if (espera) return espera;
  const { audio } = z.object({ audio: z.enum(MODOS) }).parse(await c.req.json());
  const antes = valores("tomas").audio ?? "voz";
  anotarPaso(raiz, "tomas", { valores: { audio }, que: `audio del video: ${{ voz: "voz", mixto: "música y algo de voz", sin: "sin audio" }[audio]}` });
  // Sin audio: lo que harían los Pasos 2 y 3 lo arma la Mesa sola. Con otro, lo que ya se hizo y no va con él queda para
  // rehacer: así la tira de pasos muestra qué falta.
  if (audio === "sin") armarSinAudio(false);
  else if (audio !== antes) {
    const preset = valores("audio").preset, sinTexto = valores("transcripcion").sin === true;
    if (audio === "mixto" ? preset !== "original" : preset === "sin") desactualizar("audio");
    if (sinTexto) desactualizar("transcripcion");
  }
  return c.json({ ok: true });
});
// Tomas sin sonido: quedan en el video, pero sin su audio (se aplica al pasar a HyperFrames).
app.put("/api/tomas/mudas", async (c) => {
  const espera = corriendo(c); // al terminar, HyperFrames taparía el «desactualizado»
  if (espera) return espera;
  const { mudas } = z.object({ mudas: z.array(z.string()).max(200) }).parse(await c.req.json());
  const hay = crudos();
  if (mudas.some((n) => !hay.includes(n))) return c.json({ error: "esas tomas no están en crudos/" }, 400);
  anotarPaso(raiz, "tomas", { valores: { mudas }, que: mudas.length ? `sin audio: ${mudas.join(", ")}` : "todas las tomas con su audio" });
  desactualizar("hyperframes");
  return c.json({ ok: true });
});

/** Sin audio no hay voz que limpiar ni transcribir: tomas.mp4 es tomas-original.mp4 (sale mudo igual, y la onda del audio
 *  original sirve para cortar) y la transcripción queda vacía. Con `rehacer` se pisan (las tomas se prepararon de nuevo);
 *  si no, se arma solo lo que falta (una transcripción hecha a propósito, «Transcribir igual», queda). */
function armarSinAudio(rehacer: boolean) {
  if (valores("tomas").audio !== "sin" || !existsSync(enTrabajo("tomas-original.mp4"))) return;
  if (rehacer || !existsSync(enTrabajo("tomas.mp4"))) {
    const [tmp, final] = [ruta(raiz, "trabajo/.mesa/tomas.mp4", { escribir: true }), ruta(raiz, "trabajo/tomas.mp4", { escribir: true })];
    mkdirSync(dirname(tmp), { recursive: true });
    copyFileSync(enTrabajo("tomas-original.mp4"), tmp, constants.COPYFILE_FICLONE); // en APFS es un clon: no ocupa lugar
    renameSync(tmp, final);
    anotarPaso(raiz, "audio", { estado: "aprobado", valores: { preset: "sin" }, que: "sin audio: no hace falta limpiar la voz" });
  }
  if (rehacer || !existsSync(enTrabajo("tomas.json"))) {
    escribirArchivo(raiz, "trabajo/tomas.json", '{"words":[]}\n');
    anotarPaso(raiz, "transcripcion", { estado: "aprobado", valores: { palabras: 0, sin: true }, que: "sin audio: no hace falta transcribir" });
  }
}

app.post("/api/tomas/preparar", (c) => {
  const lista = orden();
  if (!lista.length) return c.json({ error: "no hay tomas en crudos/" }, 409);
  const entradas = lista.map((n) => ruta(raiz, `crudos/${n}`));
  // Se arma en .mesa/ y se pone en su lugar al terminar: cancelado a mitad, no queda un tomas-original.mp4 roto.
  const [tmp, final] = [ruta(raiz, "trabajo/.mesa/tomas-original.mp4", { escribir: true }), ruta(raiz, "trabajo/tomas-original.mp4", { escribir: true })];
  mkdirSync(dirname(tmp), { recursive: true });
  const ok = empezar("tomas", ["Preparando las tomas"], S, async (etapa) => {
    const sal = await etapa(0, ["env", "SIN_LIMPIAR=1", `${S}/preparar.sh`, tmp, ...entradas]);
    renameSync(tmp, final);
    const inicios = [...sal.matchAll(/empieza en +([\d.]+) s$/gm)].map((m) => Number(m[1]));
    if (inicios.length !== lista.length) throw new Error("preparar.sh no dijo dónde empieza cada toma");
    anotarPaso(raiz, "tomas", { estado: "aprobado", siguientes: true, valores: { orden: lista, inicios, preparadas: { orden: lista, inicios } }, que: `preparó ${lista.length} tomas` });
    armarSinAudio(true); // en este orden nuevo: el tomas.mp4 y la transcripción de antes ya no sirven
  });
  return arrancado(c, ok);
});

// Paso 2 Audio: tomas-original.mp4 → tomas.mp4 con la voz limpia (o el audio original), sin recomprimir el video.
// Limpieza = tope de reducción en dB (deep-filter) y retoque 0–1 (ecualización y compresión de limpiar-voz).
// sin: el video sale mudo (va con música en HyperFrames). tomas.mp4 lleva igual el audio original nivelado: la onda sirve para cortar.
const Limpieza = z.object({ original: z.boolean().default(false), sin: z.boolean().default(false), reduccion: z.number().int().min(0).max(100), retoque: z.number().min(0).max(1) });
type L = z.infer<typeof Limpieza>;
const args = (l: L) => [String(l.reduccion), String(Math.round(l.retoque * 100) / 100)];
const descripcion = (l: L) => (l.sin ? "sin audio" : l.original ? "voz original" : `reducción ${l.reduccion} dB, retoque ${Math.round(l.retoque * 100)} %`);
const sinOriginal = (c: Context) => (existsSync(enTrabajo("tomas-original.mp4")) ? undefined : c.json({ error: "primero prepará las tomas (Paso 1)" }, 409));

app.post("/api/audio", async (c) => {
  const l = Limpieza.parse(await c.req.json());
  if (l.sin) l.original = true;
  const falta = sinOriginal(c);
  if (falta) return falta;
  const orig = enTrabajo("tomas-original.mp4");
  const [voz, tmp, final] = ["trabajo/.mesa/voz.wav", "trabajo/.mesa/tomas.mp4", "trabajo/tomas.mp4"].map((r) => ruta(raiz, r, { escribir: true }));
  mkdirSync(dirname(tmp), { recursive: true });
  const juntar = ["ffmpeg", "-v", "error", "-y", "-i", orig];
  // «Original» no limpia, pero lleva cada toma a −20 LUFS: grabadas a distinta distancia, no suenan a saltos al unirlas.
  const ini = inicios() ?? [0];
  const nivel = "loudnorm=I=-20:TP=-1:LRA=11,aresample=48000,aformat=channel_layouts=mono|stereo"; // ffmpeg 5 deja los canales sin nombre tras loudnorm
  // loudnorm rellena al final: el segundo atrim deja cada toma con su largo exacto, o las siguientes se desfasan del video.
  const tramos = ini.map((d, i) => {
    const fin = i + 1 < ini.length ? `:end=${ini[i + 1]}` : "", largo = i + 1 < ini.length ? `,atrim=end=${ini[i + 1] - d}` : "";
    return `[0:a]atrim=start=${d}${fin},asetpts=PTS-STARTPTS,${nivel}${largo},asetpts=PTS-STARTPTS[a${i}]`;
  });
  const grafo = `${tramos.join(";")};${ini.map((_, i) => `[a${i}]`).join("")}concat=n=${ini.length}:v=0:a=1[a]`;
  const ok = empezar("audio", l.original ? ["Nivelando el audio original"] : ["Limpiando la voz", "Uniéndola al video"], S, async (etapa) => {
    if (l.original) await etapa(0, [...juntar, "-filter_complex", grafo, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", tmp]);
    else {
      await etapa(0, [`${S}/limpiar-voz`, orig, voz, ...args(l)]);
      await etapa(1, [...juntar, "-i", voz, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", tmp]);
    }
    renameSync(tmp, final);
    anotarPaso(raiz, "audio", { estado: "cambiado", valores: { preset: l.sin ? "sin" : l.original ? "original" : null, reduccion_db: l.reduccion, retoque: l.retoque }, que: descripcion(l) });
  });
  return arrancado(c, ok);
});

// El último audio aprobado en la Mesa, por marca: la opción «Última» del Paso 2 en el próximo video. Es de la Mesa, no del
// video: vive junto a marcas.json y solo lo escribe «Aprobar el audio».
const ULTIMO = join(CONFIG, "ultimo-audio.json");
const ultimos = (): Record<string, L> => {
  try { return z.record(z.string(), Limpieza).parse(JSON.parse(readFileSync(ULTIMO, "utf8"))); } catch { return {}; } // falta o está roto: se empieza de cero
};
app.get("/api/audio/ultimo", (c) => c.json(ultimos()[values.marca!] ?? null));

// Dónde comparar si no se elige: los 10 s con más ruido de fondo del audio sin limpiar.
app.get("/api/audio/ruido", async (c) => {
  if (!existsSync(enTrabajo("tomas-original.mp4"))) return c.json({ desde: null });
  return c.json({ desde: masRuido(await onda(enTrabajo("tomas-original.mp4"), enTrabajo(".mesa/onda-original.json"))) });
});

// A/B: 10 s de tomas-original.mp4 limpios (B) contra los mismos 10 s sin limpiar pero llevados a −20 LUFS (A, con tope 0 y
// retoque 0), así el volumen no decide la comparación. Quedan en .mesa/; la página los pide cuando el proceso termina.
let prueba: { desde: number; reduccion: number; retoque: number; ms: number } | undefined;
app.get("/api/audio/prueba", (c) => c.json(prueba ?? null));
app.post("/api/audio/prueba", async (c) => {
  const { desde, ...l } = Limpieza.extend({ desde: z.number().min(0) }).parse(await c.req.json());
  const falta = sinOriginal(c) ?? corriendo(c);
  if (falta) return falta;
  const r = raiz; // si se cambia de proyecto durante el ffprobe, todo sigue en este
  const orig = ruta(r, "trabajo/tomas-original.mp4");
  const dur = await duracionDe(orig);
  const inicio = Math.max(0, Math.min(desde, dur - 10)); // deep-filter se cae con un tramo vacío
  const [tramo, a, b] = ["trabajo/.mesa/prueba.wav", "trabajo/.mesa/prueba-a.wav", "trabajo/.mesa/prueba-b.wav"].map((x) => ruta(r, x, { escribir: true }));
  mkdirSync(dirname(tramo), { recursive: true });
  const ok = empezar("audio-prueba", ["Recortando 10 s", "Limpiando el tramo", "Igualando el original"], S, async (etapa) => {
    prueba = undefined; // sus archivos se pisan ahora
    await etapa(0, ["ffmpeg", "-v", "error", "-y", "-ss", inicio.toFixed(3), "-t", "10", "-i", orig, "-vn", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", tramo]);
    await etapa(1, [`${S}/limpiar-voz`, tramo, b, ...args(l)]);
    await etapa(2, [`${S}/limpiar-voz`, tramo, a, "0", "0"]);
    prueba = { desde: inicio, reduccion: l.reduccion, retoque: l.retoque, ms: Date.now() };
  });
  return arrancado(c, ok);
});

// Paso 5 Color: los valores se hornean acá con el mismo código que la vista en vivo, así color.cube es lo que se vio.
const Punto = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);
const Color = z.object({
  lut: z.enum(LOOKS.map((l) => l.id) as [string, ...string[]]), intensidad: z.number().min(0).max(1),
  ...(Object.fromEntries(Object.entries(RANGOS).map(([k, r]) => [k, z.number().min(r.min).max(r.max)])) as Record<keyof typeof RANGOS, z.ZodNumber>),
  curvas: z.array(Punto).min(2).max(16),
  tomas: z.array(z.object({ exposicion: z.number().min(RANGOS.exposicion.min).max(RANGOS.exposicion.max), temperatura: z.number().min(RANGOS.temperatura.min).max(RANGOS.temperatura.max) })).max(MAX_TOMAS).default([]),
  partes: z.array(z.object({ a: z.number().nonnegative().finite(), b: z.number().nonnegative().finite(), lut: z.enum(LOOKS.map((l) => l.id) as [string, ...string[]]), intensidad: z.number().min(0).max(1) })
    .refine((p) => p.a < p.b, "la parte termina antes de empezar")).max(MAX_PARTES).default([]),
});
const CUBO_TOMA = /^color-\d+\.cube$/; // los de versiones anteriores de la Mesa (uno por toma): ya no se usan
/** Qué LUT lleva cada tramo de radio.mp4, para el encode. Sin tomas igualadas ni partes, undefined: color.cube para todo.
 *  Escribe en .mesa/ las LUT de cada combinación (toma, parte) que aparece, horneadas con los valores de ahora. */
function segmentosColor(): Segmento[] | undefined {
  const v = Color.safeParse(valores("color")), ini = inicios(), tramos = cortesActuales()?.tramos;
  if (!v.success || !tramos) return undefined;
  const s = sonando(tramos), total = duracion(s);
  const porToma = igualadas(v.data) && ini && ini.length > 1 ? ini.map((x, i) => enRadio(s, [x, ini[i + 1] ?? INF])) : [];
  if (!porToma.length && !v.data.partes.length) return undefined;
  const t = tramosDeColor(total, porToma, v.data.partes.map((p) => enRadio(s, [p.a, p.b])));
  mkdirSync(ruta(raiz, "trabajo/.mesa", { escribir: true }), { recursive: true });
  const hechos = new Set<string>();
  return t.map(({ desde, hasta, toma, parte }, i) => {
    const archivo = `.mesa/color-t${toma + 1}-p${parte + 1}.cube`;
    if (!hechos.has(archivo)) {
      hechos.add(archivo);
      escribirArchivo(raiz, `trabajo/${archivo}`, aCube(hornear(conParte(v.data, v.data.partes[parte]), N, toma < 0 ? undefined : toma)));
    }
    // El último queda abierto: si radio.mp4 tiene un cuadro más que la suma de los pedazos, no sale sin color.
    return { archivo, desde: Math.round(desde * 30), hasta: i === t.length - 1 ? INF * 30 : Math.round(hasta * 30) };
  });
}
app.put("/api/color", async (c) => {
  const v = Color.parse(await c.req.json());
  const antes = Color.safeParse(valores("color"));
  // Nada cambió y el color.cube está al día: no se pierde la aprobación. Desactualizado (cambió el corte), se vuelve a escribir.
  const estado = leerPasos(raiz).pasos.find((p) => p.id === "color")?.estado;
  if (antes.success && JSON.stringify(antes.data) === JSON.stringify(v) && estado !== "desactualizado" && fecha("trabajo/color.cube") >= fecha("trabajo/radio.mp4") && fecha("trabajo/color.cube")) return c.json({ ok: true });
  // color.cube: el color de todo el video. Las tomas igualadas y las partes se hornean al pasar a HyperFrames.
  escribirArchivo(raiz, "trabajo/color.cube", aCube(hornear(v)));
  for (const f of readdirSync(ruta(raiz, "trabajo"))) if (CUBO_TOMA.test(f)) rmSync(ruta(raiz, `trabajo/${f}`, { escribir: true }));
  const partes = v.partes.length ? ` y ${v.partes.length} ${v.partes.length === 1 ? "parte" : "partes"} con otro look` : "";
  anotarPaso(raiz, "color", { estado: "cambiado", valores: v, que: `${LOOKS.find((l) => l.id === v.lut)!.nombre}${v.intensidad < 1 ? ` al ${Math.round(v.intensidad * 100)} %` : ""}${partes}` });
  return c.json({ ok: true });
});

// Paso 3 Transcripción
// Looks propios: un color completo guardado con nombre, para cualquier video. Viven con la configuración, fuera del repo
// y de la carpeta del video; solo los escriben estas dos rutas.
const LOOKS_PROPIOS = join(CONFIG, "looks.json");
const LookPropio = z.object({ nombre: z.string().trim().min(1).max(40), valores: Color });
// Cada look se valida solo: uno que ya no se entiende (lo editaron a mano, o cambió la lista de looks) no se muestra,
// pero se conserva al escribir. Un archivo ilegible frena la escritura (409) en vez de pisarlo.
const looksCrudos = (): unknown[] => {
  if (!existsSync(LOOKS_PROPIOS)) return [];
  let d: unknown;
  try { d = JSON.parse(readFileSync(LOOKS_PROPIOS, "utf8")); } catch { d = undefined; }
  if (!Array.isArray(d)) throw new ArchivoMal(`${LOOKS_PROPIOS} no es una lista de looks: arreglalo o borralo`);
  return d;
};
const validos = (l: unknown[]) => l.flatMap((x) => { const r = LookPropio.safeParse(x); return r.success ? [r.data] : []; });
const nombre = (x: unknown) => (x as { nombre?: unknown } | null)?.nombre;
const escribirLooks = (l: unknown[]) => { mkdirSync(CONFIG, { recursive: true }); reemplazar(LOOKS_PROPIOS, JSON.stringify(l, null, 2) + "\n"); return validos(l); };
app.get("/api/looks", (c) => c.json(validos(looksCrudos())));
app.post("/api/looks", async (c) => {
  const nuevo = LookPropio.parse(await c.req.json());
  // Mismo nombre: se reemplaza en su lugar; si no, va al final.
  const lista: unknown[] = looksCrudos(), i = lista.findIndex((l) => nombre(l) === nuevo.nombre);
  if (i >= 0) lista[i] = nuevo; else lista.push(nuevo);
  return c.json(escribirLooks(lista));
});
app.delete("/api/looks/:nombre", (c) => c.json(escribirLooks(looksCrudos().filter((l) => nombre(l) !== c.req.param("nombre")))));

app.post("/api/transcripcion", (c) => {
  if (!existsSync(enTrabajo("tomas.mp4"))) return c.json({ error: "falta trabajo/tomas.mp4 (Paso 2)" }, 409);
  // A un temporal: cancelado a mitad, tomas.json (con lo que corregiste a mano) queda como estaba.
  const [tomas, tmp, json] = [enTrabajo("tomas.mp4"), ruta(raiz, "trabajo/.mesa/tomas.json", { escribir: true }), ruta(raiz, "trabajo/tomas.json", { escribir: true })];
  mkdirSync(dirname(tmp), { recursive: true });
  const ok = empezar("transcripcion", ["Transcribiendo con Parakeet"], S, async (etapa) => {
    await etapa(0, [`${S}/transcribir.sh`, tomas, tmp, ...correcciones()]);
    const n = palabras(JSON.parse(readFileSync(tmp, "utf8"))).length;
    renameSync(tmp, json);
    // «cambiado»: lo hizo la Mesa (vos), no una propuesta de Claude por chat.
    anotarPaso(raiz, "transcripcion", { estado: "cambiado", siguientes: true, valores: { palabras: n }, que: `transcribió ${n} palabras` });
  });
  return arrancado(c, ok);
});

// Un video sin voz (música, imágenes): una transcripción vacía, sin pasar por Parakeet (que a veces inventa un «Gracias.»).
app.post("/api/transcripcion/sin", (c) => {
  const espera = corriendo(c);
  if (espera) return espera;
  escribirArchivo(raiz, "trabajo/tomas.json", JSON.stringify({ words: [] }) + "\n");
  anotarPaso(raiz, "transcripcion", { estado: "cambiado", siguientes: true, valores: { palabras: 0, sin: true }, que: "sin transcripción: el video no usa la voz" });
  return c.json({ ok: true });
});

const sinBordes = (t: string) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""); // palabras.py compara sin puntuación
app.put("/api/transcripcion/palabra", async (c) => {
  const linea = z.string().trim().min(1).max(80).regex(/^[^\n\r]*$/);
  const espera = corriendo(c); // transcribir.sh pisaría la corrección
  if (espera) return espera;
  const { i, antes, texto, propio } = z.object({ i: z.number().int().nonnegative(), antes: z.string(), texto: linea, propio: z.boolean() }).parse(await c.req.json());
  const datos = JSON.parse(readFileSync(enTrabajo("tomas.json"), "utf8"));
  palabras(datos);
  const w = lista(datos);
  if (w[i]?.text !== antes) return c.json({ error: "la transcripción cambió mientras tanto: elegí la palabra de nuevo" }, 409);
  const [k, v] = [sinBordes(antes), sinBordes(texto)];
  if (propio && k && v && k !== v) {
    // Fuera de la carpeta del video solo se escribe este archivo, el de la marca declarado en marcas.json.
    const tabla = existsSync(marca.correcciones) ? z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(marca.correcciones, "utf8"))) : {};
    reemplazar(marca.correcciones, JSON.stringify({ ...tabla, [k]: v }, null, 2) + "\n");
  }
  w[i].text = texto; // después de la marca: si su archivo falla, no queda una corrección sin anotar
  escribirArchivo(raiz, "trabajo/tomas.json", JSON.stringify(datos, null, 2) + "\n");
  const estado = leerPasos(raiz).pasos.find((p) => p.id === "transcripcion")?.estado;
  // Un nombre propio cambia radio.json la próxima vez que se arme: los cortes quedan para rehacer.
  anotarPaso(raiz, "transcripcion", { estado: estado === "desactualizado" ? undefined : "cambiado", siguientes: propio, que: `«${antes}» → «${texto}»${propio ? ` (sumada a las correcciones de ${marca.nombre})` : ""}` });
  return c.json({ ok: true });
});

// Aprobar audio o transcripción: en orden (los anteriores aprobados, este no desactualizado) y con su archivo más nuevo
// que el del paso anterior.
const fecha = (rel: string) => statSync(ruta(raiz, rel), { throwIfNoEntry: false })?.mtimeMs ?? 0; // relativo a la carpeta del video
const APROBAR = {
  tomas: ["trabajo/tomas-original.mp4"],
  audio: ["trabajo/tomas.mp4", "trabajo/tomas-original.mp4"], transcripcion: ["trabajo/tomas.json", "trabajo/tomas.mp4"],
  color: ["trabajo/color.cube", "trabajo/radio.mp4"], hyperframes: ["reel/assets/clips/voz.mp4", "trabajo/radio.mp4", "trabajo/color.cube"],
} as const;
app.post("/api/pasos/:id/aprobar", (c) => {
  const id = z.enum(["tomas", "audio", "transcripcion", "color", "hyperframes"]).parse(c.req.param("id"));
  let [suyo, ...antes]: string[] = [...APROBAR[id]];
  // Tomas preparadas por chat sin la Mesa: solo hay tomas.mp4 (con la voz ya limpia).
  if (id === "tomas" && !fecha(suyo)) suyo = "trabajo/tomas.mp4";
  const anterior = antes.length ? antes.reduce((a, b) => (fecha(b) > fecha(a) ? b : a)) : suyo;
  const pasos = leerPasos(raiz).pasos, i = pasos.findIndex((p) => p.id === id);
  if (pasos[i].estado === "desactualizado" || pasos.slice(0, i).some((p) => p.estado !== "aprobado" && !p.sobra))
    return c.json({ error: "primero aprobá los pasos anteriores y rehacé este" }, 409);
  const t = valores("tomas") as { orden?: string[]; inicios?: number[] };
  if (id === "tomas" && (t.orden?.join("\n") !== orden().join("\n") || t.inicios?.length !== t.orden.length))
    return c.json({ error: "las tomas no están preparadas en este orden: preparalas de nuevo" }, 409);
  if (!fecha(suyo) || fecha(suyo) < fecha(anterior)) return c.json({ error: `${suyo} es más viejo que ${anterior}: rehacé este paso` }, 409);
  // Una pasada que falló en build.py deja una voz nueva sin reel armado: vale solo la que terminó (anotó la fecha de su voz).
  if (id === "hyperframes" && valores("hyperframes").voz_ms !== Math.round(fecha(suyo))) return c.json({ error: "la última pasada a HyperFrames no terminó: pasalo de nuevo" }, 409);
  const v = valores("audio");
  // Solo lo que eligió la Mesa (con números válidos): lo que vino por chat puede no decir qué valores usó.
  const ultimo = id === "audio" && Limpieza.safeParse({ original: v.preset === "original" || v.preset === "sin", sin: v.preset === "sin", reduccion: v.reduccion_db, retoque: v.retoque ?? 1 });
  anotarPaso(raiz, id, { estado: "aprobado", que: "aprobado" });
  if (ultimo && ultimo.success) reemplazar(ULTIMO, JSON.stringify({ ...ultimos(), [values.marca!]: ultimo.data }, null, 2) + "\n");
  return c.json({ ok: true });
});

// Paso 6 Pasar a HyperFrames: la plantilla de la marca en <video>/reel/, la voz cortada con su color y la transcripción oficial.
const REEL = "reel";
app.post("/api/hyperframes", (c) => {
  for (const n of ["radio.mp4", "radio.json"]) if (!existsSync(enTrabajo(n))) return c.json({ error: `falta trabajo/${n}: armá la versión radio (Paso 4)` }, 409);
  const reel = ruta(raiz, REEL, { escribir: true }), nueva = !existsSync(reel);
  // Un reel nuevo se arma entero en .mesa/ y pasa a reel/ recién cuando build.py terminó bien: si algo falla o se cancela,
  // no queda un reel/ con el contenido de ejemplo de la plantilla. El temporal se arma desde su carpeta y no con ruta():
  // si alguien dejó ahí un enlace (a la carpeta del video, por ejemplo), rmSync borra el enlace y no lo que apunta.
  const copia = join(ruta(raiz, "trabajo/.mesa", { escribir: true }), REEL);
  const base = nueva ? `trabajo/.mesa/${REEL}` : REEL;
  const color = existsSync(enTrabajo("color.cube"));
  const tramos = cortesActuales()?.tramos ?? [], s = sonando(tramos);
  // El color, los silencios y los subtítulos se calculan con el corte y el orden de ahora: radio.mp4 tiene que ser de ellos.
  const armada = valores("cortes").radio;
  if (typeof armada === "string" && armada !== linea1(s)) return c.json({ error: "el corte o el orden cambió desde la versión radio: armala de nuevo (Paso 4)" }, 409);
  // El color (por toma y por parte) y el sonido que se apaga, en el tiempo de radio.mp4.
  const vf = color ? filtroColor(segmentosColor()) : "";
  const callar = mudos(s), todo = callar.length === 1 && callar[0][0] <= 0 && callar[0][1] >= duracion(s) - 0.05;
  const af = !callar.length ? "" : todo ? "volume=0" : `volume=0:enable='${callar.map(([a, b]) => `between(t,${a},${b})`).join("+")}'`;
  const firma = `${vf}|${af}`;
  // «Pasarlo de nuevo» sin cambios en el corte, el color ni los silencios no vuelve a codificar minutos de video.
  const vozAlDia = !nueva && valores("hyperframes").color === color && valores("hyperframes").firma === firma && fecha(`${REEL}/assets/clips/voz.mp4`) >= Math.max(fecha("trabajo/radio.mp4"), fecha("trabajo/color.cube"));
  const etapas = [...(nueva ? ["Copiando la plantilla"] : []), ...(vozAlDia ? [] : [color ? "Aplicando el color (un solo encode)" : af ? "Apagando el sonido elegido" : "Copiando la voz"]), "Armando el reel"];
  mkdirSync(dirname(copia), { recursive: true });
  const ok = empezar("hyperframes", etapas, S, async (etapa) => {
    let i = 0;
    if (nueva) {
      rmSync(copia, { recursive: true, force: true });
      // Sin rsync (no viene con Git for Windows ni con todos los Linux): lo de la plantilla que no es del reel queda afuera.
      const fuera = /(^|\/)(\.hyperframes|\.[^/]*-cache|\.thumbnails|renders|portadas|assets\/clips|assets\/transcript\.json)$/;
      await cp(marca.plantilla, copia, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true, filter: (f) => !fuera.test(relative(marca.plantilla, f).split(sep).join("/")) });
      i++;
      for (const d of ["assets/clips", "portadas"]) mkdirSync(join(copia, d), { recursive: true });
      const nombre = basename(raiz).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "reel";
      reemplazar(join(copia, "meta.json"), JSON.stringify({ id: nombre, name: nombre }) + "\n");
      const pkg = JSON.parse(readFileSync(join(copia, "package.json"), "utf8"));
      reemplazar(join(copia, "package.json"), JSON.stringify({ ...pkg, name: nombre }, null, 2) + "\n");
    }
    const dest = ruta(raiz, base, { escribir: true });
    if (!vozAlDia) {
      const [voz, tmp] = [`${base}/assets/clips/voz.mp4`, `${base}/assets/clips/.voz.mp4`].map((r) => ruta(raiz, r, { escribir: true }));
      mkdirSync(dirname(voz), { recursive: true });
      // ffmpeg corre en trabajo/: el filtro nombra color.cube sin la ruta de la carpeta (que podría traer «:» o «,»).
      await etapa(i++, ["ffmpeg", "-v", "error", "-y", "-i", enTrabajo("radio.mp4"),
        ...(color ? ["-vf", vf, "-c:v", "libx264", "-crf", "14", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"] : ["-c:v", "copy"]),
        ...(af ? ["-af", af, "-c:a", "aac", "-b:a", "256k"] : ["-c:a", "copy"]), "-movflags", "+faststart", tmp], [0], ruta(raiz, "trabajo"));
      renameSync(tmp, voz);
    }
    const dur = await duracionDe(enTrabajo("radio.mp4")); // la misma que voz.mp4: mismos cuadros, audio copiado
    // Sin subtítulos donde no hay sonido: lo que se dice en un tramo silenciado no se oye.
    const transcripcion = palabras(JSON.parse(readFileSync(enTrabajo("radio.json"), "utf8"))).filter((w) => !callar.some(([a, b]) => a <= (w.start + w.end) / 2 && (w.start + w.end) / 2 <= b));
    escribirArchivo(raiz, `${base}/assets/transcript.json`, JSON.stringify(transcripcion) + "\n");
    escribirArchivo(raiz, `${base}/build.py`, contenido(readFileSync(join(dest, "build.py"), "utf8"), dur, nueva, transcripcion.length > 0));
    // Corre código de reel/ (build.py y, en la vista previa, los scripts de su package.json): a propósito, es el proyecto
    // HyperFrames del video, el mismo que se corre por chat. Abrí con la Mesa solo carpetas tuyas.
    await etapa(i, ["python3", "build.py"], [0], dest);
    if (nueva) renameSync(copia, reel);
    // Las notas de Cortes que caen en lo que queda, llevadas al tiempo del reel (el de voz.mp4), para el agente.
    const notas = ((valores("cortes").notas ?? []) as z.infer<typeof Nota>[]).filter((n) => tramos.some(([a, b]) => a <= n.t && n.t <= b));
    const notas_reel = notas.map((n) => ({ t: Math.round(aRadio(s, n.t) * 100) / 100, texto: n.texto }));
    anotarPaso(raiz, "hyperframes", { estado: "cambiado", valores: { voz_s: Math.round(dur * 100) / 100, voz_ms: Math.round(fecha(`${REEL}/assets/clips/voz.mp4`)), color, firma, notas_reel,
      // Para el resumen y para el agente: cómo salió el sonido y cuántas palabras van de subtítulos.
      mudo: todo, silencios: todo ? 0 : callar.length, palabras: transcripcion.length, partes: color ? (valores("color").partes as unknown[] | undefined)?.length ?? 0 : 0 }, que: `pasó a HyperFrames (${minutos(dur)}${color ? ", con color" : ", sin color"})` });
  });
  return arrancado(c, ok);
});

// La vista previa de HyperFrames queda corriendo aparte (--background); la CLI reusa la que ya corre para este reel.
// Se lee su salida hasta encontrar la dirección: el servidor que queda en segundo plano puede mantener abierta la salida.
let abriendo: Promise<string> | undefined; // dos clics seguidos esperan la misma
const abrirVista = async (reel: string) => {
  // «npm run dev» usa la versión de HyperFrames que fija la plantilla en su package.json.
  const p = Bun.spawn([WIN ? "npm.cmd" : "npm", "run", "dev", "--", "--background", "--no-open", "--json"], { cwd: reel, stdout: "pipe", stderr: "pipe" });
  const URL_VISTA = /http:\/\/(?:localhost|127\.0\.0\.1):\d+[^\s"']*/;
  let texto = "", hallada = () => {};
  const encontrada = new Promise<void>((r) => (hallada = r));
  const leer = async (s: ReadableStream<Uint8Array>) => {
    const d = new TextDecoder();
    for await (const t of s) { texto += d.decode(t, { stream: true }); if (URL_VISTA.test(texto)) return hallada(); }
  };
  await Promise.race([encontrada, Promise.all([leer(p.stdout), leer(p.stderr)]), Bun.sleep(120_000)]); // la dirección, el fin o 2 min
  const url = texto.match(URL_VISTA)?.[0];
  if (!url) { p.kill(); throw new Error(texto.trim().split("\n").slice(-2).join(" ") || "la vista previa no respondió en 2 minutos"); }
  return url;
};
app.post("/api/hyperframes/vista", async (c) => {
  const reel = ruta(raiz, REEL);
  if (!existsSync(join(reel, "index.html"))) return c.json({ error: "primero pasalo a HyperFrames" }, 409);
  try {
    return c.json({ url: await (abriendo ??= abrirVista(reel).finally(() => (abriendo = undefined))) });
  } catch (e) {
    return c.json({ error: `no pude abrir la vista previa: ${(e as Error).message}` }, 500);
  }
});

app.post("/api/cancelar", (c) => c.json({ ok: cancelar() }));

app.post("/api/cortes/aprobar", (c) => {
  const cortes = cortesActuales();
  const hecha = leerPasos(raiz).pasos.find((p) => p.id === "cortes")?.valores?.radio;
  if (!cortes || hecha !== linea1(sonando(cortes.tramos)) || !existsSync(enTrabajo("radio.mp4")))
    return c.json({ error: "primero armá la versión radio con los cortes de ahora" }, 409);
  anotarPaso(raiz, "cortes", { estado: "aprobado", que: `aprobó la versión radio (${minutos(duracion(sonando(cortes.tramos)))})` });
  return c.json({ ok: true });
});

// Avisa a la página cada vez que cambia algo en trabajo/ (lo escriba Claude o la Mesa).
// macOS manda una ráfaga de eventos mientras se escribe un archivo: se juntan en un solo aviso.
const oyentes = new Set<() => void>();
let espera: Timer | undefined;
const avisar = () => {
  clearTimeout(espera);
  espera = setTimeout(() => oyentes.forEach((o) => o()), 150);
};
// .mesa/ es de la Mesa (temporales, cuadros, onda): no cambia nada que se vea, y un render lo escribe sin parar.
let vigias: FSWatcher[] = [];
function vigilar() {
  vigias.forEach((v) => v.close());
  vigias = [watch(join(raiz, "trabajo"), { recursive: true }, (_, n) => { if (!n?.startsWith(".mesa")) avisar(); }).on("error", (e) => console.error(`dejé de vigilar trabajo/: ${e.message}`))];
  if (existsSync(join(raiz, "crudos"))) vigias.push(watch(join(raiz, "crudos"), avisar)); // una toma nueva aparece sola en el Paso 1
}

// Cambiar de proyecto. Con un proceso largo corriendo no: escribe en la carpeta del proyecto de ahora.
const Item = (e: ReturnType<typeof elegibles>[number]) => {
  const { pasos } = leerPasos(e.carpeta);
  return { carpeta: e.carpeta, nombre: basename(e.carpeta), marca: marcas[e.marca].nombre, reciente: e.reciente, actual: e.carpeta === raiz, pasos: pasos.map((p) => ({ nombre: p.nombre, estado: p.estado, sobra: p.sobra })) };
};
app.get("/api/proyectos", (c) => c.json({ proyectos: elegibles().map(Item), conVideos: Object.values(marcas).some((m) => m.videos) }));
const elegible = (carpeta: string) => elegibles().find((e) => e.carpeta === carpeta);
app.get("/api/proyectos/foto", (c) => {
  const e = elegible(c.req.query("carpeta") ?? "");
  const dir = e && join(e.carpeta, "trabajo/.mesa/cuadros");
  const png = dir && existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".png")).sort()[0] : undefined;
  return png ? new Response(Bun.file(ruta(e!.carpeta, `trabajo/.mesa/cuadros/${png}`)), { headers: { "Cache-Control": "no-cache" } }) : c.body(null, 404);
});
app.post("/api/proyectos/abrir", async (c) => {
  const { carpeta } = z.object({ carpeta: z.string() }).parse(await c.req.json());
  const e = elegible(carpeta);
  if (!e) return c.json({ error: "esa carpeta no está en la lista" }, 403);
  if (proceso()?.estado === "corriendo") return c.json({ error: "hay un proceso corriendo en este proyecto: cancelalo o esperá a que termine" }, 409);
  try { abrirProyecto(e.carpeta, e.marca); } catch (x) { return c.json({ error: (x as Error).message }, 409); }
  prueba = undefined; // el A/B era del otro proyecto
  console.log(`ionCM Mesa · ${basename(raiz)} (${marca.nombre})`);
  avisar();
  return c.json({ ok: true });
});
avisos.add(avisar); // el avance de un proceso también, con la misma pausa: ffmpeg escribe muchas líneas por segundo
app.get("/api/eventos", (c) =>
  streamSSE(c, async (s) => {
    const avisar = () => void s.writeSSE({ event: "cambio", data: "" });
    oyentes.add(avisar);
    s.onAbort(() => void oyentes.delete(avisar));
    await s.writeSSE({ event: "hola", data: "" }); // sin un primer envío el navegador no da la conexión por abierta
    while (!s.aborted) await s.sleep(25_000).then(() => s.writeSSE({ event: "latido", data: "" }));
  }),
);

const web = resolve(import.meta.dir, "../dist/web");
app.use("/*", async (c, next) => {
  await next();
  if (!c.req.path.startsWith("/assets/")) c.header("Cache-Control", "no-cache"); // la página siempre trae el build nuevo
});
app.use("/*", serveStatic({ root: web }));
app.get("/*", serveStatic({ path: join(web, "index.html") }));

try {
  const ultimo = recientes()[0];
  if (!positionals[0] && !ultimo) throw new Error("Uso: bun run mesa <carpeta-del-video> --marca <marca de marcas.json>");
  abrirProyecto(positionals[0] ?? ultimo.carpeta, values.marca ?? (positionals[0] ? undefined : ultimo.marca));
} catch (e) {
  console.error((e as Error).message);
  process.exit(2);
}
Bun.serve({ hostname: "127.0.0.1", port: PUERTO, fetch: app.fetch, idleTimeout: 0 });
const url = `http://127.0.0.1:${DEV ? 5199 : PUERTO}/`;
console.log(`ionCM Mesa · ${basename(raiz)} (${marca.nombre}) → ${url}`);
const abrir = WIN ? ["cmd", "/c", "start", "", url] : process.platform === "darwin" ? ["open", url] : ["xdg-open", url];
if (!DEV && !process.env.MESA_NO_ABRIR) try { Bun.spawn(abrir, { stdio: ["ignore", "ignore", "ignore"] }); } catch { /* sin navegador: la dirección ya salió arriba */ }
