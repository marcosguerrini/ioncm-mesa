#!/usr/bin/env bash
# Transcribe palabra por palabra con Parakeet (local) y aplica la lista de nombres de la marca.
# Uso: transcribir.sh <video|audio> <salida.json> [correcciones.json]
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español (awk y printf usan la coma); PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,3p' "$0"; exit 1; }
ent=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); sal=$2; corr=${3:-}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
ln -s "$ent" "$tmp/$(basename "$ent")"  # hyperframes deja transcript.json junto a la entrada: así queda en tmp
# shortcut: Parakeet detecta el idioma solo; con --language distinto de en usaría whisper, por eso no se pasa
(cd "$tmp" && npx --yes hyperframes transcribe "$(basename "$ent")" --engine parakeet --json >/dev/null 2>"$tmp/log") \
  || { tail -5 "$tmp/log" >&2; echo "falló Parakeet: ¿corriste chequear.sh?" >&2; exit 1; }
mv "$tmp/transcript.json" "$sal"
[ -n "$corr" ] && python3 "$(dirname "$0")/palabras.py" corregir "$sal" "$corr"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));w=d['words'] if isinstance(d,dict) else d;print(f'{sys.argv[1]} · {len(w)} palabras · hasta {w[-1][\"end\"] if w else 0:.2f} s')" "$sal"
