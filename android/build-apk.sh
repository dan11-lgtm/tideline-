#!/bin/sh
# Build Tideline APK without the Android SDK. Tools (see README): android34.jar, d8-jvm.jar, aapt2, apk_sign_ts.
set -e
cd "$(dirname "$0")"; ROOT=$(pwd); T=${TOOLS:-/tmp/apkt}; OUT=$ROOT/out; rm -rf $OUT; mkdir -p $OUT/classes $OUT/assets/www/vendor/images $OUT/assets/www/vendor/fonts
node ../test/engine.test.js >/dev/null || { echo "engine tests failed"; exit 1; }
sh ../build.sh
# assets: the same index.html as the web version + vendored libs and fonts
cp ../index.html ../manifest.webmanifest ../icon-192.png $OUT/assets/www/
cp $T/vend/alpinejs-3.14.1/dist/cdn.min.js $OUT/assets/www/vendor/alpine.min.js
cp $T/vend/leaflet-1.9.4/dist/leaflet.js $OUT/assets/www/vendor/leaflet.js
cp $T/vend/leaflet-1.9.4/dist/leaflet.css $OUT/assets/www/vendor/leaflet.css
cp $T/vend/leaflet-1.9.4/dist/images/layers*.png $OUT/assets/www/vendor/images/
CSS=$OUT/assets/www/vendor/fonts.css; : > $CSS
for fam in barlow barlow-condensed; do for w in 400 500 600 700; do
  cp $T/fontsource-$fam-*/package/files/$fam-latin-$w-normal.woff2 $OUT/assets/www/vendor/fonts/
  NAME=$( [ $fam = barlow ] && echo "Barlow" || echo "Barlow Condensed" )
  echo "@font-face{font-family:'$NAME';font-weight:$w;font-style:normal;font-display:swap;src:url(https://appassets.androidplatform.net/www/vendor/fonts/$fam-latin-$w-normal.woff2) format('woff2')}" >> $CSS
done; done
# java -> dex
javac --release 8 -nowarn -cp $T/android34.jar -d $OUT/classes $(find src -name '*.java') 2>&1 | grep -v "Picked up\|^Note" || true
(cd $OUT/classes && jar cf ../classes.jar .)
java -XX:+UnlockDiagnosticVMOptions -XX:-BytecodeVerificationRemote -XX:-BytecodeVerificationLocal -cp $T/d8x/d8-jvm.jar com.android.tools.r8.D8 --release --min-api 24 --output $OUT $OUT/classes.jar 2>&1 | grep -v "Picked up" || true
test -f $OUT/classes.dex
# resources + manifest
$T/aapt2 compile --dir res -o $OUT/res.zip
$T/aapt2 link -o $OUT/unsigned.apk -I $T/android34.jar --manifest AndroidManifest.xml -A $OUT/assets $OUT/res.zip \
  --min-sdk-version 24 --target-sdk-version 34 --version-code ${VC:-1} --version-name ${VN:-1.0} --auto-add-overlay
(cd $OUT && zip -q -j unsigned.apk classes.dex)
python3 ../tools/zipalign.py $OUT/unsigned.apk $OUT/aligned.apk
node ../tools/sign.mjs $OUT/aligned.apk ../Tideline.apk $ROOT/tideline.keystore
echo "built ../Tideline.apk"
