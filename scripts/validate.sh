#!/usr/bin/env bash
# Run the real Desktop loader against exactly what the installer ships.
set -euo pipefail
desktop=${1:?Usage: bash scripts/validate.sh /path/to/opencode-desktop}
here=$(cd "$(dirname "$0")" && pwd)
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export HOME=$root XDG_CONFIG_HOME=$root/config XDG_DATA_HOME=$root/data
export XDG_STATE_HOME=$root/state XDG_CACHE_HOME=$root/cache RUNE_DIRS_ROOT=$root/dirs
bash "$here/install.sh" --data "$root/stage" >/dev/null
log=$root/index.log
if ! timeout 60 "$desktop" --plugin-dir "$root/stage/plugins/scratch-chat" \
    --plugin-index --snap "$root/snap.png" >"$log" 2>&1; then
    cat "$log" >&2
    exit 1
fi
grep 'scratch-chat' "$log" || { cat "$log" >&2; exit 1; }
grep -Eq '^plugin index: plugin: scratch-chat .*Dev, On\)' "$log"
for action in new project convert settings; do
    grep -Eq "^plugin index: command: scratch-chat[.]$action " "$log"
done
grep -Eq '^plugin index: slot: scratch-chat[.][^ ]+ +sidebar[.]section ' "$log"
if grep -Eq '^plugin index: (error: scratch-chat:|slot: scratch-chat[.][^ ]+ +home[.]main )' "$log"; then
    exit 1
fi
