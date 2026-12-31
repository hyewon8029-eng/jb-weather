package kr.jbweather.app;

import org.json.JSONObject;

/**
 * 위젯이 보여 주는 도시 1곳의 날씨 스냅샷.
 * WeatherFetcher 가 Open-Meteo 응답을 해석해 만들고 SharedPreferences 에 JSON 으로 저장한다.
 */
final class CitySnapshot {
    String key;
    String name;

    /** 마지막으로 날씨를 실제로 받아온 시각(ms). 오프라인이면 마지막 성공 시각 그대로. */
    long updatedAt;
    /** 마지막 갱신 시도가 실패해 예전 자료를 그대로 보여 주는 중이면 true. */
    boolean stale;

    boolean hasTemp;
    double temp;
    boolean hasFeels;
    double feels;
    int code;
    boolean isDay;

    /** 상세 문구 (예: "대체로 맑음"). */
    String label = "";
    /** 4×1 위젯의 한 단어 (예: "맑음", "흐림"). */
    String shortWord = "";
    /** 아이콘 키: sun, moon, partly, partly-night, cloud, fog, drizzle, rain, snow, sleet, thunder. */
    String icon = "cloud";

    /** now / soon / none */
    String precipState = "none";
    /** rain / snow / sleet / null */
    String precipKind;
    /** 위젯용 한 줄 요약 (예: "지금 눈 · 06:15 그침"). */
    String precipLine = "비·눈 소식 없음";

    boolean hasDust;
    double pm25;
    double pm10;
    String dustLabel = "";
    /** good / normal / bad / worst */
    String dustLevel = "";

    JSONObject toJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("key", key);
            o.put("name", name);
            o.put("updatedAt", updatedAt);
            o.put("stale", stale);
            o.put("hasTemp", hasTemp);
            if (hasTemp) o.put("temp", temp);
            o.put("hasFeels", hasFeels);
            if (hasFeels) o.put("feels", feels);
            o.put("code", code);
            o.put("isDay", isDay);
            o.put("label", label);
            o.put("shortWord", shortWord);
            o.put("icon", icon);
            o.put("precipState", precipState);
            if (precipKind != null) o.put("precipKind", precipKind);
            o.put("precipLine", precipLine);
            o.put("hasDust", hasDust);
            if (hasDust) {
                o.put("pm25", pm25);
                o.put("pm10", pm10);
            }
            o.put("dustLabel", dustLabel);
            o.put("dustLevel", dustLevel);
            return o;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static CitySnapshot fromJson(String json) {
        if (json == null) return null;
        try {
            JSONObject o = new JSONObject(json);
            CitySnapshot s = new CitySnapshot();
            s.key = o.optString("key", "");
            s.name = o.optString("name", "");
            s.updatedAt = o.optLong("updatedAt", 0L);
            s.stale = o.optBoolean("stale", false);
            s.hasTemp = o.optBoolean("hasTemp", false);
            s.temp = o.optDouble("temp", Double.NaN);
            s.hasFeels = o.optBoolean("hasFeels", false);
            s.feels = o.optDouble("feels", Double.NaN);
            s.code = o.optInt("code", -1);
            s.isDay = o.optBoolean("isDay", true);
            s.label = o.optString("label", "");
            s.shortWord = o.optString("shortWord", "");
            s.icon = o.optString("icon", "cloud");
            s.precipState = o.optString("precipState", "none");
            s.precipKind = o.has("precipKind") && !o.isNull("precipKind") ? o.optString("precipKind", null) : null;
            s.precipLine = o.optString("precipLine", "");
            s.hasDust = o.optBoolean("hasDust", false);
            s.pm25 = o.optDouble("pm25", Double.NaN);
            s.pm10 = o.optDouble("pm10", Double.NaN);
            s.dustLabel = o.optString("dustLabel", "");
            s.dustLevel = o.optString("dustLevel", "");
            if (s.key == null || s.key.isEmpty()) return null;
            return s;
        } catch (Exception e) {
            return null;
        }
    }
}
