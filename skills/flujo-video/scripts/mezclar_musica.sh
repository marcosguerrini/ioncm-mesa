#!/usr/bin/env bash
# Mete una cama musical debajo del audio original del video (que baja sola cuando hay
# efectos o voz) y deja el resultado en el estándar de redes (~-14 LUFS). No recomprime el video.
#
# Uso: mezclar_musica.sh <video.mp4> <musica.mp3> <salida.mp4> [inicio_musica_s=0] [ganancia_db=-12]
#   ganancia_db: más negativo = música más baja (-10 presente, -12 equilibrado, -16 discreta).
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español (awk y printf usan la coma); PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
set -euo pipefail
V="${1:?video}"; M="${2:?musica}"; O="${3:?salida}"; SS="${4:-0}"; G="${5:--12}"

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$V")
FADE_ST=$(python3 -c "print(max(0, float('$DUR') - 2.5))")
HAS_A=$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$V" | head -1)

if [[ -n "$HAS_A" ]]; then
  FC="[1:a]atrim=start=$SS:duration=$DUR,asetpts=PTS-STARTPTS,aresample=48000,volume=${G}dB,afade=t=in:d=0.3,afade=t=out:st=$FADE_ST:d=2.5[m];\
[0:a]aresample=48000,asplit[o][sc];[m][sc]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=350[md];\
[o][md]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]"
else
  FC="[1:a]atrim=start=$SS:duration=$DUR,asetpts=PTS-STARTPTS,aresample=48000,volume=${G}dB,afade=t=in:d=0.3,afade=t=out:st=$FADE_ST:d=2.5,apad=whole_dur=$DUR,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]"
fi

ffmpeg -v error -y -i "$V" -i "$M" -filter_complex "$FC" -map 0:v -map "[a]" \
  -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$O"
ffmpeg -nostats -i "$O" -af ebur128 -f null - 2>&1 | grep -A1 Integrated | tail -1 | sed 's/^ */Sonoridad final: /'
