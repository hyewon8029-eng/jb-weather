# 혜숙이네기상예보 — Android 앱 + 홈 화면 위젯 (`kr.jbweather.app`)

`jb-weather` 라이브 웹앱(https://hyewon8029-eng.github.io/jb-weather/)을 WebView 로 띄우는 **가벼운 네이티브 껍데기(약 0.74 MB)** 와,
네이티브로 날씨를 직접 조회하는 **홈 화면 위젯 2종**으로 이루어진 개인용 앱입니다.
광고 0 · 추적 0 · 서버비 0원 · 권한은 `android.permission.INTERNET` 하나뿐입니다.

| 항목 | 값 |
|---|---|
| 앱 이름 | 혜숙이네기상예보 |
| 패키지 | `kr.jbweather.app` |
| 버전 | `1.0.0` (versionCode 1) |
| minSdk / targetSdk | 24 (Android 7.0) / 34 (Android 14) |
| 권한 | `android.permission.INTERNET` 만 |
| 산출물 | `release/혜숙이네기상예보-v1.0.0.apk` (영문 슬러그 사본 `hyesook-weather-v1.0.0.apk`) |

## 구성

```
android/
  app/src/main/
    AndroidManifest.xml            Activity 1 + 위젯 Provider 2
    java/kr/jbweather/app/
      MainActivity.java            WebView + 라이브 URL + 오프라인 폴백 + 위젯 딥링크(도시 열기)
      WeatherFetcher.java          위젯용 네이티브 Open-Meteo 조회(예보+대기질)·파싱·강수 분석·캐시
      CitySnapshot.java            도시 1곳 스냅샷(JSON 직렬화)
      WidgetRenderer.java          두 위젯의 RemoteViews 구성·PendingIntent·아이콘 매핑
      ThreeCityWidgetProvider.java 4×1 3도시 위젯
      DetailWidgetProvider.java    4×2 상세 위젯
    res/layout/                    activity_main · widget_three_city · widget_detail
    res/xml/                       widget_three_city_info · widget_detail_info
    res/drawable-*/                위젯 아이콘 PNG(24dp·56dp 밀도별) · 새로고침 아이콘 · 모양 drawable
    res/mipmap-*/                  런처 아이콘(레거시 + 어댑티브 전경)
    res/values/                    colors · strings · styles
    assets/www/offline.html        오프라인 폴백 안내 화면(한국어, '다시 시도' 버튼)
  keystore/jbweather-release.jks   개인용 자체 서명 키(README 참고 — 비밀 값 아님)
  tools/make_assets.py             런처·위젯 아이콘·미리보기 이미지 생성기(Pillow)
  tools/logic-test/                위젯 네이티브 로직 JVM 테스트(실응답 + 합성 JSON)
  build_apk.sh                     Gradle 없이 SDK build-tools 로 APK 빌드 + 검증
```

## 앱 본체 (MainActivity)

- `https://hyewon8029-eng.github.io/jb-weather/` 를 WebView 로 로드 → **웹을 고치면 재설치 없이 자동 반영**.
- WebView: JS · DOM Storage · Database 켜짐, 파일/콘텐츠 접근 끔(내장 `android_asset` 만), 혼합 콘텐츠 금지, 줌 끔, UA 에 `HyesookWeatherApp/1.0.0` 추가.
- 메인 프레임 네트워크 오류(또는 5xx) → 내장 `assets/www/offline.html` 로 폴백. '다시 시도' 버튼은 JS 다리(`OfflineBridge.retry()`)로 즉시 재시도(JS 없으면 라이브 URL 링크로 이동).
- 인증서 오류는 항상 취소. 뒤로가기: WebView 히스토리 → 없으면 앱 종료.
- 위젯의 도시 칸을 누르면 `jbweather://open?city=jeonju` 형태로 들어와 웹앱의 해당 도시 탭을 눌러 주고 `localStorage['jbw.city']` 에 저장한다.
- 첫 실행 1회: "홈 화면을 길게 눌러 위젯에서 ‘혜숙이네기상예보’를 추가할 수 있어요" 토스트 안내.
- 다크 슬레이트(#0d121b) 상태바·내비게이션바·스플래시.

## 홈 화면 위젯

### 4×1 · 혜숙이네기상예보 (3도시 한눈에) — `ThreeCityWidgetProvider`
- 군산 · 전주 · 익산 세 칸: 도시명, 날씨 아이콘, 현재 기온, 한 단어 날씨(맑음/구름 조금/흐림/비/눈/뇌우…), 비·눈 배지(지금/곧 시작일 때만).
- 하단 `03:45 갱신` / 오프라인이면 `오프라인 · 03:45`(호박색) / 데이터가 없으면 `날씨 불러오는 중…`.
- 오른쪽 새로고침 버튼 → 즉시 3도시 재조회. 도시 칸 탭 → 그 도시로 앱 열림.
- `updatePeriodMillis="1800000"` (안드로이드 최소 공식 주기 30분).

### 4×2 · 혜숙이네기상예보 (상세) — `DetailWidgetProvider`
- 상단 `군산 | 전주 | 익산` 탭(누르면 그 위젯의 선택 도시로 저장 + 그 도시만 조회), 오른쪽 새로고침 버튼.
- 큰 기온 · 체감 · 날씨 문구 · 큰 날씨 아이콘.
- 비·눈 한 줄 요약: `지금 눈 · 06:15 그침` / `06:00 눈 시작 · 06:45 그침` / `내일 00:00 비 시작 · 내일 00:30 그침` / `비·눈 소식 없음`.
- 미세먼지 등급(PM2.5 기준 좋음/보통/나쁨/매우나쁨, 색상 구분) + `HH:MM 갱신` 또는 `오프라인 · HH:MM`.
- 본문 탭 → 선택 도시로 앱 열림. `updatePeriodMillis="1800000"`.

### 네이티브 조회 (`WeatherFetcher`)
- `HttpURLConnection` 으로 Open-Meteo Forecast(`current`, `minutely_15`, `hourly`) + Air Quality(`pm2_5`, `pm10`) 호출. 웹앱과 같은 좌표·파라미터·임계값(강수 판정 0.02/0.05/0.1, PM2.5 15/35/75).
- `ExecutorService`(3스레드)에서만 네트워크 호출, 결과는 `Handler(Looper.getMainLooper())` 로 메인에 전달. 메인 스레드 네트워크 금지.
- 결과는 `SharedPreferences("jbw_widget_cache")` 에 도시별 JSON 스냅샷으로 저장(`snap_<도시>`, `fail_<도시>`, `ok_<도시>`, 상세 위젯 선택 도시 `widget_city_<id>`).
- 실패 시: 직전 캐시 유지 + `stale=true` → 화면에 `오프라인 · HH:MM`. 캐시조차 없으면 `—`/`불러오는 중`(가짜 값 없음).
- 위젯 갱신은 `AppWidgetProvider.goAsync()` 로 브로드캐스트 제한 시간 안에 끝내고, 도시 3곳은 동시에 조회한다. 시간 초과·프로세스 종료 대비 다음 주기(30분)·버튼·앱 실행 때 다시 채워진다.
- 모든 `PendingIntent` 는 `FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE` (Android 12+ 필수).

## 빌드 (Gradle 없이)

필요: JDK 17+, Android SDK(`platforms;android-34` 이상, `build-tools;34` 이상), python3.

```bash
ANDROID_HOME=$ANDROID_SDK_ROOT JAVA_HOME=$JAVA_HOME ./android/build_apk.sh
```

스크립트가 하는 일: `aapt2 compile` → `aapt2 link`(manifest·res·assets, min 24/target 34, versionCode 1/1.0.0) → `javac`(Java 8 소스) → `d8 --release` →
`classes.dex` 를 APK 에 삽입(resources.arsc 저장 방식 유지) → `zipalign -p 4` → `apksigner sign`(v1+v2+v3, 키스토어 `android/keystore/jbweather-release.jks`) → **검증 단계**.

빌드 스크립트의 자동 검증(하나라도 실패하면 중단):
- `apksigner verify`: v1(JAR)·v2·v3 모두 `true` (min-sdk 21 기준), 기기 기준(min-sdk 24) v2·v3 `true`, 인증서 출력.
- `aapt2 dump badging`: `package='kr.jbweather.app'`, `versionCode='1'`, `versionName='1.0.0'`, `minSdkVersion:'24'`, `targetSdkVersion:'34'`, `uses-permission` 이 `INTERNET` **하나뿐**, `application-label:'혜숙이네기상예보'`, `provides-component:'app-widget'`.
- 매니페스트 트리: 리시버 2개(`ThreeCityWidgetProvider`, `DetailWidgetProvider`), 각각 `APPWIDGET_UPDATE` 필터 + `android.appwidget.provider` 메타데이터가 `@xml/widget_three_city_info` / `@xml/widget_detail_info` 를 가리킴.
- 위젯 정보 XML: `updatePeriodMillis=1800000`, `targetCellWidth/Height`(4×1, 4×2), `previewLayout` 존재.
- 레이아웃 트리: 코드가 쓰는 뷰 id 20개(3도시) + 12개(상세)가 실제로 레이아웃에 모두 존재(리소스 id 로 대조), 위젯 아이콘·배경 drawable 전부 존재.
- ZIP: CRC 무결, `AndroidManifest.xml`·`classes.dex`·`resources.arsc`·`META-INF/*.SF`·`META-INF/*.RSA`·`res/xml/widget_*_info.xml` 존재.
- `dexdump`: `MainActivity`, `ThreeCityWidgetProvider`, `DetailWidgetProvider`, `WeatherFetcher`, `WidgetRenderer`, `CitySnapshot` 클래스 존재.
- 결과 요약은 `release/VERIFY.txt`.

## 로직 테스트 (JVM)

```bash
JAVA_HOME=$JAVA_HOME ./android/tools/logic-test/run.sh
```

`WeatherFetcher.java`·`CitySnapshot.java` 를 **그대로** 컴파일해(Android 의존 4개 스텁만 대체) 실제 Open-Meteo 응답과 합성 JSON 으로 검증한다(결과 예시: `tools/logic-test/RESULT.txt`).
실응답 파싱(3도시 예보+대기질), 지금 눈/비의 종료 시각(m15·hourly 경로), 곧 시작(눈·비·자정 넘김이면 "내일 …"), 비·눈 없음, 진눈깨비, 기온 표기(−1°), PM2.5 등급 경계 15/35/75, 문구 매핑 등 50개 항목.

## GitHub Actions (CI)

`.github/workflows/build-apk.yml` 이 저장소에 있으면 `android/**` 변경 푸시 또는 수동 실행(`workflow_dispatch`) 때마다
ubuntu-latest 에서 같은 `build_apk.sh` 로 빌드·검증하고 APK 아티팩트를 올린다.
이 저장소에서는 Pickle 의 GitHub App 토큰에 workflow 파일 푸시 권한이 없어(`refusing to allow a GitHub App to create or update workflow ... without workflows permission`),
워크플로 파일은 브라우저(GitHub 웹 편집기)로 커밋했고 같은 내용의 사본을 `android/ci/build-apk.yml` 에 둔다.
워크플로(`android/ci/build-apk.yml` 과 같은 내용)는 `bash android/ci/run_ci.sh` 한 줄로 SDK 확인 → `build_apk.sh` → VERIFY.txt 출력 → 위젯 로직 JVM 테스트(참고) → `release/` 아티팩트 업로드를 수행한다. 릴리스 자산은 자동으로 건드리지 않는다.

## 다시 빌드 · 배포 순서

1. `python3 android/tools/make_assets.py` (아이콘·미리보기 바뀌었을 때만)
2. `./android/build_apk.sh` → `release/혜숙이네기상예보-v1.0.0.apk` + `release/VERIFY.txt`
3. GitHub Release 에 APK 첨부(한글 파일명은 URL 인코딩되므로 영문 슬러그 사본도 함께 올린다)

## 한계 (정직한 기록)

- **실기기 설치·위젯 배치 테스트는 하지 못했다.** 이 환경엔 Android 기기·에뮬레이터가 없다. 검증은 빌드 체크 + JVM 로직 테스트 + 정적 리소스 대조까지다.
  실제 폰에서 위젯을 처음 놓았을 때의 모양·크기·리모트뷰 렌더링(특히 `setInt(..., "setBackgroundResource", ...)` 탭 배경)은 기기에서 확인이 필요하다.
- 안드로이드 정책상 위젯 자동 갱신은 **최소 30분**이다(Doze·배터리 최적화 상태에선 더 늦어질 수 있음). 수동 새로고침 버튼은 즉시.
- 위젯의 날씨는 네이티브가 직접 조회하므로 앱을 열지 않아도 갱신되지만, 웹앱 화면과 같은 초가 아닐 수 있다(각자 최신 조회).
- iOS 는 이 APK 를 쓸 수 없다(사파리 '홈 화면에 추가' PWA 만 가능).
- 플레이스토어 미등록 → 첫 설치 시 "출처를 알 수 없는 앱 설치 허용" 이 필요하고 Play Protect 경고가 나올 수 있다.
- 웹앱은 라이브 URL 로드 방식이라 **첫 실행이 오프라인**이면 날씨를 못 보여 준다(오프라인 안내 + 위젯 캐시만). 한 번이라도 열면 서비스 워커 캐시로 앱 셸은 오프라인에서도 뜬다.
