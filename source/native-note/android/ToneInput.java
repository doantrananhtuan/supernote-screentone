package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.graphics.*;
import java.util.ArrayDeque;
import java.util.Arrays;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.*;
import com.facebook.react.uimanager.annotations.ReactProp;

/** A stylus surface inside the Note plugin. Never registers for global pen events. */
public final class ToneInput extends SimpleViewManager<ToneInput.Sheet> {
    @Override public String getName() { return "ToneCInput"; }
    @Override protected Sheet createViewInstance(ThemedReactContext ctx) { return new Sheet(ctx); }
    @ReactProp(name="sheet") public void setSheet(Sheet view,ReadableMap sheet) {
        view.settings=sheet;
        if(sheet==null){view.pending.clear();view.cancel();}
    }
    @ReactProp(name="presented") public void presented(Sheet view,int id) {
        while(!view.pending.isEmpty() && view.pending.peekFirst().id<=id)view.pending.removeFirst();
        view.invalidate();
    }
    /**
     * A stroke that the JS side has not shown yet: what a loop leaves behind, or the way of the brush.
     * The next stroke never waits for it.
     */
    private static final class Lift {
        final int id;
        final TonePicture picture;
        final Path brush;
        Lift(int id,TonePicture picture,Path brush) { this.id=id;this.picture=picture;this.brush=brush; }
    }
    public static final class Sheet extends View {
        private final ThemedReactContext context;
        private final Paint guide=new Paint();
        private final ArrayDeque<Lift> pending=new ArrayDeque<>();
        private int serial;
        private final Path trace=new Path();
        // The options of the next stroke and of the stroke that the pen draws now.
        private ReadableMap settings,down;
        private WritableMap lift;
        private double[] points=new double[512];
        private int pointer=-1,count;
        private float lastX,lastY,brushRadius;
        private final int slop;
        private boolean tap;
        private float tapX,tapY;

        Sheet(ThemedReactContext ctx) {
            super(ctx);
            context=ctx;
            slop=ViewConfiguration.get(ctx).getScaledTouchSlop();
            guide.setStyle(Paint.Style.STROKE);
            guide.setColor(Color.BLACK);
            guide.setStrokeWidth(2);
            guide.setPathEffect(new DashPathEffect(new float[]{10,7},0));
        }
        private void cancel() {
            pointer=-1;
            down=null;
            lift=null;
            trace.rewind();
            invalidate();
        }
        @Override protected void onDetachedFromWindow() {
            pending.clear();
            cancel();
            super.onDetachedFromWindow();
        }
        @Override protected void onSizeChanged(int w,int h,int oldW,int oldH) { pending.clear();cancel(); }
        private void sample(float x,float y) {
            x=Math.max(0,Math.min(x,getWidth()));
            y=Math.max(0,Math.min(y,getHeight()));
            if(count>0 && Math.abs(x-lastX)+Math.abs(y-lastY)<0.5f)return;
            if(count==0)trace.moveTo(x,y); else trace.lineTo(x,y);
            lastX=x;lastY=y;
            if(2*count==points.length)points=Arrays.copyOf(points,4*count);
            points[2*count]=(double)x/getWidth();
            points[2*count+1]=(double)y/getHeight();
            count++;
        }
        // As pagePath() in guides.js.
        private double[] pagePath(int width,int height) {
            double[] path=new double[2*count];
            for(int i=0;i<path.length;i++) {
                double n=points[i]*(i%2==0?width:height),near=Math.round(n);
                path[i]=Math.abs(n-near)<1e-9?near:n;
            }
            return path;
        }
        private void finish() {
            WritableArray list=Arguments.createArray();
            for(int i=0;i<2*count;i++)list.pushDouble(points[i]);
            lift.putArray("points",list);
            lift.putInt("sequence",++serial);
            context.emitDeviceEvent("tone-c-lift",lift);
            TonePicture picture=null;
            Path brush=null;
            if(brushRadius>0) {
                // Without this the old tone would show once more before the lighter one.
                brush=new Path(trace);
                brush.addCircle(lastX,lastY,brushRadius,Path.Direction.CW);
            } else if(count>2) {
                int width=down.getInt("pageWidth"),height=down.getInt("pageHeight");
                picture=TonePicture.loop(pagePath(width,height),width,height,down,TonePaper.get(down.getString("paper")));
            }
            if(picture==null && brush==null)return;
            if(pending.size()>=6)pending.removeFirst();
            pending.addLast(new Lift(serial,picture,brush));
        }
        private static boolean pen(MotionEvent event,int index) {
            int tool=event.getToolType(index);
            return tool==MotionEvent.TOOL_TYPE_STYLUS || tool==MotionEvent.TOOL_TYPE_ERASER;
        }
        // One finger, down and up again at once. A hand that rests here does not count.
        private void finger(MotionEvent event,int action) {
            if(action==MotionEvent.ACTION_DOWN) {
                tap=!pen(event,0);
                tapX=event.getX();tapY=event.getY();
            } else if(event.getPointerCount()>1 || action==MotionEvent.ACTION_CANCEL ||
                Math.hypot(event.getX()-tapX,event.getY()-tapY)>slop)tap=false;
            else if(tap && action==MotionEvent.ACTION_UP &&
                event.getEventTime()-event.getDownTime()<ViewConfiguration.getLongPressTimeout())
                context.emitDeviceEvent("tone-c-tap",null);
        }
        @Override public boolean onTouchEvent(MotionEvent event) {
            int action=event.getActionMasked();
            int index=event.getActionIndex();
            finger(event,action);
            if(action==MotionEvent.ACTION_CANCEL || settings==null || getWidth()==0 || getHeight()==0) {
                cancel();
                return true;
            }
            if(action==MotionEvent.ACTION_DOWN && pointer!=-1)cancel();
            if(action==MotionEvent.ACTION_DOWN || action==MotionEvent.ACTION_POINTER_DOWN) {
                // Consume palm contacts but track only the EMR pointer, including
                // when it comes down after a finger was already resting here.
                if(pointer!=-1 || !pen(event,index))return true;
                pointer=event.getPointerId(index);
                lift=Arguments.createMap();
                down=settings;
                lift.merge(settings);
                brushRadius="scrape".equals(settings.getString("mode"))
                    ? (float)(settings.getDouble("mm")*150/25.4*getWidth()/settings.getDouble("pageWidth")) : 0;
                count=0;
                getParent().requestDisallowInterceptTouchEvent(true);
                sample(event.getX(index),event.getY(index));
            } else if(pointer!=-1) {
                int pen=event.findPointerIndex(pointer);
                if(pen<0){cancel();return true;}
                if(action==MotionEvent.ACTION_MOVE) {
                    for(int i=0;i<event.getHistorySize();i++)
                        sample(event.getHistoricalX(pen,i),event.getHistoricalY(pen,i));
                    sample(event.getX(pen),event.getY(pen));
                } else if((action==MotionEvent.ACTION_UP || action==MotionEvent.ACTION_POINTER_UP) && index==pen) {
                    // FLAG_CANCELED (API 33) also marks palm rejection.
                    if((event.getFlags() & MotionEvent.FLAG_CANCELED)==0) {
                        sample(event.getX(pen),event.getY(pen));
                        finish();
                    }
                    cancel();
                    return true;
                }
            }
            if(pointer!=-1)postInvalidateOnAnimation();
            return true;
        }
        @Override protected void onDraw(Canvas canvas) {
            if(!pending.isEmpty() && settings!=null) {
                canvas.save();
                canvas.scale((float)(getWidth()/settings.getDouble("pageWidth")),(float)(getHeight()/settings.getDouble("pageHeight")));
                for(Lift lift:pending)if(lift.picture!=null)lift.picture.draw(canvas);
                canvas.restore();
                for(Lift lift:pending)if(lift.brush!=null)canvas.drawPath(lift.brush,guide);
            }
            canvas.drawPath(trace,guide);
            if(pointer!=-1 && brushRadius>0)canvas.drawCircle(lastX,lastY,brushRadius,guide);
        }
    }
}
