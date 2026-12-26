// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// TonePen.java for the browser: how Note paints strokes, in cells of a quarter of a page pixel.
import {samples,nib} from '../../source/stroke/hand';
const nearest=n=>Math.floor(n+.5),bits=n=>{let c=0;for(;n;n&=n-1)c++;return c;};
const discs=new Map();
function discOf(size,placeX,placeY,cols,rows) {
  const out=new Uint16Array(cols*rows);
  for(let row=0;row<size;row++) {
    const far=2*row-size+1;
    let start=0;
    while((size-1-2*start)**2+far*far>size*size)start++;
    for(let col=start;col<size-start;col++) {
      const x=placeX+col,y=placeY+row;
      out[(y>>2)*cols+(x>>2)]|=1<<4*(y&3)+(x&3);
    }
  }
  return out;
}
// Puts the cells of a pixel on top of what the other pen has left there before.
function put(below,cells) {
  const n=bits(cells&0xffff),on=4096*n,show=(below>>>8)*(16-n)>>4,all=on+show;
  return all?all<<8|Math.floor((on*(cells>>>16&255)+show*(below&255)+all/2)/all):0;
}
export class Pen {
  constructor(pageWidth,pageHeight,width=pageWidth,height=pageHeight) {
    Object.assign(this,{pageWidth,pageHeight,width,height,cells:new Int32Array(width*height),below:new Int32Array(width*height),turn:0});
    const upright=pageHeight>=pageWidth;
    this.unitsX=upright?11864:15819;this.unitsY=upright?15819:11864;
  }
  cellX(x){return nearest((this.unitsX-nearest((this.pageWidth-1-x)*this.unitsX/(this.pageWidth-1)))*(4*this.pageWidth-1)/this.unitsX);}
  cellY(y){return nearest(nearest(y*this.unitsY/(this.pageHeight-1))*(4*this.pageHeight-1)/this.unitsY);}
  // Thickness in hundredths of a pixel.
  stroke(points,pressures,thickness,pressed,ink) {
    this.ink=ink===254?255:ink;this.pause=0;
    if(this.pressed!=null && this.pressed!==pressed)this.turn=this.turn+1&255;
    this.pressed=pressed;
    let worn=0,level=0;
    points.forEach((p,i)=>{
      const endX=this.cellX(p.x),endY=this.cellY(p.y);
      if(!i){this.x=endX;this.y=endY;return;}
      let want=nearest(4*thickness/100)+1;
      if(pressed) {
        const mean=Math.floor((pressures[i-1]+pressures[i])/2);
        level=i===1?Math.floor(mean/10):Math.min(Math.max(level,Math.floor((mean-15)/10)),Math.floor((mean+14)/10));
        const share=Math.max(.25,Math.min(1,.5441*Math.log(level+1.27)-1.8329));
        want=4*Math.max(2,nearest(Math.floor((thickness+350)/100)*share))+1;
      }
      if(i===1 || want>=this.size){this.size=want;worn=0;}
      const dx=Math.abs(endX-this.x),dy=-Math.abs(endY-this.y);
      let rest=dx+dy;
      for(;;) {
        if(this.size>want && ++worn===8){this.size--;worn=0;}
        if(this.x===endX && this.y===endY)break;
        this.touch();
        const twice=2*rest;
        if(twice>=dy){rest+=dy;this.x+=endX>this.x?1:-1;}
        if(twice<=dx){rest+=dx;this.y+=endY>this.y?1:-1;}
      }
    });
    this.touch();
  }
  touch(){if(!this.pause)this.disc();this.pause=(this.pause+1)%5;}
  disc() {
    const {size,cells,below,width,height,ink,turn}=this,tag=turn<<8|ink,fromX=this.x-(size>>1),fromY=this.y-(size>>1),placeX=fromX&3,placeY=fromY&3;
    const cols=(placeX+size+3)>>2,rows=(placeY+size+3)>>2,kind=16*size+4*placeY+placeX;
    let disc=discs.get(kind);
    if(!disc)discs.set(kind,disc=discOf(size,placeX,placeY,cols,rows));
    const startX=fromX>>2,startY=fromY>>2;
    for(let row=Math.max(0,-startY);row<rows && startY+row<height;row++)
      for(let col=Math.max(0,-startX);col<cols && startX+col<width;col++) {
        const i=(startY+row)*width+startX+col,covered=disc[row*cols+col];
        let old=cells[i];
        if(old>>>16===tag){cells[i]=old|covered;continue;}
        if(!covered)continue;
        if(old>>>24!==turn){if(old&0xffff)below[i]=put(below[i],old);old=0;}
        const stay=bits(old&~covered&0xffff),come=bits(covered);
        cells[i]=turn<<24|Math.floor((stay*(old>>>16&255)+come*ink+(stay+come)/2)/(stay+come))<<16|(old|covered)&0xffff;
      }
  }
  // Marks as overlay() in stroke/dots.js packs them.
  marks(data,from=0) {
    for(let i=from;i<data.length;) {
      const [x,y,w,ex,ey,code]=data.slice(i,i+6),type=code>>8,thickness=Math.abs(Math.round(w*100)),ink=code&255;
      const varied=(type&128)!==0,length=!type?6:varied?16:9,a={x,y},b={x:ex,y:ey};
      if(!type){this.stroke([a,b],[2048,2048],thickness,false,ink);i+=6;continue;}
      const [seed,offset,span]=data.slice(i+6,i+9),n=varied?data.slice(i+9,i+16):null,phase=(type&127)-2;
      const hand=seed<0?undefined:{seed,offset,span},wave=phase<0?undefined:phase;
      let fade,line;
      if(n) {
        const own=n[3]>=8,mode=n[3]&7;
        if(n[1]>0)fade=mode>2?{x:n[0],rx:n[1],y:n[2],ry:n[6],mode}:{from:n[0],span:n[1],dir:n[2],mode};
        if(own)line=nib(n[5],n[4],x!==ex && y!==ey,wave!=null,!!hand,!!fade);
        else if(fade)Object.assign(fade,n[4]===-1024?{}:{bias:n[4]},n[5]?{scale:n[5]}:{});
      }
      const {points,pressures}=samples(a,b,hand,wave,fade,line);
      this.stroke(points,pressures,thickness,varied || type<256 && seed>=0,ink);
      i+=length;
    }
  }
  picture() {
    const out=new ImageData(this.width,this.height),pixels=new Uint32Array(out.data.buffer);
    this.cells.forEach((n,i)=>{if(n&0xffff){const all=put(this.below[i],n),g=all&255;
      pixels[i]=255-(255*(65536-(all>>>8))>>16)<<24|g<<16|g<<8|g;}});
    return out;
  }
}
