#!/usr/bin/env bash
# Opens the built app on an Android emulator (GitHub runner, KVM) and checks that it really starts.
#   scripts/android_smoke.sh app.aab bundletool.jar output-dir
set -euo pipefail
AAB="$1"; BUNDLETOOL="$2"; OUT="$3"; PKG=io.github.erenkaynak1.twa; API=35
mkdir -p "$OUT"
# small previews in the run log, for reviewers who cannot download the artifact
onizle() { for f in "$OUT"/*.png; do cwebp -quiet -resize 300 0 -q 40 "$f" -o "$f.webp" 2> /dev/null && { echo "::group::önizleme $(basename "$f") (webp, base64)"; base64 -w 0 "$f.webp"; echo; echo "::endgroup::"; rm -f "$f.webp"; }; done; return 0; }
trap onizle EXIT
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# avdmanager and the emulator disagree about this folder on the runner unless it is set
export ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
IMG="system-images;android-$API;google_apis;x86_64"
(yes || true) | sdkmanager --install "$IMG" emulator platform-tools > /dev/null
echo no | avdmanager create avd -n neon -k "$IMG" -d pixel_6 --force > /dev/null
# Android installs signed apps only: a throwaway key made here, never used for Play
keytool -genkeypair -keystore deneme.jks -storepass deneme123 -keypass deneme123 -alias deneme -keyalg RSA -keysize 2048 -validity 30 -dname CN=deneme 2> /dev/null
java -jar "$BUNDLETOOL" build-apks --bundle="$AAB" --mode=universal --output=neon.apks --ks=deneme.jks --ks-pass=pass:deneme123 --ks-key-alias=deneme --key-pass=pass:deneme123
unzip -oq neon.apks universal.apk
# lavapipe: with swiftshader_indirect the emulator itself crashes (segmentation fault) on the game pages
emulator -avd neon -no-window -no-audio -no-boot-anim -no-snapshot -memory 4096 -gpu lavapipe > "$OUT/emulator.txt" 2>&1 &
EMU=$!
step() { echo "── $(date -u +%T) $1"; }
step "öykünücü bekleniyor"
sleep 5; kill -0 "$EMU" 2> /dev/null || { echo "::error::Öykünücü başlamadı"; tail -30 "$OUT/emulator.txt"; exit 1; }
timeout 180 adb wait-for-device || { echo "::error::Öykünücü başlamadı"; tail -30 "$OUT/emulator.txt"; exit 1; }
timeout 420 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" = 1 ]; do sleep 3; done' || { echo "::error::Android açılmadı"; tail -30 "$OUT/emulator.txt"; exit 1; }
timeout 20 adb shell settings put global window_animation_scale 0
step "kurulum"
timeout 180 adb install -r universal.apk
timeout 20 adb logcat -c
fail() {
  echo "::error::$1"
  timeout 20 adb logcat -d -b crash 2>/dev/null | tail -40 || true
  timeout 20 adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true
  timeout 20 adb exec-out screencap -p > "$OUT/hata.png" 2>/dev/null || true
  exit 1
}
# the phone itself (emulator) must still answer; otherwise nothing can be said about the app
cihaz() { sleep 1; kill -0 "$EMU" 2> /dev/null && [ "$(timeout 20 adb get-state 2>/dev/null)" = device ] && return 0; echo "::error::Öykünücü kapandı, uygulama hakkında bir şey söylemez ($1)"; tail -40 "$OUT/emulator.txt"; free -m; exit 1; }
alive() {
  cihaz "$1"
  timeout 20 adb shell pidof "$PKG" > /dev/null || { cihaz "$1"; fail "Uygulama kapandı ($1)"; }
  if timeout 20 adb logcat -d -b crash | grep -q "$PKG"; then fail "Uygulama çöktü ($1)"; fi
}
# reads the screenshot (OCR): proves the game itself is on the screen, not an empty or error page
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
step "bir oyun aç, reklam SDK'sı"
# taps a game card by its name on the screenshot; ads on an emulator are always Google's test ads
YER=$(tesseract "$OUT/2-davet-acikken.png" - --psm 11 tsv 2>/dev/null | awk -F'\t' '$12 ~ /^(HIGHER|SAHA|LOWER|FETH)/ {print int($7+$9/2), int($8+$10/2); exit}')
if [ -n "$YER" ]; then
  timeout 20 adb shell input tap $YER; sleep 6; alive "oyun açma"
  timeout 30 adb exec-out screencap -p > "$OUT/4-oyun.png" || true
  echo "Oyun ekranındaki yazı: $(tesseract "$OUT/4-oyun.png" - --psm 11 2>/dev/null | tr '\n' ' ' | cut -c1-200)"
  for _ in $(seq 1 10); do timeout 20 adb logcat -d -s Ads:* UserMessagingPlatform:* > "$OUT/reklam.txt" || true; grep -qi "test device\|failed to load\|finished loading" "$OUT/reklam.txt" && break; sleep 4; done
  tail -20 "$OUT/reklam.txt" | cut -c1-220
  grep -qi "test device\|failed to load\|finished loading" "$OUT/reklam.txt" || echo "::warning::Reklam SDK'sı istek göndermedi (AdMob'daki rıza mesajı ya da hesap onayı eksik olabilir)"
  alive "reklam isteği"
else
  echo "::warning::Oyun kartı ekranda bulunamadı"
fi
timeout 20 adb shell am force-stop "$PKG"
timeout 90 adb shell am start -W -a android.intent.action.VIEW -d "'https://neonfootball.com/index.html?davet=smoke_test_2'" "$PKG"
bekle 3-davet-kapaliyken "kapalıyken davet linki"
timeout 20 adb logcat -d > "$OUT/logcat.txt" || true
timeout 20 adb emu kill > /dev/null 2>&1 || true
echo "Uygulama açıldı, oyun ekranı göründü, davet linkleri çökmeden işlendi."
