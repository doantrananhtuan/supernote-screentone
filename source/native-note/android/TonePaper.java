package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.graphics.*;
import java.io.IOException;

/** The page without its tone, to be shown again where tone goes away. There is one page at a time. */
final class TonePaper {
    private static String name;
    private static Bitmap page;

    static synchronized Bitmap get(String path) { return path!=null && path.equals(name)?page:null; }
    static synchronized void close(String path) { if(path.equals(name))keep(null,null); }
    private static synchronized void keep(String path,Bitmap picture) { name=path;page=picture; }

    /** Reads the picture of the page and takes these marks out of it, width and height come first. Takes a while. */
    static void open(String path,float[] marks) throws IOException {
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inMutable=true;
        Bitmap picture=BitmapFactory.decodeFile(path,options);
        if(picture==null || picture.getWidth()!=marks[0] || picture.getHeight()!=marks[1])
            throw new IOException("No page preview in the size of the page.");
        TonePen tone=new TonePen(picture.getWidth(),picture.getHeight());
        tone.cover(marks,2);
        if(tone.open()) {
            tone.draw(marks,2);
            strip(picture,tone);
        }
        keep(path,picture);
    }

    // Where a quarter of a pixel or more is left uncovered, the color of the paper can be worked out. Elsewhere
    // the nearest pixel that shows it is the best guess.
    private static void strip(Bitmap picture,TonePen tone) {
        int w=tone.width,h=tone.height,n=w*h,far=1<<20;
        int[] paper=new int[n],away=new int[n];
        picture.getPixels(paper,0,w,tone.left,tone.top,w,h);
        for(int i=0;i<n;i++) {
            int share=tone.share(i);
            if(share>49152)away[i]=far;
            else if(share>0)paper[i]=below(paper[i],tone.gray(i),share);
        }
        for(int i=0;i<n;i++)if(away[i]>0) {
            if(i%w>0)step(paper,away,i,i-1);
            if(i>=w)step(paper,away,i,i-w);
        }
        for(int i=n-1;i>=0;i--)if(away[i]>0) {
            if(i%w<w-1)step(paper,away,i,i+1);
            if(i<n-w)step(paper,away,i,i+w);
        }
        picture.setPixels(paper,0,w,tone.left,tone.top,w,h);
    }
    private static void step(int[] paper,int[] away,int i,int from) {
        if(away[from]+1<away[i]){away[i]=away[from]+1;paper[i]=paper[from];}
    }
    // Note has rounded the mixture down.
    private static int below(int seen,int ink,int share) {
        int color=0xff;
        for(int shift=16;shift>=0;shift-=8) {
            int c=(65536*(seen>>shift&255)+32768-share*ink)/(65536-share);
            color=color<<8|Math.max(0,Math.min(255,c));
        }
        return color;
    }
}
