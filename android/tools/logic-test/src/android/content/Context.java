package android.content;
/** JVM 로직 테스트용 최소 스텁 (실제 APK 에는 포함되지 않음) */
public class Context {
    public static final int MODE_PRIVATE = 0;
    public Context getApplicationContext() { return this; }
    public SharedPreferences getSharedPreferences(String name, int mode) { return null; }
}
