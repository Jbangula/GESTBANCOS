#!/bin/sh
# Rebuilds public/agente-bai.apk. Requires the Android build-tools already
# unpacked at /tmp/android-sdk (not part of the web deploy).
set -eu
ROOT=/workspace
SDK_BT=/tmp/android-sdk/android-14
JAR=/tmp/android-sdk/android-34/android.jar
APP=$ROOT/android
OUT=/tmp/agente-apk-build
rm -rf "$OUT"
mkdir -p "$OUT/flats" "$OUT/gen" "$OUT/classes" "$OUT/dex"
"$SDK_BT/aapt2" compile --dir "$APP/res" -o "$OUT/compiled.zip"
unzip -qo "$OUT/compiled.zip" -d "$OUT/flats"
"$SDK_BT/aapt2" link \
  -o "$OUT/base.apk" \
  -I "$JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  --java "$OUT/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 33 \
  "$OUT/flats"/*.flat
javac --release 8 -classpath "$JAR" -d "$OUT/classes" \
  "$OUT/gen"/ao/co/bai/agente/R.java \
  "$APP/src/ao/co/bai/agente/MainActivity.java"
"$SDK_BT/d8" --lib "$JAR" --min-api 24 --output "$OUT/dex" "$OUT/classes"/ao/co/bai/agente/*.class
python3 - "$OUT/base.apk" "$OUT/dex/classes.dex" "$OUT/unsigned.apk" << 'PY'
import shutil, sys, zipfile
src, dex, dest = sys.argv[1:]
shutil.copyfile(src, dest)
with zipfile.ZipFile(dest, "a") as zf:
    zf.write(dex, "classes.dex")
PY
"$SDK_BT/zipalign" -p -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
KS=$APP/agente.keystore
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass agente-bai -keypass agente-bai \
    -alias agente -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Agente BAI, O=Agente BAI, C=AO"
fi
"$SDK_BT/apksigner" sign --ks "$KS" --ks-pass pass:agente-bai --key-pass pass:agente-bai \
  --out "$ROOT/public/agente-bai.apk" "$OUT/aligned.apk"
"$SDK_BT/apksigner" verify "$ROOT/public/agente-bai.apk"
echo "signed $ROOT/public/agente-bai.apk"
