#!/bin/bash
# 사용법: ./build.sh <웹 dist 폴더> <서명키> <출력 apk>
set -euo pipefail
DIST=${1:?dist}; KS=${2:?keystore}; OUT=${3:?out.apk}
H=$(cd "$(dirname "$0")" && pwd); AJAR=/usr/lib/android-sdk/platforms/android-23/android.jar
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
rm -rf "$H/assets/www"; mkdir -p "$H/assets"; cp -r "$DIST" "$H/assets/www"; rm -f "$H/assets/www/jammin-coin.apk" "$H/assets/www/og.png" "$H/assets/www/robots.txt" "$H/assets/www/sitemap.xml"
aapt package -f -M "$H/AndroidManifest.xml" -S "$H/res" -A "$H/assets" -I "$AJAR" \
  --min-sdk-version 23 --target-sdk-version 34 --version-code 3 --version-name 1.2.0 -0 arsc -F "$W/base.apk"
mkdir -p "$W/classes"
javac --release 8 -Xlint:-options -cp "$AJAR" -d "$W/classes" "$H"/src/com/marst/jamcoin/*.java
/usr/lib/android-sdk/build-tools/debian/dx --dex --output="$W/classes.dex" "$W/classes"
(cd "$W" && aapt add base.apk classes.dex >/dev/null)
zipalign -f -p 4 "$W/base.apk" "$W/aligned.apk"
apksigner sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out "$OUT" "$W/aligned.apk"
apksigner verify -v "$OUT" | head -6
