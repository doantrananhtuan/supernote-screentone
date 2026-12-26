package android.graphics;

import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;

/** For the test. */
public final class BitmapFactory {
    public static final class Options { public boolean inMutable; }
    public static Bitmap decodeFile(String path,Options options) {
        try {
            BufferedImage in=javax.imageio.ImageIO.read(new File(path));
            Bitmap out=Bitmap.createBitmap(in.getWidth(),in.getHeight(),Bitmap.Config.ARGB_8888);
            out.image.createGraphics().drawImage(in,0,0,null);
            return out;
        } catch(IOException e) {return null;}
    }
}
