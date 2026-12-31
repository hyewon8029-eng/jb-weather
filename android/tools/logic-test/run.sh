#!/usr/bin/env bash
# 위젯 네이티브 로직 JVM 테스트 실행 (실제 Open-Meteo 응답 + 합성 JSON)
# 필요: JDK 17+, 인터넷(실응답 조회), org.json jar(없으면 Maven Central 에서 내려받음)
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAVA_SRC="$HERE/../../app/src/main/java/kr/jbweather/app"
OUT="${TMPDIR:-/tmp}/jbw-logic-test"
JSON_JAR="${JSON_JAR:-$HERE/json-20240303.jar}"
if [ ! -f "$JSON_JAR" ]; then
  echo "org.json jar 내려받기…"
  curl -sSL -o "$JSON_JAR" https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
fi
rm -rf "$OUT"; mkdir -p "$OUT"
if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then JAVAC="$JAVA_HOME/bin/javac"; JAVA="$JAVA_HOME/bin/java"; else JAVAC=javac; JAVA=java; fi
"$JAVAC" -encoding UTF-8 -d "$OUT" -cp "$JSON_JAR" \
  "$JAVA_SRC/WeatherFetcher.java" "$JAVA_SRC/CitySnapshot.java" \
  "$HERE/src/android/content/Context.java" "$HERE/src/android/content/SharedPreferences.java" \
  "$HERE/src/android/os/Looper.java" "$HERE/src/android/os/Handler.java" \
  "$HERE/src/kr/jbweather/app/LogicTest.java"
"$JAVA" -cp "$OUT:$JSON_JAR" kr.jbweather.app.LogicTest
