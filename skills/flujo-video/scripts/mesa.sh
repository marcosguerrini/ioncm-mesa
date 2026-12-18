#!/usr/bin/env bash
# Dice dónde está ionCM Mesa (opcional), si está instalada: MESA_DIR, el plugin de Claude Code o la skill dentro del repo
# de la Mesa o el clon en ~/ioncm-mesa (lo deja chequear.sh). Imprime la carpeta (la que tiene package.json) o sale con 1 si no está. No instala nada.
export LC_ALL=C PYTHONUTF8=1
aqui=$(cd "$(dirname "$0")" && pwd -P)
for d in "${MESA_DIR:-}" "$aqui/../../.." ~/ioncm-mesa ~/.claude/plugins/cache/*/ioncm-mesa/*; do
  [ -n "$d" ] && grep -qs '"name": *"ioncm-mesa"' "$d/package.json" && { (cd "$d" && pwd); exit 0; }
done
exit 1
