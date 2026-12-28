#!/bin/sh
# Installs or updates the applet for the current user.
# Usage: tools/install.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
target="${XDG_DATA_HOME:-$HOME/.local/share}/cinnamon/applets"
[ $# -gt 0 ] || set -- $(cd "$root" && ls -d *@*)
running=$(gdbus call --session -d org.Cinnamon -o /org/Cinnamon -m org.Cinnamon.GetRunningXletUUIDs applet 2>/dev/null || true)
for uuid in "$@"; do
    [ -f "$root/$uuid/files/$uuid/metadata.json" ] || { echo "error: unknown applet: $uuid" >&2; exit 1; }
    mkdir -p "$target/$uuid"
    cp -R "$root/$uuid/files/$uuid/." "$target/$uuid/"
    if command -v msgfmt >/dev/null; then
        for po in "$root/$uuid/files/$uuid"/po/*.po; do
            [ -f "$po" ] || continue
            locale="$HOME/.local/share/locale/$(basename "$po" .po)/LC_MESSAGES"
            mkdir -p "$locale" && msgfmt "$po" -o "$locale/$uuid.mo"
        done
    fi
    echo "installed $uuid"
    case "$running" in *"'$uuid'"*)
        gdbus call --session -d org.Cinnamon -o /org/Cinnamon -m org.Cinnamon.ReloadXlet "$uuid" APPLET >/dev/null
        echo "reloaded $uuid";;
    esac
done
