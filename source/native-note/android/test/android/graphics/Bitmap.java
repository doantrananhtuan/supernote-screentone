package android.graphics;

import java.awt.image.BufferedImage;
import java.nio.*;

/** For the test: Java draws. A mask keeps no colors, as on the tablet. */
public final class Bitmap {
    public enum Config { ALPHA_8, ARGB_8888 }
    final BufferedImage image;
    private final Config config;
    Bitmap(BufferedImage image,Config config) { this.image=image;this.config=config; }
    public static Bitmap createBitmap(int w,int h,Config config) {
        return new Bitmap(new BufferedImage(w,h,BufferedImage.TYPE_INT_ARGB_PRE),config);
    }
    public Config getConfig() { return config; }
    public int getWidth() { return image.getWidth(); }
    public int getHeight() { return image.getHeight(); }
    public void eraseColor(int color) {
        for(int y=0;y<getHeight();y++)for(int x=0;x<getWidth();x++)image.setRGB(x,y,color);
    }
    public void getPixels(int[] out,int offset,int stride,int x,int y,int w,int h) {
        image.getRGB(x,y,w,h,out,offset,stride);
        for(int i=0;config==Config.ALPHA_8 && i<out.length;i++)out[i]&=0xff000000;
    }
    public void setPixels(int[] in,int offset,int stride,int x,int y,int w,int h) { image.setRGB(x,y,w,h,in,offset,stride); }
    // Rows of a mask can be longer than the picture is wide.
    public int getRowBytes() { return config==Config.ALPHA_8?getWidth()+3&~3:4*getWidth(); }
    public void copyPixelsFromBuffer(Buffer in) {
        if(config!=Config.ALPHA_8)throw new UnsupportedOperationException();
        for(int y=0;y<getHeight();y++)for(int x=0;x<getWidth();x++)image.setRGB(x,y,((ByteBuffer)in).get(y*getRowBytes()+x)<<24);
    }
    BufferedImage tinted(int color) {
        int w=getWidth(),h=getHeight();
        int[] px=image.getRGB(0,0,w,h,null,0,w);
        for(int i=0;i<px.length;i++)px[i]=px[i]&0xff000000 | color&0xffffff;
        BufferedImage out=new BufferedImage(w,h,BufferedImage.TYPE_INT_ARGB_PRE);
        out.setRGB(0,0,w,h,px,0,w);
        return out;
    }
}
