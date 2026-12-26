package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

/** Reconstruct preview samples from the same parameters as stroke/hand.js. */
final class ToneHand {
    interface PointSink {
        void point(int x,int y,int pressure);
    }

    static double noise(int col,int row,int seed) {
        int n=(col+seed)*0x45d9f3b ^ (row+11)*0x27d4eb2d;
        n=(n^(n>>>16))*0x7feb352d;
        n=(n^(n>>>15))*0x846ca68b;
        return ((n^(n>>>16))&0xffffffffL)/4294967296.0;
    }

    static final int[] KNOTS={0,2,4,5,6,5,4,2,0,-2,-4,-5,-6,-5,-4,-2};
    static int wave(int x) {
        int n=x>>2;
        return Math.round(KNOTS[n&15]+(KNOTS[(n+1)&15]-KNOTS[n&15])*(x&3)/4f);
    }

    static final int[] DX={1,1,0,-1,-1,-1,0,1}, DY={0,1,1,1,0,-1,-1,-1};
    // Modes 0 to 2 fade along an arrow, 3 and 4 from the center of the loop to all sides.
    static boolean isRound(int mode) { return mode>2; }
    static double factor(double t,int mode) {
        t=Math.max(0,Math.min(1,t));
        if(mode==0 || mode==3)return 1-t;
        if(mode==4)return t;
        double edge=Math.abs(2*t-1);
        return mode==1?1-edge:edge;
    }

    // 1.2.0 strokes have no bias and must retain their 16 original intervals.
    static final int LEGACY=-1024;
    static double stagger(double f,int bias,int scale) {
        if(scale>0)return Math.max(Math.max(.05*f,1-9*(1-f)),
            Math.min(Math.min(9*f,.95+.05*f),(f*scale+bias)/1024));
        return bias==LEGACY?f:f+bias/1024.0*Math.min(1,Math.min(4*f,4*(1-f)));
    }

    // A straight line passes the center of a round fade at step at. The way from the center to the
    // side, squared, is low there and grows by rise*n*n in n steps. Returns at, rise and low.
    static double[] passing(int x,int y,int rx,int ry,int ux,int uy) {
        double px=(double)x/rx,py=(double)y/ry,qx=16.0*ux/rx,qy=16.0*uy/ry;
        double rise=qx*qx+qy*qy,at=-(px*qx+py*qy)/rise,ox=px+at*qx,oy=py+at*qy;
        return new double[]{at,rise,ox*ox+oy*oy};
    }

    /**
     * How to draw a line so that it comes out as wide as it should, as nib() in stroke/hand.js. Wide is
     * its right width in hundredths of a pixel, even its number from 0 to 1023.
     */
    static final class Nib {
        private static final double[][] THIN={{1.05,1.40,1.55,1.90,2.25},{0.74,1.13,1.31,1.73,2.09},
            {1.05,1.49,1.63,2.02,2.36},{0.88,1.31,1.50,1.86,2.21}};
        private static final double[] STEPS={1,1,1.075,1.025},LACKS={0.02,0.14,0.07,0.11},RESTS={0.25,0.16,0.22,0.16};
        private static final int[] PRESS={452,465,479,493,508,523,539,554,571,588,605,623,641,660,680,700,720,741,763,
            786,809,833,857,882,908,935,962,991,1020,1050,1080,1112,1145,1178,1213,1248,1285,1323,1362,1401,1442,1485,
            1528,1573,1619,1666,1715,1765,1817};
        final int wide,even,thickness;
        /** Whether it has the constant pen, since it keeps its width or is too thin for the other one. */
        final boolean steady;
        /** The smallest width of its pen, and the smallest one that there is. */
        final double least,hairline;
        private final int kind;
        private final double step,rest,most;
        Nib(int wide,int even,boolean diagonal,boolean wave,boolean hand,boolean fade) {
            this.wide=wide;this.even=even;
            kind=(wave?2:0)+(diagonal?1:0);step=STEPS[kind];rest=RESTS[kind];
            double w=wide/100.0;
            double[] sizes=THIN[kind];
            hairline=sizes[0];
            steady=w<sizes[4] || !hand && (!fade || w<3*step+rest);
            if(steady) {
                int size=(int)Math.max(9,Math.floor(4*(w+LACKS[kind])/step+even/1024.0));
                if(w<sizes[4]) {
                    int i=0;
                    while(i<3 && w>=sizes[i+1])i++;
                    size=5+i+((w-sizes[i])/(sizes[i+1]-sizes[i])+even/1024.0>=1?1:0);
                }
                thickness=25*(size-1);least=w;most=0;
            } else {
                most=Math.max(4,Math.floor((w*(hand?1.24:1)-rest)/step+1));
                thickness=(int)(100*(most-3));least=step*Math.max(2,Math.floor(most/4+0.5))+rest;
            }
        }
        /** The widths in which a fade goes on with the constant pen, and last the least one of its own pen. */
        double[] widths() {
            double[] out=new double[9];
            int count=0;
            for(int n=0;n<8;n++) {
                double w=n==0?THIN[kind][0]:n==1?THIN[kind][2]:step*(n+0.25)-LACKS[kind];
                if(w<least-0.3)out[count++]=w;
            }
            out[count++]=least;
            return java.util.Arrays.copyOf(out,count);
        }
        int pressure(double share) {
            if(steady)return 2048;
            double n=(wide/100.0*share-rest)/step+even/1024.0-0.5,at=Math.max(0,Math.min(48,64*n/most-16));
            int i=Math.min(47,(int)at);
            return (int)Math.round(PRESS[i]+(PRESS[i+1]-PRESS[i])*(at-i));
        }
    }

    /**
     * A fade along an arrow has its first point at from, on a way of fadeSpan in direction dir. For a
     * round one, from and dir are the first point as seen from the center, fadeSpan and depth the ways
     * to the sides. All in sixteenths of a pixel. No fade if fadeSpan is 0. For a line in its right width,
     * mode is 8 more, with even and wide in the place of bias and scale.
     */
    static void trace(int x,int y,int endX,int endY,int seed,int offset,int span,int phase,
            int from,int fadeSpan,int dir,int mode,int bias,int scale,int depth,PointSink sink) {
        int dx=endX-x,dy=endY-y,len=Math.max(dx,Math.abs(dy));
        int ux=dx==0?0:1,uy=Integer.signum(dy),step=dx!=0 && dy!=0?9:12;
        Nib nib=mode<8?null:new Nib(scale,bias,dx!=0 && dy!=0,phase>=0,seed>=0,fadeSpan>0);
        mode&=7;
        boolean plainFade=fadeSpan>0 && seed<0 && phase<0,round=isRound(mode);
        double[] pass=plainFade && round?passing(from,dir,fadeSpan,depth,ux,uy):null;
        int slope=plainFade && !round?16*(ux*DX[dir]+uy*DY[dir]):0;
        int count=(mode==0?1:2)*(nib!=null?64:scale>0?128:bias==LEGACY?16:64),rings=nib!=null?64:128;
        int start=slope>0?from:fadeSpan-from;
        int index=pass!=null?-rings:plainFade?Math.max(1,(int)Math.floor((double)start*count/fadeSpan)):1;
        int next=step-offset%step;
        if(span<=step && offset==0 && len==span && len>1)next=len/2;
        if(phase>=0)next=4-phase%4;
        int i=0;
        while(true) {
            int shift=0,pressure=2048;
            double share=1;
            if(seed>=0) {
                int d=i+offset;
                double t=(double)d/step;
                int k=(int)(t/3);
                double f=t/3-k,u=f*f*(3-2*f);
                double l=noise(k,seed,31),m=noise(k+1,seed,31),r=noise(k+2,seed,31);
                double force=1+0.19*((m-l)*(1-u)+(r-m)*u)+0.05*(noise((int)t,seed,61)-0.5);
                double tip=Math.max(0,1-(double)Math.min(d,span-d)/step);
                double taper=0.32*Math.min(1,span/(step*4.0))*tip;
                double drift=noise(k,seed,17)*(1-u)+noise(k+1,seed,17)*u;
                shift=i==0 || i==len ? 0 : (int)Math.round(1.55*(drift-0.5)+0.38*(noise((int)t,seed,42)-0.5));
                share=force*(1-taper);
                pressure=(int)Math.round(2048*force*(1-taper));
            }
            int waveShift=phase>=0?wave(phase+i)-wave(phase):0;
            if(fadeSpan>0) {
                int right=ux*i+(ux==0?waveShift:0),down=uy*i+(ux==0?0:waveShift);
                double t;
                if(round) {
                    double u=(double)(from+16*right)/fadeSpan,v=(double)(dir+16*down)/depth;
                    t=Math.sqrt(u*u+v*v);
                } else t=(double)(from+16*(right*DX[dir]+down*DY[dir]))/fadeSpan;
                share*=factor(t,mode);
                if(nib==null)pressure=Math.max(1,(int)Math.round(pressure*stagger(factor(t,mode),bias,scale)));
            }
            if(nib!=null)pressure=nib.pressure(share);
            shift+=waveShift;
            sink.point(x+ux*i+(ux==0?shift:0),y+uy*i+(ux==0?0:shift),pressure);
            if(i==len)return;
            if(plainFade) {
                next=len;
                while(pass!=null && index<=rings) {
                    double t=(double)index/rings;
                    int knot=(int)Math.round(pass[0]+Integer.signum(index++)*Math.sqrt(Math.max(0,t*t-pass[2])/pass[1]));
                    if(knot>i){next=knot;break;}
                }
                while(slope!=0 && index<count) {
                    double t=(slope>0?index:count-index)/(double)count;
                    index++;
                    int knot=(int)Math.round((t*fadeSpan-from)/slope);
                    if(knot>i){next=knot;break;}
                }
            }
            i=Math.min(len,next);
            next+=phase>=0?4:step;
        }
    }
}
