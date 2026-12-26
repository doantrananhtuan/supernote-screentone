package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.graphics.Canvas;
import android.view.View;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.*;
import com.facebook.react.uimanager.annotations.ReactProp;
import java.util.LinkedHashMap;
import java.util.Map;

/** All marks of a page that Note has not drawn yet, or a sample of a tone that fills the view. */
public final class ToneDots extends SimpleViewManager<ToneDots.Drawing> {
    @Override public String getName() { return "ToneCMarks"; }
    @Override protected Drawing createViewInstance(ThemedReactContext context) { return new Drawing(context); }
    /** Width and height of the page, then the marks. */
    @ReactProp(name="marks") public void setMarks(Drawing view,ReadableArray marks) {
        view.marks=TonePicture.floats(marks);
        view.change();
    }
    /** The page below the marks where old ones went away. */
    @ReactProp(name="under") public void setUnder(Drawing view,ReadableMap under) {
        view.under=under;
        view.change();
    }
    /** The settings of a fill, the size of a page pixel on the screen, and the margin around the sample. */
    @ReactProp(name="look") public void setLook(Drawing view,ReadableMap look) {
        view.look=look;
        view.change();
    }
    // Samples that will be asked for again, by their names. The options show 45 of them at once.
    private static final Map<String,TonePicture> samples=new LinkedHashMap<String,TonePicture>(256,.75f,true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String,TonePicture> oldest) { return size()>180; }
    };
    /** A sample with a name has the same length on each side. Any thread can draw it ahead. */
    static TonePicture sample(ReadableMap look) {
        String name=look.getString("name");
        synchronized(samples) { if(samples.containsKey(name))return samples.get(name); }
        int length=look.getInt("side")+2*beyond(look);
        TonePicture sample=TonePicture.loop(new double[]{0,0,length,0,length,length,0,length},length,length,look,null);
        synchronized(samples) { samples.put(name,sample); }
        return sample;
    }
    // With a margin below zero the tone goes on beyond the view.
    private static int beyond(ReadableMap look) { return (int)Math.max(0,-look.getDouble("margin")); }
    public static final class Drawing extends View {
        private float[] marks=new float[0];
        private ReadableMap look,under;
        private TonePicture picture;
        private boolean painted;
        Drawing(ThemedReactContext context) { super(context); }
        private void change() {
            picture=null;
            painted=false;
            invalidate();
        }
        @Override protected void onSizeChanged(int w,int h,int oldW,int oldH) { if(look!=null)change(); }
        @Override protected void onDraw(Canvas canvas) {
            if(!painted) {
                painted=true;
                picture=look!=null?sample():marks.length<2?null:TonePicture.of(marks,2,(int)marks[0],(int)marks[1],under);
            }
            if(picture==null)return;
            canvas.save();
            if(look==null)canvas.scale(getWidth()/marks[0],getHeight()/marks[1]);
            else {
                canvas.clipRect(0,0,getWidth(),getHeight());
                canvas.scale((float)look.getDouble("zoom"),(float)look.getDouble("zoom"));
                canvas.translate(-beyond(look),-beyond(look));
            }
            picture.draw(canvas);
            canvas.restore();
        }
        private TonePicture sample() {
            if(look.hasKey("name"))return ToneDots.sample(look);
            double zoom=look.getDouble("zoom"),margin=Math.max(0,look.getDouble("margin"));
            int w=(int)(getWidth()/zoom)+2*beyond(look),h=(int)(getHeight()/zoom)+2*beyond(look);
            double right=w-margin,bottom=h-margin;
            if(right<=margin || bottom<=margin)return null;
            return TonePicture.loop(new double[]{margin,margin,right,margin,right,bottom,margin,bottom},w,h,look,null);
        }
    }
}
