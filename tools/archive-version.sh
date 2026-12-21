#!/bin/sh
# Legt die aktuelle App als feste Kopie unter v/<Version>/ ab, damit sie nach Updates weiter erreichbar bleibt.
# Aufruf beim Release: sh tools/archive-version.sh 0.1.0
set -e
cd "$(dirname "$0")/.."
V="${1:-$(sed -n "s/^const APP_VERSION = '\(.*\)';/\1/p" settings.js)}"
[ -n "$V" ] || { echo "Version fehlt"; exit 1; }
D="v/$V"
[ -e "$D" ] && { echo "$D gibt es schon – alte Versionen werden nie überschrieben."; exit 1; }
mkdir -p "$D"
cp -R index.html styles.css *.js manifest.webmanifest icon* apple-touch-icon.png vendor "$D/"
rm -f "$D/sw.js"   # alte Versionen ohne eigenen Offline-Cache, damit sie die aktuelle App nicht stören
echo "Archiviert: $D"
