---
name: ionCM Mesa
description: La mesa de edición local de los reels: una hoja de contactos oscura donde se revisa y se marca la propuesta de Claude.
colors:
  base: "#0e0e0f"
  tira: "#1a1a1c"
  cuadro: "#232326"
  cuadro-vivo: "#2e2b29"
  raya: "#2a2a2e"
  raya-fuerte: "#3a3a40"
  papel: "#f2f0ea"
  gris: "#a3a3aa"
  tenue: "#6e6e76"
  lapiz: "#ff6a3d"
  lapiz-tinta: "#2a1610"
  neutro: "#2a2a2a"
typography:
  cartel-titulo:
    fontFamily: "Sofia Sans Extra Condensed, Sofia Sans, sans-serif"
    fontSize: "56px"
    fontWeight: 800
    lineHeight: 0.88
  cartel-cuadro:
    fontFamily: "Sofia Sans Extra Condensed, Sofia Sans, sans-serif"
    fontSize: "30px"
    fontWeight: 800
    lineHeight: 0.88
  lectura:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.375
  body:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  title:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
  detalle:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.375
  label:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.5
  cifras:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 400
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
rounded:
  cuadro: "3px"
  panel: "6px"
  punto: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  margen: "24px"
  columna: "28px"
components:
  cuadro:
    backgroundColor: "{colors.cuadro}"
    textColor: "{colors.papel}"
    rounded: "{rounded.cuadro}"
    padding: "10px 14px"
    height: "88px"
  cuadro-vivo:
    backgroundColor: "{colors.cuadro-vivo}"
    textColor: "{colors.papel}"
    rounded: "{rounded.cuadro}"
    padding: "10px 14px"
    height: "88px"
  tira:
    backgroundColor: "{colors.tira}"
    padding: "18px 24px"
  encabezado:
    backgroundColor: "{colors.base}"
    textColor: "{colors.papel}"
    padding: "0 24px"
    height: "52px"
  marco-video:
    backgroundColor: "{colors.neutro}"
    rounded: "{rounded.panel}"
    padding: "12px"
  nota-accion:
    backgroundColor: "{colors.tira}"
    textColor: "{colors.gris}"
    typography: "{typography.detalle}"
    rounded: "{rounded.panel}"
    padding: "12px 16px"
  aviso-error:
    backgroundColor: "{colors.lapiz-tinta}"
    textColor: "{colors.papel}"
    padding: "10px 24px"
---

# Design System: ionCM Mesa

## Overview

**Creative North Star: "La hoja de contactos con lápiz graso"**

La Mesa es una hoja de contactos sobre una mesa de luz apagada. Los pasos del reel son cuadros de una tira de película con perforaciones; revisar es marcar, y las decisiones se marcan con un único lápiz graso naranja que dibuja un círculo alrededor de lo aprobado. Todo lo demás es película, grafito y papel: una sala de edición oscura donde el color del video se juzga sin contaminación.

Es una herramienta de trabajo para escritorio (de MacBook a 27" 4K), densa donde se trabaja y explícita para quien la abre por primera vez: cada estado se escribe con palabras, nunca solo con color. Comparte las tipografías de la familia ionCM (Sofia Sans y Sofia Sans Extra Condensed), pero se aparta a propósito del sitio claro de ionCM: la Mesa es oscura por decisión del dueño. Rechaza el editor gris genérico con línea de tiempo abajo.

El movimiento es escaso y significa algo: la marca de lápiz graso se dibuja una sola vez al aparecer; el resto cambia de color en 150 ms y nada más.

**Key Characteristics:**
- Fondo de película casi negro, paneles grafito separados por rayas de 1 px, sin sombras de elevación.
- Un único acento, el naranja de lápiz graso, reservado para decisiones y alertas.
- Títulos y números de cuadro en Sofia Sans Extra Condensed 800, en mayúsculas y apretados.
- Todo tiempo, medida, peso o nombre de archivo en JetBrains Mono con cifras tabulares.
- El video siempre sobre gris neutro.

## Colors

Película, grafito y papel en escala neutra casi sin tinte, con un solo naranja cálido que corta.

### Primary
- **Lápiz graso** (lapiz): la marca de decisión. Dibuja el círculo de aprobado alrededor del cuadro, tiñe el texto del estado «Desactualizado», el título de los avisos de error y la selección de texto. No decora: si algo naranja aparece, alguien tiene que mirarlo.
- **Tinta de lápiz** (lapiz-tinta): fondo marrón muy oscuro de los avisos de error, con borde de lápiz al 40 %.

### Neutral
- **Base de película** (base): el fondo de la aplicación y el interior de los reproductores.
- **Tira grafito** (tira): la tira de contactos y las notas de acción del panel derecho.
- **Cuadro sin marcar** (cuadro): cada paso en reposo dentro de la tira.
- **Cuadro vivo** (cuadro-vivo): el paso actual y el hover de los demás; apenas más cálido que el cuadro, como luz que se cuela.
- **Raya** (raya) y **Raya fuerte** (raya-fuerte): divisores de 1 px entre zonas y filas; la fuerte para el separador vertical del encabezado y el borde punteado de las ayudas.
- **Papel** (papel): todo el texto principal y el foco. Se atenúa al 90 % para la lectura larga y al 80 % para listas de ayuda.
- **Gris** (gris): texto secundario, etiquetas, estados y metadatos (7:1 sobre la base).
- **Tenue** (tenue): números de cuadro inactivos y textos de relleno grandes. Sobre el cuadro llega a ~3:1, así que solo va en texto de 22 px o más.
- **Gris neutro de video** (neutro): el marco detrás del video, para juzgar color sin sesgo.

### Named Rules
**La Regla del Lápiz Único.** El naranja es el único color con saturación en la pantalla y solo marca decisiones o problemas (aprobado, desactualizado, error). Nunca botones genéricos, links, íconos ni fondos decorativos.

**La Regla del Gris Neutro.** El video se muestra siempre sobre el gris neutro (#2a2a2a), nunca sobre la base ni sobre un color de la interfaz.

## Typography

**Display Font:** Sofia Sans Extra Condensed 800 (con Sofia Sans de respaldo)
**Body Font:** Sofia Sans 400–800 (con system-ui)
**Label/Mono Font:** JetBrains Mono 400–700 (con ui-monospace)

**Character:** El condensado pesado en mayúsculas es el cartel de la sala: grande, apretado (interlineado 0.88) y reservado para el título del paso y el número de cuadro. Sofia Sans hace todo el trabajo de lectura; el mono tabular hace que tiempos y pesos se lean como datos.

### Hierarchy
- **Cartel título** (800, 56 px; 72 px desde 1536 px de ancho; 0.88): el nombre del paso actual, uno por pantalla.
- **Cartel cuadro** (800, 30 px, 0.88): el número de cada cuadro de la tira. Los carteles menores (22 px) marcan estados vacíos como «Sin video».
- **Lectura** (400, 17 px, ~1.375, máx. 62ch): qué hace el paso y la propuesta de Claude.
- **Body** (400, 15 px, 1.5): texto base de la app; también la marca «ionCM Mesa» en 700.
- **Title** (600, 15 px, 1.25): nombre del paso dentro del cuadro y nombre del proyecto.
- **Detalle** (400, 14 px, ~1.375): motivos, filas de archivos, ayudas y notas.
- **Label** (600, 13 px): títulos de panel en gris, en caja normal («Propuesta de Claude», «En trabajo/», «Cambios»). Por debajo, 12.5 px y 11.5 px para estados y marcas de OK dentro del cuadro.
- **Cifras** (JetBrains Mono 400, tabular, −0.01em): horas, tiempos, pesos y nombres de archivo; dentro de un texto corrido solo las cifras pasan a mono (a 0.92 em, para no saltar del renglón) y la unidad queda en la letra del texto.

### Named Rules
**La Regla de las Cifras.** Todo número que mide algo (1:03, 8,3 s, −20 LUFS, 4,2 MB, 14:32:05) va en mono tabular, también dentro de una frase; la unidad (s, dB, LUFS) sigue en Sofia Sans.

**La Regla del Cartel Único.** El condensado 800 solo nombra pasos y numera cuadros; no se usa para etiquetas, botones ni texto corrido.

## Layout

Pantalla completa sin scroll de página (alto de viewport, ancho mínimo 1180 px). De arriba abajo: encabezado de 52 px, tira de pasos y la hoja del paso en tres columnas. Las columnas son: trabajo del paso a la izquierda (mínimo 340 px, flexible), el video al centro, como en todo editor (alto completo, ancho por su 9:16) y propuesta de Claude a la derecha (mínimo 320 px, flexible); las laterales reparten lo que sobra en partes iguales. Cada columna hace scroll propio. Desde la Fase 1, lo que va atado al tiempo (onda, transcripción) va debajo, de borde a borde.

La tira reparte los cuadros en columnas iguales con 12 px de separación. Márgenes laterales de 24 px en toda la app, 32 px entre columnas, 20 px entre bloques de la columna central y 16 px en la derecha. Las listas usan filas separadas por raya superior con 10 px de aire vertical. El texto de lectura no pasa de 62ch; las listas y recuadros llenan su columna.

Teclado: los números del 1 al n eligen paso y las flechas izquierda/derecha avanzan; el paso actual vive en el hash de la URL.

## Elevation & Depth

Plana. La profundidad se arma con capas tonales (base, tira, cuadro, cuadro vivo) y rayas de 1 px, no con sombras. La única luz es un resplandor interior tenue en el cuadro actual, como un cuadro iluminado desde abajo en la mesa de luz.

### Shadow Vocabulary
- **Luz de mesa** (`box-shadow: inset 0 0 28px rgb(242 240 234 / 0.07)`): solo en el cuadro actual de la tira, junto con su contorno de papel de 2 px.

### Named Rules
**La Regla de la Mesa Apagada.** No hay sombras proyectadas. Si algo necesita destacarse, cambia de capa tonal o recibe el contorno de papel.

## Shapes

Esquinas apenas suavizadas: 3 px para cuadros y el video (bordes de película), 6 px para paneles (marco del video, notas, ayudas). Los únicos círculos son el punto de estado de conexión (8 px) y el círculo de lápiz graso, que es a mano alzada: trazo de 2.6 px con extremos redondeados, un filtro de ruido que lo deja irregular como cera, y una vuelta que no cierra exacta (empieza y termina superpuesta, desfasada). La tira lleva perforaciones arriba y abajo: una franja de 7 px de huecos de 11 px cada 27 px, cortados del color de la base.

Los bordes punteados se reservan para lo que todavía no existe (la caja «Lo que vas a poder hacer acá»).

## Components

### Tira de pasos (componente de firma)
Película grafito con perforaciones; cada paso es un cuadro.
- **Cuadro en reposo:** fondo cuadro, 88 px de alto, esquinas de 3 px, número en cartel 30 px tenue arriba a la izquierda, marca de OK (11.5 px gris) arriba a la derecha, nombre (15 px 600) y estado en palabras (12.5 px gris) abajo.
- **Hover:** pasa a cuadro vivo en 150 ms.
- **Actual:** cuadro vivo, número en papel, contorno de papel de 2 px y la luz de mesa interior; `aria-current="step"`.
- **Aprobado:** el círculo de lápiz graso rodea el cuadro con 8 px de holgura y se dibuja en 200 ms con la curva de salida (`cubic-bezier(0.16, 1, 0.3, 1)`); quieto si se pide menos movimiento.
- **Desactualizado:** el estado se escribe en lápiz.

### Encabezado
52 px, raya inferior. «ionCM Mesa» en 700, separador vertical de raya fuerte, nombre del proyecto en 600 y la marca en gris. A la derecha, el estado de conexión: punto de 8 px (papel en vivo, tenue reconectando), texto en gris y hora en cifras.

### Marco del video
Panel de gris neutro con 6 px de esquina y 12 px de aire; el video adentro con 3 px. Sin video, un hueco 9:16 sobre base al 60 % con «Sin video» en cartel tenue de 22 px y una línea que explica cuándo aparece.

### Listas de archivos y de motivos
Filas con raya superior y 10 px de aire vertical. Archivos: nombre en cifras a la izquierda (papel si existe, gris si no) y peso o «todavía no está» a la derecha en cifras de 12.5 px gris. Motivos: detalle en papel al 90 %, con cifras intercaladas.

### Panel de propuesta
Columna derecha, sin raya: el visor del video ya la separa. Label «Propuesta de Claude», la propuesta en lectura de 17 px y sus motivos debajo; el estado en palabras. Al pie, empujados hacia abajo, el historial de cambios (hora en cifras, qué y quién en gris) y la nota de acción: fondo tira, 6 px de esquina, texto gris con el pedido literal en papel.

### Aviso de error
Banda a todo el ancho bajo el encabezado: fondo tinta de lápiz, raya inferior de lápiz al 40 %, título en lápiz y la explicación en papel. Siempre dice qué pasó y qué hace la Mesa mientras tanto.

### Foco
Contorno de papel de 2 px con 2 px de separación y 3 px de esquina en todo elemento enfocable con teclado.

## Do's and Don'ts

### Do:
- **Do** reservar el lápiz graso (#ff6a3d) para marcas de decisión y alertas: círculo de aprobado, «Desactualizado», errores.
- **Do** escribir cada estado con palabras («Propuesto por Claude», «Cambiado por vos»); el color acompaña, no reemplaza.
- **Do** poner todo tiempo, medida, peso, hora y nombre de archivo en JetBrains Mono tabular.
- **Do** mostrar el video siempre sobre el gris neutro #2a2a2a.
- **Do** separar zonas con rayas de 1 px y capas tonales, en la escala base → tira → cuadro → cuadro vivo.
- **Do** usar el gris (#a3a3aa) para texto secundario y dejar el tenue (#6e6e76) solo para texto de 22 px o más.
- **Do** dejar quieto el trazo del lápiz cuando el sistema pide menos movimiento.

### Don't:
- **Don't** usar el naranja en botones genéricos, links, íconos, fondos ni adornos.
- **Don't** agregar sombras proyectadas ni tarjetas flotantes; la única luz es la del cuadro actual.
- **Don't** usar el condensado 800 para etiquetas, botones o texto corrido.
- **Don't** armar el editor gris genérico con línea de tiempo abajo.
- **Don't** traer el fondo claro del sitio de ionCM: la Mesa es oscura de sala de edición.
- **Don't** poner etiquetas en mayúsculas espaciadas sobre los títulos; los títulos de panel van en 13 px 600 gris, en caja normal.
