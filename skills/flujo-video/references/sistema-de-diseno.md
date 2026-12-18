# Sistema de diseño de video de una marca

Lo que una marca tiene que tener definido para que cualquier video salga igual de bien sin volver a decidir todo. Si la marca vive en ionCM, cada punto se guarda como **aprendizaje** (sección «Video», un tema por punto) o como parte del **manual de marca**; si no, en un `DESIGN.md` junto a la plantilla. Se arma una vez, con ejemplos aprobados por la persona, y se corrige cada vez que pide un cambio.

## Lo mínimo (sin esto no se empieza)
| Punto | Qué decide | Ejemplo |
|---|---|---|
| Formato | Medida, fps, duración ideal | 1080×1920, 30 fps, 15–45 s |
| Zonas seguras | Dónde no va nada importante | Nada en los 220 px de arriba, desde los 1.560 px ni en la columna derecha |
| Letras | Familia y peso para títulos, subtítulos y datos | Títulos en X Black 88 px; subtítulos en X Bold 56 px |
| Colores | Fondo, texto, acento y cuándo se usa cada uno | Acento solo en la palabra fuerte |
| Títulos | Largo máximo, posición, cuántos a la vez, cómo entran, cuánto duran | Una línea, hasta 22 caracteres, uno a la vez, entra en 0,4 s, 2 a 4 s en pantalla; en selfie nunca sobre la cara |
| Subtítulos | De a cuántas palabras, mayúsculas o no, posición, resaltado | De a 3, como se escriben, a 1.236 px |
| Cierre | Qué se ve los últimos segundos | Logo + web, 2 s, fondo de marca |
| Portada | Estilo, texto máximo, si se elige entre opciones | 2–3 opciones, hasta 4 palabras |

## Lo que hace que se vea propio
| Punto | Qué decide |
|---|---|
| Movimiento | Duraciones, curvas, qué está prohibido (rebotes, sacudidas, zooms de golpe) |
| Pases | Cómo se pasa de una toma a otra, cuántos por video y cómo se disimulan los empalmes dentro de una misma toma (acercamiento suave de 1,06 a 1,08 o un pase: sin eso el reel se ve plano) |
| Elementos de marca | Logo, mascota, formas: cuándo aparecen y cuándo no |
| Sonido | Tipo de música, volumen bajo la voz y en el cierre, qué efectos y a qué volumen |
| Voz | Limpieza (suave o fuerte), sonoridad final |
| Correcciones de nombres | Cómo se escriben la marca, productos, sucursales y socios (lista para `transcribir.sh`) |
| Control antes de salir | La lista de lo que se revisa siempre en esa marca |

## Cómo armarlo con la persona
1. Juntar 2–3 videos que le gusten (propios o de referencia) y analizarlos con `analizar_referencia.sh`.
2. Proponer cada punto de la tabla mínima con un valor concreto y mostrar un cuadro de prueba (`snapshot`) con ese valor.
3. Lo que apruebe se guarda tal cual (en ionCM: `save_learning`); lo que corrija también, con el motivo.
4. Pasarlo a una **plantilla** de HyperFrames de la marca (un proyecto base que se copia para cada video, con los valores ya puestos y avisos si un texto se pasa de los límites). La plantilla es lo que hace que el resultado sea parejo.
