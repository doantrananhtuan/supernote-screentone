package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import java.util.*;
import static net.screentone.selection.ToneHand.*;

/**
 * The strokes of one fill on paper without tone. The same geometry as stroke/dots.js and
 * native-note/patterns.js, which decide what is saved, so that the first picture after the pen
 * lifts already has every dot and line in its final size and place. check-hand.cjs compares both.
 *
 * Marks have the layout that overlay() in stroke/dots.js gives to ToneInk.
 */
final class ToneFill {
    private static final double PITCH=24,STEP=21,ROOT=Math.sqrt(2);
    private final double[] path;
    private final int width,height;
    private final double dx,dy,area;
    private final int ink;
    private final boolean hand,faded;
    private float[] out=new float[1536];
    private int size;

    /** Points are x and y in page pixels, in turn. */
    private ToneFill(double[] path,int width,int height,double spacing,int ink,boolean hand,boolean faded) {
        this.path=path;this.width=width;this.height=height;this.ink=ink;this.hand=hand;this.faded=faded;
        dx=spacing==0.65?300*spacing/25.4:PITCH*spacing/2;
        dy=dx*STEP/PITCH;
        area=dx*dy;
    }
    static float[] marks(double[] path,int width,int height,String pattern,int percent,double spacing,int ink,
            boolean hand,int lineDir,boolean fade,int fadeDir,int fadeMode) {
        if(path.length<6)return new float[0];
        ToneFill f=new ToneFill(path,width,height,spacing,ink,hand,fade);
        boolean cross=pattern.equals("cross");
        if(cross || pattern.equals("line") || pattern.equals("wave")) {
            List<Line> lines=new ArrayList<>();
            for(int dir:cross?new int[]{lineDir,(lineDir+2)%4}:new int[]{lineDir})
                f.family(lines,new int[]{0,1,0,-1}[dir],dir==2,cross,pattern.equals("wave"),percent*10);
            for(Line line:fade?f.fade(lines,fadeDir,fadeMode):lines)f.add(line);
        } else f.dots(pattern.equals("grain"),percent*10,fade,fadeDir,fadeMode);
        return Arrays.copyOf(f.out,f.size);
    }

    private void add(double... mark) {
        if(size+mark.length>out.length)out=Arrays.copyOf(out,2*out.length);
        for(double n:mark)out[size++]=(float)n;
    }

    // The way of the fade across the loop, as fadeSpan() in stroke/hand.js: its lowest and highest point
    // along the arrow, or the center and the ways to the sides. Null for a loop without room.
    private double[] over(int dir,int mode) {
        boolean round=isRound(mode);
        double left=Double.POSITIVE_INFINITY,right=-left,top=left,bottom=-left;
        for(int i=0;i<path.length;i+=2) {
            double x=path[i],y=path[i+1],u=round?x:x*DX[dir]+y*DY[dir];
            left=Math.min(left,u);right=Math.max(right,u);
            top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        if(right<=left || round && bottom<=top)return null;
        return round?new double[]{(left+right)/2,(top+bottom)/2,(right-left)/2,(bottom-top)/2}:new double[]{left,right};
    }

    // Dots and Grain, as fill() in stroke/dots.js.

    private double thickness(int power) {
        if(power==0)return 0;
        double radius=(Math.sqrt(1+Math.PI*area*power/1000)-1)/Math.PI;
        return Math.max(100,Math.round(200*radius));
    }
    private boolean dotVisible(int x,int y,int power) {
        if(power<4)return false;
        if(area*power/1000>=1+Math.PI/4)return true;
        long row=Math.round((y-dx/2)/dy);
        double col=Math.floor((x+0.5)/dx),rank=(0.5+col*0.569840291+row*0.754877666)%1;
        return rank<area*power/1000/(1+Math.PI/4);
    }
    private static final class Row { int row=-1; List<int[]> grains; }
    private void dots(boolean grain,int power,boolean fade,int dir,int mode) {
        int n=path.length;
        double reach=thickness(grain || hand?800:power)/200+0.5;
        double[] over=fade?over(dir,mode):null;
        if(fade && over==null)return;
        double minX=width,maxX=0,minY=height,maxY=0;
        for(int i=0;i<n;i+=2) {
            double x=path[i],y=path[i+1];
            minX=Math.min(minX,x);maxX=Math.max(maxX,x);
            minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        }
        Map<Integer,Row> rows=new LinkedHashMap<>();
        for(int row=0;;row++) {
            int y=(int)Math.round(dx/2+row*dy);
            if(grain) {
                if(y-dy>=maxY)break;
                if(y+dy<minY)continue;
                for(int col=Math.max(0,(int)Math.floor(minX/dx)-1);col*dx<maxX;col++) {
                    int x=(int)Math.round(dx*(col+0.08+0.84*noise(col,row,10)));
                    int py=(int)Math.round(dy*(row+0.08+0.84*noise(col,row,30)));
                    if(x+1>=width || py<minY || py>=maxY || x+0.5<minX || x+0.5>=maxX)continue;
                    Row line=rows.get(py);
                    if(line==null){line=new Row();line.grains=new ArrayList<>();rows.put(py,line);}
                    line.grains.add(new int[]{x,Math.min(800,(int)Math.round(power*(0.54+1.1*noise(col,row,50))))});
                }
                continue;
            }
            if(y>=height || y>=maxY)break;
            if(y<minY)continue;
            Row line=new Row();
            line.row=row;
            rows.put(y,line);
        }
        // Grains can fall on the same pixel. The last one counts, at the place of the first.
        Map<Integer,Integer> kept=new LinkedHashMap<>();
        double[] hits=new double[n/2],near=new double[2*n];
        for(Map.Entry<Integer,Row> entry:rows.entrySet()) {
            int y=entry.getKey(),crossings=0,close=0;
            for(int i=0;i<n;i+=2) {
                int j=(i+2)%n;
                double ax=path[i],ay=path[i+1],bx=path[j],by=path[j+1];
                if(ay>y != by>y)hits[crossings++]=ax+(y-ay)*(bx-ax)/(by-ay);
                if(Math.min(ay,by)<=y+reach && Math.max(ay,by)>=y-reach) {
                    near[close++]=ax;near[close++]=ay;near[close++]=bx;near[close++]=by;
                }
            }
            Arrays.sort(hits,0,crossings);
            Row line=entry.getValue();
            double offset=line.row%2!=0?dx:dx/2;
            for(int i=1;i<crossings;i+=2) {
                double left=hits[i-1],right=hits[i];
                if(line.grains!=null) {
                    for(int[] g:line.grains)if(g[0]+0.5>=left && g[0]+0.5<right)
                        place(kept,g[0],y,g[1],near,close,reach,over,dir,mode);
                    continue;
                }
                for(int col=(int)Math.max(0,Math.floor((left-offset-1)/dx));;col++) {
                    int x=(int)Math.round(offset+col*dx);
                    if(x+0.5>=right || x+1>=width)break;
                    if(x+0.5>=left)place(kept,x,y,power,near,close,reach,over,dir,mode);
                }
            }
        }
        for(Map.Entry<Integer,Integer> dot:kept.entrySet()) {
            int x=dot.getKey()&65535,y=dot.getKey()>>>16;
            add(x,y,thickness(dot.getValue())/100,x+1,y,ink);
        }
    }
    private void place(Map<Integer,Integer> kept,int x,int y,int p,double[] near,int close,double reach,
            double[] over,int dir,int mode) {
        if(over!=null) {
            double t;
            if(isRound(mode)) {
                double u=(x+0.5-over[0])/over[2],v=(y-over[1])/over[3];
                t=Math.sqrt(u*u+v*v);
            } else t=((x+0.5)*DX[dir]+y*DY[dir]-over[0])/(over[1]-over[0]);
            p=(int)Math.round(p*factor(t,mode));
        }
        if(hand)p=Math.min(800,(int)Math.round(p*(0.56+0.88*noise(x,y,71))));
        // Dots at the edge get smaller until they fit into the loop.
        double room=Math.min(Math.min(Math.min(reach,x+0.5),Math.min(width-x-0.5,y)),height-y),d2=room*room;
        for(int i=0;i<close;i+=4) {
            double ax=near[i],bx=near[i+2];
            if(x+0.5<Math.min(ax,bx)-reach || x+0.5>Math.max(ax,bx)+reach)continue;
            d2=Math.min(d2,distance2(x+0.5,y,ax,near[i+1],bx,near[i+3]));
        }
        double radius=Math.max(0,Math.sqrt(d2)-0.5);
        int amount=d2>=reach*reach?p:(int)Math.min(p,Math.floor((Math.PI*radius*radius+2*radius)*1000/area));
        if(dotVisible(x,y,amount))kept.put(y<<16|x,amount);
    }
    private static double distance2(double x,double y,double ax,double ay,double bx,double by) {
        double vx=bx-ax,vy=by-ay,dx=x-ax,dy=y-ay,len=vx*vx+vy*vy;
        double t=len!=0?Math.max(0,Math.min(1,(vx*dx+vy*dy)/len)):0,ox=dx-t*vx,oy=dy-t*vy;
        return ox*ox+oy*oy;
    }

    // Lines, as drawFamily(), cut() and fadeLines() in patterns.js. Upright lines swap their axes.

    private static final class Line {
        boolean vertical,cross;
        int sign,b,left,right,power,even=-1,phase=-1,seed=-1,offset,span,from,length,dir,mode,depth;
        double rank;
        Line part(int start,int end) {
            Line p=new Line();
            p.vertical=vertical;p.cross=cross;p.sign=sign;p.b=b;p.left=start;p.right=end;p.power=power;p.even=even;p.rank=rank;
            p.phase=phase<0?-1:phase+start-left&63;
            p.seed=seed;
            if(seed>=0){p.offset=offset+(span>0?start-left:0);p.span=span>0?span:end-start;}
            return p;
        }
        int bend() { return phase<0?0:wave(phase); }
        /** How far one step along the line gets in this direction. */
        int along(int vx,int vy) { return vertical?vy:vx+sign*vy; }
        int x() { return vertical?b+bend():left; }
        int y() { return vertical?left:b+sign*left+bend(); }
    }
    private double lineWidth(int power,boolean cross) {
        double p=power/1000.0;
        return dx*(cross?1-Math.sqrt(1-p):p);
    }
    // The coverage of a line like this one that is w pixels wide.
    private int powerFor(double w,boolean cross) {
        double p=w/dx;
        return (int)Math.round(1000*(cross?1-(1-p)*(1-p):p));
    }
    /** How to draw it in its right width, or null for a plain line. */
    private Nib nib(Line line) {
        return line.even<0?null:new Nib((int)Math.round(100*lineWidth(line.power,line.cross)),line.even,line.sign!=0,
            line.phase>=0,line.seed>=0,line.length>0);
    }
    private boolean visible(Line line) {
        double w=lineWidth(line.power,line.cross),least=line.even<0?1:nib(line).hairline;
        return line.power>=4 && (w>=least || line.rank*least<w);
    }
    private double lineThickness(Line line) { return Math.max(100,Math.round(lineWidth(line.power,line.cross)*100)); }
    private static double scale(int sign) { return sign==0?1:ROOT; }
    private static double fraction(double n) { return n-Math.floor(n); }
    private double rank(int b,int sign) {
        return fraction(Math.floor(b/(scale(sign)*dx))*0.618033989+(sign<0?0.5:0.25));
    }
    private static double bend(double x) {
        double n=Math.floor(x/4);
        int i=(int)((long)n&15);
        return KNOTS[i]+(KNOTS[i+1&15]-KNOTS[i])*(x/4-n);
    }
    private void family(List<Line> lines,int sign,boolean vertical,boolean cross,boolean wave,int power) {
        int n=path.length,wide=vertical?height:width,tall=vertical?width:height;
        double[] edges=new double[2*n];
        for(int i=0;i<n;i+=2) {
            int j=(i+2)%n,a=vertical?1:0;
            edges[2*i]=path[i+a];edges[2*i+1]=path[i+1-a];edges[2*i+2]=path[j+a];edges[2*i+3]=path[j+1-a];
        }
        if(wave)edges=flatten(edges);
        double pitch=scale(sign)*dx,min=Double.POSITIVE_INFINITY,max=-min;
        for(int i=0;i<edges.length;i+=2) {
            double b=edges[i+1]-sign*edges[i];
            min=Math.min(min,b);max=Math.max(max,b);
        }
        int axis=vertical?2:sign;
        for(int row=(int)Math.floor(min/pitch)-1;row<=Math.ceil(max/pitch);row++) {
            Line line=new Line();
            line.vertical=vertical;line.cross=cross;line.sign=sign;
            line.b=(int)Math.round((row+0.5)*pitch);
            line.power=hand?Math.min(800,(int)Math.round(power*(0.96+0.08*noise(row,axis,71)))):power;
            if(wave)line.phase=0;
            if(hand)line.seed=(int)Math.floor(noise(row,axis,131)*65536);
            if(hand || faded)line.even=(int)Math.floor(1024*fraction(row*0.754877666+(sign<0?0.25:0.5)));
            line.rank=rank(line.b,sign);
            if(!visible(line))continue;
            double w=lineWidth(line.power,cross),radius=line.even<0?lineThickness(line)/200:hand?1+1.24*w/2:0.5+w/2;
            int b=line.b;
            if(sign==0) {
                if(b>=radius && b<=tall-radius)cut(lines,edges,line,radius,(int)Math.ceil(radius),(int)Math.floor(wide-radius));
                continue;
            }
            cut(lines,edges,line,radius,(int)Math.ceil(Math.max(radius,sign==1?radius-b:b-tall+radius)),
                (int)Math.floor(Math.min(wide-radius,sign==1?tall-radius-b:b-radius)));
        }
    }
    // A wave is straight in coordinates (x, y - wave(x)).
    private static double[] flatten(double[] edges) {
        double[] out=new double[2*edges.length];
        int n=0;
        for(int i=0;i<edges.length;i+=4) {
            boolean ahead=edges[i]<=edges[i+2];
            double ax=edges[ahead?i:i+2],ay=edges[ahead?i+1:i+3],bx=edges[ahead?i+2:i],by=edges[ahead?i+3:i+1];
            double lastX=ax,lastY=ay-bend(ax);
            for(double x=(Math.floor(ax/4)+1)*4;;x+=4) {
                boolean end=!(x<bx);
                double nextX=end?bx:x,nextY=(end?by:ay+(by-ay)*(x-ax)/(bx-ax))-bend(nextX);
                if(n+4>out.length)out=Arrays.copyOf(out,2*out.length);
                out[n++]=lastX;out[n++]=lastY;out[n++]=nextX;out[n++]=nextY;
                if(end)break;
                lastX=nextX;lastY=nextY;
            }
        }
        return Arrays.copyOf(out,n);
    }
    private void cut(List<Line> lines,double[] edges,Line line,double clip,int left,int right) {
        if(left>=right)return;
        int sign=line.sign,b=line.b,count=0,close=0;
        double radius=line.phase<0?clip:clip*1.3+0.55,reach=radius*scale(sign);
        double[] hits=new double[16],near=new double[64];
        for(int i=0;i<edges.length;i+=4) {
            double px=edges[i],py=edges[i+1],qx=edges[i+2],qy=edges[i+3],u=py-sign*px-b,v=qy-sign*qx-b;
            if(u>0 != v>0) {
                if(count==hits.length)hits=Arrays.copyOf(hits,2*count);
                hits[count++]=px+(qx-px)*u/(u-v);
            }
            if(Math.min(u,v)<=reach && Math.max(u,v)>=-reach) {
                if(close==near.length)near=Arrays.copyOf(near,2*close);
                near[close++]=px;near[close++]=py;near[close++]=qx;near[close++]=qy;
            }
        }
        if(count==0)return;
        Arrays.sort(hits,0,count);
        left=(int)Math.max(left,Math.ceil(hits[0]-0.5));
        right=(int)Math.min(right,Math.ceil(hits[count-1]-0.5));
        if(left>=right)return;
        // Clip both the centre and the round caps.
        boolean[] blocked=new boolean[right-left+1];
        for(int i=0;i<close;i+=4) {
            double px=near[i],qx=near[i+2];
            int start=(int)Math.max(left,Math.ceil(Math.min(px,qx)-radius)),end=(int)Math.min(right,Math.floor(Math.max(px,qx)+radius));
            for(int x=start;x<=end;x++)
                if(distance2(x,b+sign*x,px,near[i+1],qx,near[i+3])<radius*radius)blocked[x-left]=true;
        }
        int[] turns=new int[count];
        int n=0;
        for(int i=0;i<count;i++) {
            int x=(int)Math.min(right,Math.max(left,Math.ceil(hits[i]-0.5)));
            if(n>0 && turns[n-1]==x)n--;
            else turns[n++]=x;
        }
        line.left=0;
        int start=left;
        for(int i=0;i<=n;i++) {
            int end=i==n?right:turns[i];
            if(i%2==1)while(start<end) {
                int stop=start-left;
                while(stop<blocked.length && !blocked[stop])stop++;
                if(stop==blocked.length || stop+left>end) { run(lines,line,start,end); break; }
                run(lines,line,start,left+stop-1);
                while(stop<blocked.length && blocked[stop])stop++;
                if(stop==blocked.length)break;
                start=left+stop;
            }
            start=end;
        }
    }
    private static void run(List<Line> lines,Line line,int start,int end) {
        if(start<end)lines.add(line.part(start,end));
    }

    // Every line fades along the way across the entire selection.
    private List<Line> fade(List<Line> lines,int dir,int mode) {
        List<Line> out=new ArrayList<>();
        double[] over=over(dir,mode);
        if(over==null)return out;
        for(Line line:lines) {
            line.mode=mode;
            if(isRound(mode)) {
                line.from=(int)Math.round(16*(line.x()-over[0]));line.dir=(int)Math.round(16*(line.y()-over[1]));
                line.length=(int)Math.max(1,Math.round(16*over[2]));line.depth=(int)Math.max(1,Math.round(16*over[3]));
            } else {
                line.from=(int)Math.round((line.x()*DX[dir]+line.y()*DY[dir]-over[0])*16);line.dir=dir;
                line.length=(int)Math.max(1,Math.round((over[1]-over[0])*16));
            }
            fade(out,line);
        }
        return out;
    }
    private void fade(List<Line> out,Line line) {
        double w=lineWidth(line.power,line.cross);
        if(!isRound(line.mode) && line.along(DX[line.dir],DY[line.dir])==0) {
            // All of it is at the same place of the fade.
            Line part=line.part(line.left,line.right);
            part.power=powerFor(w*factor((double)line.from/line.length,line.mode),line.cross);
            if(visible(part))out.add(part);
            return;
        }
        // The pressure pen draws it as far as it can, the constant pen goes on in a few steps down to a hairline.
        Nib nib=nib(line);
        double[] widths=nib.widths();
        int[][] places=new int[widths.length+1][0];
        for(int i=0;i<widths.length;i++)places[i]=lit(line,(i>0?widths[i-1]+(widths[i]-widths[i-1])*(1-line.even/1024.0):
            line.rank*Math.max(widths[i],nib.hairline))/w);
        for(int i=1;i<widths.length;i++)places[i]=smooth(places[i-1],places[i]);
        for(int i=0;i<widths.length;i++) {
            int[] wider=places[i+1];
            for(int k=0;k<places[i].length;k+=2) {
                int from=places[i][k],to=places[i][k+1];
                for(int n=0;n<wider.length;n+=2)if(wider[n]>=from && wider[n+1]<=to) {
                    step(out,line,nib,widths,i,from,wider[n]);
                    from=wider[n+1];
                }
                step(out,line,nib,widths,i,from,to);
            }
        }
    }
    // The thicker pieces of a line inside the thinner ones. A short thick piece would look like a knot in a
    // long thin line.
    private static int[] smooth(int[] thin,int[] thick) {
        int[] out=new int[thick.length];
        int n=0;
        for(int k=0;k<thick.length;k+=2) {
            int a=thick[k],c=thick[k+1];
            for(int i=0;i<thin.length;i+=2)if(a<c && a>=thin[i] && c<=thin[i+1] && (c-a>=16 || 4*(c-a)>=thin[i+1]-thin[i])) {
                out[n++]=a;out[n++]=c;
                break;
            }
        }
        return Arrays.copyOf(out,n);
    }
    private void step(List<Line> out,Line line,Nib nib,double[] widths,int i,int start,int end) {
        if(start>=end)return;
        Line part=line.part(start,end);
        out.add(part);
        if(i<widths.length-1) {
            part.power=powerFor(widths[i],line.cross);
            part.even=512;
        } else if(!nib.steady) {
            int along=start-line.left,across=line.sign*along+part.bend()-line.bend();
            int right=line.vertical?across:along,down=line.vertical?along:across;
            boolean round=isRound(line.mode);
            part.from=line.from+16*(round?right:right*DX[line.dir]+down*DY[line.dir]);
            part.dir=round?line.dir+16*down:line.dir;
            part.length=line.length;part.depth=line.depth;part.mode=line.mode;
        }
    }
    /** The parts of a line where its fade leaves at least this share of its width, as starts and ends. */
    private static int[] lit(Line line,double share) {
        int mode=line.mode,left=line.left,right=line.right;
        boolean light=mode==2 || mode==4;
        double lo,hi;
        if(share>=1)return new int[0];
        if(isRound(mode)) {
            double[] pass=passing(line.from,line.dir,line.length,line.depth,line.vertical?0:1,line.vertical?1:line.sign);
            double t=light?share:1-share;
            if(t*t<=pass[2])return light?new int[]{left,right}:new int[0];
            double half=Math.sqrt((t*t-pass[2])/pass[1]);
            lo=left+pass[0]-half;hi=left+pass[0]+half;
        } else {
            int slope=16*line.along(DX[line.dir],DY[line.dir]);
            double near=mode==0?0:light?(1-share)/2:share/2,far=mode==0?1-share:1-near;
            double a=left+(near*line.length-line.from)/slope,b=left+(far*line.length-line.from)/slope;
            lo=Math.min(a,b);hi=Math.max(a,b);
        }
        if(!light)return new int[]{(int)Math.max(left,Math.ceil(lo)),(int)Math.min(right,Math.floor(hi))};
        // The round ends of the pen close a small gap.
        if(hi-lo<3)return new int[]{left,right};
        return new int[]{left,(int)Math.min(right,Math.floor(lo)),(int)Math.max(left,Math.ceil(hi)),right};
    }
    private void add(Line line) {
        int x=line.x(),y=line.y(),run=line.right-line.left;
        // The end is on the straight course, as endPoint() has it for a wave as well.
        int ex=line.vertical?x:x+run,ey=line.vertical?y+run:y+line.sign*run;
        Nib nib=nib(line);
        double w=nib!=null?nib.thickness/100.0:lineThickness(line)/100;
        boolean varied=nib!=null && !nib.steady;
        if(!varied && line.seed<0 && line.phase<0){add(x,y,w,ex,ey,ink);return;}
        int type=(line.phase<0?1:line.phase+2)+(varied?128:0)+(line.seed>=0 && !varied?256:0);
        add(x,y,w,ex,ey,256*type+ink,line.seed,line.offset,line.span);
        if(varied)add(line.from,line.length,line.dir,line.mode+8,nib.even,nib.wide,line.depth);
    }
}
