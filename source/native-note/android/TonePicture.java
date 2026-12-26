package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.graphics.*;
import com.facebook.react.bridge.*;
import java.nio.ByteBuffer;

/**
 * Marks painted once and in page pixels, as they will look in Note. The pen can then go on over
 * thousands of dots without painting them again for every frame.
 */
final class TonePicture {
    private final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final int left,top;
    private final Bitmap bitmap;

    /**
     * What a loop leaves behind, before the JS side has worked it out, or null if that is nothing.
     * Paper is the page without tone, or null if this page has none yet.
     */
    static TonePicture loop(double[] path,int pageWidth,int pageHeight,ReadableMap look,Bitmap paper) {
        boolean fill="fill".equals(look.getString("mode"));
        float[] marks=!fill?new float[0]:
            ToneFill.marks(path,pageWidth,pageHeight,look.getString("pattern"),look.getInt("percent"),
                look.getDouble("spacing"),look.getInt("ink"),look.getBoolean("hand"),look.getInt("lineDir"),
                look.getBoolean("fade"),look.getInt("fadeDir"),look.getInt("fadeMode"));
        // An empty fill changes nothing.
        if(marks.length==0 && (fill || paper==null))return null;
        TonePen pen=new TonePen(pageWidth,pageHeight);
        pen.cover(marks,0);
        Path inside=new Path();
        inside.setFillType(Path.FillType.EVEN_ODD);
        inside.moveTo((float)path[0],(float)path[1]);
        for(int i=0;paper!=null && i<path.length;i+=2) {
            inside.lineTo((float)path[i],(float)path[i+1]);
            pen.cover(path[i],path[i+1],path[i],path[i+1],1);
        }
        if(!pen.open())return null;
        pen.draw(marks,0);
        TonePicture tone=new TonePicture(pen);
        if(paper==null)return tone;
        TonePicture page=new TonePicture(pen.left,pen.top,pen.width,pen.height);
        Canvas canvas=page.canvas();
        canvas.save();
        canvas.clipPath(inside);
        canvas.drawBitmap(paper,0,0,null);
        canvas.restore();
        tone.draw(canvas);
        return page;
    }

    /**
     * The marks from the given place on, or null if there is nothing to paint. Where old ones went
     * away, under holds the page as it is without them: the paper, and in its tiles the marks that stay.
     */
    static TonePicture of(float[] marks,int from,int pageWidth,int pageHeight,ReadableMap under) {
        TonePen pen=new TonePen(pageWidth,pageHeight);
        pen.cover(marks,from);
        Bitmap paper=under==null?null:TonePaper.get(under.getString("paper"));
        if(paper==null) {
            if(!pen.open())return null;
            pen.draw(marks,from);
            return new TonePicture(pen);
        }
        int tile=under.getInt("tile"),cols=(pageWidth+tile-1)/tile,rows=(pageHeight+tile-1)/tile;
        boolean[] shown=new boolean[cols*rows];
        ReadableArray tiles=under.getArray("tiles");
        for(int i=0;i<tiles.size();i++) {
            int n=tiles.getInt(i),x=n%cols*tile,y=n/cols*tile;
            shown[n]=true;
            pen.cover(x,y,x+tile,y+tile,0);
        }
        if(!pen.open())return null;
        pen.draw(floats(under.getArray("marks")),0);
        TonePicture page=new TonePicture(pen.left,pen.top,pen.width,pen.height);
        Canvas canvas=page.canvas();
        for(int row=0;row<rows;row++)for(int col=0,end;col<cols;col=end) {
            boolean show=shown[row*cols+col];
            for(end=col+1;end<cols && shown[row*cols+end]==show;)end++;
            Rect area=new Rect(col*tile,row*tile,Math.min(pageWidth,end*tile),Math.min(pageHeight,(row+1)*tile));
            if(show)canvas.drawBitmap(paper,area,area,null);
            else pen.clear(area.left,area.top,area.right,area.bottom);
        }
        pen.draw(marks,from);
        new TonePicture(pen).draw(canvas);
        return page;
    }
    static float[] floats(ReadableArray list) {
        float[] out=new float[list==null?0:list.size()];
        for(int i=0;i<out.length;i++)out[i]=(float)list.getDouble(i);
        return out;
    }

    private TonePicture(int left,int top,int width,int height) {
        this.left=left;this.top=top;
        bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
    }
    /** Shows what the pen has drawn. One ink needs only a mask, which takes a quarter of the memory. */
    private TonePicture(TonePen pen) {
        left=pen.left;top=pen.top;
        boolean mask=pen.tint>=-1;
        bitmap=Bitmap.createBitmap(pen.width,pen.height,mask?Bitmap.Config.ALPHA_8:Bitmap.Config.ARGB_8888);
        if(mask) {
            paint.setColor(gray(pen.tint));
            int stride=bitmap.getRowBytes();
            byte[] out=new byte[stride*pen.height];
            for(int row=0,i=0;row<pen.height;row++)for(int col=0;col<pen.width;col++,i++)
                out[row*stride+col]=(byte)pen.alpha(i);
            bitmap.copyPixelsFromBuffer(ByteBuffer.wrap(out));
        } else {
            int[] out=new int[pen.width*pen.height];
            for(int i=0,a;i<out.length;i++)if((a=pen.alpha(i))!=0)out[i]=a<<24 | gray(pen.gray(i))&0xffffff;
            bitmap.setPixels(out,0,pen.width,0,0,pen.width,pen.height);
        }
    }
    private static int gray(int ink) { return ink<0?Color.BLACK:Color.rgb(ink,ink,ink); }
    /** Draws into this picture in page pixels. */
    private Canvas canvas() {
        Canvas canvas=new Canvas(bitmap);
        canvas.translate(-left,-top);
        return canvas;
    }
    void draw(Canvas target) { target.drawBitmap(bitmap,left,top,paint); }
}
