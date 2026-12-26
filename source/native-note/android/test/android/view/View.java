package android.view;

import android.graphics.Canvas;

/** For the test: a view with a size and no window. */
public class View {
    private final ViewParent parent=new ViewParent();
    private int width,height;
    public int redraws;
    public View(Object context) {}
    public void resize(int w,int h) { int oldW=width,oldH=height;width=w;height=h;onSizeChanged(w,h,oldW,oldH); }
    public void show(Canvas canvas) { onDraw(canvas); }
    public void remove() { onDetachedFromWindow(); }
    public final int getWidth() { return width; }
    public final int getHeight() { return height; }
    public final ViewParent getParent() { return parent; }
    public void invalidate() { redraws++; }
    public void postInvalidateOnAnimation() { redraws++; }
    public boolean onTouchEvent(MotionEvent event) { return false; }
    protected void onDraw(Canvas canvas) {}
    protected void onSizeChanged(int w,int h,int oldW,int oldH) {}
    protected void onDetachedFromWindow() {}
}
