#!/usr/bin/env bash
# Arma la versión radio: deja solo los tramos indicados (segundos, "a-b,c-d") con transcript-cut de HyperFrames.
# Uso: cortar.sh <entrada.mp4> <transcript.json> "<a-b,c-d>" <salida.mp4>
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español (awk y printf usan la coma); PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
set -euo pipefail
[ $# -eq 4 ] || { sed -n '2,3p' "$0"; exit 1; }
tc=$(ls ~/.claude/skills/media-use/scripts/transcript-cut.mjs ~/.agents/skills/media-use/scripts/transcript-cut.mjs .claude/skills/media-use/scripts/transcript-cut.mjs 2>/dev/null | head -1 || true)
[ -n "$tc" ] || { echo "falta la skill media-use de HyperFrames: corré chequear.sh" >&2; exit 1; }
# --keep y no --remove-words: al sacar la primera palabra, --remove-words deja el silencio de antes
node "$tc" --input "$1" --transcript "$2" --keep "$3" --out "$4"
