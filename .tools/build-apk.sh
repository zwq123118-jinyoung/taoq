#!/usr/bin/env bash
# 桃气记账 · 本地打包 APK（无需 Android Studio / Gradle）
# 依赖：.tools 下的 JDK17 + build-tools(r34) + platform-34
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
JDK="$ROOT/.tools/jdk/jdk-17.0.21.1+2"
BT="$ROOT/.tools/bt/android-14"
AJ="$ROOT/.tools/platform/android-34/android.jar"
BUILD="$ROOT/build"
APP_NAME="taoqi-ledger"
VERSION_CODE=100
VERSION_NAME="1.0.0"

export JAVA_HOME="$JDK"
export PATH="$JDK/bin:$PATH"

echo "== 0/7 生成 H5 资源 =="
node .tools/makeH5.js

echo "== 1/7 清理 =="
rm -rf "$BUILD"
mkdir -p "$BUILD/res" "$BUILD/classes" "$BUILD/dex" "$BUILD/gen"

echo "== 2/7 编译资源 (aapt2 compile) =="
"$BT/aapt2.exe" compile --dir android/res -o "$BUILD/res.zip"

echo "== 3/7 链接资源 (aapt2 link) =="
"$BT/aapt2.exe" link \
  -o "$BUILD/base.apk" \
  -I "$AJ" \
  --manifest android/AndroidManifest.xml \
  -R "$BUILD/res.zip" \
  --java "$BUILD/gen" \
  --min-sdk-version 21 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  -A android/src/assets \
  --auto-add-overlay

echo "== 4/7 编译 Java (javac) =="
javac -encoding UTF-8 -source 17 -target 17 -nowarn \
  -classpath "$AJ" \
  -d "$BUILD/classes" \
  android/src/com/taoqi/ledger/MainActivity.java \
  "$BUILD/gen/com/taoqi/ledger/R.java" 2>&1 | grep -v '警告' || true

echo "== 5/7 转 dex (d8) =="
CLASSES="$(find "$BUILD/classes" -name '*.class' | tr '\n' ' ')"
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 \
  --min-api 21 \
  --lib "$AJ" \
  --output "$BUILD/dex" \
  $CLASSES

echo "== 6/7 打包 dex + 对齐 =="
( cd "$BUILD/dex" && jar -uf "$BUILD/base.apk" classes.dex )
"$BT/zipalign.exe" -f -p 4 "$BUILD/base.apk" "$BUILD/aligned.apk"

echo "== 7/7 签名 (apksigner) =="
KS="$ROOT/.tools/taoqi-release.jks"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -v \
    -keystore "$KS" -storepass taoqi123456 -keypass taoqi123456 \
    -alias taoqi -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Taoqi Ledger, OU=dev, O=Taoqi, L=Beijing, ST=Beijing, C=CN" >/dev/null 2>&1
  echo "   已生成签名库 .tools/taoqi-release.jks（口令 taoqi123456，正式发布请自行替换）"
fi
java -jar "$BT/lib/apksigner.jar" sign \
  --ks "$KS" --ks-pass pass:taoqi123456 --key-pass pass:taoqi123456 \
  --ks-key-alias taoqi \
  --out "$ROOT/$APP_NAME.apk" \
  "$BUILD/aligned.apk"

echo "== 校验 =="
java -jar "$BT/lib/apksigner.jar" verify --print-certs "$ROOT/$APP_NAME.apk" | head -5
ls -lh "$ROOT/$APP_NAME.apk"
echo "完成：$ROOT/$APP_NAME.apk"
