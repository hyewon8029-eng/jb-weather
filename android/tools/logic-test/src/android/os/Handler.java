package android.os;
/** JVM 로직 테스트용 최소 스텁: post 는 즉시 실행 */
public class Handler {
    public Handler(Looper looper) {}
    public boolean post(Runnable r) { r.run(); return true; }
}
