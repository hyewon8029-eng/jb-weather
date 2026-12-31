#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
#  혜숙이네기상예보 Android APK 빌드 스크립트
#  Gradle 없이 Android SDK build-tools(aapt2/javac/d8/zipalign/apksigner)만으로 빌드한다.
#  필요한 것: JDK 17+, Android SDK (platforms;android-34 이상, build-tools;34 이상), python3
#  사용법: ANDROID_HOME=... JAVA_HOME=... ./android/build_apk.sh
#  산출물: <repo>/release/혜숙이네기상예보-v1.0.0.apk  (+ release/VERIFY.txt)
# ──────────────────────────────────────────────────────────────
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"
APP="$ROOT/app/src/main"
OUT_DIR="${OUT_DIR:-$REPO/release}"
VERSION_NAME="1.0.0"
VERSION_CODE="1"
MIN_SDK="24"
TARGET_SDK="34"
PKG="kr.jbweather.app"
APK_NAME="혜숙이네기상예보-v${VERSION_NAME}.apk"
APK_SLUG="hyesook-weather-v${VERSION_NAME}.apk"
KS="$ROOT/keystore/jbweather-release.jks"
KS_ALIAS="jbweather"
KS_PASS="jbweather-release"

log() { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mFAIL: %s\033[0m\n' "$*" >&2; exit 1; }

# ── 도구 찾기 ──
if [ -z "${ANDROID_HOME:-}" ]; then ANDROID_HOME="${ANDROID_SDK_ROOT:-}"; fi
if [ -z "${ANDROID_HOME:-}" ]; then
  for c in "$HOME/Android/Sdk" /usr/local/lib/android/sdk /opt/android-sdk /opt/android; do
    [ -d "$c" ] && ANDROID_HOME="$c" && break
  done
fi
[ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME" ] || fail "ANDROID_HOME(Android SDK)을 찾을 수 없습니다"
[ -d "$ANDROID_HOME/build-tools" ] || fail "SDK build-tools 가 없습니다: $ANDROID_HOME/build-tools"
BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"

PLATFORM=""
for v in 35 34 36 33; do
  [ -f "$ANDROID_HOME/platforms/android-$v/android.jar" ] && PLATFORM="$ANDROID_HOME/platforms/android-$v" && break
done
if [ -z "$PLATFORM" ]; then
  PLATFORM="$(ls -d "$ANDROID_HOME"/platforms/android-* 2>/dev/null | sort -V | tail -1 || true)"
fi
[ -n "$PLATFORM" ] && [ -f "$PLATFORM/android.jar" ] || fail "Android platform(android.jar)이 없습니다"

if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then
  JAVAC="$JAVA_HOME/bin/javac"; export PATH="$JAVA_HOME/bin:$PATH"
elif command -v javac >/dev/null 2>&1; then
  JAVAC="$(command -v javac)"
else
  fail "javac(JDK 17+)를 찾을 수 없습니다"
fi
command -v python3 >/dev/null 2>&1 || fail "python3 가 필요합니다"

log "toolchain"
echo "ANDROID_HOME=$ANDROID_HOME"
echo "build-tools=$(basename "$BT")  platform=$(basename "$PLATFORM")"
echo "javac=$("$JAVAC" -version 2>&1 | head -1)"

# ── 1. 리소스 컴파일 ──
BUILD="$ROOT/.build"
rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$OUT_DIR"

log "aapt2 compile (res)"
"$BT/aapt2" compile --dir "$APP/res" -o "$BUILD/res.zip"

log "aapt2 link (manifest + res + assets)"
"$BT/aapt2" link \
  -o "$BUILD/unsigned.apk" \
  -I "$PLATFORM/android.jar" \
  --manifest "$APP/AndroidManifest.xml" \
  --java "$BUILD/gen" \
  -A "$APP/assets" \
  --min-sdk-version "$MIN_SDK" \
  --target-sdk-version "$TARGET_SDK" \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  "$BUILD/res.zip"

# ── 2. Java 컴파일 ──
log "javac"
find "$APP/java" "$BUILD/gen" -name "*.java" | sort > "$BUILD/sources.txt"
echo "sources: $(wc -l < "$BUILD/sources.txt")"
"$JAVAC" -encoding UTF-8 -source 1.8 -target 1.8 -Xlint:-options -nowarn \
  -bootclasspath "$PLATFORM/android.jar" \
  -d "$BUILD/classes" \
  @"$BUILD/sources.txt"

# ── 3. dex (d8) ──
log "d8 (classes.dex)"
find "$BUILD/classes" -name "*.class" | sort > "$BUILD/classes.txt"
"$BT/d8" --release --lib "$PLATFORM/android.jar" --min-api "$MIN_SDK" \
  --output "$BUILD/dex" $(cat "$BUILD/classes.txt")
[ -f "$BUILD/dex/classes.dex" ] || fail "classes.dex 생성 실패"

log "classes.dex 를 APK 에 넣기 (resources.arsc 압축 방식 유지)"
python3 - "$BUILD/unsigned.apk" "$BUILD/dex/classes.dex" "$BUILD/unsigned_with_dex.apk" <<'PY'
import shutil, sys, zipfile
src, dex, dst = sys.argv[1:4]
with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w") as zout:
    for item in zin.infolist():
        zi = zipfile.ZipInfo(item.filename, item.date_time)
        zi.compress_type = item.compress_type
        zi.external_attr = item.external_attr
        zi.create_system = item.create_system
        zout.writestr(zi, zin.read(item.filename))
    zout.write(dex, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
print("added classes.dex")
PY

# ── 4. 정렬 · 서명 ──
log "zipalign"
"$BT/zipalign" -f -p 4 "$BUILD/unsigned_with_dex.apk" "$BUILD/aligned.apk"

log "apksigner sign (v1 + v2 + v3)"
[ -f "$KS" ] || fail "키스토어가 없습니다: $KS (android/keystore/README.md 참고)"
APK="$OUT_DIR/$APK_NAME"
"$BT/apksigner" sign \
  --ks "$KS" --ks-key-alias "$KS_ALIAS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false \
  --min-sdk-version "$MIN_SDK" \
  --out "$APK" "$BUILD/aligned.apk"
cp "$APK" "$OUT_DIR/$APK_SLUG"

# ── 5. 검증 ──
log "apksigner verify"
"$BT/apksigner" verify --verbose --print-certs --min-sdk-version "$MIN_SDK" "$APK" | tee "$BUILD/apksigner_verify.txt"
# v1(JAR) 서명까지 그대로 유효한지도 확인(참고용: 기기의 최소 SDK 가 24 라 기본 검증은 v2/v3 만 본다)
"$BT/apksigner" verify --verbose --min-sdk-version 21 "$APK" > "$BUILD/apksigner_verify_v1.txt" || fail "v1 서명 검증 실패"
grep -q "Verified using v1 scheme (JAR signing): true" "$BUILD/apksigner_verify_v1.txt" || fail "v1(JAR) 서명이 유효하지 않음"
grep -q "Verified using v2 scheme (APK Signature Scheme v2): true" "$BUILD/apksigner_verify_v1.txt" || fail "v2 서명이 유효하지 않음"
grep -q "Verified using v3 scheme (APK Signature Scheme v3): true" "$BUILD/apksigner_verify_v1.txt" || fail "v3 서명이 유효하지 않음"

log "aapt2 dump badging"
"$BT/aapt2" dump badging "$APK" | tee "$BUILD/badging.txt"

"$BT/aapt2" dump xmltree --file AndroidManifest.xml "$APK" > "$BUILD/manifest_tree.txt"

mkdir -p "$BUILD/x"
python3 - "$APK" "$BUILD/x" <<'PY'
import sys, zipfile
apk, out = sys.argv[1:3]
z = zipfile.ZipFile(apk)
bad = z.testzip()
assert bad is None, "zip CRC error: %s" % bad
names = z.namelist()
required = ["AndroidManifest.xml", "classes.dex", "resources.arsc"]
for r in required:
    assert r in names, "missing " + r
sign = [n for n in names if n.startswith("META-INF/") and (n.endswith(".RSA") or n.endswith(".DSA") or n.endswith(".EC") or n.endswith(".SF"))]
assert any(n.endswith(".SF") for n in sign) and any(n.endswith((".RSA", ".DSA", ".EC")) for n in sign), "v1 JAR 서명 파일 없음"
for r in ["res/xml/widget_three_city_info.xml", "res/xml/widget_detail_info.xml"]:
    assert r in names, "missing " + r
z.extract("classes.dex", out)
print("ZIP OK: %d entries, %d bytes, v1 sign files: %s" % (len(names), __import__("os").path.getsize(apk), ", ".join(sorted(sign))))
PY

log "dex 클래스 확인 (위젯 Provider · Activity · Fetcher)"
"$BT/dexdump" -f "$BUILD/x/classes.dex" 2>/dev/null | grep -E "Class descriptor" | sed 's/^ *//' | grep -E "jbweather" || true
for cls in "Lkr/jbweather/app/MainActivity;" "Lkr/jbweather/app/ThreeCityWidgetProvider;" "Lkr/jbweather/app/DetailWidgetProvider;" "Lkr/jbweather/app/WeatherFetcher;" "Lkr/jbweather/app/WidgetRenderer;" "Lkr/jbweather/app/CitySnapshot;"; do
  grep -q "$cls" "$BUILD/x/classes.dex" || fail "dex 에 클래스가 없습니다: $cls"
done
echo "dex classes OK"

log "리소스 XML 확인 (위젯 정보 · 레이아웃)"
for r in res/xml/widget_three_city_info.xml res/xml/widget_detail_info.xml res/layout/widget_three_city.xml res/layout/widget_detail.xml res/layout/activity_main.xml res/xml/widget_three_city_info.xml; do
  "$BT/aapt2" dump xmltree --file "$r" "$APK" > "$BUILD/$(basename "$r").tree.txt"
done
grep -q "updatePeriodMillis(0x01010250)=1800000" "$BUILD/widget_three_city_info.xml.tree.txt" || fail "widget_three_city_info updatePeriodMillis 확인 실패"
grep -q "updatePeriodMillis(0x01010250)=1800000" "$BUILD/widget_detail_info.xml.tree.txt" || fail "widget_detail_info updatePeriodMillis 확인 실패"
grep -q "targetCellWidth(0x01010634)=4" "$BUILD/widget_three_city_info.xml.tree.txt" || fail "3도시 위젯 targetCellWidth 확인 실패"
grep -q "targetCellHeight(0x01010635)=1" "$BUILD/widget_three_city_info.xml.tree.txt" || fail "3도시 위젯 targetCellHeight 확인 실패"
grep -q "targetCellHeight(0x01010635)=2" "$BUILD/widget_detail_info.xml.tree.txt" || fail "상세 위젯 targetCellHeight 확인 실패"
grep -q "previewLayout" "$BUILD/widget_detail_info.xml.tree.txt" || fail "상세 위젯 previewLayout 확인 실패"
"$BT/aapt2" dump resources "$APK" > "$BUILD/resources.txt"
"$BT/aapt2" dump xmltree --file res/layout/widget_three_city.xml "$APK" > "$BUILD/layout_three.txt"
"$BT/aapt2" dump xmltree --file res/layout/widget_detail.xml "$APK" > "$BUILD/layout_detail.txt"
python3 - "$BUILD/resources.txt" "$BUILD/layout_three.txt" "$BUILD/layout_detail.txt" <<'PY'
import re, sys
res_txt, three_txt, detail_txt = sys.argv[1:4]
res = open(res_txt, encoding="utf-8").read()
ids = {}
for m in re.finditer(r"resource (0x[0-9a-f]+) id/(\w+)", res):
    ids[m.group(2)] = m.group(1)
def check(txt_path, names, label):
    txt = open(txt_path, encoding="utf-8").read()
    for n in names:
        if n not in ids:
            print("FAIL: id/" + n + " not in resources"); sys.exit(1)
        ref = "@" + ids[n]
        if ref not in txt:
            print("FAIL: %s layout missing view id %s (%s)" % (label, n, ref)); sys.exit(1)
    print("%s layout OK: %d view ids 확인" % (label, len(names)))
check(three_txt, ["three_root", "cell_gunsan", "cell_jeonju", "cell_iksan",
                  "iv_icon_gunsan", "tv_temp_gunsan", "tv_word_gunsan",
                  "badge_rain_gunsan", "badge_snow_gunsan", "badge_sleet_gunsan",
                  "iv_icon_jeonju", "tv_temp_jeonju", "tv_word_jeonju", "badge_snow_jeonju",
                  "iv_icon_iksan", "tv_temp_iksan", "tv_word_iksan", "badge_rain_iksan",
                  "btn_refresh", "tv_updated"], "3도시")
check(detail_txt, ["detail_root", "tab_gunsan", "tab_jeonju", "tab_iksan", "btn_refresh_detail",
                   "tv_detail_temp", "tv_detail_feels", "tv_detail_word", "iv_detail_icon",
                   "tv_detail_precip", "tv_detail_dust", "tv_detail_updated"], "상세")
for d in ["bg_widget_card", "bg_pill_rain", "bg_pill_snow", "bg_pill_sleet", "bg_tab_on", "bg_tab_off", "bg_widget_refresh",
          "ic_w_unknown", "ic_w_sun", "ic_w_moon", "ic_w_partly", "ic_w_partly_night", "ic_w_cloudy", "ic_w_fog",
          "ic_w_drizzle", "ic_w_rain", "ic_w_snow", "ic_w_sleet", "ic_w_thunder",
          "ic_wd_unknown", "ic_wd_sun", "ic_wd_moon", "ic_wd_partly", "ic_wd_partly_night", "ic_wd_cloudy", "ic_wd_fog",
          "ic_wd_drizzle", "ic_wd_rain", "ic_wd_snow", "ic_wd_sleet", "ic_wd_thunder", "ic_widget_refresh"]:
    if d not in res:
        print("FAIL: drawable " + d + " missing"); sys.exit(1)
print("drawables OK (위젯 아이콘·배경 리소스 모두 존재)")
PY

# 매니페스트 검증: 패키지·버전·권한·리시버 2개
python3 - "$BUILD/badging.txt" "$BUILD/manifest_tree.txt" "$BUILD/resources.txt" <<'PY'
import re, sys
badging = open(sys.argv[1], encoding="utf-8").read()
tree = open(sys.argv[2], encoding="utf-8").read()
res_txt = open(sys.argv[3], encoding="utf-8").read()
def need(cond, msg):
    if not cond:
        print("FAIL:", msg); sys.exit(1)
need("package: name='kr.jbweather.app'" in badging, "package name")
need("versionCode='1'" in badging, "versionCode 1")
need("versionName='1.0.0'" in badging, "versionName 1.0.0")
need("minSdkVersion:'24'" in badging, "minSdk 24")
need("targetSdkVersion:'34'" in badging, "targetSdk 34")
need("uses-permission: name='android.permission.INTERNET'" in badging, "INTERNET permission")
perms = [l for l in badging.splitlines() if l.startswith("uses-permission:")]
need(len(perms) == 1, "권한은 INTERNET 하나뿐이어야 함: %r" % perms)
need("application-label:'혜숙이네기상예보'" in badging, "app label")
need("provides-component:'app-widget'" in badging, "app-widget 제공 표시")
need("ThreeCityWidgetProvider" in tree, "ThreeCityWidgetProvider receiver")
need("DetailWidgetProvider" in tree, "DetailWidgetProvider receiver")
need(tree.count('="android.appwidget.action.APPWIDGET_UPDATE" (Raw') == 2, "APPWIDGET_UPDATE intent filter x2")
need(tree.count('="android.appwidget.provider" (Raw') == 2, "android.appwidget.provider meta-data x2")
# meta-data resource 가 가리키는 xml 이 두 위젯 정보 파일인지 확인
xml_ids = dict((m.group(2), m.group(1)) for m in re.finditer(r"resource (0x[0-9a-f]+) xml/(\w+)", res_txt))
need("xml/widget_three_city_info" in res_txt and "xml/widget_detail_info" in res_txt, "widget info xml resources")
for key in ("widget_three_city_info", "widget_detail_info"):
    need("@" + xml_ids[key] in tree, "meta-data resource -> " + key)
# 위젯 리시버의 label 이 문자열 리소스로 연결되는지 (문자열 값 자체는 badging 에 나오지 않음)
need("widget_three_city_label" in res_txt and "widget_detail_label" in res_txt, "widget label resources")
print("MANIFEST OK: package=kr.jbweather.app versionName=1.0.0 (code 1) minSdk=24 targetSdk=34 permissions=[INTERNET] label=혜숙이네기상예보 receivers=2(app-widget)")
PY

# ── 6. VERIFY.txt ──
SIZE="$(stat -c %s "$APK" 2>/dev/null || stat -f %z "$APK")"
SHA="$(sha256sum "$APK" | awk '{print $1}')"
{
  echo "혜숙이네기상예보 Android APK v${VERSION_NAME} (versionCode ${VERSION_CODE})"
  echo "file: $APK_NAME  (${SIZE} bytes)"
  echo "sha256: ${SHA}"
  echo "built: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "build-tools: $(basename "$BT") / platform: $(basename "$PLATFORM") / javac: $("$JAVAC" -version 2>&1 | head -1)"
  echo
  echo "--- apksigner verify --min-sdk-version 21 (v1+v2+v3 모두 유효 확인) ---"
  head -8 "$BUILD/apksigner_verify_v1.txt"
  echo
  echo "--- apksigner verify (기기 최소 API 24 기준: v2/v3 필수) ---"
  cat "$BUILD/apksigner_verify.txt"
  echo
  echo "--- aapt2 dump badging (요약) ---"
  grep -E "^package:|^sdkVersion|^targetSdkVersion|^uses-permission|^application-label:|^launchable-activity" "$BUILD/badging.txt" || true
  echo
  echo "--- permissions ---"
  grep -E "^uses-permission" "$BUILD/badging.txt" || true
} > "$OUT_DIR/VERIFY.txt"

log "완료"
echo "APK : $APK"
echo "복사: $OUT_DIR/$APK_SLUG"
echo "크기: $SIZE bytes"
echo "SHA : $SHA"
