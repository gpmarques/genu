#!/bin/sh
set -eu

if ! bun=$(command -v bun) ||
  ! version=$("$bun" --config=/dev/null --no-env-file --version 2>/dev/null) ||
  [ "$version" != '1.4.4' ]; then
  printf '%s\n' 'Genu requires Bun 1.4.4 on PATH. Install that version, then try again.' >&2
  exit 1
fi
case "$bun" in
  /*) ;;
  *) bun="$PWD/$bun" ;;
esac

case "${HOME:-}" in
  /*) ;;
  *)
    printf '%s\n' 'Set HOME to an absolute path before installing Genu.' >&2
    exit 1
    ;;
esac

source=$(CDPATH= cd -P -- "$(dirname -- "$0")" && pwd -P)
app="$HOME/.local/share/genu"
bin="$HOME/.local/bin"
catalog="$HOME/.config/genu/models.json"

mkdir -p "$app/src"
install -m 644 "$source/package.json" "$source/bun.lock" "$source/README.md" "$source/models.example.json" "$app/"
for file in cli chat application terminal conversations workspaces history picker; do
  install -m 644 "$source/src/$file.ts" "$app/src/"
done

(cd "$app" && "$bun" install --config=/dev/null --no-env-file --frozen-lockfile --ignore-scripts)

mkdir -p "${catalog%/*}"
if [ ! -e "$catalog" ] && [ ! -L "$catalog" ]; then
  cp -n "$app/models.example.json" "$catalog"
fi

mkdir -p "$bin"
install -m 755 "$source/bin/genu" "$bin/"
printf 'Installed Genu at %s. Keep %s on PATH.\n' "$bin/genu" "$bin"
