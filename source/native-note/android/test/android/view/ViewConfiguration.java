package android.view;

/** For the test. */
public class ViewConfiguration {
    public static ViewConfiguration get(Object context) { return new ViewConfiguration(); }
    public static int getLongPressTimeout() { return 400; }
    public int getScaledTouchSlop() { return 15; }
}
