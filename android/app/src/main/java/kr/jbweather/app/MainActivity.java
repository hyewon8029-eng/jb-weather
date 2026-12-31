package kr.jbweather.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * 혜숙이네기상예보 — 앱 본체.
 * 라이브 웹앱(https://hyewon8029-eng.github.io/jb-weather/)을 WebView 로 띄운다.
 * 웹을 고치면 앱은 재설치 없이 자동 반영되고, 오프라인 첫 실행이면 내장 오프라인 안내 화면으로 폴백한다.
 */
public class MainActivity extends Activity {

    static final String HOME_URL = "https://hyewon8029-eng.github.io/jb-weather/";
    static final String HOME_HOST = "hyewon8029-eng.github.io";
    static final String HOME_PATH_PREFIX = "/jb-weather";
    static final String OFFLINE_URL = "file:///android_asset/www/offline.html";
    static final String EXTRA_CITY = "city";
    static final String APP_VERSION = "1.0.0";

    private static final String PREF_APP = "jbw_app";
    private static final String PREF_HINT_SHOWN = "widget_hint_shown_v1";

    private WebView webView;
    private View splash;
    private boolean splashHidden = false;
    private boolean showingOffline = false;
    private boolean pageReady = false;
    private String pendingCity = null;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        webView = (WebView) findViewById(R.id.webview);
        splash = findViewById(R.id.splash);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);      // android_asset 은 이 설정과 무관하게 로드된다
        s.setAllowContentAccess(false);
        s.setLoadsImagesAutomatically(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " HyesookWeatherApp/" + APP_VERSION);
        webView.setBackgroundColor(getColor(R.color.bg_dark));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setWebViewClient(new AppWebViewClient());

        pendingCity = cityFromIntent(getIntent());
        loadHome();
    }

    // ──────────────────────────────────────────────────────────
    // 진입 · 딥링크 (위젯의 도시 칸 → 그 도시로 열기)
    // ──────────────────────────────────────────────────────────
    private String cityFromIntent(Intent it) {
        if (it == null) return null;
        String c = it.getStringExtra(EXTRA_CITY);
        if (c == null && it.getData() != null) c = it.getData().getQueryParameter("city");
        return WeatherFetcher.indexOf(c) >= 0 ? c : null;
    }

    private void loadHome() {
        showingOffline = false;
        webView.removeJavascriptInterface("OfflineBridge");
        webView.loadUrl(HOME_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String c = cityFromIntent(intent);
        if (c == null) return;
        pendingCity = c;
        if (showingOffline) {
            loadHome();
        } else if (pageReady) {
            final String city = c;
            pendingCity = null;
            ui.postDelayed(new Runnable() {
                @Override public void run() { applyCity(city); }
            }, 120);
        }
    }

    /** 웹앱의 도시 탭을 눌러 해당 도시를 활성화하고, 다음에 열 때도 그 도시로 시작하도록 저장한다. */
    private void applyCity(String city) {
        int idx = WeatherFetcher.indexOf(city);
        if (idx < 0 || webView == null || showingOffline) return;
        String key = WeatherFetcher.KEYS[idx];
        String js = "(function(){try{"
                + "try{localStorage.setItem('jbw.city','" + key + "');}catch(e){}"
                + "var tabs=document.querySelectorAll('#tabs [role=\"tab\"]');"
                + "if(tabs&&tabs.length>" + idx + "){tabs[" + idx + "].click();return 'ok';}"
                + "return 'no-tab';}catch(e){return 'err';}})()";
        webView.evaluateJavascript(js, null);
    }

    // ──────────────────────────────────────────────────────────
    // WebViewClient
    // ──────────────────────────────────────────────────────────
    private class AppWebViewClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null || request.getUrl() == null) return false;
            Uri uri = request.getUrl();
            String scheme = uri.getScheme();
            String host = uri.getHost();
            String path = uri.getPath();
            if ("https".equalsIgnoreCase(scheme) && HOME_HOST.equals(host) && path != null && path.startsWith(HOME_PATH_PREFIX)) {
                return false; // 우리 앱 내부 이동은 WebView 에서
            }
            // 그 밖의 링크(외부 사이트/전화 등)는 기본 브라우저로 넘긴다
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (ActivityNotFoundException ignored) {
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (url != null && url.startsWith(HOME_URL)) {
                showingOffline = false;
                webView.removeJavascriptInterface("OfflineBridge");
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url == null) return;
            if (url.contains("offline.html")) {
                pageReady = false;
                hideSplash();
                return;
            }
            pageReady = true;
            hideSplash();
            if (pendingCity != null) {
                final String c = pendingCity;
                pendingCity = null;
                ui.postDelayed(new Runnable() {
                    @Override public void run() { applyCity(c); }
                }, 300);
            }
            maybeShowWidgetHint();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request != null && request.isForMainFrame()) showOffline();
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            if (request != null && request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 500) {
                showOffline();
            }
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
            handler.cancel(); // 인증서 오류는 절대 무시하지 않는다
        }
    }

    private void showOffline() {
        if (showingOffline) return;
        showingOffline = true;
        pageReady = false;
        webView.addJavascriptInterface(new OfflineBridge(), "OfflineBridge");
        webView.loadUrl(OFFLINE_URL);
        hideSplash();
    }

    private void hideSplash() {
        if (splashHidden || splash == null) return;
        splashHidden = true;
        splash.animate().alpha(0f).setDuration(220).withEndAction(new Runnable() {
            @Override public void run() { if (splash != null) splash.setVisibility(View.GONE); }
        }).start();
    }

    private void maybeShowWidgetHint() {
        if (showingOffline) return;
        final SharedPreferences p = getSharedPreferences(PREF_APP, MODE_PRIVATE);
        if (p.getBoolean(PREF_HINT_SHOWN, false)) return;
        p.edit().putBoolean(PREF_HINT_SHOWN, true).apply();
        ui.postDelayed(new Runnable() {
            @Override public void run() {
                if (isFinishing() || showingOffline) return;
                Toast.makeText(MainActivity.this,
                        "홈 화면을 길게 눌러 위젯에서 ‘혜숙이네기상예보’를 추가할 수 있어요",
                        Toast.LENGTH_LONG).show();
            }
        }, 900);
    }

    /** 오프라인 안내 화면(assets/www/offline.html)의 '다시 시도' 버튼이 부르는 다리. */
    public class OfflineBridge {
        @JavascriptInterface
        public void retry() {
            runOnUiThread(new Runnable() {
                @Override public void run() { loadHome(); }
            });
        }

        @JavascriptInterface
        public String appVersion() {
            return APP_VERSION;
        }
    }

    // ──────────────────────────────────────────────────────────
    // 생명주기
    // ──────────────────────────────────────────────────────────
    @Override
    public void onBackPressed() {
        if (!showingOffline && webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.stopLoading();
            webView.removeJavascriptInterface("OfflineBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
