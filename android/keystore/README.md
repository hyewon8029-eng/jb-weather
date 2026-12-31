# 서명 키 (`jbweather-release.jks`)

- 앱: **혜숙이네기상예보** (`kr.jbweather.app`) — 개인용 사이드로드 앱
- 형식: PKCS12, RSA 2048, 유효기간 10,950일(약 30년)
- alias: `jbweather` / store·key password: `jbweather-release`
- 인증서: `CN=Hyesook Weather, OU=Personal, O=Personal, L=Gunsan, ST=Jeonbuk, C=KR`
- SHA-256: `AC:09:91:10:39:4B:C0:D0:CD:99:AF:E6:38:8E:4D:F5:95:CE:C3:45:9B:75:2F:63:CD:21:C6:3C:C1:A7:3F:3B`

## 왜 저장소에 두나
플레이스토어 배포가 아니라 **같은 폰에 새 버전을 덮어 설치(업데이트)** 하려면 빌드마다 같은 키로 서명해야 한다.
그래서 비밀 값이 아닌 개인용 자체 서명 키로 만들어 저장소에 함께 둔다(비밀번호도 공개 값).

## 주의
- 이 키는 **플레이스토어 업로드 키가 아니다.** 나중에 플레이스토어에 낼 일이 생기면 새 키를 만들어야 한다.
- 이 키·비밀번호는 누구나 볼 수 있으므로, 다른 사람이 같은 서명의 APK 를 만들 수 있다. 공개 배포용으로 쓰지 말 것.
