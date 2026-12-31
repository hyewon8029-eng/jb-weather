# 혜숙이네기상예보 — 군산·전주·익산 (jb-weather)

광고 0원 · API 키 0원 · 서버비 0원인 개인용 날씨 PWA. 군산·전주·익산 세 도시만 다룬다.
순수 정적 파일(HTML/CSS/JS)이라 GitHub Pages에서 그대로 열린다.
앱 이름은 **혜숙이네기상예보**이며, 안드로이드 설치용 APK(`kr.jbweather.app`)와 홈 화면 위젯 2종이 함께 들어 있다 → [`android/README.md`](android/README.md)

- 라이브: https://hyewon8029-eng.github.io/jb-weather/
- 저장소: https://github.com/hyewon8029-eng/jb-weather
- APK 릴리스: https://github.com/hyewon8029-eng/jb-weather/releases

## 화면 구성
- 상단 `군산 | 전주 | 익산` 탭 + 좌우 스와이프(가로 스크롤 스냅) 전환, 우상단 새로고침 버튼
- 히어로: 현재 기온·날씨·최고/최저·실시간 한 줄 요약(기온·체감·바람 기준)
- **비·눈 시작/종료 예측 카드**: 지금 내리는 중이면 "지금 눈 내리는 중 · 오전 6시 15분쯤 그칠 예정", 곧 오면 "오늘 오후 5시 눈 시작 예정 · 오후 8시쯤 그침"(예상 적설/강수량·강수확률), 없으면 "향후 24시간 비·눈 소식 없음". 24칸 시간별 강수/적설 미니 타임라인(비=파랑, 눈=흰색/연보라, 진눈깨비=보라)
- **강수 레이더**: Leaflet + RainViewer 프레임(재생/일시정지·슬라이더·KST 시각·과거/예측 구분·강수 강도 범례), 군산·전주·익산 마커 라벨, 선택 도시로 중심 이동
- 24시간 기온 곡선 + 강수확률 막대(가로 스크롤), 7일 예보(최저/최고 막대 게이지 + 강수확률)
- 세부 정보: 체감온도, 미세먼지(PM2.5/PM10 환경부 기준 라벨), 습도, 바람·돌풍(방위), 자외선, 일출/일몰·낮 길이, 기압
- 하단 3도시 기온·상태 비교 바(탭하면 이동), 홈 화면 추가 안내 배너(한 번 닫으면 영구 숨김, 안드로이드 `beforeinstallprompt` + iOS 사파리 안내)
- 날씨(맑음/구름/비/눈/안개/진눈깨비/뇌우) × 낮/밤에 따라 배경 그라데이션·아이콘·요약 문구·`theme-color`가 자동 전환

## 갱신 동작
- 최초 진입: 3도시 날씨(Open-Meteo) + 미세먼지 + 레이더를 **병렬 fetch**. `localStorage` 캐시가 있으면 직전 값을 먼저 띄우고(예: "12분 전 기준 · 02:15") 최신값이 도착하면 "방금 업데이트"로 바꾼다.
- 화면을 켜 둔 상태: **10분 간격 자동 갱신**(레이더 프레임 포함)
- 백그라운드에서 다시 열림(`visibilitychange`): 마지막 갱신 후 **5분 이상 지났으면 즉시 자동 갱신**
- 우상단 새로고침 버튼: 즉시 재조회, 갱신 시각 `"방금 업데이트"` / `"HH:MM 기준 · N분 전"` 표시
- 오프라인: 앱 셸은 서비스 워커 캐시, 날씨 값은 `localStorage` 캐시로 표시하고 "N분 전 기준"·안내 토스트를 띄운다. 서비스 워커가 오래된 API 캐시로 답한 경우(응답 헤더 `X-JBW-Fetched-At`)도 새 자료로 치지 않는다.

## 데이터 소스 (모두 키 불필요)
| 용도 | 주소 | 비고 |
|---|---|---|
| 현재·시간별·일별·15분 예보 | `api.open-meteo.com/v1/forecast` | `timezone=Asia/Seoul`, 모델은 기본 `best_match` |
| 미세먼지 | `air-quality-api.open-meteo.com/v1/air-quality` | `current=pm10,pm2_5,us_aqi`, 라벨은 환경부 PM2.5 기준 |
| 강수 레이더 | `api.rainviewer.com/public/weather-maps.json` + `tilecache.rainviewer.com` | 무료 공개 API |
| 지도 배경 | `tile.openstreetmap.org` | © OpenStreetMap contributors |
| 지도 엔진 | Leaflet 1.9.4 (저장소에 포함) | BSD-2-Clause |

### 2027-01-01 02:25~02:45 KST 실측으로 확인한 것
- `models=kma_seamless`: current/hourly/daily **전 필드가 null**로 내려와 사용하지 않음 → 기본 `best_match` 모델 사용(정상값 확인).
- `minutely_15`(precipitation/rain/snowfall/weather_code): **한국 3도시 모두 지원** 확인 → 15분 단위로 비/눈 시작·종료 시각을 판정.
- RainViewer: `radar.past` **13프레임(10분 간격, 과거 2시간)**, `radar.nowcast` **0프레임(현재 미제공)** → UI에도 "미래 예측 컷은 지금 제공되지 않아요"로 표기.
- RainViewer 타일 줌: 7단계까지 실제 데이터. 8단계 이상 요청은 "Zoom Level Not Supported" 이미지가 200으로 내려옴 → `maxNativeZoom: 7`로 두고 확대 시 확대 표시(최대 10).
- CARTO 다크/라이트 타일: 이제 `API KEY REQUIRED` 이미지가 내려와(키 필요) 사용하지 않음 → OSM 타일 + 밤에는 CSS 필터로 어둡게 표시.
- OSM 타일: 브라우저 UA·Referer로 200 확인(일반 curl 기본 UA는 418 차단).

## 알려진 한계
- 기상청 직접 API가 아니라 Open-Meteo(전 세계 모델 + 일부 기상청 격자)를 쓴다. 기상청 '특보'나 초단기실황 원문과는 값·시각이 조금 다를 수 있다.
- 푸시 알림 없음(비 시작 알림은 앱을 열었을 때 카드로만 보여 준다).
- 레이더는 무료 정책상 최대 7단계 확대까지 실제 데이터라 확대하면 흐릿하다. 예측(nowcast) 컷은 RainViewer가 제공하지 않으면 과거 실측만 재생한다.
- 지도 배경은 OSM 표준 타일이라 실시간 교통·건물 상세는 없다.
- Open-Meteo 무료 한도(분당·일일 호출 제한) 안에서 3도시·10분 주기로만 호출한다.

## 폴더
```
index.html · styles.css · app.js · radar.js · sw.js · manifest.webmanifest
vendor/leaflet/        Leaflet 1.9.4 (오프라인 포함)
icons/                 icon-192 · icon-512 · icon-maskable-512 · apple-touch-icon · favicon
android/               안드로이드 앱(WebView) + 홈 화면 위젯 2종 프로젝트·빌드 스크립트·키스토어 (android/README.md)
release/               빌드된 APK·VERIFY.txt (로컬 산출물, 저장소에는 올리지 않음)
shots/                 검증 스크린샷(390×844)
_verify/               로컬 검증 스크립트·결과(저장소에는 올리지 않음)
```

## 로컬 검증
```bash
LD_LIBRARY_PATH=/workspace/.chromelibs/usr/lib/x86_64-linux-gnu python3 _verify/verify.py
```
정적 서버를 띄우고 모바일 Chromium(390×844, Android UA, KST)으로 실제 API를 호출해 검사한다:
탭/스와이프 전환, 3도시 값(API 실측과 대조), 배경 매칭, 레이더 프레임·타일·마커, 가로 넘침, 콘솔/네트워크 오류 0, 외부 호스트 허용 목록,
홈 화면 추가 배너(힌트·프롬프트·영구 숨김·iOS 안내), 레이더 재생/일시정지/슬라이더, 새로고침 버튼, 오프라인 캐시 표시,
10분 자동 갱신, 5분 경과 후 화면 복귀 갱신, 390×844 스크린샷 캡처까지 수행한다.

## 아이콘
`_verify/make_icons.py`가 SVG를 코드로 그려(해/구름) 1024px 렌더 후 512·192·180·512(maskable)로 줄인다.
