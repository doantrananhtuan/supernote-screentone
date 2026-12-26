package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.graphics.*;
import android.view.MotionEvent;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ThemedReactContext;
import java.io.File;
import java.nio.file.*;
import java.util.*;

/** Paints with stand-ins for Android and looks at the result. Started by java.test.cjs. */
final class ToneDrawTest {
    private static final int W=480,H=360;
    private static Iterator<String> lines;
    private static File folder;

    private static JavaOnlyArray numbers() {
        JavaOnlyArray out=new JavaOnlyArray();
        for(String n:lines.next().split(" "))if(!n.isEmpty())out.pushDouble(Double.parseDouble(n));
        return out;
    }
    private static Bitmap page() {
        Bitmap b=Bitmap.createBitmap(W,H,Bitmap.Config.ARGB_8888);
        b.eraseColor(Color.WHITE);
        return b;
    }
    /** A page with a black area and some lines of different grays. */
    private static Bitmap drawing(boolean lines) {
        Bitmap b=page();
        Canvas c=new Canvas(b);
        Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        c.drawRect(0,0,W/2,H/2,pen);
        for(int i=0;lines && i<9;i++) {
            pen.setColor(Color.rgb(20*i,20*i,20*i));
            pen.setStrokeWidth(1+i);
            c.drawLine(20+50*i,H-5,W-60*i,20,pen);
        }
        return b;
    }
    private static Bitmap with(Bitmap below,TonePicture... pictures) {
        Bitmap b=page();
        Canvas c=new Canvas(b);
        c.drawBitmap(below,0,0,null);
        for(TonePicture p:pictures)if(p!=null)p.draw(c);
        return b;
    }
    private static int[] pixels(Bitmap b) {
        int[] px=new int[W*H];
        b.getPixels(px,0,W,0,0,W,H);
        return px;
    }
    /** How many pixels differ by more than this. */
    private static int off(Bitmap a,Bitmap b,int more) {
        int[] p=pixels(a),q=pixels(b);
        int n=0;
        for(int i=0;i<p.length;i++)if(Math.abs((p[i]&255)-(q[i]&255))>more)n++;
        return n;
    }
    private static void check(boolean ok,String what) { if(!ok)throw new AssertionError(what); }
    private static String save(Bitmap b,String name) throws Exception {
        File file=new File(folder,name);
        java.awt.image.BufferedImage out=new java.awt.image.BufferedImage(W,H,java.awt.image.BufferedImage.TYPE_INT_RGB);
        out.setRGB(0,0,W,H,pixels(b),0,W);
        javax.imageio.ImageIO.write(out,"png",file);
        return file.getPath();
    }
    private static float[] marks(JavaOnlyArray list) { return TonePicture.floats(list); }
    private static boolean[] reached(JavaOnlyArray list) {
        boolean[] out=new boolean[W*H];
        TonePen pen=new TonePen(W,H);
        pen.cover(marks(list),0);
        if(!pen.open())return out;
        pen.draw(marks(list),0);
        for(int i=0;i<pen.width*pen.height;i++)if(pen.share(i)>0)out[(pen.top+i/pen.width)*W+pen.left+i%pen.width]=true;
        return out;
    }
    private static TonePicture all(JavaOnlyArray list) { return TonePicture.of(marks(list),0,W,H,null); }

    // The page after an edit is the same whether it is painted anew or patched. There are two exceptions.
    // Where new marks and old ones that stay share a pixel, a patch can't know which cells are covered
    // already. And where an edit takes away all marks between two turns of one pen, the turns become one,
    // which changes some pixels where their marks cross, even far from the edit.
    private static String edits(int count) throws Exception {
        int plain=0,total=0,shared=0,turns=0;
        for(int n=0;n<count;n++) {
            JavaOnlyArray base=numbers(),want=numbers(),gone=numbers(),added=numbers(),tiles=numbers(),stay=numbers();
            for(boolean busy:new boolean[]{false,true}) {
                Bitmap paper=drawing(busy),before=with(paper,all(base)),after=with(paper,all(want));
                JavaOnlyMap under=JavaOnlyMap.of("tile",32,"tiles",tiles,"marks",stay,"paper",save(paper,"paper.png"));
                TonePaper.open(under.getString("paper"),new float[]{W,H});
                int[] patched=pixels(with(before,TonePicture.of(marks(added),0,W,H,under))),wanted=pixels(after);
                boolean[] old=reached(base),left=reached(gone),fresh=reached(added);
                int off=0;
                for(int i=0;i<W*H;i++)if(Math.abs((patched[i]&255)-(wanted[i]&255))>3) {
                    if(old[i] && fresh[i])shared++;
                    else if(!left[i] && !fresh[i])turns++;
                    else off++;
                }
                check(off==0,"edit "+n+" leaves "+off+" wrong pixels");
                // The paper from a page that had tone: right wherever the drawing has no fine detail.
                String path=save(before,"page.png");
                float[] tone=new float[base.size()+2];
                tone[0]=W;tone[1]=H;
                System.arraycopy(marks(base),0,tone,2,base.size());
                TonePaper.open(path,tone);
                off=off(TonePaper.get(path),paper,40);
                if(!busy)plain+=off;
                total+=off;
                TonePaper.close(path);
                check(TonePaper.get(path)==null,"paper stays in memory");
                try {TonePaper.open(path,new float[]{H,W});check(false,"a picture of another size");}
                catch(java.io.IOException e) {check(TonePaper.get(path)==null,"a picture of another size is kept");}
            }
        }
        // Not one for one: a solid tone may hide where two plain areas meet.
        plain/=count;
        check(plain<500,"the paper below plain areas has "+plain+" wrong pixels on average");
        check(turns<20*count,"the turns of the pens change "+turns+" pixels");
        return count+" edits, "+shared/(2*count)+" shared pixels on average, "+turns/2+" changed by the turns of the pens, paper guessed wrong in "+total/(2*count)+" of "+W*H+
            " pixels on average, in "+plain+" below plain areas";
    }

    private static final ThemedReactContext context=new ThemedReactContext();
    private static float[] at(int id,int tool,float x,float y) { return new float[]{id,tool,x,y}; }
    private static void touch(ToneInput.Sheet view,int action,int index,long time,float[]... pointers) {
        view.onTouchEvent(new MotionEvent(action,index,0,time,pointers));
    }
    private static String events() {
        String s=context.names.toString();
        context.names.clear();
        return s;
    }
    private static void input() throws Exception {
        ToneInput manager=new ToneInput();
        ToneInput.Sheet view=manager.make(context);
        view.resize(W,H);
        final int pen=MotionEvent.TOOL_TYPE_STYLUS,finger=MotionEvent.TOOL_TYPE_FINGER;
        JavaOnlyMap sheet=JavaOnlyMap.of("mode","fill","pattern","dot","percent",55,"spacing",1.0,"ink",0,"hand",false,"mm",5,
            "lineDir",3,"fade",true,"fadeDir",6,"fadeMode",0,"pageWidth",(double)W,"pageHeight",(double)H,"session",1);

        // Fingers never draw. A short tap reports itself, whether or not the pen may draw now.
        for(ReadableMap settings:new ReadableMap[]{null,sheet}) {
            manager.setSheet(view,settings);
            touch(view,0,0,0,at(0,finger,50,50));touch(view,2,0,50,at(0,finger,54,48));touch(view,1,0,90,at(0,finger,54,48));
            check(events().equals("[tone-c-tap]"),"a tap");
            touch(view,0,0,0,at(0,pen,50,50));touch(view,1,0,60,at(0,pen,50,50));
            check(!events().contains("tap"),"a dot of the pen is not a tap");
            touch(view,0,0,0,at(0,finger,50,50));touch(view,1,0,900,at(0,finger,50,50));
            touch(view,0,0,0,at(0,finger,50,50));touch(view,2,0,40,at(0,finger,90,50));touch(view,1,0,80,at(0,finger,52,50));
            touch(view,0,0,0,at(0,finger,50,50));touch(view,5,1,30,at(0,finger,50,50),at(1,finger,90,90));
            touch(view,6,1,60,at(0,finger,50,50),at(1,finger,90,90));touch(view,1,0,80,at(0,finger,50,50));
            touch(view,0,0,0,at(0,finger,50,50));touch(view,3,0,30,at(0,finger,50,50));touch(view,1,0,60,at(0,finger,50,50));
            check(events().equals("[]"),"a hand that rests, moves or has several fingers is not a tap");
        }

        // The pen draws while a hand rests on the page. Its loop shows at once what will be saved.
        context.events.clear();
        float[] palm=at(0,finger,400,300);
        double[] loop={40,30,400,40,380,300,60,280};
        touch(view,0,0,0,palm);
        touch(view,5,1,10,palm,at(1,pen,40,30));
        for(int i=2;i<loop.length;i+=2)touch(view,2,0,20,palm,at(1,pen,(float)loop[i],(float)loop[i+1]));
        touch(view,6,1,300,palm,at(1,pen,(float)loop[6],(float)loop[7]));
        touch(view,1,0,310,palm);
        check(events().equals("[tone-c-lift]"),"a loop");
        JavaOnlyMap lift=(JavaOnlyMap)context.events.get(0);
        check(lift.getArray("points").size()==8 && lift.getInt("sequence")==2 && lift.getInt("percent")==55,"what the loop carries");
        Bitmap shown=page(),want=with(page(),TonePicture.of(ToneFill.marks(loop,W,H,"dot",55,1,0,false,3,true,6,0),0,W,H,null));
        view.show(new Canvas(shown));
        check(off(shown,want,0)==0 && off(shown,page(),9)>5000,"the picture at the lift");
        // It goes when the JS side has its own.
        manager.presented(view,2);
        shown=page();view.show(new Canvas(shown));
        check(off(shown,page(),0)==0,"a picture that is no longer needed");

        // On a page with tone, a loop first takes away what is there. An eraser does only that.
        Bitmap paper=drawing(true),before=with(paper,TonePicture.of(ToneFill.marks(new double[]{10,10,470,10,470,350,10,350},W,H,"line",35,2,201,false,3,false,0,0),0,W,H,null));
        String path=save(paper,"paper.png");
        TonePaper.open(path,new float[]{W,H});
        for(String mode:new String[]{"fill","erase"}) {
            JavaOnlyMap next=new JavaOnlyMap();
            next.merge(sheet);
            next.putString("mode",mode);next.putString("paper",path);
            manager.setSheet(view,next);
            int[] box={100,80,300,80,300,240,100,240};
            touch(view,0,0,0,at(0,pen,box[0],box[1]));
            for(int i=2;i<8;i+=2)touch(view,2,0,20,at(0,pen,box[i],box[i+1]));
            touch(view,1,0,90,at(0,pen,box[6],box[7]));
            shown=with(before);view.show(new Canvas(shown));
            TonePicture tone=mode.equals("erase")?null:
                TonePicture.of(ToneFill.marks(new double[]{100,80,300,80,300,240,100,240},W,H,"dot",55,1,0,false,3,true,6,0),0,W,H,null);
            int[] a=pixels(shown),b=pixels(with(paper,tone)),c=pixels(with(before,tone));
            for(int y=0;y<H;y++)for(int x=0;x<W;x++) {
                boolean in=x>=100 && x<300 && y>=80 && y<240;
                check(Math.abs((a[y*W+x]&255)-((in?b:c)[y*W+x]&255))<=1,mode+" at "+x+","+y);
            }
            manager.presented(view,9);
        }
        // The way of the brush stays as it was until the JS side has the lighter tone, also below the next one.
        JavaOnlyMap brush=new JavaOnlyMap();
        brush.merge(sheet);
        brush.putString("mode","scrape");
        manager.setSheet(view,brush);
        Bitmap[] seen=new Bitmap[3];
        for(int i=0;i<2;i++) {
            touch(view,0,0,0,at(0,pen,60,60+90*i));
            touch(view,2,0,20,at(0,pen,350,120+90*i));
            view.show(new Canvas(seen[i]=page()));
            touch(view,1,0,60,at(0,pen,350,120+90*i));
            view.show(new Canvas(shown=page()));
            check(off(shown,seen[i],0)==0,"the brush "+i+" after the lift");
        }
        check(off(seen[0],page(),9)>300 && off(seen[1],seen[0],9)>300,"both ways of the brush");
        lift=(JavaOnlyMap)context.events.get(context.events.size()-1);
        manager.presented(view,lift.getInt("sequence")-1);
        view.show(new Canvas(shown=page()));
        check(off(shown,page(),9)>300 && off(shown,seen[1],9)>300,"only the second one is left");
        manager.presented(view,lift.getInt("sequence"));
        view.show(new Canvas(shown=page()));
        check(off(shown,page(),0)==0,"no brush on the lighter tone");
        // One that JS will never answer goes with the permission to draw.
        touch(view,0,0,0,at(0,pen,60,60));touch(view,1,0,50,at(0,pen,60,60));
        view.show(new Canvas(shown=page()));
        check(off(shown,page(),9)>50,"a tap of the brush");
        manager.setSheet(view,null);
        view.show(new Canvas(shown=page()));
        check(off(shown,page(),0)==0,"no brush without permission to draw");
        events();
        // Without permission to draw there is nothing left of all this.
        manager.setSheet(view,null);
        touch(view,0,0,0,at(0,pen,50,50));touch(view,1,0,50,at(0,pen,50,50));
        check(events().equals("[]"),"a pen that must not draw");
    }
    // The sample in the options fills its box up to the margin, at the scale of the page on the screen.
    private static void sample() {
        ToneDots manager=new ToneDots();
        ToneDots.Drawing view=manager.make(context);
        JavaOnlyMap look=JavaOnlyMap.of("mode","fill","pattern","cross","percent",35,"spacing",1.0,"ink",0,"hand",false,
            "lineDir",3,"fade",false,"fadeDir",6,"fadeMode",0,"zoom",0.5,"margin",8.0);
        manager.setLook(view,look);
        view.resize(W/2,H/2);
        Bitmap b=page();
        view.show(new Canvas(b));
        int[] px=pixels(b);
        double dark=0;
        for(int y=0;y<H;y++)for(int x=0;x<W;x++) {
            int ink=255-(px[y*W+x]&255);
            if(x<4 || y<4 || x>=W/2-3 || y>=H/2-3)check(ink==0,"the margin at "+x+","+y);
            dark+=ink/255.0;
        }
        dark/=(W/2-8)*(H/2-8);
        check(dark>0.27 && dark<0.37,"the sample is "+dark+" dark");
        // One with a name is drawn once for all views. They show as much of it as they have room for.
        JavaOnlyMap named=JavaOnlyMap.of("name","cross 35","side",72,"mode","fill","pattern","cross","percent",35,"spacing",1.0,
            "ink",0,"hand",false,"lineDir",0,"fade",false,"fadeDir",0,"fadeMode",0,"zoom",1.0,"margin",-12.0);
        check(ToneDots.sample(named)==ToneDots.sample(JavaOnlyMap.deepClone(named)),"a sample was drawn twice");
        manager.setLook(view,named);
        view.resize(60,40);
        view.show(new Canvas(b=page()));
        px=pixels(b);
        dark=0;
        for(int y=0;y<H;y++)for(int x=0;x<W;x++) {
            int ink=255-(px[y*W+x]&255);
            if(x>=60 || y>=40)check(ink==0,"beyond the view at "+x+","+y);
            dark+=ink/255.0/60/40;
        }
        check(dark>0.3 && dark<0.4,"the cut-out is "+dark+" dark");
        view.resize(W/2,H/2);
        // Marks and samples of another size than before.
        manager.setLook(view,null);
        view.show(new Canvas(b=page()));
        check(off(b,page(),0)==0,"no marks");
        manager.setMarks(view,JavaOnlyArray.of(W,H,100,100,10,300,100,0));
        view.show(new Canvas(b=page()));
        check((pixels(b)[50*W+100]&255)==0 && off(b,page(),9)<700,"a line at half size");
    }

    public static void main(String[] args) throws Exception {
        folder=new File(args[0]);
        lines=Files.readAllLines(Paths.get(args[1])).iterator();
        input();
        sample();
        System.out.println(edits(Integer.parseInt(lines.next())));
    }
}
