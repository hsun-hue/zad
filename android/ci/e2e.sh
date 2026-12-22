#!/bin/bash
# The app on an Android emulator (run by .github/workflows/android.yml, emulator already booted):
# install, open, wait for the first deck, then walk through the tabs and take screenshots.
set -u
OUT=/tmp/e2e
mkdir -p "$OUT"
PKG=io.github.hsunhue.zad.debug
APK=android/app/build/outputs/apk/debug/app-debug.apk
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 2; done
sleep 20
adb shell getprop ro.build.version.release > "$OUT/android_version.txt"
adb install -r -g "$APK" || exit 1
adb logcat -c
adb logcat -v time > "$OUT/logcat.txt" 2>/dev/null &
LOGPID=$!
adb shell am start -W -n "$PKG/io.github.hsunhue.zad.MainActivity"
ok=1
for i in $(seq 1 40); do
  if grep -q "zad-ready" "$OUT/logcat.txt"; then ok=0; break; fi
  sleep 3
done
sleep 3
adb exec-out screencap -p > "$OUT/1-today.png"
size=$(adb shell wm size | tr -d '\r' | sed 's/.*: //'); W=${size%x*}; H=${size#*x}
adb shell input swipe $((W/2)) $((H*3/4)) $((W/2)) $((H/4)) 300; sleep 2
adb exec-out screencap -p > "$OUT/2-second-card.png"
# the tabs sit above the system gesture bar; tapping lower than this can land on the home handle
tap() { adb shell input tap $(( W * $1 / 10 )) $(( H * 92 / 100 )); sleep 2; }
tap 3; adb exec-out screencap -p > "$OUT/3-quran.png"
adb shell input tap $((W/2)) $((H*45/100)); sleep 3
adb exec-out screencap -p > "$OUT/4-surah.png"
tap 5; adb exec-out screencap -p > "$OUT/5-hadith.png"
tap 9; adb exec-out screencap -p > "$OUT/6-light.png"
adb shell input keyevent KEYCODE_BACK; sleep 2
adb exec-out screencap -p > "$OUT/7-back-to-today.png"
# the online part: topics, one topic's list and one hadith, fetched for real from HadeethEnc
adb shell am start -W -n "$PKG/io.github.hsunhue.zad.MainActivity" --es go e2e-online
online=1
for i in $(seq 1 30); do
  if grep -q "zad-online done" "$OUT/logcat.txt"; then online=0; break; fi
  if grep -q "zad-online failed" "$OUT/logcat.txt"; then break; fi
  sleep 3
done
sleep 3
adb exec-out screencap -p > "$OUT/8-online-hadith.png"
adb shell input swipe $((W/2)) $((H*3/4)) $((W/2)) $((H/4)) 300; sleep 2
adb exec-out screencap -p > "$OUT/9-online-explanation.png"
echo "online $online" > "$OUT/ONLINE.txt"
grep -E "ZadPage|AndroidRuntime|FATAL" "$OUT/logcat.txt" > "$OUT/logcat_app.txt" || true
if grep -q "FATAL EXCEPTION" "$OUT/logcat.txt"; then ok=1; fi
if grep -E "ZadPage" "$OUT/logcat.txt" | grep -qi "error"; then ok=1; fi
if [ "$online" != "0" ]; then ok=1; fi
kill $LOGPID 2>/dev/null
gzip -f "$OUT/logcat.txt"
echo "result $ok" > "$OUT/RESULT.txt"
exit $ok
