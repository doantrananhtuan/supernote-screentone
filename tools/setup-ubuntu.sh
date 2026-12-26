#!/bin/sh
# Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
# Prepare the native build on Ubuntu 24.04 without the Android SDK (about 380 MB of downloads).
#   sudo apt-get install openjdk-21-jdk-headless aapt apksigner zipalign zip unzip curl
#   sh tools/setup-ubuntu.sh [folder]     (default: deps/ubuntu)
#   . deps/ubuntu/env.sh
set -eu
root=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
dir=${1:-$root/deps/ubuntu}
mkdir -p "$dir/tools"
dir=$(CDPATH= cd "$dir" && pwd)
for tool in javac aapt2 apksigner zipalign zip unzip curl; do
  command -v "$tool" >/dev/null || { printf 'Missing command %s\n' "$tool" >&2; exit 1; }
done
fetch() { # name, SHA-256, address
  if [ -f "$dir/$1" ] && echo "$2  $dir/$1" | sha256sum -c --status; then return; fi
  curl -fL --retry 3 "$3" -o "$dir/$1"
  echo "$2  $dir/$1" | sha256sum -c
}
# Google's mirror. Maven Central itself has answered with error 429, too many requests.
central=https://maven-central.storage-download.googleapis.com/maven2
android=15-robolectric-13954326
# The classes of Android 15, D8, and the libraries that the plugin host brings along.
fetch android-35.jar e17105f6c432357e6bb278a527f8e848d01fc56ccee01be77725bea23d871990 \
  "$central/org/robolectric/android-all/$android/android-all-$android.jar"
fetch r8.jar cc02aac740512454bd13fff0b3397f59b7d523edcbd3697669a7f350f1f48ab7 \
  https://storage.googleapis.com/r8-releases/raw/8.6.2-dev/r8.jar
fetch kotlin.jar f31cc53f105a7e48c093683bbd5437561d1233920513774b470805641bedbc09 \
  "$central/org/jetbrains/kotlin/kotlin-stdlib/2.0.21/kotlin-stdlib-2.0.21.jar"
fetch react.aar ded89e9c812baae6b4fdde639cbad64740134b8d6090aaffd2d1cf9dbd1096b2 \
  "$central/com/facebook/react/react-android/0.79.2/react-android-0.79.2-release.aar"
unzip -qp "$dir/react.aar" classes.jar > "$dir/react.jar"
# Ubuntu's aapt2 cannot read the resource table of Android 15. Link against the one that it can
# read and name the platform. The manifest comes out as with Build Tools 35.
if [ ! -f "$dir/framework-res.apk" ]; then
  work=$(mktemp -d)
  (cd "$work" && apt-get download android-framework-res && dpkg-deb -x android-framework-res_*.deb files)
  mv "$work/files/usr/share/android-framework-res/framework-res.apk" "$dir/"
  rm -r "$work"
fi
cat > "$dir/tools/aapt2" <<END
#!/bin/sh
if [ "\$1" = link ] && [ "\$2" = -I ]; then
  shift 3
  exec /usr/bin/aapt2 link -I "$dir/framework-res.apk" --compile-sdk-version-code 35 --compile-sdk-version-name 15 "\$@"
fi
exec /usr/bin/aapt2 "\$@"
END
cat > "$dir/tools/d8" <<END
#!/bin/sh
exec java -cp "$dir/r8.jar" com.android.tools.r8.D8 "\$@"
END
chmod +x "$dir/tools/aapt2" "$dir/tools/d8"
for tool in apksigner zipalign; do ln -sf "$(command -v $tool)" "$dir/tools/$tool"; done
cat > "$dir/env.sh" <<END
export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")"
export ANDROID_JAR="$dir/android-35.jar"
export BUILD_TOOLS="$dir/tools"
export REACT_JAR="$dir/react.jar"
export KOTLIN_JAR="$dir/kotlin.jar"
END
printf 'Ready. Run this in your shell: . %s/env.sh\n' "$dir"
