package kr.jbweather.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.lang.reflect.Method;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * 위젯 네이티브 로직(WeatherFetcher 의 파싱 · 강수 분석 · 미세먼지 등급 · 문구)을
 * 실제 Android 기기 없이 JVM 에서 그대로 실행해 검증하는 테스트.
 *  - 같은 소스 파일(WeatherFetcher.java, CitySnapshot.java)을 그대로 컴파일해 쓴다.
 *  - Open-Meteo 실응답으로 실시간 파싱을 확인하고, 합성 JSON 으로 경계 상황을 확인한다.
 * 실행: android/tools/logic-test/run.sh
 */
public class LogicTest {

    static int passed = 0, failed = 0;

    static void check(String name, boolean ok, String detail) {
        if (ok) { passed++; System.out.println("  PASS  " + name + (detail.isEmpty() ? "" : "  → " + detail)); }
        else { failed++; System.out.println("  FAIL  " + name + "  → " + detail); }
    }

    static void eq(String name, Object actual, Object expected) {
        boolean ok = expected == null ? actual == null : expected.equals(actual);
        check(name, ok, "actual=" + actual + (ok ? "" : "  expected=" + expected));
    }

    static String s(Object o) { return o == null ? "(null)" : String.valueOf(o); }

    public static void main(String[] args) throws Exception {
        Method build = WeatherFetcher.class.getDeclaredMethod("buildSnapshot", String.class, String.class, JSONObject.class);
        build.setAccessible(true);
        Method httpGet = WeatherFetcher.class.getDeclaredMethod("httpGet", String.class);
        httpGet.setAccessible(true);
        Method applyAir = WeatherFetcher.class.getDeclaredMethod("applyAir", CitySnapshot.class, JSONObject.class);
        applyAir.setAccessible(true);
        Method dustInfo = WeatherFetcher.class.getDeclaredMethod("dustInfo", CitySnapshot.class, double.class);
        dustInfo.setAccessible(true);
        java.lang.reflect.Field fp = WeatherFetcher.class.getDeclaredField("FORECAST_PARAMS");
        fp.setAccessible(true);
        String forecastParams = (String) fp.get(null);
        java.lang.reflect.Field airBaseF = WeatherFetcher.class.getDeclaredField("AIR_BASE");
        airBaseF.setAccessible(true);
        String airBase = (String) airBaseF.get(null);
        java.lang.reflect.Field forecastBaseF = WeatherFetcher.class.getDeclaredField("FORECAST_BASE");
        forecastBaseF.setAccessible(true);
        String forecastBase = (String) forecastBaseF.get(null);

        // ── 1. 실시간 Open-Meteo 응답 파싱 (네이티브 위젯이 쓰는 바로 그 URL) ──
        System.out.println("[1] 실시간 Open-Meteo 응답 파싱 (위젯과 동일한 URL·파라미터)");
        boolean liveOk = true;
        for (int i = 0; i < WeatherFetcher.KEYS.length; i++) {
            String fUrl = forecastBase + "?latitude=" + WeatherFetcher.LAT[i] + "&longitude=" + WeatherFetcher.LON[i] + "&" + forecastParams;
            String aUrl = airBase + "?latitude=" + WeatherFetcher.LAT[i] + "&longitude=" + WeatherFetcher.LON[i] + "&timezone=Asia%2FSeoul&current=pm10,pm2_5,us_aqi";
            String fJson = (String) httpGet.invoke(null, fUrl);
            JSONObject f = new JSONObject(fJson);
            CitySnapshot snap = (CitySnapshot) build.invoke(null, WeatherFetcher.KEYS[i], WeatherFetcher.NAMES[i], f);
            if (snap == null || !snap.hasTemp) { liveOk = false; System.out.println("  FAIL  live parse " + WeatherFetcher.KEYS[i]); failed++; continue; }
            boolean airOk = false;
            try {
                String aJson = (String) httpGet.invoke(null, aUrl);
                airOk = (Boolean) applyAir.invoke(null, snap, new JSONObject(aJson));
            } catch (Throwable t) { System.out.println("  (대기질 조회 실패: " + t.getMessage() + ")"); }
            String dust = snap.hasDust ? (snap.dustLabel + " PM2.5 " + snap.pm25) : "정보없음";
            System.out.println(String.format(Locale.KOREA,
                    "  LIVE %s(%s): temp=%.1f feels=%.1f code=%d label=%s short=%s icon=%s precip[%s/%s]=%s air=%s",
                    snap.name, snap.key, snap.temp, snap.feels, snap.code, snap.label, snap.shortWord, snap.icon,
                    snap.precipState, s(snap.precipKind), snap.precipLine, dust));
            check("live " + snap.key + " forecast parsed (temp, label, icon, precipLine)",
                    !Double.isNaN(snap.temp) && snap.label != null && !snap.label.isEmpty()
                            && snap.icon != null && !snap.icon.isEmpty() && snap.precipLine != null && !snap.precipLine.isEmpty()
                            && snap.updatedAt == 0,
                    "code=" + snap.code);
            check("live " + snap.key + " air quality", snap.hasDust && !snap.dustLabel.isEmpty(), dust);
        }
        check("live: 3개 도시 모두 파싱", liveOk, "");

        // ── 2. 합성 JSON 경계 검증 ──
        System.out.println("[2] 합성 JSON (강수 시작/종료·문구·미세먼지 등급)");
        // 2-1. 지금 눈 · 06:15 그침
        CitySnapshot s1 = (CitySnapshot) build.invoke(null, "jeonju", "전주", synth("2027-01-01T05:30", -1.2, -4.3, 73, 0.4, 0.0, 0.5, false,
                new double[]{0.12, 0.10, 0.06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 63,
                new double[]{0.5, 0.5, 0.4, 0.3, 0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 63));
        eq("now snow state", s1.precipState, "now");
        eq("now snow kind", s1.precipKind, "snow");
        eq("now snow line", s1.precipLine, "지금 눈 · 06:15 그침");
        eq("temp -1.2 → −1°", WeatherFetcher.fmtTemp(s1.temp), "\u22121°");
        eq("feels -4.3 → −4°", WeatherFetcher.fmtTemp(s1.feels), "\u22124°");
        eq("label 73", s1.label, "눈");
        eq("shortWord 73", s1.shortWord, "눈");
        eq("icon 73 night → snow", s1.icon, "snow");
        eq("isDay false", s1.isDay, false);

        // 2-2. 지금 비가 m15 구간을 넘어 이어짐 → hourly 에서 종료 시각(11:00)
        CitySnapshot s2 = (CitySnapshot) build.invoke(null, "gunsan", "군산", synth("2027-01-01T05:30", 8.4, 6.1, 63, 0.9, 0.9, 0.0, true,
                fill(24, 0.2), 63, new double[]{0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 63));
        eq("now rain state", s2.precipState, "now");
        eq("now rain kind", s2.precipKind, "rain");
        eq("now rain line (hourly 종료 11:00)", s2.precipLine, "지금 비 · 11:00 그침");
        eq("temp 8.4 → 8°", WeatherFetcher.fmtTemp(s2.temp), "8°");

        // 2-3. 곧 눈 시작: 06:00 시작 · 06:45 그침
        CitySnapshot s3 = (CitySnapshot) build.invoke(null, "iksan", "익산", synth("2027-01-01T05:30", -0.4, -3.0, 3, 0.0, 0.0, 0.0, true,
                new double[]{0, 0.01, 0.15, 0.15, 0.15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 73,
                new double[]{0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 3));
        eq("soon snow state", s3.precipState, "soon");
        eq("soon snow kind", s3.precipKind, "snow");
        eq("soon snow line", s3.precipLine, "06:00 눈 시작 · 06:45 그침");

        // 2-4. 비·눈 없음
        CitySnapshot s4 = (CitySnapshot) build.invoke(null, "gunsan", "군산", synth("2027-01-01T14:00", 12.6, 11.2, 1, 0.0, 0.0, 0.0, true,
                fill(24, 0.0), 1, fill(24, 0.0), 0));
        eq("none state", s4.precipState, "none");
        eq("none kind", s4.precipKind, null);
        eq("none line", s4.precipLine, "비·눈 소식 없음");
        eq("icon code1 day → sun", s4.icon, "sun");
        eq("temp 12.6 → 13°", WeatherFetcher.fmtTemp(s4.temp), "13°");

        // 2-5. 자정을 넘기는 '내일' 문구
        CitySnapshot s5 = (CitySnapshot) build.invoke(null, "jeonju", "전주", synth("2027-01-01T23:30", 2.0, 0.2, 3, 0.0, 0.0, 0.0, true,
                new double[]{0, 0, 0.2, 0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 61,
                fill(24, 0.0), 3));
        eq("soon rain next-day state", s5.precipState, "soon");
        eq("soon rain next-day kind", s5.precipKind, "rain");
        eq("soon rain next-day line", s5.precipLine, "내일 00:00 비 시작 · 내일 00:30 그침");

        // 2-6. now + 진눈깨비
        CitySnapshot s6 = (CitySnapshot) build.invoke(null, "iksan", "익산", synth("2027-01-01T09:00", 0.5, -1.8, 66, 0.4, 0.2, 0.3, true,
                new double[]{0.2, 0.15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}, 66,
                fill(24, 0.0), 3));
        eq("now sleet state", s6.precipState, "now");
        eq("now sleet kind", s6.precipKind, "sleet");
        eq("now sleet line", s6.precipLine, "지금 진눈깨비 · 09:30 그침");

        // ── 3. 미세먼지 등급 (웹앱 dustInfo 와 같은 경계값) ──
        System.out.println("[3] 미세먼지 등급 경계 (PM2.5)");
        double[] vals = {10, 15, 15.1, 35, 36, 75, 75.1};
        String[] labels = {"좋음", "좋음", "보통", "보통", "나쁨", "나쁨", "매우나쁨"};
        String[] levels = {"good", "good", "normal", "normal", "bad", "bad", "worst"};
        for (int i = 0; i < vals.length; i++) {
            CitySnapshot t = new CitySnapshot();
            dustInfo.invoke(null, t, vals[i]);
            eq("pm2.5 " + vals[i] + " → " + labels[i], t.dustLabel + "/" + t.dustLevel, labels[i] + "/" + levels[i]);
        }

        // ── 4. 시각 표기 ──
        System.out.println("[4] 기타 문구");
        eq("fmtTemp 0", WeatherFetcher.fmtTemp(0), "0°");
        eq("fmtTemp -0.4", WeatherFetcher.fmtTemp(-0.4), "0°");
        eq("fmtTemp NaN", WeatherFetcher.fmtTemp(Double.NaN), "—");
        eq("condLabel 95", WeatherFetcher.condLabel(95), "뇌우");
        eq("shortWord 3", WeatherFetcher.shortWord(3), "흐림");
        eq("shortWord 2", WeatherFetcher.shortWord(2), "구름 조금");
        eq("hm()", WeatherFetcher.hm("2027-01-01T06:15"), "06:15");
        eq("indexOf jeonju", WeatherFetcher.indexOf("jeonju"), 1);
        eq("indexOf 없음", WeatherFetcher.indexOf("seoul"), -1);

        System.out.println();
        System.out.println("RESULT: passed=" + passed + " failed=" + failed);
        if (failed > 0) System.exit(1);
    }

    static double[] fill(int n, double v) {
        double[] a = new double[n];
        for (int i = 0; i < n; i++) a[i] = v;
        return a;
    }

    /** 합성 Open-Meteo 예보 JSON (minutely_15 24개=6시간, hourly 24개). */
    static JSONObject synth(String curTime, double temp, double feels, int code, double precip, double rain, double snow, boolean isDay,
                            double[] mPrecip, int mCode, double[] hPrecip, int hCode) throws Exception {
        TimeZone kst = TimeZone.getTimeZone("Asia/Seoul");
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.KOREA);
        iso.setTimeZone(kst);
        SimpleDateFormat day = new SimpleDateFormat("yyyy-MM-dd'T'HH':00'", Locale.KOREA);
        day.setTimeZone(kst);
        Date t0 = iso.parse(curTime);
        long base = t0.getTime();

        JSONObject cur = new JSONObject();
        cur.put("time", curTime);
        cur.put("temperature_2m", temp);
        cur.put("apparent_temperature", feels);
        cur.put("weather_code", code);
        cur.put("precipitation", precip);
        cur.put("rain", rain);
        cur.put("snowfall", snow);
        cur.put("is_day", isDay ? 1 : 0);

        JSONArray mt = new JSONArray(), mp = new JSONArray(), mr = new JSONArray(), ms = new JSONArray(), mc = new JSONArray();
        for (int i = 0; i < 24; i++) {
            mt.put(iso.format(new Date(base + i * 15L * 60000L)));
            double p = mPrecip[Math.min(i, mPrecip.length - 1)];
            mp.put(p);
            boolean snowKind = mCode == 71 || mCode == 73 || mCode == 75;
            boolean sleet = mCode == 66 || mCode == 67 || mCode == 56 || mCode == 57;
            mr.put(snowKind ? 0 : (sleet ? p * 0.4 : p));
            ms.put(snowKind ? p : (sleet ? p * 0.5 : 0));
            mc.put(p > 0 ? mCode : -1);
        }
        JSONObject m15 = new JSONObject();
        m15.put("time", mt); m15.put("precipitation", mp); m15.put("rain", mr); m15.put("snowfall", ms); m15.put("weather_code", mc);

        JSONArray ht = new JSONArray(), hp = new JSONArray(), hr = new JSONArray(), hs = new JSONArray(), hc = new JSONArray(), hprob = new JSONArray();
        Date h0 = iso.parse(curTime.substring(0, 13) + ":00");
        long hb = h0.getTime();
        for (int i = 0; i < 24; i++) {
            ht.put(iso.format(new Date(hb + i * 3600000L)));
            double p = hPrecip[Math.min(i, hPrecip.length - 1)];
            hp.put(p);
            boolean snowKind = hCode == 71 || hCode == 73 || hCode == 75;
            hr.put(snowKind ? 0 : p);
            hs.put(snowKind ? p : 0);
            hc.put(p > 0 ? hCode : 3);
            hprob.put(p > 0 ? 80 : 10);
        }
        JSONObject hourly = new JSONObject();
        hourly.put("time", ht); hourly.put("precipitation", hp); hourly.put("rain", hr); hourly.put("snowfall", hs);
        hourly.put("weather_code", hc); hourly.put("precipitation_probability", hprob);

        JSONObject f = new JSONObject();
        f.put("current", cur);
        f.put("minutely_15", m15);
        f.put("hourly", hourly);
        return f;
    }
}
