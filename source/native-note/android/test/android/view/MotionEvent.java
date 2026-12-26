package android.view;

/** For the test: each pointer has an id, a tool, x and y. There is no history. */
public class MotionEvent {
    public static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3,ACTION_POINTER_DOWN=5,ACTION_POINTER_UP=6;
    public static final int TOOL_TYPE_FINGER=1,TOOL_TYPE_STYLUS=2,TOOL_TYPE_ERASER=4,FLAG_CANCELED=32;
    private final int action,index;
    private final long down,time;
    private final float[][] pointers;
    public MotionEvent(int action,int index,long down,long time,float[]... pointers) {
        this.action=action;this.index=index;this.down=down;this.time=time;this.pointers=pointers;
    }
    public int getActionMasked() { return action; }
    public int getActionIndex() { return index; }
    public int getPointerCount() { return pointers.length; }
    public int getPointerId(int i) { return (int)pointers[i][0]; }
    public int findPointerIndex(int id) {
        for(int i=0;i<pointers.length;i++)if(pointers[i][0]==id)return i;
        return -1;
    }
    public int getToolType(int i) { return (int)pointers[i][1]; }
    public float getX() { return getX(0); }
    public float getY() { return getY(0); }
    public float getX(int i) { return pointers[i][2]; }
    public float getY(int i) { return pointers[i][3]; }
    public int getHistorySize() { return 0; }
    public float getHistoricalX(int i,int n) { throw new IndexOutOfBoundsException(); }
    public float getHistoricalY(int i,int n) { throw new IndexOutOfBoundsException(); }
    public long getEventTime() { return time; }
    public long getDownTime() { return down; }
    public int getFlags() { return 0; }
}
