// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const {linePower,noise,waveAt,isRound,fadeSpan,strokeFade,fadeAt,advanceFade,passing,finer}=require('../stroke/hand');
const {fill,scrape,thin,vectors,levels,pitchFor,thickness,lineWidth,powerFor,nibOf,lineKey,rise,location,segmentDistance2}=require('../stroke/dots');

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
function clipRadius(value) {
  if(value.even!=null)return value.hand?1+1.24*lineWidth(value)/2:0.5+lineWidth(value)/2;
  return value.hand?1+1.22*thickness(value)/200:thickness(value)/200;
}
const fraction=n=>n-Math.floor(n);
function stripeRank(b,sign,spacing) {
  const row=Math.floor(b/(scaleFor(sign)*pitchFor(spacing)));
  return fraction(row*0.618033989+(sign<0?0.5:0.25));
}
// The thinnest line that the pens can draw has about a pixel. Where lines should be thinner, some of
// them end or stay away instead.
function visible(b,sign,value) {
  if(value.power<4)return false;
  const w=lineWidth(value),least=value.even==null?1:nibOf(value).hairline;
  if(w>=least)return true;
  return stripeRank(b,sign,value.spacing)*least<w;
}
// Whether a line lies across the way of its fade.
function isAcross({kind,fade},sign) {
  if(isRound(fade.mode))return false;
  const [vx,vy]=vectors[fade.dir];
  return (isVertical(kind)?vy:vx+sign*vy)===0;
}
// The parts of a line from start to end where its fade leaves at least this share of its width.
function lit({kind,fade},sign,left,start,end,share) {
  const {mode,from,span,dir}=fade,ux=isVertical(kind)?0:1,uy=isVertical(kind)?1:sign;
  const light=mode===2 || mode===4;
  let lo,hi;
  if(share>=1)return [];
  if(isRound(mode)) {
    const {at,rise,low}=passing(fade,ux,uy),t=light?share:1-share;
    if(t*t<=low)return light?[[start,end]]:[];
    const half=Math.sqrt((t*t-low)/rise);
    lo=left+at-half;hi=left+at+half;
  } else {
    const [vx,vy]=vectors[dir],slope=16*(ux*vx+uy*vy);
    const near=mode===0?0:light?(1-share)/2:share/2,far=mode===0?1-share:1-near;
    const a=left+(near*span-from)/slope,b=left+(far*span-from)/slope;
    lo=Math.min(a,b);hi=Math.max(a,b);
  }
  if(!light)return [[Math.max(start,Math.ceil(lo)),Math.min(end,Math.floor(hi))]];
  // The round ends of the pen close a small gap.
  if(hi-lo<3)return [[start,end]];
  return [[start,Math.min(end,Math.floor(lo))],[Math.max(start,Math.ceil(hi)),end]];
}

function putRun(out,sign,b,left,start,end,value,power) {
  if(start>=end)return;
  const mark=power===value.power?value:{...value,power};
  // Preserve existing hairlines unless a fade or scrape changes their power.
  if(mark!==value) {
    if(!visible(b,sign,mark))return;
    if(mark.even!=null && mark.fade)return fadeRun(out,sign,b,left,start,end,mark);
  }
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

// A line in its right width that fades. The pressure pen draws it as far as it can, the constant pen
// goes on in a few steps down to a hairline.
function fadeRun(out,sign,b,left,start,end,value) {
  const {fade,...rest}=value,w=lineWidth(value),line=nibOf(value);
  const draw=(from,to,part)=>putRun(out,sign,b,left,from,to,part,part.power);
  if(isAcross(value,sign)) {
    // All of it is at the same place of the fade.
    const part={...rest,power:powerFor(value,w*fadeAt(fade,0,0))};
    if(visible(b,sign,part))draw(start,end,part);
    return;
  }
  const widths=[...finer(line),line.least];
  // Its place in the row of lines tells where this one ends, and where it changes from one step to the next.
  const places=widths.map((width,i)=>lit(value,sign,left,start,end,(i?widths[i-1]+(width-widths[i-1])*(1-value.even/1024):
    stripeRank(b,sign,value.spacing)*Math.max(width,line.hairline))/w));
  // A short thick piece would look like a knot in a long thin line.
  for(let i=1;i<places.length;i++)places[i]=places[i].filter(([a,c])=>a<c && places[i-1].some(([from,to])=>
    a>=from && c<=to && (c-a>=16 || 4*(c-a)>=to-from)));
  places.forEach((place,i)=>{
    const wider=places[i+1];
    const part=wider?{...rest,power:powerFor(value,widths[i]),even:512}:line.steady?rest:value;
    for(let [from,to] of place) {
      if(wider)for(const [a,c] of wider)if(a>=from && c<=to) {
        draw(from,a,part);
        from=c;
      }
      draw(from,to,part);
    }
  });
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

function drawFamily(out,edges,sign,size,base,{hand,fade}) {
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
    const value={...base};
    if(hand) {
      value.power=linePower(base.power,row,axis);
      value.hand={seed:Math.floor(noise(row,axis,131)*65536)};
    }
    if(hand || fade)value.even=Math.floor(1024*fraction(row*0.754877666+(sign<0?0.25:0.5)));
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
  const {pattern='dot',percent,spacing,ink=0,lineDir=3,fade=false,fadeDir=2}=options;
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
      drawFamily(stripes,edges,[0,1,0,-1][dir],size,value,options);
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

// Every stripe, in both families of Cross, fades along the way across the entire selection.
function fadeLines(stripes,path,dir,mode=0) {
  const out=new Map(),over=fadeSpan(path,dir,mode);
  if(!over)return out;
  for(const [key,value] of stripes) {
    const {x,y}=location(key),{sign,b,left,right}=geometry(key,value);
    fadeRun(out,sign,b,left,left,right,{...value,fade:strokeFade(over,dir,mode,x,y)});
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

// The middle of the brush takes the most away. These shares of its squared radius are the edges of five
// rings. Inside of each one it takes another 2 percent, so a line breaks into few pieces.
const rings=[0.9,0.7,0.5,0.3,0.1],depth=20;
const waves=Array.from({length:64},(_,x)=>waveAt(x+0.5));

// The pieces of a brush stroke, with the b of the lines y = sign*x + b through both of their ends.
function pieces(path,sign) {
  let a=path[0];
  return path.map(p=>{
    const dx=p.x-a.x,dy=p.y-a.y,piece={a,p,from:a.y-sign*a.x,to:p.y-sign*p.x,dx,dy,length2:dx*dx+dy*dy};
    a=p;
    return piece;
  });
}
// A line y = sign*x + b and one piece of the stroke: the nearest x to both ends with their squared
// distances, then where the line runs beside the piece, where it meets it, and how fast it leaves it.
function beside({a,p,from,to,dx,dy,length2},sign,b) {
  const scale=1+sign*sign,u=from-b,v=to-b,along=dx+sign*dy,c=dy*u;
  let start=0,end=0;
  if(along>0){start=a.x+c/along;end=a.x+(c+length2)/along;}
  else if(along<0){start=a.x+(c+length2)/along;end=a.x+c/along;}
  else if(c<=0 && c+length2>0){start=-Infinity;end=Infinity;}
  return {a,p,xa:a.x+sign*u/scale,xp:p.x+sign*v/scale,da:u*u/scale,dp:v*v/scale,start:u===v?0:start,end:u===v?0:end,
    middle:a.x+dx*u/(u-v),slope:Math.sqrt(length2)/Math.abs(u-v)};
}

// What the brush takes away from each pixel of a line. Several passes before the pen goes up count
// once, with the most that one of them takes.
function lighten(parts,r,sign,b,phase,left,right) {
  const scale=1+sign*sign,widest=r*Math.sqrt(rings[0])+(phase==null?0:6),reach=widest*Math.sqrt(scale);
  const near=[];
  for(const part of parts) {
    const u=part.from-b,v=part.to-b;
    if((u<reach || v<reach) && (u>-reach || v>-reach))near.push(beside(part,sign,b));
  }
  if(!near.length)return null;
  const loss=new Uint8Array(right-left);
  let first=right,last=left;
  // Calls back with the pixels that lie within this distance of each piece.
  function within(radius,note) {
    for(const part of near) {
      const {xa,xp,da,dp,start,end,middle,slope}=part,q=radius*radius;
      let lo=Math.max(start,middle-radius*slope),hi=Math.min(end,middle+radius*slope);
      if(!(lo<hi)){lo=Infinity;hi=-Infinity;}
      if(da<q){const h=Math.sqrt((q-da)/scale);lo=Math.min(lo,xa-h);hi=Math.max(hi,xa+h);}
      if(dp<q){const h=Math.sqrt((q-dp)/scale);lo=Math.min(lo,xp-h);hi=Math.max(hi,xp+h);}
      const x0=Math.max(left,Math.ceil(lo-0.5)),x1=Math.min(right,Math.ceil(hi-0.5));
      if(x0>=x1)continue;
      first=Math.min(first,x0);last=Math.max(last,x1);
      note(x0,x1,part);
    }
  }
  if(phase==null)rings.forEach((share,i)=>within(r*Math.sqrt(share),(x0,x1)=>loss.fill(depth*(i+1),x0-left,x1-left)));
  else {
    // A wave leaves its straight course by up to 6 pixels.
    const d2=[];
    within(widest,(x0,x1,{a,p})=>{
      for(let x=x0;x<x1;x++) {
        const d=segmentDistance2(x+0.5,b+sign*(x+0.5)+waves[(x+phase)&63],a,p);
        if(!(d2[x-left]<=d))d2[x-left]=d;
      }
    });
    for(let x=first;x<last;x++)if(d2[x-left]<r*r)loss[x-left]=depth*Math.round(5*(1-d2[x-left]/(r*r)));
    if(!loss.some(n=>n))return null;
  }
  return first<last?{loss,first,last}:null;
}

function scrapeTone(before,path,mm) {
  if(!path.length)return before;
  path=thin(path);
  const next=scrape(before,path,mm);
  if(next===before)return before;
  const r=mm*150/25.4,parts=[1,0,-1].map(sign=>pieces(path,sign)),upright=pieces(path.map(swap),0);
  for(const [key,value] of before) {
    if(!value.kind)continue;
    const {vertical,left,right,sign,phase,b}=geometry(key,value);
    const found=lighten(vertical?upright:parts[1-sign],r,sign,b,phase,left,right);
    if(!found)continue;
    const {loss,first,last}=found;
    next.delete(key);
    let start=left,taken=0;
    const put=end=>{if(value.power>taken)putRun(next,sign,b,left,start,end,value,value.power-taken);};
    for(let x=first;x<=last;x++) {
      const now=x<last?loss[x-left]:0;
      if(now===taken)continue;
      put(x);
      start=x;
      taken=now;
    }
    put(right);
  }
  return next;
}
module.exports={patterns,isPattern,paintTone,scrapeTone,eraseTone};
