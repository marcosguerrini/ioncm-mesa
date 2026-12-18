---
name: flujo-video
description: Flujo de trabajo por paradas (nunca de una) para producir videos cortos (Reels, TikTok, Shorts, historias) de cualquier marca con HyperFrames, de las tomas crudas al MP4 revisado - preparar tomas (HDR a SDR, voz limpia), transcribir palabra por palabra con Parakeet, cortar por texto (versión radio), verificar el corte, gráficos y subtítulos atados a las palabras, efectos y música, vista previa, render parcial y control final. El agente hace el trabajo inicial y PARA: la persona revisa y aprueba cada paso en ionCM Mesa (o por chat si no la quiere) antes de los gráficos, y ve la vista previa antes del render. También analiza videos de referencia. Usala siempre que haya que editar, cortar, subtitular, ponerle música o revisar un video, o hacer uno con tomas grabadas o solo con gráficos, para la marca que sea. La estética no está acá - sale del sistema de diseño de la marca.
---

# Flujo de video: de las tomas al MP4 revisado

Esta skill es **el cómo**, igual para todas las marcas. **El qué** (colores, letras, títulos, subtítulos, movimiento, sonido, cierre, portada) sale del **sistema de diseño de video de la marca**: si la marca vive en ionCM, `get_brand_context` (task `video`: trae sus aprendizajes de Video, lo mínimo que falta y las correcciones de nombres en `name_fixes`) y su manual; si no lo tiene, armarlo antes con `references/sistema-de-diseno.md`. Las plantillas, carpetas y reglas propias de cada marca están en su skill o su material: esta no las repite.

Sintaxis y comandos de HyperFrames: skills `hyperframes` y `hyperframes-cli`. Efectos de sonido: skill `earshot`.

## Antes de empezar (la primera vez y cada vez que algo falle)
1. **Primero preguntá en qué sistema trabaja la persona**: macOS, Windows (con qué terminal: PowerShell, Git Bash) o Linux. **No supongas una Mac.** Todo lo que digas y corras sale de esa respuesta.
2. **Corré `bash $S/chequear.sh`** (en Windows, desde Git Bash, que es la terminal que usa Claude Code; si solo tenés PowerShell, `& "C:\Program Files\Git\bin\bash.exe" -lc "bash ~/.claude/skills/flujo-video/scripts/chequear.sh"`). Detecta el sistema, marca lo que falta y da **el comando exacto para ese sistema**. Si sale con código 1 es que falta instalar algo, no que falló.
3. **Mostrale la lista entera y preguntale una sola vez**: «¿Instalo todo lo que falta?» (Parakeet baja unos 640 MB). **Con su OK, corré los comandos en el orden en que aparecen** y volvé a chequear hasta que diga «Está todo lo necesario». Si un comando pide abrir una terminal nueva o la contraseña, decíselo y esperá. Sin OK no instales nada.
4. **Windows:** los scripts son de bash y corren en Git Bash. `chequear.sh` arma el atajo `python3` si solo está `python`, y pone deep-filter en `~/bin`. El HDR del iPhone se pasa a SDR con ffmpeg (sin avconvert); ionCM Mesa está adaptada para Windows (Git Bash) pero todavía sin probar en una PC real: por ahora, en Windows el flujo va por chat con las dos paradas, y la vista previa la abrís vos en su navegador.

## Cómo se trabaja (leelo antes de tocar una toma)
**Nunca hagas el video de una.** Este flujo existe para que la persona decida en cada paso: vos hacés el trabajo inicial, lo dejás propuesto con sus motivos y **parás**. Entregar un video ya editado, con gráficos o renderizado, sin que la persona haya aprobado el corte y visto la vista previa, es hacerlo mal aunque el video quede bien.

1. **Hacé primero «Antes de empezar»** (sistema, herramientas). Después **mirá si está ionCM Mesa** (`$S/mesa.sh`, ver «Con ionCM Mesa»). La Mesa es donde la persona revisa cada paso mirando el video. Corre en **macOS y Linux**; en Windows todavía no se probó, así que ahí el flujo va por chat con las mismas paradas.
   - **Está:** es el camino. No preguntes «¿Mesa o chat?»: hacé el trabajo inicial y abrila.
   - **No está (macOS o Linux):** ya salió en la lista de «Antes de empezar»: instalala con lo demás (con su OK). Si no la quiere, seguí por chat con las mismas paradas.
2. **Antes de preparar un video nuevo, preguntá el audio:** «¿Qué audio usa este video? Voz (se limpia y se transcribe), música y voz (queda el audio original y se transcribe lo hablado) o sin audio (sale mudo; la música va en HyperFrames)». Si no es «voz», preguntá también si quiere transcripción (sirve para cortar por palabras). Anotalo en `trabajo/pasos.json`, `pasos.tomas.valores.audio`: `"voz"`, `"mixto"` o `"sin"` (detalle en «El audio del video»).
3. **Trabajo inicial, sin pedir permiso para cada cosa:** preparar las tomas, limpiar la voz, transcribir y proponer los cortes (y el color, con la Mesa), cada uno con sus motivos. **Ni gráficos, ni subtítulos, ni música, ni render.**
4. 🛑 **Parada 1, el corte.** Con la Mesa: la persona recorre Tomas, Audio, Transcripción, Cortes y Color, acepta o retoca, y toca «Pasar a HyperFrames»; esperá a que te avise. Por chat: mostrás `radio.mp4` y esperás su OK.
5. **Recién ahí, gráficos, subtítulos y sonido** en HyperFrames, sobre el corte aprobado, sin volver a cortar ni a colorear.
6. 🛑 **Parada 2, la vista previa.** La persona mira cómo va en la vista previa (con la Mesa, el botón «Abrir la vista previa»; si no, abrila vos en su navegador) y pide ajustes. Los ajustes se muestran con renders parciales de borrador.
7. **Render final solo con su OK a la vista previa.** Nunca antes, tampoco «para que lo vea».

Si te piden «hacelo todo», igual parás en las dos paradas: explicá que el flujo es así para que el video salga como la persona quiere, y que cada parada es un minuto.

## Reglas
1. **Cada paso deja un archivo** en `trabajo/` (tomas, transcripción, cortes, versión radio). Si algo sale mal se rehace ese paso, no todo.
2. **Primero se cierra el corte, después van los gráficos.** Si el corte cambia con los gráficos puestos, todo lo de encima se desfasa.
3. **Los tiempos salen de las palabras**, nunca escritos a ojo: cada título, efecto y pase se ata a una palabra de la transcripción del corte final.
4. **Dos paradas con OK de la persona** (ver «Cómo se trabaja»): el corte (con la Mesa, cuando toca «Pasar a HyperFrames»; por chat, la versión radio del paso 3) y la vista previa (paso 7). Sin el primero no hay gráficos; sin el segundo no hay render final, tampoco después de ajustes chicos.

## Carpeta del video
```
<video>/
  crudos/        tomas originales: no se tocan ni se borran
  trabajo/       tomas.mp4, tomas.json, cortes.txt, radio.mp4, radio.json
  (proyecto HyperFrames: plantilla de la marca o `hyperframes init`)
  renders/
```

## El audio del video
Lo elige la persona antes de empezar (ver «Cómo se trabaja») y queda en `pasos.tomas.valores.audio`:
- **`voz`:** lo de siempre: `preparar.sh` limpia la voz y se transcribe.
- **`mixto` (música y voz):** `SIN_LIMPIAR=1 $S/preparar.sh …` (la limpieza se come la música); en la Mesa, el preset de Audio es «original». Se transcribe lo hablado.
- **`sin` (sale mudo; la música va en HyperFrames):** no limpies ni transcribas (te ahorrás los pasos 2 y 3 de la Mesa). Con la Mesa alcanza con anotar `audio: "sin"`: arma sola `tomas.mp4` (copia de `tomas-original.mp4`) y `tomas.json` vacío, muestra Audio y Transcripción como «No hace falta» y no frenan las aprobaciones. Sin la Mesa, a mano: `trabajo/tomas.json` = `{"words":[]}` y en `pasos.transcripcion.valores` `{"palabras":0,"sin":true}`. Transcribir queda opcional si la persona lo pidió (para cortar por palabras), pero en un video mudo esas palabras **no van de subtítulos**.

## Pasos (videos con voz o tomas grabadas)
Los scripts están en `scripts/` de esta skill (`S=<ruta de la skill>/scripts`).

**1. Preparar las tomas.** `$S/preparar.sh trabajo/tomas.mp4 crudos/1.mov crudos/2.mov …` pasa el HDR del iPhone a SDR (tone-mapping de Apple), limpia la voz de cada toma (`limpiar-voz`: DeepFilterNet + ecualización, compresión y −20 LUFS, versión fuerte), lleva todo a 30 fps y las une en un archivo. Imprime dónde empieza cada toma. Con `SIN_LIMPIAR=1` conserva el audio original (tomas sin voz o con ambiente que importa).

**2. Transcribir.** `$S/transcribir.sh trabajo/tomas.mp4 trabajo/tomas.json [correcciones.json]` usa Parakeet (local, ~3 s por cada 30 s de audio, detecta el idioma solo). `correcciones.json` es la lista de nombres que la marca escribe distinto de como suena (`{"Kafe Norte": "Café Norte", "Ñoki Bar": "Ñoqui Bar"}`). Si la marca vive en ionCM, es su `name_fixes` (de `get_brand_context` task `video`, o bajado de la sección Video como `correcciones.json`); cada error nuevo se suma con `save_name_fixes`.

**3. Versión radio.** `$S/palabras.py texto trabajo/tomas.json` muestra las palabras numeradas con sus tiempos y las pausas. Elegir qué queda: la última toma buena de cada frase, sin arranques en falso, repeticiones, muletillas, voces fuera de cámara ni silencios largos. Escribir los tramos que quedan en `trabajo/cortes.txt` (`2.35-18.24,18.96-26.6`), cada borde en una pausa (unas décimas antes de la primera palabra y después de la última), con una línea de motivo por corte. Después `$S/cortar.sh trabajo/tomas.mp4 trabajo/tomas.json "$(head -1 trabajo/cortes.txt)" trabajo/radio.mp4`. 🛑 **Mostrar `radio.mp4` y PARAR hasta el OK** (con la Mesa, este paso y el 4 se revisan ahí: no sigas hasta que avise que tocó «Pasar a HyperFrames»).

**4. Verificar el corte.** `$S/transcribir.sh trabajo/radio.mp4 trabajo/radio.json [correcciones.json]` y `$S/palabras.py verificar trabajo/tomas.json "<tramos>" trabajo/radio.json`. Una ❌ es una palabra perdida o pegada junto a un corte: mover ese borde y repetir 3 y 4. Un aviso de «palabra partida por un corte que se oye» es una palabra que el borde corta al medio pero se escucha entera: escuchar ese borde y seguir si suena bien. Las «variaciones» lejos de los cortes son la transcripción dudando con habla rápida: escuchar solo si cambian el sentido. **`radio.json` es la transcripción oficial**: de ahí salen los subtítulos y los tiempos de todo lo demás.

**5. Gráficos y subtítulos.** En la plantilla de la marca, con `radio.mp4` como toma y `radio.json` como transcripción. Arriba de la composición, un solo bloque con los momentos sacados de las palabras (`const B = {gancho: w[0].start, dato: w[14].start, …}`): retimar es cambiar una línea. Estilo de subtítulos, títulos, pases y movimiento: los del sistema de diseño de la marca. Técnica que vale para cualquier marca:
   - **Cada empalme dentro de una misma toma se disimula** con un acercamiento suave (escala 1,06 a 1,08) o con un pase. Un reel sin eso se ve plano y los saltos se notan.
   - **La plantilla acepta varias tomas del mismo archivo de voz** (una por tramo de `cortes.txt`, con su inicio dentro del archivo), para que pases y acercamientos caigan justo en los cortes.
   - **Un subtítulo que arranca durante un pase aparece cuando el pase termina**, no antes.
   - **En un reel selfie el título nunca tapa la cara:** si en una toma la cara queda alta, se baja el plano de esa toma (hasta 360 px) y el título queda en su lugar. Títulos de una línea y cortos (2 a 4 s en pantalla), atados a la palabra que los dispara.

**6. Sonido.** Efectos con earshot (`earshot make --spec audio/sfx.json …`), cada uno con `data-start` calculado desde `B`. Música debajo de la voz: el ducking lo declara `audio-duck.mjs` de la skill `media-use` (la música baja sola cuando se habla). Volúmenes y estilo: los de la marca. Un video ya terminado que solo necesita música: `$S/mezclar_musica.sh`.

**7. Vista previa y render.** `npx hyperframes lint` → `check` → `snapshot --at` en cada título, corte y transición (mirar las imágenes: zona segura, textos cortados, cosas que se funden con el fondo) → `preview` para la persona: **abrila vos en su navegador, a la vista** (que no tenga que buscar el link). Correcciones: renderizar **solo el tramo que cambió** para mostrarlo (`render -q draft --start 12 --end 18 -o renders/tramo.mp4`, unos segundos). 🛑 **Con el OK de la persona a la vista previa (y recién ahí)**, render completo en `delivery` (y `--sdr` si alguna toma vino en HDR).

**8. Control final.** `$S/qa_video.sh renders/final.mp4` (medidas, códecs, sonoridad, silencios, faststart). Escucharlo con `earshot timeline` y mirarlo entero: `$S/analizar_referencia.sh renders/final.mp4` arma hojas de cuadros cada 0,5 s. Pasar el control de la marca antes de entregar.

## Con ionCM Mesa (el camino recomendado)
[ionCM Mesa](https://github.com/marcosguerrini/ioncm-mesa#readme) es una mesa de edición visual y local (escucha solo en `127.0.0.1`) que va entre las tomas crudas y HyperFrames: vos hacés el trabajo inicial y dejás tu propuesta con los motivos de cada paso, y la persona la revisa y la retoca mirando el video en vez de corregir prompt a prompt. Pasos: 1 Tomas, 2 Audio (con A/B), 3 Transcripción, 4 Cortes (1.ª aprobación: la versión radio), 5 Color y 6 Pasar a HyperFrames (2.ª aprobación: la vista previa). Los archivos de `trabajo/` son la fuente de verdad: el chat y la Mesa ven lo mismo.

- `$S/mesa.sh` imprime dónde está instalada (o sale con 1 si no está).
- **Si está instalada, se usa:** después del trabajo inicial, abrila (sin preguntar «¿Mesa o chat?»). Si la persona pide expresamente seguir por chat, se sigue por chat con las mismas paradas.
- **Si no está:** antes de empezar, ofrecé instalarla y explicá para qué sirve. **No la instales sin OK.** Si no la quiere, el flujo sigue por chat con las dos paradas.
- **Cómo se instala (macOS y Linux; Windows sin probar):** el comando que da `chequear.sh` (Bun, el repo en `~/ioncm-mesa` y `bun install`) sirve para cualquier agente y es el mismo en los tres sistemas (en Windows, desde Git Bash, con Bun por `powershell -c "irm bun.sh/install.ps1 | iex"`, y `MESA_BASH=<ruta a bash.exe>` si Git no está en `C:\Program Files\Git`); en Linux el ffmpeg tiene que traer zscale (el de apt lo trae); en Claude Code también como plugin (`/plugin marketplace add marcosguerrini/ioncm-mesa` y `/plugin install ioncm-mesa@ioncm`, los escribe la persona). Detalle en el README del repo.

Con la Mesa (`M=$($S/mesa.sh)`):

0. **La primera vez:** `bun install` en `$M` si no se hizo (pedir OK) y `~/.config/ioncm-mesa/marcas.json` armado a partir de `$M/marcas.example.json`, con la plantilla de HyperFrames y las correcciones de cada marca (en ionCM, su `name_fixes`).
1. **Trabajo inicial, como siempre:** carpeta del video (`crudos/` intacto, `trabajo/`), pasos 1 y 2 (preparar, limpiar la voz, transcribir) y la propuesta de cortes en `trabajo/cortes.txt` con una línea de motivo por corte (`sale a-b: motivo`). **Si preparaste las tomas por chat con `preparar.sh`,** escribí en `pasos.tomas.valores` el `orden` (los nombres de `crudos/` en el orden en que las uniste) y los `inicios` (los segundos de cada «empieza en»: números de 0 en adelante, de 1 a 30): sin eso la persona no puede aprobar Tomas sin volver a prepararlas, y «Original» nivela todo como una sola toma. Tu propuesta y tus motivos de cada paso van en `trabajo/pasos.json` (`{"version":1,"pasos":{"<id>":{"estado":"propuesto","propuesta":"…","motivos":["…"]}}}`; ids `tomas`, `audio`, `transcripcion`, `cortes`, `color`, `hyperframes`; esquema en `$M/server/pasos.ts`).
2. **Una sola Mesa por carpeta de video.** Antes de abrirla, mirá si hay otra en el puerto: `curl -s 127.0.0.1:4848/api/proyecto` dice de qué `carpeta` es. Si es de esta carpeta, usá esa; si es de otra, **no la cierres sin preguntar** (puede ser otra sesión trabajando: dos sesiones con la regla «cerrá la otra» se pisan una a la otra) y abrí esta en otro puerto con `MESA_PORT`. Abrir: `bun run --cwd "$M" mesa <carpeta del video> --marca <marca>` (la marca, una de `marcas.json`; no hace falta si el video ya tiene una guardada en `trabajo/pasos.json`, campo `marca`); se abre sola en el navegador. Decile a la persona que la recorra del paso 1 al 5.
   **Con la Mesa abierta la persona puede pasar a otro video** desde el nombre del proyecto: antes de **cada** cambio en `trabajo/` (y antes de leerlo), volvé a mirar con `curl -s 127.0.0.1:4848/api/proyecto` qué `carpeta` tiene abierta ahora.
3. **Mientras trabaja en la Mesa, no reescribas archivos de `trabajo/` por tu cuenta.** Si te pide un cambio por chat, escribilo: la Mesa lo muestra al instante. Lo que deja la persona no se borra ni se pisa: sus **notas en Cortes** (`pasos.cortes.valores.notas`, `[{t, texto}]` con `t` en segundos de `tomas.mp4`: leelas, son pedidos para vos) la **corrección de color por toma** (`pasos.color.valores.tomas` y los archivos `color-N.cube`, además de `color.cube`), `pasos.tomas.valores` (`orden`, `inicios`, `preparadas`, `audio` y `mudas`: los crudos a los que se les saca el sonido, la imagen queda), `pasos.cortes.valores.silencios` (tramos `[a,b]` en tiempo de `tomas.mp4` que quedan en el video pero sin sonido), `pasos.cortes.valores.orden` (los pedazos `[a,b]` en el orden en que suenan, puede repetir uno), `pasos.color.valores.partes` (`[{a,b,lut,intensidad}]` en tiempo de tomas: otro look en ese tramo; lo demás lleva el look general) y la `marca` de la raíz de `pasos.json` (la escribe la Mesa).
   **Si existe `pasos.cortes.valores.orden`, `radio.mp4` no sale de `cortar.sh`** (que ordena y une en el orden del video): la Mesa corta en orden de origen para transcribir y verificar, y después pega los pedazos en ese orden. Usá la `radio.mp4` y la `radio.json` que deja la Mesa y **no las rearmes con `cortar.sh`**; `pasos.cortes.valores.radio` dice con qué secuencia se armó. Si «Pasar a HyperFrames» da 409, la `radio.mp4` es de otro corte u orden: que la persona arme la versión radio de nuevo en la Mesa.
4. **Cuando avise que tocó «Pasar a HyperFrames»,** mirá `trabajo/pasos.json` para confirmar el estado y seguí en `<carpeta>/reel/`. La Mesa aplica en un solo encode el color por toma y por parte, los silencios y lo mudo, y la transcripción del reel ya sale sin lo que no suena. `pasos.hyperframes.valores` trae `mudo` (sale sin sonido), `silencios` (cuántos tramos), `palabras` (cuántas van de subtítulos; 0 = sin subtítulos), `partes` (cuántas partes de color) y `notas_reel` (las notas de Cortes dentro del corte, ya en el tiempo del reel: tenelas en cuenta para los gráficos). **Con `mudo: true` o `palabras: 0` no armes subtítulos**: el ritmo lo manda la música. Ahí ya están el video final (cortado, limpio y con color) en `assets/clips/voz.mp4`, la transcripción oficial en `assets/transcript.json` (de ahí salen los tiempos de todo) y `build.py` armado. Hacé gráficos, títulos y sonido como siempre (pasos 5 y 6), **sin volver a cortar ni a colorear**.
5. **Vista previa:** abrila vos en su navegador (o con el botón «Abrir la vista previa» de la Mesa) y que dé el OK en el paso 6. Recién con ese OK, render final (pasos 7 y 8).

Si cambia algo del corte o del color después de los gráficos, que lo haga en la Mesa y toque «Pasarlo de nuevo»: se actualizan la voz y la transcripción, y lo que armaste por chat queda. Revisá que los tiempos de los gráficos sigan cayendo en sus palabras.

Sin la Mesa, si la persona pide por chat silenciar tramos, sacarle el sonido a una toma, cambiar el orden de los pedazos o un look distinto en una parte, lo aplicás vos al armar la versión radio (un solo encode).

Un video sin voz también pasa por la Mesa: avisa que no se detectaron palabras, se corta sobre la onda y el reel sale sin subtítulos (`VOZ = None`).

## Videos sin tomas (solo gráficos)
Se saltan los pasos 1 a 4. Si hay locución, se graba o se genera primero y se trata como una toma (pasos 1 a 4 sobre el audio). Sin voz, `B` se arma con los tiempos del guion y la música manda el ritmo (`npx hyperframes beats`).

## Video de referencia («hacé algo como esto»)
`$S/analizar_referencia.sh <video> <carpeta>`: cuadros cada 0,5 s, hojas 4×4, cortes de escena, energía del audio, silencios y un `informe.md` para completar mirando las hojas. Sumar `earshot timeline` y `earshot sheet` para el sonido. El objetivo es entender por qué funciona y sacar ideas, no copiarlo.

## Errores conocidos
- **Whisper estira la primera palabra sobre el silencio** (hasta 2,4 s medidos) e inventa texto en las pausas: por eso Parakeet. Si Parakeet no está y hay que usar whisper: `whisper-cli -m <ggml-large-v3> -l es -ml 1 -sow -oj --vad` y cruzar con `ffmpeg -af silencedetect`.
- **`hyperframes transcribe` con `--language es` usa whisper** aunque Parakeet esté instalado: `transcribir.sh` no lo pasa a propósito.
- **`hyperframes transcribe` guarda `transcript.json` junto al video de entrada**, no en la carpeta actual: `transcribir.sh` lo resuelve.
- **`transcript-cut --remove-words` deja el silencio previo** a la primera palabra sacada: por eso `cortar.sh` trabaja con los tramos que quedan (`--keep`).
- **El iPhone graba en HDR:** sin pasarlo a SDR, los gráficos salen pasados de brillo o la imagen lavada.
- **Hay dos `whisper`:** el de Python (OpenAI) y `whisper-cli` (whisper.cpp). HyperFrames necesita el segundo.
- **Parakeet estira el final de la palabra sobre el silencio** (una palabra de 0,2 s figura de 0,6 s): si un corte cae en ese estiramiento, la palabra no se espera pero se oye en el corte. `palabras.py verificar` lo avisa como «palabra partida por un corte», no como ❌.
- **Los números y las palabras juntas cambian entre pasadas** («500000» / «500 mil», «bienvenidos» / «bien venidos»): `verificar` no cuenta como error lo que solo junta o separa palabras.
- **Los nombres propios salen distintos en cada pasada** (el mismo nombre sale bien en una pasada y mal en otra, con la misma voz limpia): la lista de correcciones de la marca se pasa siempre.
