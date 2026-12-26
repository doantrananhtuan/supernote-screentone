package android.graphics;

import java.awt.*;
import java.awt.geom.*;
import java.util.ArrayDeque;

/** For the test: the few calls that Screentone makes, on a picture in memory. */
public class Canvas {
    private Graphics2D g;
    private final ArrayDeque<Graphics2D> saved=new ArrayDeque<>();
    public Canvas(Bitmap bitmap) {
        g=bitmap.image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL,RenderingHints.VALUE_STROKE_PURE);
    }
    public int save() { saved.push((Graphics2D)g.create());return saved.size(); }
    public void restore() { g=saved.pop(); }
    public void translate(float x,float y) { g.translate(x,y); }
    public void scale(float x,float y) { g.scale(x,y); }
    public boolean clipPath(Path path) { g.clip(path.shape);return true; }
    public boolean clipRect(int left,int top,int right,int bottom) { g.clipRect(left,top,right-left,bottom-top);return true; }
    private void use(Paint p) {
        g.setColor(new java.awt.Color(p.color,true));
        g.setComposite(AlphaComposite.SrcOver);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING,p.smooth?RenderingHints.VALUE_ANTIALIAS_ON:RenderingHints.VALUE_ANTIALIAS_OFF);
        g.setStroke(new BasicStroke(p.width,p.round?BasicStroke.CAP_ROUND:BasicStroke.CAP_BUTT,BasicStroke.JOIN_ROUND));
    }
    public void drawLine(float x,float y,float endX,float endY,Paint p) { use(p);g.draw(new Line2D.Float(x,y,endX,endY)); }
    public void drawRect(float left,float top,float right,float bottom,Paint p) { use(p);g.fill(new Rectangle2D.Float(left,top,right-left,bottom-top)); }
    public void drawPath(Path path,Paint p) { use(p);g.draw(path.shape); }
    public void drawCircle(float x,float y,float r,Paint p) { use(p);g.draw(new Ellipse2D.Float(x-r,y-r,2*r,2*r)); }
    public void drawBitmap(Bitmap b,float left,float top,Paint p) {
        g.setComposite(AlphaComposite.SrcOver);
        g.drawImage(b.getConfig()==Bitmap.Config.ALPHA_8?b.tinted(p.color):b.image,(int)left,(int)top,null);
    }
    public void drawBitmap(Bitmap b,Rect from,Rect to,Paint p) {
        g.setComposite(AlphaComposite.SrcOver);
        g.drawImage(b.image,to.left,to.top,to.right,to.bottom,from.left,from.top,from.right,from.bottom,null);
    }
}
