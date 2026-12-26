package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import java.util.Arrays;

/**
 * Draws marks the way Note draws the strokes they stand for. Note divides every pixel of the page
 * into four by four cells, which a pen covers or not. There are no soft edges. Strokes in a row share
 * these cells while they have the same pen. With the other pen Note starts anew, on top of the finished
 * pixels. docs/DEVELOPMENT.md has the rules and tells how they were measured.
 *
 * Marks have the layout that overlay() in stroke/dots.js gives them.
 */
final class TonePen implements ToneHand.PointSink {
    /** The part of the page that is drawn, in page pixels. */
    int left,top,width,height;
    /** The covered cells of each pixel in the lower 16 bits, above them the gray of their ink and the turn. */
    private int[] cells;
    /**
     * What the turns before that one have left in each pixel: the gray of the inks, and above it the covered
     * share in 65536ths. Null as long as there is only one pen.
     */
    private int[] below;
    /** The gray of the only ink so far, -1 for none and -2 for several. */
    int tint=-1;
    private final int pageWidth,pageHeight,unitsX,unitsY;
    private double minX,minY,maxX=0,maxY=0;
    // Ready-made discs by size and by their place in the first pixel.
    private short[][] discs=new short[1600][];

    // The stroke at hand. Its thickness is in hundredths of a pixel, everything else in cells.
    private int ink,thickness,points,x,y,size,pause,worn,lastPressure,level;
    private boolean pressed;
    // The pens take turns. A turn counts up to 255 and starts again, tag is that number and the ink.
    private int turn=-1,tag;

    TonePen(int pageWidth,int pageHeight) {
        this.pageWidth=pageWidth;this.pageHeight=pageHeight;
        // Note keeps points in the units of the pen, on the Manta as well as on the smaller tablets.
        boolean manta=Math.max(pageWidth,pageHeight)>1872,upright=pageHeight>=pageWidth;
        int small=manta?16224:11864,large=manta?21632:15819;
        unitsX=upright?small:large;unitsY=upright?large:small;
        minX=pageWidth;minY=pageHeight;
    }

    static int type(float code) { return (int)code>>8; }
    static int length(float code) { return type(code)==0?6:(type(code)&128)==0?9:16; }

    /** Extends the part of the page that is drawn. */
    void cover(double x,double y,double endX,double endY,double r) {
        minX=Math.min(minX,Math.min(x,endX)-r);maxX=Math.max(maxX,Math.max(x,endX)+r);
        minY=Math.min(minY,Math.min(y,endY)-r);maxY=Math.max(maxY,Math.max(y,endY)+r);
    }
    void cover(float[] marks,int from) {
        // The pressure pen is wider than its thickness says. Waves leave their course by 12 pixels.
        for(int i=from;i<marks.length;i+=length(marks[i+5]))
            cover(marks[i],marks[i+1],marks[i+3],marks[i+4],Math.abs(marks[i+2])/2+(type(marks[i+5])==0?1.5:16));
    }
    /** Lays out the cells. False if there is nothing to draw on. */
    boolean open() {
        left=(int)Math.max(0,Math.floor(minX));top=(int)Math.max(0,Math.floor(minY));
        width=(int)Math.min(pageWidth,Math.ceil(maxX))-left;height=(int)Math.min(pageHeight,Math.ceil(maxY))-top;
        if(width<=0 || height<=0)return false;
        cells=new int[width*height];
        return true;
    }
    /** Uncovers the cells of an area, in page pixels. */
    void clear(int x,int y,int endX,int endY) {
        int from=Math.max(0,x-left),to=Math.min(width,endX-left);
        for(int row=Math.max(0,y-top);from<to && row<Math.min(height,endY-top);row++)
            for(int[] sheet:new int[][]{cells,below})
                if(sheet!=null)Arrays.fill(sheet,row*width+from,row*width+to,0);
    }
    /** How much of a pixel is covered, in 65536ths. */
    int share(int i) { return below==null?4096*Integer.bitCount(cells[i]&0xffff):put(below[i],cells[i])>>>8; }
    /** The same up to 255. Rounded up, so that white paper gets the very gray that Note writes. */
    int alpha(int i) { return 255-(255*(65536-share(i))>>16); }
    /** The gray of the ink on a pixel. */
    int gray(int i) { return (below==null?cells[i]>>>16:put(below[i],cells[i]))&255; }

    void draw(float[] marks,int from) {
        int[] n=new int[16];
        for(int i=from,length;i<marks.length;i+=length) {
            length=length(marks[i+5]);
            for(int k=0;k<length;k++)n[k]=(int)marks[i+k];
            int type=type(marks[i+5]);
            // The code of white ink.
            ink=(n[5]&255)==254?255:n[5]&255;
            tint=tint==-1 || tint==ink?ink:-2;
            // Old marks that are painted white have a negative width.
            thickness=Math.abs(Math.round(marks[i+2]*100));
            points=pause=0;
            boolean varied=(type&128)!=0,before=pressed;
            pressed=varied || type<256 && type>0 && n[6]>=0;
            if(turn<0)turn=0;
            else if(pressed!=before) {
                turn=turn+1&255;
                if(below==null)below=new int[cells.length];
            }
            tag=turn<<8|ink;
            if(type==0) {
                point(n[0],n[1],0);
                point(n[3],n[4],0);
            } else {
                if(!varied)Arrays.fill(n,9,16,0);
                ToneHand.trace(n[0],n[1],n[3],n[4],n[6],n[7],n[8],(type&127)-2,n[9],n[10],n[11],n[12],varied?n[13]:ToneHand.LEGACY,n[14],n[15],this);
            }
            touch();
        }
    }

    private static int nearest(double n) { return (int)Math.floor(n+.5); }
    private int cellX(int x) {
        return nearest((unitsX-nearest((double)(pageWidth-1-x)*unitsX/(pageWidth-1)))*(4.0*pageWidth-1)/unitsX);
    }
    private int cellY(int y) {
        return nearest(nearest((double)y*unitsY/(pageHeight-1))*(4.0*pageHeight-1)/unitsY);
    }
    @Override public void point(int pageX,int pageY,int pressure) {
        int endX=cellX(pageX),endY=cellY(pageY);
        if(points++==0) {
            x=endX;y=endY;
        } else {
            int want=pressed?pressedSize(pressure):(4*thickness+50)/100+1;
            // A line gets wider at once and thinner step by step.
            if(points==2 || want>=size){size=want;worn=0;}
            int dx=Math.abs(endX-x),dy=-Math.abs(endY-y),rest=dx+dy;
            while(true) {
                if(size>want && ++worn==8){size--;worn=0;}
                if(x==endX && y==endY)break;
                touch();
                int twice=2*rest;
                if(twice>=dy){rest+=dy;x+=endX>x?1:-1;}
                if(twice<=dx){rest+=dx;y+=endY>y?1:-1;}
            }
        }
        lastPressure=pressure;
    }
    // The size of the discs from the last point to this one. Small changes of the pressure do not count,
    // and however light the touch, nine cells are the least.
    private int pressedSize(int pressure) {
        int mean=(lastPressure+pressure)/2;
        level=points==2?mean/10:Math.min(Math.max(level,(mean-15)/10),(mean+14)/10);
        double share=Math.max(.25,Math.min(1,.5441*Math.log(level+1.27)-1.8329));
        return 4*Math.max(2,nearest((thickness+350)/100*share))+1;
    }
    // Note sets a disc on every fifth cell of the way, also across the points of a stroke.
    private void touch() {
        if(pause==0)disc();
        pause=(pause+1)%5;
    }
    private void disc() {
        int fromX=x-size/2,fromY=y-size/2,placeX=fromX&3,placeY=fromY&3;
        int cols=(placeX+size+3)>>2,rows=(placeY+size+3)>>2,kind=16*size+4*placeY+placeX;
        if(kind>=discs.length)discs=Arrays.copyOf(discs,2*kind);
        short[] disc=discs[kind];
        if(disc==null)discs[kind]=disc=disc(size,placeX,placeY,cols,rows);
        int startX=(fromX>>2)-left,startY=(fromY>>2)-top;
        for(int row=Math.max(0,-startY);row<rows && startY+row<height;row++)
            for(int col=Math.max(0,-startX),i=(startY+row)*width+startX;col<cols && startX+col<width;col++) {
                int covered=disc[row*cols+col]&0xffff,old=cells[i+col];
                cells[i+col]=old>>>16==tag?old|covered:over(i+col,old,covered);
            }
    }
    // Within a turn a later ink replaces an earlier one, cell by cell.
    private int over(int i,int old,int covered) {
        if(covered==0)return old;
        if(old>>>24!=turn) {
            if((old&0xffff)!=0)below[i]=put(below[i],old);
            old=0;
        }
        int stay=Integer.bitCount(old&~covered&0xffff),come=Integer.bitCount(covered);
        return turn<<24 | (stay*(old>>>16&255)+come*ink+(stay+come)/2)/(stay+come)<<16 | (old|covered)&0xffff;
    }
    // Puts the cells of a pixel on top of what is below them.
    private static int put(int below,int cells) {
        int n=Integer.bitCount(cells&0xffff),on=4096*n,show=(below>>>8)*(16-n)>>4,all=on+show;
        return all==0?0:all<<8 | (on*(cells>>>16&255)+show*(below&255)+all/2)/all;
    }
    private static short[] disc(int size,int placeX,int placeY,int cols,int rows) {
        short[] out=new short[cols*rows];
        for(int row=0;row<size;row++) {
            // Twice the distance from the center.
            int far=2*row-size+1,start=0;
            while((size-1-2*start)*(size-1-2*start)+far*far>size*size)start++;
            for(int col=start;col<size-start;col++) {
                int cellX=placeX+col,cellY=placeY+row;
                out[(cellY>>2)*cols+(cellX>>2)]|=1<<4*(cellY&3)+(cellX&3);
            }
        }
        return out;
    }
}
