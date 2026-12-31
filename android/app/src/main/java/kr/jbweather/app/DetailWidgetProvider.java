package kr.jbweather.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import java.util.ArrayList;
import java.util.List;

/**
 * 4×2 · 상세 위젯 (선택 도시: 기본 군산, 상단 탭으로 군산|전주|익산 전환·저장).
 */
public class DetailWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        final Context app = context.getApplicationContext();
        List<String> keys = new ArrayList<String>();
        for (int id : appWidgetIds) {
            WidgetRenderer.updateDetail(app, appWidgetManager, id);
            String c = WidgetRenderer.getDetailCity(app, id);
            if (!keys.contains(c)) keys.add(c);
        }
        final PendingResult pr = goAsync();
        WeatherFetcher.refresh(app, keys.isEmpty() ? WeatherFetcher.KEYS : keys.toArray(new String[0]), new WeatherFetcher.Callback() {
            @Override public void onComplete(int okCount, int total) {
                try {
                    WidgetRenderer.updateAll(app);
                } finally {
                    if (pr != null) pr.finish();
                }
            }
        });
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        final Context app = context.getApplicationContext();
        final AppWidgetManager mgr = AppWidgetManager.getInstance(app);
        final int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);

        if (WidgetRenderer.ACTION_REFRESH.equals(action)) {
            // 누른 즉시 캐시 화면으로 먼저 반응
            if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                WidgetRenderer.updateDetail(app, mgr, widgetId);
            }
            final String city = widgetId != AppWidgetManager.INVALID_APPWIDGET_ID ? WidgetRenderer.getDetailCity(app, widgetId) : null;
            final PendingResult pr = goAsync();
            WeatherFetcher.refresh(app, city == null ? null : new String[]{city}, new WeatherFetcher.Callback() {
                @Override public void onComplete(int okCount, int total) {
                    try {
                        if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                            WidgetRenderer.updateDetail(app, mgr, widgetId);
                        } else {
                            WidgetRenderer.updateAll(app);
                        }
                    } finally {
                        if (pr != null) pr.finish();
                    }
                }
            });
        } else if (WidgetRenderer.ACTION_SET_CITY.equals(action)) {
            final String city = intent.getStringExtra(MainActivity.EXTRA_CITY);
            if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID || WeatherFetcher.indexOf(city) < 0) return;
            WidgetRenderer.setDetailCity(app, widgetId, city);
            // 저장한 도시의 캐시로 즉시 갱신(없으면 '불러오는 중'), 곧바로 새로 조회
            WidgetRenderer.updateDetail(app, mgr, widgetId);
            final PendingResult pr = goAsync();
            WeatherFetcher.refresh(app, new String[]{city}, new WeatherFetcher.Callback() {
                @Override public void onComplete(int okCount, int total) {
                    try {
                        WidgetRenderer.updateDetail(app, mgr, widgetId);
                    } finally {
                        if (pr != null) pr.finish();
                    }
                }
            });
        }
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        super.onDeleted(context, appWidgetIds);
        for (int id : appWidgetIds) {
            WeatherFetcher.prefs(context).edit().remove("widget_city_" + id).apply();
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        WidgetRenderer.updateDetail(context.getApplicationContext(), appWidgetManager, appWidgetId);
    }
}
