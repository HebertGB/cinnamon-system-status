#!/bin/sh
# Runs an applet in a separate Cinnamon (Xephyr, own HOME and D-Bus), so that a crash cannot reach the
# desktop in use. Usage: tests/nested.sh UUID SCRIPT.js [work-dir]
# SCRIPT.js is evaluated inside the nested Cinnamon every 2 seconds, with `applet` and `step` (0, 1, ...)
# available, until it returns 'done'. NESTED_SIZE sets the screen size and NESTED_SCALE the interface scale;
# the language follows LANGUAGE and LC_NUMERIC.
set -eu
[ $# -ge 2 ] || { sed -n '2,8p' "$0"; exit 2; }
root=$(cd "$(dirname "$0")/.." && pwd)
uuid=$1; script=$(realpath "$2"); work=${3:-$(mktemp -d)}
rm -rf "$work/home"; mkdir -p "$work/home/.local/share/cinnamon/applets" "$work/run"; chmod 700 "$work/run"
cp -R "$root/$uuid/files/$uuid" "$work/home/.local/share/cinnamon/applets/"
for po in "$root/$uuid/files/$uuid"/po/*.po; do
    [ -f "$po" ] || continue
    target="$work/home/.local/share/locale/$(basename "$po" .po)/LC_MESSAGES"
    mkdir -p "$target"; msgfmt "$po" -o "$target/$uuid.mo"
done
display=:77
Xephyr $display -screen "${NESTED_SIZE:-1600x1000}" -no-host-grab >"$work/xephyr.log" 2>&1 & xephyr=$!
trap 'kill $xephyr 2>/dev/null || true' EXIT
sleep 2
env -u SESSION_MANAGER -u WAYLAND_DISPLAY DISPLAY=$display HOME="$work/home" XDG_RUNTIME_DIR="$work/run" \
    XDG_CONFIG_HOME="$work/home/.config" XDG_DATA_HOME="$work/home/.local/share" XDG_CACHE_HOME="$work/home/.cache" \
    LIBGL_ALWAYS_SOFTWARE=1 GIO_USE_VFS=local NESTED_UUID="$uuid" NESTED_SCRIPT="$script" NESTED_WORK="$work" \
    dbus-run-session -- python3 "$root/tests/nested_driver.py"
