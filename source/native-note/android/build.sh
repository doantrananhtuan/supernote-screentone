#!/bin/sh
# Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
set -eu
: "${JAVA_HOME:?Set JAVA_HOME to JDK 21}"
: "${ANDROID_JAR:?Set ANDROID_JAR to the API 35 android.jar}"
: "${BUILD_TOOLS:?Set BUILD_TOOLS to Android build-tools 35}"
: "${REACT_JAR:?Extract classes.jar from react-android 0.79.2}"
: "${KOTLIN_JAR:?Set KOTLIN_JAR to kotlin-stdlib 2.0.21}"
here=$(cd "$(dirname "$0")" && pwd)
src=$here
output=$1
work=$(mktemp -d)
cd "$work"
mkdir classes dex
libs="$ANDROID_JAR:$REACT_JAR:$KOTLIN_JAR"
set -- --classpath "$REACT_JAR" --classpath "$KOTLIN_JAR"
# ToneNote uses the SDK's Android classes. The plugin host brings them along, so compile
# against their sources in the npm package and leave them out of the dex.
if [ -d "$src/sdk" ]; then
  sdk=$here/../../node_modules/sn-plugin-lib/android
  unzip -qp "$sdk/libs/plugincommonlib.aar" classes.jar > common.jar
  mkdir host
  "$JAVA_HOME/bin/javac" -nowarn --release 8 -cp "$libs:common.jar" -sourcepath "$src/sdk:$sdk/src/main/java" -d host \
    "$sdk/src/main/java/com/ratta/supernote/pluginlib/api/HostCommonAPI.java"
  "$JAVA_HOME/bin/jar" cf host.jar -C host .
  libs="$libs:common.jar:host.jar"
  set -- "$@" --classpath common.jar --classpath host.jar
fi
"$JAVA_HOME/bin/javac" --release 8 -cp "$libs" -d classes "$src"/Tone*.java
"$JAVA_HOME/bin/jar" cf bridge.jar -C classes .
"$BUILD_TOOLS/d8" --release --min-api 27 --lib "$ANDROID_JAR" "$@" --output dex bridge.jar
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$src/AndroidManifest.xml" -o manifest.apk
(cd dex && zip -q ../manifest.apk classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 manifest.apk aligned.apk
# The plugin host loads these classes from the embedded APK. No standalone Android app is installed.
"$JAVA_HOME/bin/keytool" -genkeypair -keystore build.p12 -storepass android -keypass android -alias build -keyalg RSA -keysize 2048 -validity 10000 -dname CN=Screentone >/dev/null 2>&1
"$BUILD_TOOLS/apksigner" sign --ks build.p12 --ks-pass pass:android --out "$output" aligned.apk
"$BUILD_TOOLS/apksigner" verify "$output"
