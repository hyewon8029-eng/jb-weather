#!/usr/bin/env bash
# GitHub Actions(ubuntu-latest)에서 실행되는 CI 진입점.
# 안드로이드 SDK 패키지를 확인/설치한 뒤 build_apk.sh 로 빌드·검증하고, 위젯 로직 JVM 테스트를 돌린다.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export ANDROID_HOME="$SDK"
echo "SDK=$SDK"
ls "$SDK/platforms" 2>/dev/null || true
ls "$SDK/build-tools" 2>/dev/null || true

if [ ! -f "$SDK/platforms/android-35/android.jar" ] || [ ! -x "$SDK/build-tools/35.0.0/aapt2" ]; then
  yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
  "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" "platforms;android-35" "build-tools;35.0.0"
fi

chmod +x android/build_apk.sh android/tools/logic-test/run.sh

echo "===== build_apk.sh ====="
./android/build_apk.sh

echo "===== release/VERIFY.txt ====="
cat release/VERIFY.txt
ls -la release

echo "===== widget logic JVM test (참고: 실패해도 빌드 산출물은 유지) ====="
./android/tools/logic-test/run.sh || echo "logic test exit=$? (non-fatal)"
