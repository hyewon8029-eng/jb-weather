package kr.jbweather.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 홈 화면 위젯용 네이티브 날씨 조회기.
 * 웹앱(app.js)과 같은 Open-Meteo API·같은 기준(강수 판정 임계값, 미세먼지 등급, 문구)을 쓴다.
 * 네트워크는 반드시 백그라운드 ExecutorService 스레드에서만 호출한다.
 */
final class WeatherFetcher {

    interface Callback {
        /** okCount: 이번에 새로 받아온 도시 수, total: 시도한 도시 수 */
        void onComplete(int okCount, int total);
    }

    static final String[] KEYS = {"gunsan", "jeonju", "iksan"};
    static final String[] NAMES = {"군산", "전주", "익산"};
    static final double[] LAT = {35.9677, 35.8242, 35.9483};
    static final double[] LON = {126.7366, 127.1480, 126.9578};

    static final String PREFS = "jbw_widget_cache";
    private static final String P_SNAP = "snap_";
    private static final String P_FAIL = "fail_";
    private static final String P_OK = "ok_";

    private static final String FORECAST_BASE = "https://api.open-meteo.com/v1/forecast";
    private static final String AIR_BASE = "https://air-quality-api.open-meteo.com/v1/air-quality";
    private static final String FORECAST_PARAMS =
            "timezone=Asia%2FSeoul"
                    + "&current=temperature_2m,apparent_temperature,precipitation,rain,snowfall,weather_code,is_day"
                    + "&minutely_15=precipitation,rain,snowfall,weather_code"
                    + "&hourly=precipitation,rain,snowfall,precipitation_probability,weather_code"
                    + "&forecast_days=2"
                    + "&forecast_hours=24"
                    + "&forecast_minutely_15=24";

    private static final ExecutorService EXEC = Executors.newFixedThreadPool(3);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private WeatherFetcher() {}

    static int indexOf(String key) {
        if (key == null) return -1;
        for (int i = 0; i < KEYS.length; i++) if (KEYS[i].equals(key)) return i;
        return -1;
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 저장된 스냅샷. 한 번도 받아온 적이 없으면 null. */
    static CitySnapshot getSnapshot(Context ctx, String key) {
        String raw = prefs(ctx).getString(P_SNAP + key, null);
        CitySnapshot s = CitySnapshot.fromJson(raw);
        if (s != null && (s.key == null || s.key.isEmpty())) s.key = key;
        return s;
    }

    /** 이 도시의 마지막 갱신이 실패했는지(오프라인 등). 성공하면 지워진다. */
    static boolean lastAttemptFailed(Context ctx, String key) {
        return prefs(ctx).getBoolean(P_FAIL + key, false);
    }

    static long lastSuccessAt(Context ctx, String key) {
        return prefs(ctx).getLong(P_OK + key, 0L);
    }

    /**
     * 지정한 도시들의 날씨를 백그라운드에서 새로 받아 캐시에 저장한 뒤 메인 스레드로 콜백한다.
     * keys 가 null 이거나 비면 3개 도시 전부.
     */
    static void refresh(Context context, String[] keys, final Callback cb) {
        final Context app = context.getApplicationContext();
        final String[] list;
        if (keys == null || keys.length == 0) list = KEYS.clone(); else list = keys.clone();
        if (list.length == 0) {
            MAIN.post(new Runnable() { @Override public void run() { if (cb != null) cb.onComplete(0, 0); } });
            return;
        }
        // 도시별로 스레드 풀(3개)에 나눠 동시에 조회한다 — 브로드캐스트 제한 시간(≈10초) 안에 끝나도록.
        final java.util.concurrent.atomic.AtomicInteger remaining = new java.util.concurrent.atomic.AtomicInteger(list.length);
        final java.util.concurrent.atomic.AtomicInteger okCount = new java.util.concurrent.atomic.AtomicInteger(0);
        for (final String k : list) {
            EXEC.execute(new Runnable() {
                @Override public void run() {
                    try {
                        if (fetchCity(app, k)) okCount.incrementAndGet();
                    } catch (Throwable t) {
                        markFailed(app, k);
                    } finally {
                        if (remaining.decrementAndGet() == 0) {
                            final int ok = okCount.get();
                            final int total = list.length;
                            MAIN.post(new Runnable() {
                                @Override public void run() {
                                    if (cb != null) cb.onComplete(ok, total);
                                }
                            });
                        }
                    }
                }
            });
        }
    }

    private static void markFailed(Context app, String key) {
        prefs(app).edit()
                .putBoolean(P_FAIL + key, true)
                .apply();
        // 직전 캐시가 있으면 그대로 두되 '오프라인(예전 자료)' 표시로 바꿔 저장한다.
        CitySnapshot old = getSnapshot(app, key);
        if (old != null && !old.stale) {
            old.stale = true;
            prefs(app).edit().putString(P_SNAP + key, old.toJson().toString()).apply();
        }
    }

    /** 도시 1곳의 예보(+대기질)를 받아 스냅샷을 저장한다. 예보를 못 받으면 false. */
    private static boolean fetchCity(Context app, String key) {
        int idx = indexOf(key);
        if (idx < 0) return false;
        String forecastJson;
        try {
            forecastJson = httpGet(FORECAST_BASE + "?latitude=" + LAT[idx] + "&longitude=" + LON[idx] + "&" + FORECAST_PARAMS);
        } catch (Throwable t) {
            markFailed(app, key);
            return false;
        }
        CitySnapshot snap;
        try {
            snap = buildSnapshot(key, NAMES[idx], new JSONObject(forecastJson));
        } catch (Throwable t) {
            markFailed(app, key);
            return false;
        }
        if (snap == null || !snap.hasTemp) {
            markFailed(app, key);
            return false;
        }
        // 대기질(PM2.5) — 실패해도 예보는 그대로 살리고, 이전 값이 있으면 유지한다.
        boolean airOk = false;
        try {
            String airJson = httpGet(AIR_BASE + "?latitude=" + LAT[idx] + "&longitude=" + LON[idx]
                    + "&timezone=Asia%2FSeoul&current=pm10,pm2_5,us_aqi");
            airOk = applyAir(snap, new JSONObject(airJson));
        } catch (Throwable t) {
            airOk = false;
        }
        if (!airOk) {
            CitySnapshot old = getSnapshot(app, key);
            if (old != null && old.hasDust) {
                snap.hasDust = true;
                snap.pm25 = old.pm25;
                snap.pm10 = old.pm10;
                snap.dustLabel = old.dustLabel;
                snap.dustLevel = old.dustLevel;
            }
        }
        snap.updatedAt = System.currentTimeMillis();
        snap.stale = false;
        long now = System.currentTimeMillis();
        prefs(app).edit()
                .putString(P_SNAP + key, snap.toJson().toString())
                .putBoolean(P_FAIL + key, false)
                .putLong(P_OK + key, now)
                .apply();
        return true;
    }

    // ──────────────────────────────────────────────────────────
    // HTTP
    // ──────────────────────────────────────────────────────────
    private static String httpGet(String urlStr) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(7000);
            conn.setRequestMethod("GET");
            conn.setUseCaches(false);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "HyesookWeatherApp/1.0.0 (Android; personal home-screen widget)");
            int code = conn.getResponseCode();
            if (code != 200) throw new java.io.IOException("HTTP " + code);
            InputStream in = conn.getInputStream();
            try {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
                return new String(bos.toByteArray(), StandardCharsets.UTF_8);
            } finally {
                in.close();
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // ──────────────────────────────────────────────────────────
    // 대기질
    // ──────────────────────────────────────────────────────────
    private static boolean applyAir(CitySnapshot snap, JSONObject air) {
        JSONObject cur = air.optJSONObject("current");
        if (cur == null) return false;
        double pm25 = optDouble(cur, "pm2_5");
        double pm10 = optDouble(cur, "pm10");
        if (Double.isNaN(pm25) && Double.isNaN(pm10)) return false;
        snap.hasDust = true;
        snap.pm25 = pm25;
        snap.pm10 = pm10;
        if (!Double.isNaN(pm25)) {
            dustInfo(snap, pm25);
        } else {
            snap.dustLabel = "";
            snap.dustLevel = "";
        }
        return true;
    }

    /** 웹앱 dustInfo 와 같은 기준 (PM2.5 ㎍/㎥). */
    private static void dustInfo(CitySnapshot snap, double pm25) {
        if (pm25 <= 15) { snap.dustLabel = "좋음"; snap.dustLevel = "good"; }
        else if (pm25 <= 35) { snap.dustLabel = "보통"; snap.dustLevel = "normal"; }
        else if (pm25 <= 75) { snap.dustLabel = "나쁨"; snap.dustLevel = "bad"; }
        else { snap.dustLabel = "매우나쁨"; snap.dustLevel = "worst"; }
    }

    // ──────────────────────────────────────────────────────────
    // 예보 해석
    // ──────────────────────────────────────────────────────────
    private static final class Fc {
        String curTime = "";
        double curPrecip, curRain, curSnow;
        int curCode = -1;
        double curTemp = Double.NaN;
        double curFeels = Double.NaN;
        boolean isDay = true;

        String[] hTime = new String[0];
        double[] hPrecip = new double[0], hRain = new double[0], hSnow = new double[0], hProb = new double[0];
        int[] hCode = new int[0];
        int hn = 0;

        boolean hasM = false;
        String[] mTime = new String[0];
        double[] mPrecip = new double[0], mRain = new double[0], mSnow = new double[0];
        int[] mCode = new int[0];
        int mn = 0;
    }

    private static CitySnapshot buildSnapshot(String key, String name, JSONObject f) {
        JSONObject cur = f.optJSONObject("current");
        if (cur == null) return null;
        Fc d = new Fc();
        d.curTime = cur.optString("time", "");
        d.curTemp = optDouble(cur, "temperature_2m");
        d.curFeels = optDouble(cur, "apparent_temperature");
        d.curPrecip = nz(optDouble(cur, "precipitation"));
        d.curRain = nz(optDouble(cur, "rain"));
        d.curSnow = nz(optDouble(cur, "snowfall"));
        d.curCode = optCode(cur, "weather_code");
        d.isDay = optInt(cur, "is_day", 1) == 1;

        JSONObject hourly = f.optJSONObject("hourly");
        if (hourly != null) {
            d.hTime = strArr(hourly, "time");
            d.hPrecip = dblArr(hourly, "precipitation");
            d.hRain = dblArr(hourly, "rain");
            d.hSnow = dblArr(hourly, "snowfall");
            d.hProb = dblArr(hourly, "precipitation_probability");
            d.hCode = codeArr(hourly, "weather_code");
            d.hn = Math.min(d.hTime.length, Math.min(d.hPrecip.length, Math.min(d.hRain.length,
                    Math.min(d.hSnow.length, Math.min(d.hCode.length, 48)))));
        }
        JSONObject m15 = f.optJSONObject("minutely_15");
        if (m15 != null) {
            String[] mt = strArr(m15, "time");
            if (mt.length > 0) {
                d.hasM = true;
                d.mTime = mt;
                d.mPrecip = dblArr(m15, "precipitation");
                d.mRain = dblArr(m15, "rain");
                d.mSnow = dblArr(m15, "snowfall");
                d.mCode = codeArr(m15, "weather_code");
                d.mn = Math.min(mt.length, Math.min(d.mPrecip.length, Math.min(d.mRain.length,
                        Math.min(d.mSnow.length, d.mCode.length))));
            }
        }

        CitySnapshot s = new CitySnapshot();
        s.key = key;
        s.name = name;
        s.code = d.curCode;
        s.isDay = d.isDay;
        s.hasTemp = !Double.isNaN(d.curTemp);
        s.temp = d.curTemp;
        s.hasFeels = !Double.isNaN(d.curFeels);
        s.feels = d.curFeels;
        s.label = condLabel(d.curCode);
        s.shortWord = shortWord(d.curCode);
        s.icon = iconForCode(d.curCode, d.isDay);
        Precip p = analyzePrecip(d);
        s.precipState = p.state;
        s.precipKind = p.kind;
        s.precipLine = p.line;
        s.stale = false;
        return s;
    }

    /** 웹앱과 같은 WMO 날씨 코드 문구. */
    static String condLabel(int code) {
        switch (code) {
            case 0: return "맑음";
            case 1: return "대체로 맑음";
            case 2: return "구름 조금";
            case 3: return "흐림";
            case 45: return "안개";
            case 48: return "짙은 안개";
            case 51: return "약한 이슬비";
            case 53: return "이슬비";
            case 55: return "짙은 이슬비";
            case 56: return "어는 이슬비";
            case 57: return "짙은 어는 이슬비";
            case 61: return "약한 비";
            case 63: return "비";
            case 65: return "강한 비";
            case 66: return "어는 비";
            case 67: return "짙은 어는 비";
            case 71: return "약한 눈";
            case 73: return "눈";
            case 75: return "강한 눈";
            case 77: return "싸락눈";
            case 80: return "약한 소나기";
            case 81: return "소나기";
            case 82: return "강한 소나기";
            case 85: return "약한 눈 소나기";
            case 86: return "강한 눈 소나기";
            case 95: return "뇌우";
            case 96: return "우박 동반 뇌우";
            case 99: return "강한 우박 동반 뇌우";
            default: return "날씨";
        }
    }

    /** 4×1 위젯용 한 단어 요약. */
    static String shortWord(int code) {
        switch (code) {
            case 0: case 1: return "맑음";
            case 2: return "구름 조금";
            case 3: return "흐림";
            case 45: case 48: return "안개";
            case 51: case 53: case 55: case 56: case 57: return "이슬비";
            case 61: case 63: case 65: case 66: case 67: return "비";
            case 71: case 73: case 75: case 77: return "눈";
            case 80: case 81: case 82: return "소나기";
            case 85: case 86: return "눈 소나기";
            case 95: case 96: case 99: return "뇌우";
            default: return "날씨";
        }
    }

    static String iconForCode(int code, boolean isDay) {
        boolean night = !isDay;
        if (code == 0 || code == 1) return night ? "moon" : "sun";
        if (code == 2) return night ? "partly-night" : "partly";
        if (code == 3) return "cloud";
        if (code == 45 || code == 48) return "fog";
        if (code == 56 || code == 57 || code == 66 || code == 67) return "sleet";
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "snow";
        if (code >= 51 && code <= 55) return "drizzle";
        if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return "rain";
        if (code >= 95) return "thunder";
        return night ? "partly-night" : "partly";
    }

    // ──────────────────────────────────────────────────────────
    // 비/눈 시작·종료 예측 (웹앱 analyzePrecip 축약판 · 같은 임계값)
    // ──────────────────────────────────────────────────────────
    private static final class Precip {
        String state = "none";
        String kind = null;
        String line = "비·눈 소식 없음";
    }

    private static String kindFromCode(int code) {
        if (code < 0) return null;
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "snow";
        if (code == 56 || code == 57 || code == 66 || code == 67) return "sleet";
        if ((code >= 51 && code <= 55) || (code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return "rain";
        if (code >= 95) return "rain";
        return null;
    }

    private static String kindFrom(double rain, double snow, int code) {
        if (snow > 0 && rain > 0) return "sleet";
        if (snow > 0) return "snow";
        if (rain > 0) return "rain";
        return kindFromCode(code);
    }

    private static String kindWord(String kind) {
        if ("snow".equals(kind)) return "눈";
        if ("sleet".equals(kind)) return "진눈깨비";
        if ("rain".equals(kind)) return "비";
        return "비";
    }

    private static double at(double[] a, int i) {
        if (a == null || i < 0 || i >= a.length) return 0;
        return Double.isNaN(a[i]) ? 0 : a[i];
    }

    private static int at(int[] a, int i, int dflt) {
        if (a == null || i < 0 || i >= a.length) return dflt;
        return a[i];
    }

    private static String at(String[] a, int i) {
        if (a == null || i < 0 || i >= a.length) return "";
        return a[i] == null ? "" : a[i];
    }

    private static double hAmt(Fc f, int i) { return at(f.hPrecip, i); }
    private static double hProb(Fc f, int i) { return at(f.hProb, i); }
    private static String hKind(Fc f, int i) { return kindFrom(at(f.hRain, i), at(f.hSnow, i), at(f.hCode, i, -1)); }
    private static boolean hWet(Fc f, int i) {
        double amt = hAmt(f, i);
        return amt >= 0.1 || (hKind(f, i) != null && amt >= 0.05);
    }
    private static double mAmt(Fc f, int i) { return f.hasM ? at(f.mPrecip, i) : 0; }
    private static String mKind(Fc f, int i) {
        if (!f.hasM) return null;
        return kindFrom(at(f.mRain, i), at(f.mSnow, i), at(f.mCode, i, -1));
    }
    /** 이어지는 약한 눈·비까지 포함 (>=0.02) */
    private static boolean mWet(Fc f, int i) { return f.hasM && mAmt(f, i) >= 0.02; }
    /** 새로 시작으로 볼 만한 양 (>=0.05) */
    private static boolean mStarts(Fc f, int i) { return f.hasM && mAmt(f, i) >= 0.05; }

    private static Precip analyzePrecip(Fc f) {
        Precip p = new Precip();
        String today = f.curTime.length() >= 10 ? f.curTime.substring(0, 10) : "";
        int hn = f.hn;

        // 1) 지금 내리는 중인가?
        String curKind = null;
        if (f.curPrecip >= 0.05) curKind = kindFrom(f.curRain, f.curSnow, f.curCode);
        else if (kindFromCode(f.curCode) != null) curKind = kindFrom(f.curRain, f.curSnow, f.curCode);
        if (curKind == null && f.hasM && f.mn > 0 && mStarts(f, 0)) {
            curKind = mKind(f, 0);
            if (curKind == null) curKind = "rain";
        }

        if (curKind != null) {
            String endIso = null;
            if (f.hasM && f.mn > 0) {
                int i = 0;
                while (i < f.mn && mWet(f, i)) i++;
                if (i < f.mn) {
                    endIso = at(f.mTime, i);
                } else {
                    String lastM = at(f.mTime, f.mn - 1);
                    String afterHour = (lastM.length() >= 13 ? lastM.substring(0, 13) : lastM) + ":00";
                    for (int j = 0; j < hn; j++) {
                        if (at(f.hTime, j).compareTo(afterHour) < 0) continue;
                        if (!hWet(f, j)) { endIso = at(f.hTime, j); break; }
                    }
                }
            } else {
                for (int k = 1; k < hn; k++) {
                    if (!hWet(f, k)) { endIso = at(f.hTime, k); break; }
                }
            }
            String word = kindWord(curKind);
            p.state = "now";
            p.kind = curKind;
            if (endIso != null && endIso.length() >= 16) {
                p.line = "지금 " + word + " · " + dayPrefix(endIso, today) + hm(endIso) + " 그침";
            } else {
                p.line = "지금 " + word + " · 종료 불확실";
            }
            return p;
        }

        // 2) 곧 시작하나?
        String startIso = null;
        String startKind = null;
        int startIdx = -1;
        boolean startFromM = false;
        if (f.hasM && f.mn > 0) {
            for (int a = 0; a < f.mn; a++) {
                if (mStarts(f, a)) {
                    startIso = at(f.mTime, a);
                    startKind = mKind(f, a);
                    if (startKind == null) startKind = "rain";
                    startIdx = a;
                    startFromM = true;
                    break;
                }
            }
        }
        if (startIso == null) {
            for (int b = 1; b < hn; b++) {
                String kc = kindFromCode(at(f.hCode, b, -1));
                if (hAmt(f, b) >= 0.1 || (hProb(f, b) >= 50 && kc != null)) {
                    startIso = at(f.hTime, b);
                    String kk = hKind(f, b);
                    startKind = kk != null ? kk : (kc != null ? kc : "rain");
                    startIdx = b;
                    startFromM = false;
                    break;
                }
            }
        }
        if (startIso == null) {
            p.state = "none";
            p.kind = null;
            p.line = "비·눈 소식 없음";
            return p;
        }

        String endIso2 = null;
        if (startFromM) {
            int e2 = startIdx;
            while (e2 < f.mn && mWet(f, e2)) e2++;
            if (e2 < f.mn) {
                endIso2 = at(f.mTime, e2);
            } else {
                String lastM = at(f.mTime, f.mn - 1);
                String afterHour2 = (lastM.length() >= 13 ? lastM.substring(0, 13) : lastM) + ":00";
                for (int k = 0; k < hn; k++) {
                    if (at(f.hTime, k).compareTo(afterHour2) < 0) continue;
                    if (!hWet(f, k)) { endIso2 = at(f.hTime, k); break; }
                }
            }
        } else {
            int e3 = startIdx;
            while (e3 < hn && hWet(f, e3)) e3++;
            if (e3 < hn) endIso2 = at(f.hTime, e3);
        }

        String word2 = kindWord(startKind);
        p.state = "soon";
        p.kind = startKind;
        if (startIso.length() >= 16) {
            String line = dayPrefix(startIso, today) + hm(startIso) + " " + word2 + " 시작";
            if (endIso2 != null && endIso2.length() >= 16) {
                line += " · " + dayPrefix(endIso2, today) + hm(endIso2) + " 그침";
            }
            p.line = line;
        } else {
            p.line = "곧 " + word2 + " 시작";
        }
        return p;
    }

    // ──────────────────────────────────────────────────────────
    // 시각·문자열 도우미
    // ──────────────────────────────────────────────────────────
    private static String pad2(int n) { return n < 10 ? "0" + n : String.valueOf(n); }

    /** "2027-01-01T06:15" → "06:15" */
    static String hm(String iso) {
        if (iso == null || iso.length() < 16) return "";
        return iso.substring(11, 16);
    }

    private static long isoDateNum(String iso) {
        try {
            int y = Integer.parseInt(iso.substring(0, 4));
            int mo = Integer.parseInt(iso.substring(5, 7));
            int d = Integer.parseInt(iso.substring(8, 10));
            Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            c.clear();
            c.set(y, mo - 1, d);
            return Math.round(c.getTimeInMillis() / 86400000.0);
        } catch (Exception e) {
            return 0;
        }
    }

    /** 오늘이면 "", 내일이면 "내일 ", 그 뒤면 "M월 D일 ". */
    private static String dayPrefix(String iso, String today) {
        if (iso == null || iso.length() < 10 || today == null || today.length() < 10) return "";
        long diff = isoDateNum(iso) - isoDateNum(today);
        if (diff <= 0) return "";
        if (diff == 1) return "내일 ";
        return Integer.parseInt(iso.substring(5, 7)) + "월 " + Integer.parseInt(iso.substring(8, 10)) + "일 ";
    }

    // ──────────────────────────────────────────────────────────
    // JSON 도우미
    // ──────────────────────────────────────────────────────────
    private static double nz(double v) { return Double.isNaN(v) ? 0 : v; }

    private static double optDouble(JSONObject o, String k) {
        if (o == null || !o.has(k) || o.isNull(k)) return Double.NaN;
        try {
            double v = o.getDouble(k);
            return Double.isFinite(v) ? v : Double.NaN;
        } catch (Exception e) {
            return Double.NaN;
        }
    }

    private static int optInt(JSONObject o, String k, int dflt) {
        if (o == null || !o.has(k) || o.isNull(k)) return dflt;
        try { return o.getInt(k); } catch (Exception e) { return dflt; }
    }

    private static int optCode(JSONObject o, String k) {
        if (o == null || !o.has(k) || o.isNull(k)) return -1;
        try { return o.getInt(k); } catch (Exception e) { return -1; }
    }

    private static String[] strArr(JSONObject o, String k) {
        JSONArray a = o.optJSONArray(k);
        if (a == null) return new String[0];
        String[] out = new String[a.length()];
        for (int i = 0; i < a.length(); i++) out[i] = a.isNull(i) ? "" : a.optString(i, "");
        return out;
    }

    private static double[] dblArr(JSONObject o, String k) {
        JSONArray a = o.optJSONArray(k);
        if (a == null) return new double[0];
        double[] out = new double[a.length()];
        for (int i = 0; i < a.length(); i++) {
            if (a.isNull(i)) { out[i] = 0; continue; }
            try { double v = a.getDouble(i); out[i] = Double.isFinite(v) ? v : 0; } catch (Exception e) { out[i] = 0; }
        }
        return out;
    }

    private static int[] codeArr(JSONObject o, String k) {
        JSONArray a = o.optJSONArray(k);
        if (a == null) return new int[0];
        int[] out = new int[a.length()];
        for (int i = 0; i < a.length(); i++) {
            if (a.isNull(i)) { out[i] = -1; continue; }
            try { out[i] = a.getInt(i); } catch (Exception e) { out[i] = -1; }
        }
        return out;
    }

    /** 위젯에 쓸 "3°" / "−2°" 형식. 값이 없으면 "—". */
    static String fmtTemp(double v) {
        if (Double.isNaN(v)) return "—";
        long n = Math.round(v);
        if (n == 0) return "0°";
        if (n < 0) return "\u2212" + (-n) + "°";
        return n + "°";
    }

    static int roundHalf(double v) {
        if (Double.isNaN(v)) return 0;
        return (int) Math.round(v);
    }
}
