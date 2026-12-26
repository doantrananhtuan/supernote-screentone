package android.graphics;

/** For the test. */
public class Paint {
    public static final int ANTI_ALIAS_FLAG=1,FILTER_BITMAP_FLAG=2;
    public enum Cap { BUTT, ROUND, SQUARE }
    public enum Style { FILL, STROKE }
    int color=Color.BLACK;
    float width;
    boolean smooth,round;
    public Paint() {}
    public Paint(int flags) { smooth=(flags&ANTI_ALIAS_FLAG)!=0; }
    public void setColor(int color) { this.color=color; }
    public int getColor() { return color; }
    public void setStrokeWidth(float width) { this.width=width; }
    public void setStrokeCap(Cap cap) { round=cap==Cap.ROUND; }
    public void setStyle(Style style) {}
    public PathEffect setPathEffect(PathEffect effect) { return effect; }
}
