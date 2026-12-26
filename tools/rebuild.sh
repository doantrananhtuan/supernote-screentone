#!/bin/sh
# Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
# Test and build everything. The installer in download/ is not touched.
set -eu
root=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
cd "$root/source"
: "${JAVA_HOME:?Set JAVA_HOME to a JDK 21 installation}"
export PATH="$JAVA_HOME/bin:$PATH"
export ANDROID_JAR="${ANDROID_JAR:-${ANDROID_HOME:?Set ANDROID_HOME or ANDROID_JAR}/platforms/android-35/android.jar}"
export BUILD_TOOLS="${BUILD_TOOLS:-${ANDROID_HOME:?Set ANDROID_HOME or BUILD_TOOLS}/build-tools/35.0.0}"
export REACT_JAR="${REACT_JAR:-$root/deps/react.jar}"
export KOTLIN_JAR="${KOTLIN_JAR:-$root/deps/kotlin.jar}"
for f in "$ANDROID_JAR" "$REACT_JAR" "$KOTLIN_JAR"; do
  if [ ! -r "$f" ]; then printf 'Missing file %s\n' "$f" >&2; exit 1; fi
done
for f in "$JAVA_HOME/bin/javac" "$JAVA_HOME/bin/keytool" "$BUILD_TOOLS/d8" "$BUILD_TOOLS/aapt2" "$BUILD_TOOLS/apksigner" "$BUILD_TOOLS/zipalign"; do
  if [ ! -x "$f" ]; then printf 'Missing executable %s\n' "$f" >&2; exit 1; fi
done
npm ci --no-audit --no-fund
npm test
node native-note/check-hand.cjs
npm run build
version=$(node -p "require('./native-note/PluginConfig.json').versionName")
package="dist/Screentone-$version.snplg"
unzip -tq "$package"
shasum -a 256 "$package"
