#!/usr/bin/env bash
# Revisa que estén las herramientas del flujo y dice cómo instalar lo que falte. No instala nada.
aqui=$(cd "$(dirname "$0")" && pwd); f=0
si(){ printf '  ✅ %s\n' "$1"; }; no(){ printf '  ❌ %s → %s\n' "$1" "$2"; f=1; }; opc(){ printf '  ⚪ %s (opcional) → %s\n' "$1" "$2"; }
command -v ffmpeg >/dev/null && si "ffmpeg $(ffmpeg -version | head -1 | cut -d' ' -f3)" || no ffmpeg "brew install ffmpeg"
n=$(node -v 2>/dev/null | tr -d v | cut -d. -f1); [ "${n:-0}" -ge 22 ] && si "node $(node -v)" || no "node 22 o más" "brew install node"
command -v python3 >/dev/null && si python3 || no python3 "brew install python"
ls ~/.cache/hyperframes/parakeet/parakeet-* >/dev/null 2>&1 && si "Parakeet (transcripción)" || no "Parakeet" "npx hyperframes models install parakeet  (~640 MB, pedir OK)"
m=$(ls -d ~/.claude/skills/media-use ~/.agents/skills/media-use .claude/skills/media-use 2>/dev/null | head -1)
[ -n "$m" ] && si "skills de HyperFrames ($m)" || no "skills de HyperFrames (media-use con transcript-cut)" "npx skills add heygen-com/hyperframes --full-depth"
command -v deep-filter >/dev/null || [ -x "$HOME/.local/bin/deep-filter" ] && si "deep-filter (limpiar-voz)" \
  || no "deep-filter (limpiar-voz)" "bajar el binario deep-filter de github.com/Rikorose/DeepFilterNet/releases a ~/.local/bin/ y chmod +x"
command -v avconvert >/dev/null && si "avconvert (HDR→SDR del iPhone)" || opc avconvert "solo macOS; en otro sistema pasar el HDR a SDR antes"
command -v bun >/dev/null && si "bun $(bun -v) (Mesa)" || opc "bun (Mesa de edición)" "curl -fsSL https://bun.sh/install | bash"
command -v earshot >/dev/null && si "earshot (efectos y oídos)" || opc earshot "ver la skill earshot"
exit $f
