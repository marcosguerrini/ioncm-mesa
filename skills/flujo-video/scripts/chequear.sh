#!/usr/bin/env bash
# Revisa que estén las herramientas del flujo en ESTE sistema (macOS, Windows con Git Bash, Linux) y da el comando exacto para
# instalar cada una. No instala nada: el agente le muestra la lista a la persona y, con su OK, corre los comandos.
# En Windows se corre desde Git Bash (la terminal que usa Claude Code); los comandos con «powershell -c» van tal cual.
export LC_ALL=C PYTHONUTF8=1  # números con punto aunque el sistema esté en español; PYTHONUTF8: Python en Windows escribe «» y ✅ sin romperse
export PATH="$HOME/.local/bin:$HOME/bin:$HOME/.bun/bin:$PATH"
aqui=$(cd "$(dirname "$0")" && pwd); f=0; faltan=()
case "$(uname -s)" in Darwin) so=macos ;; MINGW*|MSYS*|CYGWIN*) so=windows ;; *) so=linux ;; esac
# Carpeta para binarios sueltos que ya está en el PATH de esa terminal (Git Bash incluye ~/bin).
[ $so = windows ] && bin='~/bin' || bin='~/.local/bin'
si(){ printf '  ✅ %s\n' "$1"; }
no(){ printf '  ❌ %s\n       → %s\n' "$1" "$2"; f=$((f+1)); faltan+=("$1"); }
opc(){ printf '  ⚪ %s (opcional)\n       → %s\n' "$1" "$2"; }
de(){ case $so in macos) echo "$1" ;; windows) echo "$2" ;; *) echo "$3" ;; esac; }
anda(){ "$@" >/dev/null 2>&1; }

echo "Sistema: $so"
if [ $so = macos ] && ! command -v brew >/dev/null; then
  no "Homebrew (para instalar lo demás)" '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
fi
command -v ffmpeg >/dev/null && si "ffmpeg $(ffmpeg -version | head -1 | cut -d' ' -f3)" \
  || no ffmpeg "$(de 'brew install ffmpeg' 'winget install -e --id Gyan.FFmpeg   (y abrir una terminal nueva)' 'sudo apt install -y ffmpeg')"
n=$(node -v 2>/dev/null | tr -d v | cut -d. -f1); [ "${n:-0}" -ge 22 ] && si "node $(node -v)" \
  || no "node 22 o más" "$(de 'brew install node' 'winget install -e --id OpenJS.NodeJS.LTS   (y abrir una terminal nueva)' 'curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs')"
# En Windows «python3» suele ser un atajo que abre la Microsoft Store: se prueba que ande de verdad.
if anda python3 -c 'import sys'; then si "python3 $(python3 -c 'import platform;print(platform.python_version())')"
elif [ $so = windows ] && anda python -c 'import sys'; then
  no "python3 (está «python» pero no «python3», que usan los scripts)" "mkdir -p ~/bin && printf '#!/bin/sh\nexec python \"\$@\"\n' > ~/bin/python3 && chmod +x ~/bin/python3"
else no python3 "$(de 'brew install python' 'winget install -e --id Python.Python.3.12   (y abrir una terminal nueva; después volver a chequear)' 'sudo apt install -y python3 python3-venv')"; fi
ls ~/.cache/hyperframes/parakeet/parakeet-* >/dev/null 2>&1 && si "Parakeet (transcripción)" \
  || no "Parakeet (transcripción, baja unos 640 MB)" "npx hyperframes models install parakeet"
m=$(ls -d ~/.claude/skills/media-use ~/.agents/skills/media-use .claude/skills/media-use 2>/dev/null | head -1)
[ -n "$m" ] && si "skills de HyperFrames ($m)" || no "skills de HyperFrames (media-use con transcript-cut)" "npx skills add heygen-com/hyperframes --full-depth"
df=deep-filter-0.5.6; url=https://github.com/Rikorose/DeepFilterNet/releases/download/v0.5.6
command -v deep-filter >/dev/null && si "deep-filter (limpieza de voz)" || no "deep-filter (limpieza de voz)" "$(de \
  "mkdir -p ~/.local/bin && curl -fsSL $url/$df-\$(uname -m | sed s/arm64/aarch64/)-apple-darwin -o ~/.local/bin/deep-filter && chmod +x ~/.local/bin/deep-filter && xattr -d com.apple.quarantine ~/.local/bin/deep-filter 2>/dev/null; true" \
  "mkdir -p ~/bin && curl -fsSL $url/$df-x86_64-pc-windows-msvc.exe -o ~/bin/deep-filter.exe" \
  "mkdir -p ~/.local/bin && curl -fsSL $url/$df-$([ "$(uname -m)" = aarch64 ] || [ "$(uname -m)" = arm64 ] && echo aarch64-unknown-linux-gnu || echo x86_64-unknown-linux-musl) -o ~/.local/bin/deep-filter && chmod +x ~/.local/bin/deep-filter")"
# HDR del iPhone → SDR: en macOS con avconvert (Apple); en los demás, con ffmpeg (necesita el filtro zscale).
if [ $so = macos ]; then command -v avconvert >/dev/null && si "avconvert (HDR del iPhone → SDR)" || no avconvert "viene con macOS: actualizar el sistema"
elif command -v ffmpeg >/dev/null; then ffmpeg -hide_banner -filters 2>/dev/null | grep zscale >/dev/null && si "ffmpeg con zscale (HDR del iPhone → SDR)" \
  || no "ffmpeg con zscale (HDR del iPhone → SDR)" "$(de '' 'winget install -e --id Gyan.FFmpeg   (la versión «full» trae zscale)' 'instalar un ffmpeg con libzimg (p. ej. el estático de johnvansickle.com/ffmpeg)')"; fi
command -v earshot >/dev/null && si "earshot (efectos de sonido)" || opc "earshot (efectos de sonido; sin él, el video va sin efectos)" "$(de \
  'python3 -m venv ~/.local/share/earshot && ~/.local/share/earshot/bin/pip install -q "earshot @ git+https://github.com/Leonxlnx/earshot" && mkdir -p ~/.local/bin && ln -sf ~/.local/share/earshot/bin/earshot ~/.local/bin/earshot' \
  'python3 -m venv ~/earshot && ~/earshot/Scripts/pip install -q "earshot @ git+https://github.com/Leonxlnx/earshot" && mkdir -p ~/bin && printf '"'"'#!/bin/sh\nexec ~/earshot/Scripts/earshot "$@"\n'"'"' > ~/bin/earshot && chmod +x ~/bin/earshot' \
  'python3 -m venv ~/.local/share/earshot && ~/.local/share/earshot/bin/pip install -q "earshot @ git+https://github.com/Leonxlnx/earshot" && mkdir -p ~/.local/bin && ln -sf ~/.local/share/earshot/bin/earshot ~/.local/bin/earshot')"
# ionCM Mesa: donde la persona revisa cada paso. Probada en macOS y Linux; en Windows está adaptada (Git Bash) pero sin probar en una PC real.
bun_cmd=$(de 'curl -fsSL https://bun.sh/install | bash' 'powershell -c "irm bun.sh/install.ps1 | iex"' 'curl -fsSL https://bun.sh/install | bash')
if [ $so = windows ]; then printf '  ⚪ ionCM Mesa: en Windows todavía sin probar; el flujo va por chat con las mismas dos paradas\n'
elif mesa=$("$aqui/mesa.sh"); then
  command -v bun >/dev/null && si "ionCM Mesa ($mesa)" || no "bun (para ionCM Mesa)" "$bun_cmd   (y abrir una terminal nueva)"
else
  no "ionCM Mesa (donde la persona revisa cada paso)" "$(command -v bun >/dev/null || printf '%s && export PATH="$HOME/.bun/bin:$PATH" && ' "$bun_cmd")git clone -q https://github.com/marcosguerrini/ioncm-mesa ~/ioncm-mesa && (cd ~/ioncm-mesa && bun install)   (en Claude Code también se puede como plugin: /plugin marketplace add marcosguerrini/ioncm-mesa y /plugin install ioncm-mesa@ioncm)"
fi
[ $f -eq 0 ] && { echo 'Está todo lo necesario.'; exit 0; }
printf "Faltan %s: " "$f"; printf "%s; " "${faltan[@]}" | sed "s/; $/\n/"
echo "No es un error: mostrale esta lista a la persona, preguntale una vez si instalás todo y, con su OK, corré los comandos de arriba en orden y volvé a chequear."
exit 1
