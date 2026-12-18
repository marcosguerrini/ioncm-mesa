---
name: flujo-video
description: Flujo de trabajo para producir videos cortos (Reels, TikTok, Shorts, historias) de cualquier marca con HyperFrames, de las tomas crudas al MP4 revisado - preparar tomas (HDR a SDR, voz limpia), transcribir palabra por palabra con Parakeet, cortar por texto (versión radio), verificar el corte, gráficos y subtítulos atados a las palabras, efectos y música, vista previa, render parcial y control final. También analiza videos de referencia. Usala siempre que haya que editar, cortar, subtitular, ponerle música o revisar un video, o hacer uno con tomas grabadas o solo con gráficos, para la marca que sea. La estética no está acá - sale del sistema de diseño de la marca.
---

# Flujo de video: de las tomas al MP4 revisado

Esta skill es **el cómo**, igual para todas las marcas. **El qué** (colores, letras, títulos, subtítulos, movimiento, sonido, cierre, portada) sale del **sistema de diseño de video de la marca**: si la marca vive en ionCM, `get_brand_context` (task `video`: trae sus aprendizajes de Video, lo mínimo que falta y las correcciones de nombres en `name_fixes`) y su manual; si no lo tiene, armarlo antes con `references/sistema-de-diseno.md`. Las plantillas, carpetas y reglas propias de cada marca están en su skill o su material: esta no las repite.

Sintaxis y comandos de HyperFrames: skills `hyperframes` y `hyperframes-cli`. Efectos de sonido: skill `earshot`.

## Antes de empezar
`scripts/chequear.sh` revisa ffmpeg, node 22+, Parakeet, las skills de HyperFrames (`transcript-cut`), deep-filter y earshot, y dice cómo instalar lo que falte. **Instalar solo con OK** de la persona (Parakeet baja unos 640 MB). Si sale con código 1 es que **falta instalar algo**, no que falló: la última línea dice cuántas faltan. También dice si está ionCM Mesa, que es opcional (ver «Con ionCM Mesa»).

## Reglas
1. **Cada paso deja un archivo** en `trabajo/` (tomas, transcripción, cortes, versión radio). Si algo sale mal se rehace ese paso, no todo.
2. **Primero se cierra el corte, después van los gráficos.** Si el corte cambia con los gráficos puestos, todo lo de encima se desfasa.
3. **Los tiempos salen de las palabras**, nunca escritos a ojo: cada título, efecto y pase se ata a una palabra de la transcripción del corte final.
4. **Por chat es el camino por defecto.** Todo el flujo se hace conversando; la Mesa (abajo) es una ayuda opcional para revisar mirando el video.
5. **Dos OK de la persona:** la versión radio (paso 3) y la vista previa (paso 7). Sin el segundo OK no hay render final, tampoco después de ajustes chicos.

## Carpeta del video
```
<video>/
  crudos/        tomas originales: no se tocan ni se borran
  trabajo/       tomas.mp4, tomas.json, cortes.txt, radio.mp4, radio.json
  (proyecto HyperFrames: plantilla de la marca o `hyperframes init`)
  renders/
```

## Pasos (videos con voz o tomas grabadas)
Los scripts están en `scripts/` de esta skill (`S=<ruta de la skill>/scripts`).

**1. Preparar las tomas.** `$S/preparar.sh trabajo/tomas.mp4 crudos/1.mov crudos/2.mov …` pasa el HDR del iPhone a SDR (tone-mapping de Apple), limpia la voz de cada toma (`limpiar-voz`: DeepFilterNet + ecualización, compresión y −20 LUFS, versión fuerte), lleva todo a 30 fps y las une en un archivo. Imprime dónde empieza cada toma. Con `SIN_LIMPIAR=1` conserva el audio original (tomas sin voz o con ambiente que importa).

**2. Transcribir.** `$S/transcribir.sh trabajo/tomas.mp4 trabajo/tomas.json [correcciones.json]` usa Parakeet (local, ~3 s por cada 30 s de audio, detecta el idioma solo). `correcciones.json` es la lista de nombres que la marca escribe distinto de como suena (`{"Kafe Norte": "Café Norte", "Ñoki Bar": "Ñoqui Bar"}`). Si la marca vive en ionCM, es su `name_fixes` (de `get_brand_context` task `video`, o bajado de la sección Video como `correcciones.json`); cada error nuevo se suma con `save_name_fixes`.

**3. Versión radio.** `$S/palabras.py texto trabajo/tomas.json` muestra las palabras numeradas con sus tiempos y las pausas. Elegir qué queda: la última toma buena de cada frase, sin arranques en falso, repeticiones, muletillas, voces fuera de cámara ni silencios largos. Escribir los tramos que quedan en `trabajo/cortes.txt` (`2.35-18.24,18.96-26.6`), cada borde en una pausa (unas décimas antes de la primera palabra y después de la última), con una línea de motivo por corte. Después `$S/cortar.sh trabajo/tomas.mp4 trabajo/tomas.json "$(head -1 trabajo/cortes.txt)" trabajo/radio.mp4`. **Mostrar `radio.mp4` y esperar el OK** antes de seguir.

**4. Verificar el corte.** `$S/transcribir.sh trabajo/radio.mp4 trabajo/radio.json [correcciones.json]` y `$S/palabras.py verificar trabajo/tomas.json "<tramos>" trabajo/radio.json`. Una ❌ es una palabra perdida o pegada junto a un corte: mover ese borde y repetir 3 y 4. Un aviso de «palabra partida por un corte que se oye» es una palabra que el borde corta al medio pero se escucha entera: escuchar ese borde y seguir si suena bien. Las «variaciones» lejos de los cortes son la transcripción dudando con habla rápida: escuchar solo si cambian el sentido. **`radio.json` es la transcripción oficial**: de ahí salen los subtítulos y los tiempos de todo lo demás.

**5. Gráficos y subtítulos.** En la plantilla de la marca, con `radio.mp4` como toma y `radio.json` como transcripción. Arriba de la composición, un solo bloque con los momentos sacados de las palabras (`const B = {gancho: w[0].start, dato: w[14].start, …}`): retimar es cambiar una línea. Estilo de subtítulos, títulos, pases y movimiento: los del sistema de diseño de la marca. Técnica que vale para cualquier marca:
   - **Cada empalme dentro de una misma toma se disimula** con un acercamiento suave (escala 1,06 a 1,08) o con un pase. Un reel sin eso se ve plano y los saltos se notan.
   - **La plantilla acepta varias tomas del mismo archivo de voz** (una por tramo de `cortes.txt`, con su inicio dentro del archivo), para que pases y acercamientos caigan justo en los cortes.
   - **Un subtítulo que arranca durante un pase aparece cuando el pase termina**, no antes.
   - **En un reel selfie el título nunca tapa la cara:** si en una toma la cara queda alta, se baja el plano de esa toma (hasta 360 px) y el título queda en su lugar. Títulos de una línea y cortos (2 a 4 s en pantalla), atados a la palabra que los dispara.

**6. Sonido.** Efectos con earshot (`earshot make --spec audio/sfx.json …`), cada uno con `data-start` calculado desde `B`. Música debajo de la voz: el ducking lo declara `audio-duck.mjs` de la skill `media-use` (la música baja sola cuando se habla). Volúmenes y estilo: los de la marca. Un video ya terminado que solo necesita música: `$S/mezclar_musica.sh`.

**7. Vista previa y render.** `npx hyperframes lint` → `check` → `snapshot --at` en cada título, corte y transición (mirar las imágenes: zona segura, textos cortados, cosas que se funden con el fondo) → `preview` para la persona: **abrila vos en su navegador, a la vista** (que no tenga que buscar el link). Correcciones: renderizar **solo el tramo que cambió** para mostrarlo (`render -q draft --start 12 --end 18 -o renders/tramo.mp4`, unos segundos). Con el OK final, render completo en `delivery` (y `--sdr` si alguna toma vino en HDR).

**8. Control final.** `$S/qa_video.sh renders/final.mp4` (medidas, códecs, sonoridad, silencios, faststart). Escucharlo con `earshot timeline` y mirarlo entero: `$S/analizar_referencia.sh renders/final.mp4` arma hojas de cuadros cada 0,5 s. Pasar el control de la marca antes de entregar.

## Con ionCM Mesa (opcional)
[ionCM Mesa](https://github.com/marcosguerrini/ioncm-mesa#readme) es una mesa de edición visual y local (escucha solo en `127.0.0.1`) que va entre las tomas crudas y HyperFrames: vos hacés el trabajo inicial y dejás tu propuesta con los motivos de cada paso, y la persona la revisa y la retoca mirando el video en vez de corregir prompt a prompt. Pasos: 1 Tomas, 2 Audio (con A/B), 3 Transcripción, 4 Cortes (1.ª aprobación: la versión radio), 5 Color y 6 Pasar a HyperFrames (2.ª aprobación: la vista previa). Los archivos de `trabajo/` son la fuente de verdad: el chat y la Mesa ven lo mismo.

**Es opcional. El flujo de arriba, por chat, es el camino por defecto y anda entero sin ella.**
- `$S/mesa.sh` imprime dónde está instalada (o sale con 1 si no está).
- **Si está instalada:** después del trabajo inicial, ofrecela una vez: «¿Querés revisarlo en la Mesa o seguimos por chat?». Respetá lo que elija la persona y no se la vuelvas a ofrecer en ese video. Nunca la exijas.
- **Si no está:** como mucho mencionala una vez (qué es, con el link de arriba) y seguí por chat. **No la instales sin OK.**
- **Cómo se instala:** en Claude Code, como plugin (`/plugin marketplace add marcosguerrini/ioncm-mesa` y `/plugin install ioncm-mesa@ioncm`); con otro agente (Codex, Cursor, etc.), seguí el README del repo. Necesita Bun.

Si la persona elige la Mesa (`M=$($S/mesa.sh)`):

0. **La primera vez:** `bun install` en `$M` (pedir OK) y `~/.config/ioncm-mesa/marcas.json` armado a partir de `$M/marcas.example.json`, con la plantilla de HyperFrames y las correcciones de cada marca (en ionCM, su `name_fixes`).
1. **Trabajo inicial, como siempre:** carpeta del video (`crudos/` intacto, `trabajo/`), pasos 1 y 2 (preparar, limpiar la voz, transcribir) y la propuesta de cortes en `trabajo/cortes.txt` con una línea de motivo por corte (`sale a-b: motivo`). Tu propuesta y tus motivos de cada paso van en `trabajo/pasos.json` (`{"version":1,"pasos":{"<id>":{"estado":"propuesto","propuesta":"…","motivos":["…"]}}}`; ids `tomas`, `audio`, `transcripcion`, `cortes`, `color`, `hyperframes`; esquema en `$M/server/pasos.ts`).
2. **Una sola Mesa por carpeta de video.** Antes de abrirla, mirá si hay otra en el puerto: `curl -s 127.0.0.1:4848/api/proyecto` dice de qué `carpeta` es. Si es de esta carpeta, usá esa; si es de otra, **no la cierres sin preguntar** (puede ser otra sesión trabajando: dos sesiones con la regla «cerrá la otra» se pisan una a la otra) y abrí esta en otro puerto con `MESA_PORT`. Abrir: `bun run --cwd "$M" mesa <carpeta del video> --marca <marca>` (la marca, una de `marcas.json`); se abre sola en el navegador. Decile a la persona que la recorra del paso 1 al 5.
3. **Mientras trabaja en la Mesa, no reescribas archivos de `trabajo/` por tu cuenta.** Si te pide un cambio por chat, escribilo: la Mesa lo muestra al instante.
4. **Cuando avise que tocó «Pasar a HyperFrames»,** mirá `trabajo/pasos.json` para confirmar el estado y seguí en `<carpeta>/reel/`. Ahí ya están el video final (cortado, limpio y con color) en `assets/clips/voz.mp4`, la transcripción oficial en `assets/transcript.json` (de ahí salen los tiempos de todo) y `build.py` armado. Hacé gráficos, títulos y sonido como siempre (pasos 5 y 6), **sin volver a cortar ni a colorear**.
5. **Vista previa:** abrila vos en su navegador (o con el botón «Abrir la vista previa» de la Mesa) y que dé el OK en el paso 6. Recién con ese OK, render final (pasos 7 y 8).

Si cambia algo del corte o del color después de los gráficos, que lo haga en la Mesa y toque «Pasarlo de nuevo»: se actualizan la voz y la transcripción, y lo que armaste por chat queda. Revisá que los tiempos de los gráficos sigan cayendo en sus palabras.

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
