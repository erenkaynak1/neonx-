#!/usr/bin/env bash
# Opens the built app on an Android emulator (GitHub runner, KVM) and checks that it really starts.
#   scripts/android_smoke.sh app.aab bundletool.jar output-dir
set -euo pipefail
AAB="$1"; BUNDLETOOL="$2"; OUT="$3"; PKG=io.github.erenkaynak1.twa; API=34
mkdir -p "$OUT"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
IMG="system-images;android-$API;google_apis;x86_64"
(yes || true) | sdkmanager --install "$IMG" emulator platform-tools > /dev/null
echo no | avdmanager create avd -n neon -k "$IMG" -d pixel_6 --force > /dev/null
java -jar "$BUNDLETOOL" build-apks --bundle="$AAB" --mode=universal --output=neon.apks
unzip -oq neon.apks universal.apk
emulator -avd neon -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 > "$OUT/emulator.txt" 2>&1 &
adb wait-for-device
timeout 420 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" = 1 ]; do sleep 3; done'
adb shell settings put global window_animation_scale 0
adb install -r universal.apk
adb logcat -c
fail() { echo "::error::$1"; adb logcat -d > "$OUT/logcat.txt" || true; adb exec-out screencap -p > "$OUT/hata.png" || true; exit 1; }
alive() { adb shell pidof "$PKG" > /dev/null || fail "Uygulama kapandı ($1)"; if adb logcat -d -b crash | grep -q "$PKG"; then fail "Uygulama çöktü ($1)"; fi; }
# the page's own text, read through accessibility: proves the WebView shows the game and not an empty or error page
text() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true; adb shell cat /sdcard/ui.xml 2>/dev/null || true; }
bekle() { for _ in $(seq 1 24); do if text | grep -qi "$1"; then return 0; fi; alive "$2"; sleep 5; done; text > "$OUT/ui.xml"; fail "\"$1\" ekranda görünmedi ($2)"; }
adb shell am start -W -n "$PKG/com.neonxi.app.MainActivity"
bekle "misafir" "ilk açılış"
adb exec-out screencap -p > "$OUT/1-acilis.png"
# invite link while the app is running, then from a cold start
adb shell am start -W -a android.intent.action.VIEW -d "'https://neonfootball.com/index.html?davet=smoke_test_1'" "$PKG"
sleep 5; alive "açıkken davet linki"; adb exec-out screencap -p > "$OUT/2-davet-acikken.png"
adb shell am force-stop "$PKG"
adb shell am start -W -a android.intent.action.VIEW -d "'https://neonfootball.com/index.html?davet=smoke_test_2'" "$PKG"
bekle "misafir" "kapalıyken davet linki"
adb exec-out screencap -p > "$OUT/3-davet-kapaliyken.png"
adb logcat -d > "$OUT/logcat.txt"
adb emu kill > /dev/null 2>&1 || true
echo "Uygulama açıldı, oyun ekranı göründü, davet linkleri çökmeden işlendi."
