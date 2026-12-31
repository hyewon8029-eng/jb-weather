package android.content;
/** JVM 로직 테스트용 최소 스텁 */
public interface SharedPreferences {
    String getString(String k, String d);
    long getLong(String k, long d);
    boolean getBoolean(String k, boolean d);
    Editor edit();
    interface Editor {
        Editor putString(String k, String v);
        Editor putBoolean(String k, boolean v);
        Editor putLong(String k, long v);
        Editor remove(String k);
        Editor apply();
    }
}
