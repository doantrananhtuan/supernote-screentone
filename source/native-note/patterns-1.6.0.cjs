// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Only for the tests: how version 1.6.0 laid out a fill. Pages have lines from it, with a fade or by hand
// wider than their percentage says. They stay as they are, and note-page.png shows how Note draws them.
const {linePower,noise,waveAt,isRound,fadeSpan,strokeFade,fadeAt,advanceFade,passing}=require('../stroke/hand');
const {fill,scrape,vectors,levels,pitchFor,thickness,lineWidth,lineKey,rise,location,segmentDistance2}=require('../stroke/dots');

const patterns=[
  ['dot','Dots'],['line','Hatch'],['cross','Cross'],['grain','Grain'],['wave','Waves']
];
const isPattern=kind=>patterns.some(([key])=>key===kind);

// Use y = sign*x + b, swapping axes for verticals. Round once per stripe.
// Below one pixel, leave out whole stripes instead of drawing gray strokes.
const swap=({x,y})=>({x:y,y:x});
const transpose=edges=>edges.map(({p,q})=>({p:swap(p),q:swap(q)}));
const scaleFor=sign=>sign===0?1:Math.SQRT2;
const isVertical=kind=>kind==='v'||kind==='cv';
const isHorizontal=kind=>kind==='h'||kind==='ch';
function segment(start,end,sign,b,{kind,wave}) {
  const y=b+sign*start+(wave==null?0:Math.round(waveAt(wave)));
  if(isVertical(kind))return lineKey(y,start,end-start,kind);
  return lineKey(start,y,(sign||1)*(end-start),kind);
}

// A wave is straight in coordinates (x, y - wave(x)). Split edges only
// at slope changes. A vertical screen uses the same math after transposing.
function flatten(edges,phase) {
  const out=[];
  const flat=p=>({x:p.x,y:p.y-waveAt(p.x+phase)});
  for(const {p,q} of edges) {
    const a=p.x<=q.x?p:q,b=p.x<=q.x?q:p;
    let prev=flat(a);
    for(let x=(Math.floor((a.x+phase)/4)+1)*4-phase;x<b.x;x+=4) {
      const next=flat({x,y:a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x)});
      out.push({p:prev,q:next});
      prev=next;
    }
    out.push({p:prev,q:flat(b)});
  }
  return out;
}
function geometry(key,value) {
  const vertical=isVertical(value.kind),len=rise(key);
  const a=vertical?swap(location(key)):location(key);
  const sign=vertical||isHorizontal(value.kind)?0:Math.sign(len);
  const phase=value.wave==null?null:(value.wave-a.x)&63;
  const b=a.y-sign*a.x-(phase==null?0:Math.round(waveAt(value.wave)));
  return {vertical,left:a.x,right:a.x+Math.abs(len),sign,phase,b};
}
// Reserve room for a one-pixel drift and the peak of the pressure curve.
const clipRadius=value=>value.hand?1+1.22*thickness(value)/200:thickness(value)/200;
function stripeRank(b,sign,spacing) {
  const row=Math.floor(b/(scaleFor(sign)*pitchFor(spacing)));
  const rank=row*0.618033989+(sign<0?0.5:0.25);
  return rank-Math.floor(rank);
}
function visible(b,sign,value) {
  if(value.power<4)return false;
  const w=lineWidth(value);
  if(w>=1)return true;
  return stripeRank(b,sign,value.spacing)<w;
}

function putRun(out,sign,b,left,start,end,value,power) {
  if(start>=end)return;
  const mark=power===value.power?value:{...value,power};
  // Preserve existing hairlines unless a fade or scrape changes their power.
  if(mark!==value && !visible(b,sign,mark))return;
  let part=mark;
  if(mark.hand) {
    const {seed,offset=0,span=end-start}=mark.hand;
    part={...mark,hand:{seed,offset:offset+(mark.hand.span?start-left:0),span}};
  }
  if(mark.wave!=null)part={...part,wave:(mark.wave+start-left)&63};
  if(mark.fade && start!==left) {
    const dx=start-left;
    const dy=sign*dx+(mark.wave==null?0:Math.round(waveAt(part.wave))-Math.round(waveAt(mark.wave)));
    part={...part,fade:isVertical(mark.kind)?advanceFade(mark.fade,dy,dx):advanceFade(mark.fade,dx,dy)};
  }
  out.set(segment(start,end,sign,b,part),part);
}

function runs(out,sign,b,left,right,value,powerAt) {
  let start=left,last=0;
  for(let x=left;x<=right;x++) {
    const power=x<right?powerAt(x):0;
    if(power===last)continue;
    if(last)putRun(out,sign,b,left,start,x,value,last);
    start=x;
    last=power;
  }
}

function cut(out,edges,sign,b,left,right,value,inside) {
  if(left>=right)return;
  const hits=[],near=[];
  const radius=value.wave==null?clipRadius(value):clipRadius(value)*1.3+0.55;
  const reach=radius*scaleFor(sign);
  for(const edge of edges) {
    const {p,q}=edge;
    const u=p.y-sign*p.x-b,v=q.y-sign*q.x-b;
    if((u>0)!==(v>0))hits.push(p.x+(q.x-p.x)*u/(u-v));
    if(Math.min(u,v)<=reach && Math.max(u,v)>=-reach)near.push(edge);
  }
  hits.sort((a,b)=>a-b);
  if(!inside && !hits.some((x,i)=>i%2 && x>hits[i-1] && x>left && hits[i-1]<right)) {
    out.set(segment(left,right,sign,b,value),value);
    return;
  }
  if(inside) {
    if(!hits.length)return;
    left=Math.max(left,Math.ceil(hits[0]-0.5));
    right=Math.min(right,Math.ceil(hits[hits.length-1]-0.5));
    if(left>=right)return;
  }
  // Clip both the centre and the round caps. Test only the portions of
  // each edge close to this stripe, even on very long freehand outlines.
  const blocked=new Uint8Array(right-left+1);
  for(const {p,q} of near) {
    const start=Math.max(left,Math.ceil(Math.min(p.x,q.x)-radius));
    const end=Math.min(right,Math.floor(Math.max(p.x,q.x)+radius));
    for(let x=start;x<=end;x++) {
      if(segmentDistance2(x,b+sign*x,p,q)<radius*radius)blocked[x-left]=1;
    }
  }
  // A hit flips parity at the first segment whose midpoint reaches it.
  // Skip over whole clear intervals, excluding both caps at each blocked point.
  // A pair of crossings between the same two midpoints cancels. Do not
  // split one continuous Note stroke at such a subpixel notch.
  let count=0;
  for(const hit of hits) {
    const x=Math.min(right,Math.max(left,Math.ceil(hit-0.5)));
    if(count && hits[count-1]===x)count--;
    else hits[count++]=x;
  }
  const origin=inside?0:left;
  let start=left;
  for(let i=0;i<=count;i++) {
    const end=i===count?right:hits[i];
    if(!!(i%2)===inside) {
      while(start<end) {
        const stop=blocked.indexOf(1,start-left);
        if(stop<0 || stop+left>end) {
          putRun(out,sign,b,origin,start,end,value,value.power);
          break;
        }
        putRun(out,sign,b,origin,start,left+stop-1,value,value.power);
        const clear=blocked.indexOf(0,stop+1);
        if(clear<0)break;
        start=left+clear;
      }
    }
    start=end;
  }
}

function drawFamily(out,edges,sign,size,base,hand) {
  if(isVertical(base.kind)) {
    edges=transpose(edges);
    size={width:size.height,height:size.width};
  }
  if(base.wave!=null)edges=flatten(edges,0);
  const pitch=scaleFor(sign)*pitchFor(base.spacing);
  let min=Infinity,max=-Infinity;
  for(const {p,q} of edges) {
    const a=p.y-sign*p.x,b=q.y-sign*q.x;
    min=Math.min(min,a,b);
    max=Math.max(max,a,b);
  }
  for(let row=Math.floor(min/pitch)-1;row<=Math.ceil(max/pitch);row++) {
    const b=Math.round((row+0.5)*pitch);
    // Keep a single native stroke per stripe. Scraping may split it later.
    const axis=isVertical(base.kind)?2:sign;
    const value=hand?{...base,power:linePower(base.power,row,axis),
      hand:{seed:Math.floor(noise(row,axis,131)*65536)}}:base;
    if(!visible(b,sign,value))continue;
    const radius=clipRadius(value);
    if(!sign) {
      if(b>=radius && b<=size.height-radius)
        cut(out,edges,0,b,Math.ceil(radius),Math.floor(size.width-radius),value,true);
      continue;
    }
    const left=Math.ceil(Math.max(radius,sign===1 ? radius-b : b-size.height+radius));
    const right=Math.floor(Math.min(size.width-radius,sign===1 ? size.height-radius-b : b-radius));
    cut(out,edges,sign,b,left,right,value,true);
  }
}

function paintTone(before,size,path,options) {
  const {pattern='dot',percent,spacing,ink=0,hand=false,lineDir=3,fade=false,fadeDir=2}=options;
  if(path.length<3 || !isPattern(pattern))return before;
  const lines=pattern==='line'||pattern==='cross'||pattern==='wave';
  const edges=path.map((p,i)=>({p,q:path[(i+1)%path.length]}));
  const stripes=new Map();
  if(lines) {
    const cross=pattern==='cross';
    const kinds=cross?['ch','cross','cv','cross']:['h','line','v','line'];
    for(const dir of cross?[lineDir,(lineDir+2)%4]:[lineDir]) {
      const value={power:percent*10,spacing,kind:kinds[dir]};
      if(ink)value.ink=ink;
      if(pattern==='wave')value.wave=0;
      drawFamily(stripes,edges,[0,1,0,-1][dir],size,value,hand);
    }
  }
  const marks=lines && fade?fadeLines(stripes,path,fadeDir,options.fadeMode):stripes;
  if(lines && !marks.size)return before;
  const next=fill(before,size,path,percent,spacing,lines?'clear':pattern,options);
  if(next===before)return before;
  trimLines(before,next,edges);
  for(const [key,value] of marks)next.set(key,value);
  return next;
}

// A single pressure profile per clipped stroke. All stripes, including both
// Cross families, use the projection of the entire selection.
function fadeLines(stripes,path,dir,mode=0) {
  const [vx,vy]=vectors[dir],out=new Map(),over=fadeSpan(path,dir,mode);
  if(!over)return out;
  for(const [key,value] of stripes) {
    const {x,y}=location(key),fade=strokeFade(over,dir,mode,x,y),faded={...value,fade};
    const {vertical,sign,b,left,right}=geometry(key,value);
    const w=lineWidth(value),rank=stripeRank(b,sign,value.spacing);
    const width=scaleFor(sign)*w;
    const spread=Math.min(240,1024/width);
    let threshold=0;
    if(value.hand && value.wave==null) {
      // Noise already has its own pressure samples and tip taper.
      fade.bias=Math.round((2*rank-1)*spread);
      threshold=rank/Math.min(1,w)*Math.min(1,(sign?1.2:1.8)/w);
    } else if(value.wave==null) {
      // Pixel centres form pairs across an integer axis, with one extra
      // centre on a diagonal. Align the ramp to the nearest visible width.
      const peak=sign?1+2*Math.floor(width/2):Math.max(2,2*Math.round(width/2));
      fade.scale=Math.max(896,Math.min(1152,Math.round(1024*peak/width)));
      fade.bias=Math.round((1-2*rank)*spread);
      threshold=rank/Math.min(1,w)*(sign?1:2)/peak;
    }
    if(isRound(mode)) {
      // The pressure pen has a least width. Where the fade asks for less, the lines end one after the
      // other, at the sides or around the center.
      const most=Math.floor(Math.max(1,w)+3.5),least=Math.max(2,Math.round(most/4));
      const end=rank/Math.min(1,w)*(least+0.25)/(most+0.25),t=mode===3?1-end:end;
      const {at,rise,low}=passing(fade,vertical?0:1,vertical?1:sign),half=Math.sqrt((t*t-low)/rise);
      const from=left+Math.max(0,Math.ceil(at-half)),to=Math.min(right,left+Math.floor(at+half));
      if(mode===3) {
        if(t*t>low)putRun(out,sign,b,left,from,to,faded,value.power);
      } else if(t*t>low) {
        putRun(out,sign,b,left,left,Math.min(right,left+Math.floor(at-half)),faded,value.power);
        putRun(out,sign,b,left,left+Math.max(0,Math.ceil(at+half)),right,faded,value.power);
      } else out.set(key,faded);
      continue;
    }
    const slope=16*(vertical?vy:vx+sign*vy);
    if(!slope) {
      if(fadeAt(fade,0,0)<threshold)continue;
    } else if(mode!==2 && value.wave==null) {
      const near=mode===1?threshold/2:0,far=mode===1?1-threshold/2:1-threshold;
      const lo=(near*fade.span-fade.from)/slope,hi=(far*fade.span-fade.from)/slope;
      const start=left+Math.max(0,Math.ceil(Math.min(lo,hi)));
      const end=Math.min(right,left+Math.floor(Math.max(lo,hi)));
      putRun(out,sign,b,left,start,end,faded,value.power);
      continue;
    }
    out.set(key,faded);
  }
  return out;
}

function trimLines(before,next,edges) {
  let transposed;
  const warped=new Map();
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const {p} of edges) {
    minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);
    maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);
  }
  for(const [key,value] of before) {
    if(!value.kind)continue;
    const {vertical,left,right,sign,phase,b}=geometry(key,value);
    const pad=phase==null?0:6;
    const y0=b+sign*left,y1=b+sign*right;
    if(left>=(vertical?maxY:maxX) || right<=(vertical?minY:minX) ||
      Math.max(y0,y1)+pad<=(vertical?minX:minY) || Math.min(y0,y1)-pad>=(vertical?maxX:maxY))continue;
    next.delete(key);
    if(vertical && !transposed)transposed=transpose(edges);
    let outline=vertical?transposed:edges;
    if(phase!=null) {
      const id=phase+(vertical?64:0);
      if(!warped.has(id))warped.set(id,flatten(outline,phase));
      outline=warped.get(id);
    }
    cut(next,outline,sign,b,left,right,value,false);
  }
}

// Do one polygon cut per lift. No repeated brush passes, no Note lasso or bitmap edits.
function eraseTone(before,size,path) {
  if(!before.size || path.length<3)return before;
  const edges=path.map((p,i)=>({p,q:path[(i+1)%path.length]}));
  const next=fill(before,size,path,levels[0],2,'clear');
  trimLines(before,next,edges);
  return next;
}

function scrapeTone(before,path,mm) {
  const next=scrape(before,path,mm);
  if(next===before)return before;
  const r=mm*150/25.4;
  let transposed;
  for(const [key,value] of before) {
    if(!value.kind)continue;
    const {vertical,left,right,sign,phase,b}=geometry(key,value);
    if(vertical && !transposed)transposed=path.map(swap);
    const points=vertical?transposed:path;
    const len=right-left,reach=r*scaleFor(sign)+(phase==null?0:6);
    let a=points[0],loss;
    for(const p of points) {
      const u=a.y-sign*a.x-b,v=p.y-sign*p.x-b;
      if(Math.min(u,v)<=reach && Math.max(u,v)>=-reach) {
        const start=Math.max(left,Math.floor(Math.min(a.x,p.x)-r));
        const end=Math.min(left+len,Math.ceil(Math.max(a.x,p.x)+r));
        for(let x=start;x<end;x++) {
          const d2=segmentDistance2(x+0.5,b+sign*(x+0.5)+(phase==null?0:waveAt(x+0.5+phase)),a,p);
          if(d2>=r*r)continue;
          if(!loss)loss=new Uint8Array(len);
          // Five steps across the brush falloff bound the number of
          // fragments. Multiple passes before pen-up use maximum loss.
          loss[x-left]=Math.max(loss[x-left],20*Math.round(5*(1-d2/(r*r))));
        }
      }
      a=p;
    }
    if(!loss)continue;
    next.delete(key);
    runs(next,sign,b,left,left+len,value,x=>Math.max(0,value.power-loss[x-left]));
  }
  return next;
}
module.exports={patterns,isPattern,paintTone,scrapeTone,eraseTone};
