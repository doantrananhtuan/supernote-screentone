package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import java.nio.file.*;

/**
 * How dark tone comes out once Note has drawn it. Every line of the input has the size of a page, its
 * marks and, after a bar each, boxes. For each box this prints the covered share in percent.
 */
public final class ToneShadeTest {
    public static void main(String[] args) throws Exception {
        StringBuilder out=new StringBuilder();
        for(String line:Files.readAllLines(Paths.get(args[1]))) {
            String[] parts=line.split("\\|"),numbers=parts[0].trim().split(" ");
            float[] marks=new float[numbers.length-2];
            for(int i=0;i<marks.length;i++)marks[i]=Float.parseFloat(numbers[i+2]);
            TonePen pen=new TonePen(Integer.parseInt(numbers[0]),Integer.parseInt(numbers[1]));
            pen.cover(marks,0);
            if(!pen.open())throw new AssertionError("nothing to draw");
            pen.draw(marks,0);
            for(int n=1;n<parts.length;n++) {
                String[] box=parts[n].trim().split(" ");
                int left=Integer.parseInt(box[0]),top=Integer.parseInt(box[1]),right=Integer.parseInt(box[2]),bottom=Integer.parseInt(box[3]);
                long covered=0;
                for(int y=Math.max(top,pen.top);y<Math.min(bottom,pen.top+pen.height);y++)
                    for(int x=Math.max(left,pen.left);x<Math.min(right,pen.left+pen.width);x++)
                        covered+=pen.share((y-pen.top)*pen.width+x-pen.left);
                out.append(100.0*covered/65536/((right-left)*(long)(bottom-top))).append(n+1<parts.length?" ":"\n");
            }
        }
        System.out.print(out);
    }
}
