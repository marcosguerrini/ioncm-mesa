#!/usr/bin/env bash
# Control técnico de un video antes de publicarlo en Reels / TikTok / Shorts.
# Uso: qa_video.sh <video.mp4>
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español (awk y printf usan la coma); PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
set -uo pipefail
V="${1:?video}"
ok(){ printf "  ✅ %s\n" "$*"; }; bad(){ printf "  ❌ %s\n" "$*"; }; warn(){ printf "  ⚠️  %s\n" "$*"; }

IFS=, read -r W H < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$V")
FPS=$(ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate -of csv=p=0 "$V")
VC=$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of csv=p=0 "$V")
AC=$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$V")
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$V")
MB=$(python3 -c "import os,sys;print(round(os.path.getsize(sys.argv[1])/1e6,1))" "$V")
echo "QA: $(basename "$V")  ${W}x${H} ${FPS}fps ${VC}/${AC:-sin audio} ${DUR}s ${MB}MB"

[[ "$W" == 1080 && "$H" == 1920 ]] && ok "1080x1920 (9:16)" || bad "Resolución ${W}x${H}: debería ser 1080x1920"
[[ "$VC" == h264 ]] && ok "Video H.264" || warn "Códec $VC (H.264 es el más compatible)"
python3 -c "import sys;n,_,q=sys.argv[1].partition('/');f=float(n)/float(q or 1);sys.exit(0 if 24<=f<=60 else 1)" "$FPS" && ok "FPS $FPS" || bad "FPS $FPS fuera de 24–60"
python3 -c "import sys;d=float('$DUR');sys.exit(0 if 5<=d<=90 else 1)" && ok "Duración ${DUR}s" || warn "Duración ${DUR}s (ideal 15–45 s)"
python3 -c "import sys;sys.exit(0 if $MB<=250 else 1)" && ok "Peso ${MB}MB" || bad "Pesa ${MB}MB (máx. recomendado 250MB)"

if [[ -n "$AC" ]]; then
  [[ "$AC" == aac ]] && ok "Audio AAC" || warn "Audio $AC (AAC recomendado)"
  LUFS=$(ffmpeg -nostats -i "$V" -af ebur128 -f null - 2>&1 | grep -A1 Integrated | tail -1 | awk '{print $2}')
  python3 -c "import sys;l=float('$LUFS');sys.exit(0 if -17<=l<=-11 else 1)" && ok "Sonoridad ${LUFS} LUFS" || warn "Sonoridad ${LUFS} LUFS (objetivo -14 ±2)"
  SIL=$(ffmpeg -nostats -i "$V" -vn -af "silencedetect=n=-45dB:d=1.5" -f null - 2>&1 | grep -c silence_start)
  [[ "$SIL" == 0 ]] && ok "Sin silencios largos" || warn "$SIL silencio(s) ≥1,5 s: ¿falta cama musical?"
else
  warn "Sin pista de audio (en Reels/TikTok baja la retención)"
fi
MOOV=$(python3 -c "import sys;d=open(sys.argv[1],'rb').read(4096);print('moov' in str(d))" "$V")
[[ "$MOOV" == True ]] && ok "faststart (moov al inicio)" || warn "Sin faststart: re-muxear con -movflags +faststart"
echo "Revisión visual (zona segura, textos, datos sensibles): ver checklist de la skill."
