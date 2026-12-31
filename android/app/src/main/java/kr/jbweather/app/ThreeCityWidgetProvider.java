package kr.jbweather.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/**
 * 4×1 · 3도시 한눈에 위젯 (군산 · 전주 · 익산).
 * 주기 갱신(30분)과 새로고침 버튼(즉시) 모두 네이티브로 Open-Meteo 를 조회한다.
 */
public class ThreeCityWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        final Context app = context.getApplicationContext();
        for (int id : appWidgetIds) {
            WidgetRenderer.updateThreeCity(app, appWidgetManager, id);
        }
        final PendingResult pr = goAsync();
        WeatherFetcher.refresh(app, WeatherFetcher.KEYS, new WeatherFetcher.Callback() {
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
        if (intent == null || !WidgetRenderer.ACTION_REFRESH.equals(intent.getAction())) return;

        final Context app = context.getApplicationContext();
        final int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        final AppWidgetManager mgr = AppWidgetManager.getInstance(app);
        // 누른 즉시 캐시 화면으로 먼저 반응(로딩 중이면 '불러오는 중' 유지)
        if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            WidgetRenderer.updateThreeCity(app, mgr, widgetId);
        }
        final PendingResult pr = goAsync();
        WeatherFetcher.refresh(app, WeatherFetcher.KEYS, new WeatherFetcher.Callback() {
            @Override public void onComplete(int okCount, int total) {
                try {
                    if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                        WidgetRenderer.updateThreeCity(app, mgr, widgetId);
                    } else {
                        WidgetRenderer.updateAll(app);
                    }
                } finally {
                    if (pr != null) pr.finish();
                }
            }
        });
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        WidgetRenderer.updateThreeCity(context.getApplicationContext(), appWidgetManager, appWidgetId);
    }
}
