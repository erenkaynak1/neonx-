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
step() { echo "── $(date -u +%T) $1"; }
step "öykünücü bekleniyor"
timeout 180 adb wait-for-device || { echo "::error::Öykünücü başlamadı"; tail -30 "$OUT/emulator.txt"; exit 1; }
timeout 420 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" = 1 ]; do sleep 3; done'
adb shell settings put global window_animation_scale 0
step "kurulum"
timeout 180 adb install -r universal.apk
adb logcat -c
fail() { echo "::error::$1"; adb logcat -d > "$OUT/logcat.txt" || true; adb exec-out screencap -p > "$OUT/hata.png" || true; exit 1; }
alive() { adb shell pidof "$PKG" > /dev/null || fail "Uygulama kapandı ($1)"; if adb logcat -d -b crash | grep -q "$PKG"; then fail "Uygulama çöktü ($1)"; fi; }
# reads the screenshot (OCR): proves the game itself is on the screen, not an empty or error page. uiautomator cannot be
# used here, it waits for the screen to stand still and the menu never does.
bekle() {
  for _ in $(seq 1 15); do
    timeout 30 adb exec-out screencap -p > "$OUT/$1.png" || true
    tesseract "$OUT/$1.png" - --psm 11 2>/dev/null | tr '\n' ' ' > "$OUT/$1.txt" || true
    if grep -Eqi "DRAFT XI|OYUNLAR|SAHA FETH" "$OUT/$1.txt"; then echo "$2: oyun ekranda → $(cut -c1-160 "$OUT/$1.txt")"; return 0; fi
    alive "$2"; sleep 4
  done
  echo "Ekrandaki yazı: $(cut -c1-300 "$OUT/$1.txt")"; fail "Oyun ekranı görünmedi ($2)"
}
timeout 90 adb shell am start -W -n "$PKG/com.neonxi.app.MainActivity"
step "oyun ekranı bekleniyor"
bekle 1-acilis "ilk açılış"
step "davet linkleri"
# invite link while the app is running, then from a cold start
timeout 90 adb shell am start -W -a android.intent.action.VIEW -d "'https://neonfootball.com/index.html?davet=smoke_test_1'" "$PKG"
sleep 3; bekle 2-davet-acikken "açıkken davet linki"; alive "açıkken davet linki"
adb shell am force-stop "$PKG"
timeout 90 adb shell am start -W -a android.intent.action.VIEW -d "'https://neonfootball.com/index.html?davet=smoke_test_2'" "$PKG"
bekle 3-davet-kapaliyken "kapalıyken davet linki"
adb logcat -d > "$OUT/logcat.txt"
adb emu kill > /dev/null 2>&1 || true
echo "Uygulama açıldı, oyun ekranı göründü, davet linkleri çökmeden işlendi."
