# Building Screentone

Built and tested on Ubuntu 24.04 with Node.js 22 and JDK 21. No Android SDK needed. On macOS or a machine with the Android SDK, use Platform 35 and Build Tools 35.0.0.

## JavaScript only

If you did not touch the Java files, reuse `app.npk` from the released installer. You need only Node.js, `unzip` and Python 3.

```sh
mkdir -p deps
unzip -p download/Screentone-1.8.2.snplg app.npk > deps/app.npk
cd source
npm ci
npm test
NATIVE_PACKAGE=../deps/app.npk npm run build
```

The installer is written to `source/dist/`.

## Everything, on Ubuntu 24.04

```sh
sudo apt-get install openjdk-21-jdk-headless aapt apksigner zipalign zip unzip curl
sh tools/setup-ubuntu.sh        # downloads about 380 MB into deps/ and checks it
. deps/ubuntu/env.sh
sh tools/rebuild.sh             # npm ci, tests, Java against JavaScript, package
python3 tools/compare.py        # compares the result with download/
```

## Everything, with the Android SDK

Set `JAVA_HOME` and `ANDROID_HOME`, then fetch the two libraries that the plugin host brings along and run the same script:

```sh
mkdir -p deps
repo=https://repo.maven.apache.org/maven2
curl -fL "$repo/com/facebook/react/react-android/0.79.2/react-android-0.79.2-release.aar" -o deps/react.aar
unzip -p deps/react.aar classes.jar > deps/react.jar
curl -fL "$repo/org/jetbrains/kotlin/kotlin-stdlib/2.0.21/kotlin-stdlib-2.0.21.jar" -o deps/kotlin.jar
sh tools/rebuild.sh
```

`ANDROID_JAR`, `BUILD_TOOLS`, `REACT_JAR` and `KOTLIN_JAR` override the default locations. This route has not been run again for 1.8.2.

## Tests

`npm test` runs the suite twice on a mock Note: once with strokes sent through Java, once through the plugin SDK alone. Seven tests that need Java are skipped in the second run. The tests in `java.test.cjs` run the Java code against pages that Note itself painted, and are skipped if the pieces from `tools/setup-ubuntu.sh` are missing.

## Comparing with the released 1.8.2

`compare.py` ignores signatures, because each build makes its own throwaway key. For 1.8.2 it reports two files, and both are expected:

- `PluginConfig.json`: the released description also holds a contact address.
- `ScreentoneC.bundle`: the plugin's name was edited in the finished bundle, so the minifier now picks other names for some local variables in one module. The code is the same.

## Releasing

Raise `versionName` and `versionCode` in `source/native-note/PluginConfig.json`. A device updates in place only if `versionCode` is higher. Never change `pluginID` or `pluginKey`, or the update becomes a separate plugin. If the Java changed, raise the numbers in `native-note/android/AndroidManifest.xml` too.
