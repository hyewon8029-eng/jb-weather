package kr.jbweather.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 두 위젯(3도시 한눈에 / 상세)의 RemoteViews 를 캐시된 스냅샷으로 그린다.
 * 여기서는 네트워크를 절대 타지 않는다 — 표시만 담당하고 조회는 WeatherFetcher 가 한다.
 */
final class WidgetRenderer {

    static final String ACTION_REFRESH = "kr.jbweather.app.action.WIDGET_REFRESH";
    static final String ACTION_SET_CITY = "kr.jbweather.app.action.DETAIL_SET_CITY";

    private static final String P_WIDGET_CITY = "widget_city_";

    private static final int[] THREE_CELL = {R.id.cell_gunsan, R.id.cell_jeonju, R.id.cell_iksan};
    private static final int[] THREE_ICON = {R.id.iv_icon_gunsan, R.id.iv_icon_jeonju, R.id.iv_icon_iksan};
    private static final int[] THREE_TEMP = {R.id.tv_temp_gunsan, R.id.tv_temp_jeonju, R.id.tv_temp_iksan};
    private static final int[] THREE_WORD = {R.id.tv_word_gunsan, R.id.tv_word_jeonju, R.id.tv_word_iksan};
    private static final int[] THREE_BADGE_RAIN = {R.id.badge_rain_gunsan, R.id.badge_rain_jeonju, R.id.badge_rain_iksan};
    private static final int[] THREE_BADGE_SNOW = {R.id.badge_snow_gunsan, R.id.badge_snow_jeonju, R.id.badge_snow_iksan};
    private static final int[] THREE_BADGE_SLEET = {R.id.badge_sleet_gunsan, R.id.badge_sleet_jeonju, R.id.badge_sleet_iksan};
    private static final int[] DETAIL_TABS = {R.id.tab_gunsan, R.id.tab_jeonju, R.id.tab_iksan};

    private WidgetRenderer() {}

    // ──────────────────────────────────────────────────────────
    // 위젯 id 목록 · 상세 위젯의 선택 도시
    // ──────────────────────────────────────────────────────────
    static int[] threeCityIds(Context ctx) {
        return AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, ThreeCityWidgetProvider.class));
    }

    static int[] detailIds(Context ctx) {
        return AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, DetailWidgetProvider.class));
    }

    static String getDetailCity(Context ctx, int widgetId) {
        String c = WeatherFetcher.prefs(ctx).getString(P_WIDGET_CITY + widgetId, "gunsan");
        return WeatherFetcher.indexOf(c) >= 0 ? c : "gunsan";
    }

    static void setDetailCity(Context ctx, int widgetId, String city) {
        if (WeatherFetcher.indexOf(city) < 0) return;
        WeatherFetcher.prefs(ctx).edit().putString(P_WIDGET_CITY + widgetId, city).apply();
    }

    // ──────────────────────────────────────────────────────────
    // 갱신 진입점
    // ──────────────────────────────────────────────────────────
    static void updateAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (int id : threeCityIds(ctx)) mgr.updateAppWidget(id, buildThreeCity(ctx, id));
        for (int id : detailIds(ctx)) mgr.updateAppWidget(id, buildDetail(ctx, id));
    }

    static void updateThreeCity(Context ctx, AppWidgetManager mgr, int id) {
        mgr.updateAppWidget(id, buildThreeCity(ctx, id));
    }

    static void updateDetail(Context ctx, AppWidgetManager mgr, int id) {
        mgr.updateAppWidget(id, buildDetail(ctx, id));
    }

    // ──────────────────────────────────────────────────────────
    // 4×1 · 3도시 한눈에
    // ──────────────────────────────────────────────────────────
    static RemoteViews buildThreeCity(Context ctx, int widgetId) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_three_city);
        boolean allNull = true;
        boolean anyFailed = false;
        boolean anyStale = false;
        long newest = 0L;

        for (int i = 0; i < WeatherFetcher.KEYS.length; i++) {
            String key = WeatherFetcher.KEYS[i];
            CitySnapshot snap = WeatherFetcher.getSnapshot(ctx, key);
            if (snap != null) {
                allNull = false;
                if (snap.stale) anyStale = true;
                if (snap.updatedAt > newest) newest = snap.updatedAt;
                bindThreeCell(ctx, rv, i, snap, false);
            } else {
                boolean failed = WeatherFetcher.lastAttemptFailed(ctx, key);
                if (failed) anyFailed = true;
                bindThreeCell(ctx, rv, i, null, failed);
            }
            rv.setOnClickPendingIntent(THREE_CELL[i], openAppPI(ctx, i));
        }

        // 하단 갱신 시각 / 오프라인 표기
        int dim = ctx.getColor(R.color.text_dim);
        int amber = ctx.getColor(R.color.offline_amber);
        if (allNull) {
            if (anyFailed) {
                rv.setTextViewText(R.id.tv_updated, "오프라인 · 인터넷 연결을 확인해 주세요");
                rv.setTextColor(R.id.tv_updated, amber);
            } else {
                rv.setTextViewText(R.id.tv_updated, "날씨 불러오는 중…");
                rv.setTextColor(R.id.tv_updated, dim);
            }
        } else if (anyStale) {
            rv.setTextViewText(R.id.tv_updated, "오프라인 · " + timeHM(newest));
            rv.setTextColor(R.id.tv_updated, amber);
        } else {
            rv.setTextViewText(R.id.tv_updated, timeHM(newest) + " 갱신");
            rv.setTextColor(R.id.tv_updated, dim);
        }

        rv.setOnClickPendingIntent(R.id.btn_refresh, refreshPI(ctx, ThreeCityWidgetProvider.class, widgetId, "three"));
        return rv;
    }

    private static void bindThreeCell(Context ctx, RemoteViews rv, int i, CitySnapshot snap, boolean failed) {
        if (snap == null) {
            rv.setTextViewText(THREE_TEMP[i], "—");
            rv.setTextViewText(THREE_WORD[i], failed ? "오프라인" : "불러오는 중");
            rv.setTextColor(THREE_WORD[i], failed ? ctx.getColor(R.color.offline_amber) : ctx.getColor(R.color.text_dim));
            rv.setImageViewResource(THREE_ICON[i], R.drawable.ic_w_unknown);
            rv.setViewVisibility(THREE_BADGE_RAIN[i], android.view.View.GONE);
            rv.setViewVisibility(THREE_BADGE_SNOW[i], android.view.View.GONE);
            rv.setViewVisibility(THREE_BADGE_SLEET[i], android.view.View.GONE);
            return;
        }
        rv.setTextViewText(THREE_TEMP[i], WeatherFetcher.fmtTemp(snap.temp));
        rv.setTextViewText(THREE_WORD[i], snap.shortWord);
        rv.setTextColor(THREE_WORD[i], ctx.getColor(R.color.text_secondary));
        rv.setImageViewResource(THREE_ICON[i], iconRes(snap.icon));
        boolean active = "now".equals(snap.precipState) || "soon".equals(snap.precipState);
        rv.setViewVisibility(THREE_BADGE_RAIN[i], active && "rain".equals(snap.precipKind) ? android.view.View.VISIBLE : android.view.View.GONE);
        rv.setViewVisibility(THREE_BADGE_SNOW[i], active && "snow".equals(snap.precipKind) ? android.view.View.VISIBLE : android.view.View.GONE);
        rv.setViewVisibility(THREE_BADGE_SLEET[i], active && "sleet".equals(snap.precipKind) ? android.view.View.VISIBLE : android.view.View.GONE);
    }

    // ──────────────────────────────────────────────────────────
    // 4×2 · 상세 (선택 도시)
    // ──────────────────────────────────────────────────────────
    static RemoteViews buildDetail(Context ctx, int widgetId) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_detail);
        String city = getDetailCity(ctx, widgetId);
        int ci = WeatherFetcher.indexOf(city);
        if (ci < 0) ci = 0;
        String key = WeatherFetcher.KEYS[ci];

        // 상단 도시 탭 (군산 | 전주 | 익산)
        for (int i = 0; i < DETAIL_TABS.length; i++) {
            boolean on = (i == ci);
            rv.setInt(DETAIL_TABS[i], "setBackgroundResource", on ? R.drawable.bg_tab_on : R.drawable.bg_tab_off);
            rv.setTextColor(DETAIL_TABS[i], ctx.getColor(on ? R.color.text_primary : R.color.text_dim));
            rv.setOnClickPendingIntent(DETAIL_TABS[i], setCityPI(ctx, widgetId, WeatherFetcher.KEYS[i], i));
        }
        rv.setOnClickPendingIntent(R.id.detail_root, openAppPI(ctx, ci));
        rv.setOnClickPendingIntent(R.id.btn_refresh_detail, refreshPI(ctx, DetailWidgetProvider.class, widgetId, "detail"));

        CitySnapshot snap = WeatherFetcher.getSnapshot(ctx, key);
        boolean failed = snap == null && WeatherFetcher.lastAttemptFailed(ctx, key);

        if (snap != null) {
            rv.setTextViewText(R.id.tv_detail_temp, WeatherFetcher.fmtTemp(snap.temp));
            rv.setTextViewText(R.id.tv_detail_feels, snap.hasFeels ? "체감 " + WeatherFetcher.fmtTemp(snap.feels) : "체감 —");
            rv.setTextViewText(R.id.tv_detail_word, snap.label);
            rv.setImageViewResource(R.id.iv_detail_icon, detailIconRes(snap.icon));

            boolean active = "now".equals(snap.precipState) || "soon".equals(snap.precipState);
            rv.setTextViewText(R.id.tv_detail_precip, snap.precipLine);
            rv.setTextColor(R.id.tv_detail_precip, ctx.getColor(active ? R.color.precip_active : R.color.text_muted));

            if (snap.hasDust && !snap.dustLabel.isEmpty()) {
                String pm = Double.isNaN(snap.pm25) ? "" : " · PM2.5 " + Math.round(snap.pm25) + "㎍/㎥";
                rv.setTextViewText(R.id.tv_detail_dust, "미세먼지 " + snap.dustLabel + pm);
                rv.setTextColor(R.id.tv_detail_dust, ctx.getColor(dustColor(snap.dustLevel)));
            } else {
                rv.setTextViewText(R.id.tv_detail_dust, "미세먼지 정보 없음");
                rv.setTextColor(R.id.tv_detail_dust, ctx.getColor(R.color.text_dim));
            }

            if (snap.stale) {
                rv.setTextViewText(R.id.tv_detail_updated, "오프라인 · " + timeHM(snap.updatedAt));
                rv.setTextColor(R.id.tv_detail_updated, ctx.getColor(R.color.offline_amber));
            } else {
                rv.setTextViewText(R.id.tv_detail_updated, timeHM(snap.updatedAt) + " 갱신");
                rv.setTextColor(R.id.tv_detail_updated, ctx.getColor(R.color.text_dim));
            }
        } else {
            rv.setTextViewText(R.id.tv_detail_temp, "—");
            rv.setTextViewText(R.id.tv_detail_feels, "체감 —");
            rv.setTextViewText(R.id.tv_detail_word, failed ? "오프라인" : "불러오는 중…");
            rv.setTextColor(R.id.tv_detail_word, ctx.getColor(failed ? R.color.offline_amber : R.color.text_dim));
            rv.setImageViewResource(R.id.iv_detail_icon, R.drawable.ic_wd_unknown);
            rv.setTextViewText(R.id.tv_detail_precip, failed ? "인터넷 연결을 확인해 주세요" : "날씨를 불러오는 중…");
            rv.setTextColor(R.id.tv_detail_precip, ctx.getColor(failed ? R.color.offline_amber : R.color.text_dim));
            rv.setTextViewText(R.id.tv_detail_dust, "미세먼지 —");
            rv.setTextColor(R.id.tv_detail_dust, ctx.getColor(R.color.text_dim));
            rv.setTextViewText(R.id.tv_detail_updated, failed ? "오프라인" : "불러오는 중…");
            rv.setTextColor(R.id.tv_detail_updated, ctx.getColor(failed ? R.color.offline_amber : R.color.text_dim));
        }
        return rv;
    }

    // ──────────────────────────────────────────────────────────
    // PendingIntent
    // ──────────────────────────────────────────────────────────
    /** 위젯의 도시 칸을 누르면 그 도시로 앱이 열린다. */
    private static PendingIntent openAppPI(Context ctx, int cityIdx) {
        String key = WeatherFetcher.KEYS[cityIdx];
        Intent i = new Intent(ctx, MainActivity.class);
        i.setAction("kr.jbweather.app.action.OPEN_" + key);
        i.setData(Uri.parse("jbweather://open?city=" + key));
        i.putExtra(MainActivity.EXTRA_CITY, key);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, 1000 + cityIdx, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 새로고침 버튼 → 해당 위젯의 Provider 로 브로드캐스트. */
    private static PendingIntent refreshPI(Context ctx, Class<?> provider, int widgetId, String tag) {
        Intent i = new Intent(ctx, provider);
        i.setAction(ACTION_REFRESH);
        i.setData(Uri.parse("jbweather://widget/" + tag + "/" + widgetId + "/refresh"));
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        return PendingIntent.getBroadcast(ctx, 2100 + (widgetId % 100000), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 상세 위젯 도시 탭 → 선택 도시 저장 + 그 도시만 조회. */
    private static PendingIntent setCityPI(Context ctx, int widgetId, String city, int cityIdx) {
        Intent i = new Intent(ctx, DetailWidgetProvider.class);
        i.setAction(ACTION_SET_CITY);
        i.setData(Uri.parse("jbweather://widget/detail/" + widgetId + "/city/" + city));
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.putExtra(MainActivity.EXTRA_CITY, city);
        return PendingIntent.getBroadcast(ctx, 2300 + (widgetId % 100000) * 4 + cityIdx, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ──────────────────────────────────────────────────────────
    // 아이콘 · 색
    // ──────────────────────────────────────────────────────────
    static int iconRes(String icon) {
        if ("sun".equals(icon)) return R.drawable.ic_w_sun;
        if ("moon".equals(icon)) return R.drawable.ic_w_moon;
        if ("partly".equals(icon)) return R.drawable.ic_w_partly;
        if ("partly-night".equals(icon)) return R.drawable.ic_w_partly_night;
        if ("cloud".equals(icon)) return R.drawable.ic_w_cloudy;
        if ("fog".equals(icon)) return R.drawable.ic_w_fog;
        if ("drizzle".equals(icon)) return R.drawable.ic_w_drizzle;
        if ("rain".equals(icon)) return R.drawable.ic_w_rain;
        if ("snow".equals(icon)) return R.drawable.ic_w_snow;
        if ("sleet".equals(icon)) return R.drawable.ic_w_sleet;
        if ("thunder".equals(icon)) return R.drawable.ic_w_thunder;
        return R.drawable.ic_w_unknown;
    }

    static int detailIconRes(String icon) {
        if ("sun".equals(icon)) return R.drawable.ic_wd_sun;
        if ("moon".equals(icon)) return R.drawable.ic_wd_moon;
        if ("partly".equals(icon)) return R.drawable.ic_wd_partly;
        if ("partly-night".equals(icon)) return R.drawable.ic_wd_partly_night;
        if ("cloud".equals(icon)) return R.drawable.ic_wd_cloudy;
        if ("fog".equals(icon)) return R.drawable.ic_wd_fog;
        if ("drizzle".equals(icon)) return R.drawable.ic_wd_drizzle;
        if ("rain".equals(icon)) return R.drawable.ic_wd_rain;
        if ("snow".equals(icon)) return R.drawable.ic_wd_snow;
        if ("sleet".equals(icon)) return R.drawable.ic_wd_sleet;
        if ("thunder".equals(icon)) return R.drawable.ic_wd_thunder;
        return R.drawable.ic_wd_unknown;
    }

    private static int dustColor(String level) {
        if ("good".equals(level)) return R.color.dust_good;
        if ("normal".equals(level)) return R.color.dust_normal;
        if ("bad".equals(level)) return R.color.dust_bad;
        if ("worst".equals(level)) return R.color.dust_worst;
        return R.color.text_dim;
    }

    static String timeHM(long ms) {
        return new SimpleDateFormat("HH:mm", Locale.KOREA).format(new Date(ms));
    }
}
