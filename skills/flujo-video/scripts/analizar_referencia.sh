#!/usr/bin/env bash
# Desarma un video de referencia para estudiarlo: un cuadro cada 0,5 s, hojas de contacto
# rotuladas con el segundo, cortes de escena, energía del audio cada 0,5 s y silencios.
#
# Uso: analizar_referencia.sh <video.mp4> [carpeta_salida] [intervalo_s=0.5]
# Salida: <carpeta>/frames/*.jpg, <carpeta>/hojas/hoja_NN.jpg (4x4 cuadros = 8 s c/u),
#         <carpeta>/informe.md (ficha técnica + cortes + audio), <carpeta>/audio.wav
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español (awk y printf usan la coma); PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
set -euo pipefail

IN="${1:?Uso: analizar_referencia.sh <video> [salida] [intervalo]}"
OUT="${2:-$(dirname "$IN")/ref-$(basename "${IN%.*}")}"
STEP="${3:-0.5}"
FPS=$(python3 -c "print(1/float('$STEP'))")
mkdir -p "$OUT/frames" "$OUT/hojas"

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
INFO=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,codec_name -of csv=p=0 "$IN")
AINFO=$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate,channels -of csv=p=0 "$IN" || true)

# 1) Cuadros cada STEP segundos (ancho 360 para que entren muchos en contexto)
ffmpeg -v error -y -i "$IN" -vf "fps=$FPS,scale=360:-2" -q:v 4 "$OUT/frames/f_%04d.jpg"

# 2) Renombrar cada cuadro con su segundo y armar hojas de contacto 4x4 (orden: filas, izq→der).
#    El rango de tiempo de cada hoja va en el nombre: hoja_01_000.0-007.5s.jpg
python3 - "$OUT" "$STEP" <<'PY'
import sys, subprocess, glob, os, shutil, tempfile
out, step = sys.argv[1], float(sys.argv[2])
frames = sorted(glob.glob(f"{out}/frames/f_*.jpg"))
named = []
for i, f in enumerate(frames):
    dst = f"{out}/frames/t_{i*step:06.1f}s.jpg"
    os.replace(f, dst); named.append(dst)
per = 16
for n in range(0, len(named), per):
    grupo = named[n:n+per]
    tmp = tempfile.mkdtemp()
    for k, g in enumerate(grupo):
        shutil.copy(g, f"{tmp}/{k:02d}.jpg")
    t0, t1 = n*step, (n+len(grupo)-1)*step
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{tmp}/%02d.jpg", "-vf",
                    "tile=4x4:padding=6:margin=6:color=0x222222", "-frames:v", "1",
                    f"{out}/hojas/hoja_{n//per+1:02d}_{t0:05.1f}-{t1:05.1f}s.jpg"], check=True)
    shutil.rmtree(tmp)
print(len(named), "cuadros")
PY

# 3) Cortes de escena (umbral 10 = cortes duros; bajar a 6 para transiciones suaves)
CUTS=$(ffmpeg -v error -i "$IN" -vf "scdet=threshold=10,metadata=print:file=-" -an -f null - 2>/dev/null \
  | grep -oE 'lavfi.scd.time=[0-9.]+' | cut -d= -f2 | awk '{printf "%.2f ", $1}')

# 4) Audio: energía (RMS dBFS) cada STEP s, silencios, sonoridad integrada
if [[ -n "$AINFO" ]]; then
  ffmpeg -v error -y -i "$IN" -vn -ac 1 -ar 16000 "$OUT/audio.wav"
  SPS=$(python3 -c "print(int(16000*float('$STEP')))")
  RMS=$(ffmpeg -nostats -i "$OUT/audio.wav" -af "asetnsamples=$SPS,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level" -f null - 2>&1 \
    | grep RMS_level | awk -F= '{v=$2; if (v=="-inf") v=-99; printf "%.0f ", v}')
  SIL=$(ffmpeg -nostats -i "$OUT/audio.wav" -af "silencedetect=n=-45dB:d=0.4" -f null - 2>&1 \
    | grep -oE 'silence_(start|end): [0-9.]+' | awk '{printf "%s%s ", ($1=="silence_start:"?"[":""), $2 ($1=="silence_end:"?"]":"–")}')
  LUFS=$(ffmpeg -nostats -i "$IN" -af ebur128 -f null - 2>&1 | grep -A1 'Integrated' | tail -1 | awk '{print $2, $3}')
else
  RMS="(sin audio)"; SIL="—"; LUFS="—"
fi

cat > "$OUT/informe.md" <<EOF
# Análisis de referencia: $(basename "$IN")

- Duración: ${DUR}s · Video: ${INFO} · Audio: ${AINFO:-ninguno} · Sonoridad: ${LUFS}
- Cuadros: cada ${STEP}s en \`frames/\` (el nombre de cada archivo es su segundo) · Hojas 4x4 en \`hojas/\` (cada hoja = $(python3 -c "print(16*float('$STEP'))") s)

## Cortes de escena (s)
${CUTS:-ninguno detectado}

## Energía de audio cada ${STEP}s (dBFS, -99 = silencio)
${RMS}

Lectura: saltos de >10 dB = golpe/SFX o entrada de música; tramos estables = cama musical o voz.

## Silencios (≥0,4 s bajo -45 dB)
${SIL:-ninguno}

## Para completar mirando las hojas (lo hace el agente)
| Tramo (s) | Qué se ve / plano / movimiento | Texto en pantalla | Audio (música, SFX, voz) | Función (gancho, problema, demo, prueba, CTA) | Idea para la marca |
|---|---|---|---|---|---|
EOF
echo "Listo → $OUT/informe.md · hojas: $(ls "$OUT/hojas" | wc -l | tr -d ' ')"
