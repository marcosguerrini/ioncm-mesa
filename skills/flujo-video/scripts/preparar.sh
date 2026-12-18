#!/usr/bin/env bash
# Deja las tomas listas para cortar: SDR (el iPhone graba en HDR), voz limpia (limpiar-voz), 30 fps,
# todas unidas en un solo archivo. Imprime dónde empieza cada toma dentro del resultado.
# Uso: preparar.sh <salida.mp4> <toma1> [toma2 ...]     SIN_LIMPIAR=1 conserva el audio original (tomas sin voz)
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español (awk y printf usan la coma); PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,4p' "$0"; exit 1; }
sal=$1; shift
aqui=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
ent=() fil='' t=0 i=0
for toma in "$@"; do
  trc=$(ffprobe -v error -select_streams v:0 -show_entries stream=color_transfer -of default=nw=1:nk=1 "$toma" | head -1)
  v=$toma
  if [[ "$trc" == arib-std-b67 || "$trc" == smpte2084 ]]; then
    v="$tmp/sdr$i.mov"
    if command -v avconvert >/dev/null && [ -z "${HDR_CON_FFMPEG:-}" ]; then
      avconvert -s "$toma" -o "$v" -p PresetHighestQuality --replace >/dev/null 2>&1  # tone-mapping de Apple (macOS)
    else  # Windows y Linux: tone-mapping con ffmpeg (necesita zscale; chequear.sh lo revisa)
      ffmpeg -hide_banner -filters 2>/dev/null | grep zscale >/dev/null ||  # sin -q: con pipefail, grep -q corta la tubería y ffmpeg sale con 141
      { echo "$toma es HDR y este ffmpeg no tiene zscale: instalá uno que lo traiga (chequear.sh dice cuál)" >&2; exit 1; }
      ffmpeg -v error -y -i "$toma" -vf "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p" \
        -c:v libx264 -crf 12 -preset fast -c:a copy "$v"
    fi
  fi
  a=$v
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$v")
  if ! ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$v" | grep . >/dev/null; then
    a="$tmp/mudo$i.wav"; ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=stereo -t "$d" "$a"  # toma sin pista de audio: silencio
  elif [ -z "${SIN_LIMPIAR:-}" ]; then
    a="$tmp/voz$i.wav"; "$aqui/limpiar-voz" "$v" "$a" >/dev/null
  fi
  ent+=(-i "$v" -i "$a")
  fil+="[$((2*i)):v]fps=30,setsar=1,format=yuv420p[v$i];[$((2*i+1)):a]aresample=48000,apad,atrim=0:$d[a$i];"
  printf '%-40s empieza en %7.3f s\n' "$(basename "$toma")" "$t"
  t=$(python3 -c "print($t+$d)"); i=$((i+1))
done
for ((k=0;k<i;k++)); do fil+="[v$k][a$k]"; done
ffmpeg -v error -y "${ent[@]}" -filter_complex "${fil}concat=n=$i:v=1:a=1[v][a]" -map '[v]' -map '[a]' \
  -c:v libx264 -crf 14 -preset medium -g 15 -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -c:a aac -b:a 256k -movflags +faststart "$sal"
echo "$sal · $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$sal") s"
