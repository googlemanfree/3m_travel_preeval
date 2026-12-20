#!/usr/bin/env bash
# Lance l'APK de test dans l'émulateur Android et consigne ce qui se passe (appelé par le workflow mobile-smoke).
# Ne fait échouer le job que si l'application plante ou n'affiche rien : le journal complet est joint en artefact.
set -u
OUT="${OUT:-smoke-out}"
APK="${APK:-mobile/android/app/build/outputs/apk/debug/app-debug.apk}"
PKG="com.mtravelagency.app"
mkdir -p "$OUT"

adb logcat -c
adb install -r "$APK" | tee "$OUT/install.txt"
adb shell getprop ro.build.version.release | tee "$OUT/android-version.txt"

# Autorise les notifications pour éviter la fenêtre système par-dessus l'application.
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS 2>/dev/null || true

adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 | tee "$OUT/launch.txt"
sleep 30

adb shell pidof "$PKG" | tee "$OUT/pid.txt"
adb shell dumpsys activity activities | grep -iE "mResumedActivity|topResumedActivity|ResumedActivity" | tee "$OUT/resumed.txt"
adb exec-out screencap -p > "$OUT/ecran.png"
adb logcat -d -v time > "$OUT/logcat-complet.txt"
grep -E "AndroidRuntime|FATAL EXCEPTION|Capacitor|chromium|ActivityManager.*$PKG|Process: $PKG|ANR" "$OUT/logcat-complet.txt" | tail -n 200 > "$OUT/logcat-utile.txt"

# Inspection de la page dans la WebView (styles appliqués, erreurs JavaScript au rechargement).
PID="$(cat "$OUT/pid.txt" | tr -d '\r\n ' )"
if [ -n "$PID" ]; then node mobile/scripts/cdp-inspect.mjs "$PID" "$OUT" 2>&1 | tee "$OUT/cdp.txt" || true; fi

echo "=== Résumé ==="
echo "Version Android : $(cat "$OUT/android-version.txt")"
if [ -s "$OUT/pid.txt" ]; then echo "Processus en vie : oui ($(cat "$OUT/pid.txt"))"; else echo "Processus en vie : NON (l'application s'est arrêtée)"; fi
echo "--- Activité au premier plan ---"; cat "$OUT/resumed.txt"
echo "--- Plantage éventuel ---"; grep -A25 "FATAL EXCEPTION" "$OUT/logcat-complet.txt" | head -60 || true
echo "--- Extrait Capacitor / WebView ---"; head -n 60 "$OUT/logcat-utile.txt"

if ! [ -s "$OUT/pid.txt" ]; then exit 1; fi
if grep -q "FATAL EXCEPTION" "$OUT/logcat-complet.txt"; then exit 1; fi
