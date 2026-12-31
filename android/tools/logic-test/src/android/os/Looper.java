package android.os;
/** JVM 로직 테스트용 최소 스텁 */
public class Looper {
    public static Looper getMainLooper() { return new Looper(); }
}
