# ionCM Mesa

Mesa de edición visual para reels hechos con Claude. Va entre las tomas crudas y HyperFrames: en vez de pedir cada ajuste por chat, revisás y retocás cada paso mirando el video, y cuando está listo pasa a la plantilla de tu marca para los gráficos.

1. **Tomas:** orden, HDR del iPhone a SDR, 30 fps. Ahí se elige qué audio usa el video (voz, música y voz, o sin audio: entonces Audio y Transcripción no hacen falta) y se le puede sacar el audio a una toma.
2. **Audio:** limpieza de voz con barras y comparación A/B de 10 s contra el original; «Original» para conservar la música, «Sin audio» para que salga mudo.
3. **Transcripción:** palabra por palabra (Parakeet, local), con las correcciones de nombres de la marca. Un video sin voz sigue sin transcribir.
4. **Cortes:** tocando palabras o arrastrando sobre la onda. También silenciar un tramo (queda la imagen), y partir, mover y duplicar pedazos para cambiar el orden. Arma la versión radio y verifica que ningún corte se coma una palabra (1.ª aprobación).
5. **Color:** 12 looks, temperatura, exposición, contraste, saturación y curva, en vivo; lo que ves es lo que sale. Cada pedazo de Cortes, o una parte de un pedazo, puede llevar su propio look (por ejemplo, el arranque en blanco y negro).
6. **HyperFrames:** copia la plantilla de la marca, aplica el color y los silencios en un solo encode, deja la transcripción oficial y abre la vista previa (2.ª aprobación).

Claude hace el trabajo inicial y deja su propuesta en cada paso; vos aceptás o cambiás. Todo es local: escucha solo en `127.0.0.1`, no sube nada a internet y no toca las tomas originales (`crudos/`).

## Requisitos
- macOS o Linux (probada en Debian 12). Windows 10/11 está adaptado pero todavía sin probar en una PC real; hace falta [Git for Windows](https://git-scm.com/download/win): los scripts de la skill corren con su bash (si no está en `C:\Program Files\Git`, indicá cuál con `MESA_BASH`).
- [Claude Code](https://claude.com/claude-code), [Bun](https://bun.sh), ffmpeg, Node 22 o más, Python 3.
- HDR del iPhone a SDR: en macOS con `avconvert` de Apple; en Linux y Windows con el `zscale` de ffmpeg (lo traen el ffmpeg de `apt` y el de `winget install Gyan.FFmpeg`).
- Para la skill: las skills de HyperFrames, Parakeet (~640 MB) y deep-filter. `skills/flujo-video/scripts/chequear.sh` dice qué falta y cómo instalarlo.

## Instalar (como plugin de Claude Code)
```
/plugin marketplace add marcosguerrini/ioncm-mesa
/plugin install ioncm-mesa@ioncm
```
Trae la skill `flujo-video` (copia exacta de la de ionCM, que es la fuente: los cambios a la skill van allá) y la Mesa. La primera vez:
1. `bun install` en la carpeta del plugin (Claude te lo propone).
2. Creá `~/.config/ioncm-mesa/marcas.json` a partir de `marcas.example.json`: por cada marca, su plantilla de HyperFrames, su lista de correcciones de nombres y, si querés, la carpeta con sus videos (`videos`) para elegirlos desde la Mesa.

Después, decile a Claude «voy a hacer un reel con estas tomas»: prepara todo y te abre la Mesa.

## Instalar sin plugin (cualquier agente)
```
git clone -q https://github.com/marcosguerrini/ioncm-mesa ~/ioncm-mesa && (cd ~/ioncm-mesa && bun install)
```
En Windows, desde Git Bash. Bun se instala con `curl -fsSL https://bun.sh/install | bash` (macOS y Linux) o `powershell -c "irm bun.sh/install.ps1 | iex"` (Windows).

## Abrirla a mano
```
bun run mesa <carpeta-del-video> --marca <marca>
```
Levanta `http://127.0.0.1:4848` y lo abre en el navegador (en Linux con `xdg-open`; si no hay, abrí la dirección a mano). Sin carpeta abre el último proyecto; sin `--marca`, usa la que quedó guardada en el `trabajo/pasos.json` del video. Para pasar a otro video, tocá el nombre del proyecto arriba a la izquierda: lista los recientes y las carpetas de `videos` de cada marca (no se puede cambiar mientras corre un proceso largo). La carpeta del video tiene `crudos/` (las tomas) y `trabajo/` (lo que arma cada paso). `MESA_PORT` cambia el puerto, `MESA_NO_ABRIR=1` no abre el navegador, `MESA_CONFIG` cambia la carpeta de configuración y `MESA_SCRIPTS` la de los scripts.

## Desarrollo
En una terminal `MESA_DEV=1 bun --hot server/index.ts <carpeta> --marca <marca>`, en otra `bun run web` (Vite en `http://127.0.0.1:5199`). Pruebas: `bun test`. Tipos: `bun run typecheck`.

## Licencia
MIT. Las letras de la Mesa (Sofia Sans y JetBrains Mono) son SIL Open Font License. Las letras y plantillas de cada marca no vienen con la Mesa.
