package android.graphics;

import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;

/** For the test. */
public class Path {
    public enum FillType { WINDING, EVEN_ODD }
    public enum Direction { CW, CCW }
    final Path2D.Float shape=new Path2D.Float();
    public Path() {}
    public Path(Path from) { shape.append(from.shape,false); }
    public void setFillType(FillType type) { shape.setWindingRule(type==FillType.EVEN_ODD?Path2D.WIND_EVEN_ODD:Path2D.WIND_NON_ZERO); }
    public void moveTo(float x,float y) { shape.moveTo(x,y); }
    public void lineTo(float x,float y) { shape.lineTo(x,y); }
    public void addCircle(float x,float y,float r,Direction dir) { shape.append(new Ellipse2D.Float(x-r,y-r,2*r,2*r),false); }
    public void rewind() { shape.reset(); }
}
