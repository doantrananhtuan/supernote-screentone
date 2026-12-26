// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Same integer hash as the transient Android preview. Use a separate stream
// for each effect, so ink changes and repeated fills don't redraw the path.
function noise(col,row,seed) {
  let n=Math.imul(col+seed,0x45d9f3b)^Math.imul(row+11,0x27d4eb2d);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/2**32;
}
const linePower=(power,row,axis)=>Math.min(800,Math.round(power*(0.96+0.08*noise(row,axis,71))));
const sameHand=(a,b)=>a?.seed===b?.seed && a?.offset===b?.offset && a?.span===b?.span;

// Sample relative to the original line, including after a scrape, cut or
// native translation. Only the two original tips get a pressure taper.
// Rounded sine knots, spaced four page pixels apart. Interpolate the same
// curve for lasso intersections, stroke fragments and brush hit testing.
const knots=[0,2,4,5,6,5,4,2,0,-2,-4,-5,-6,-5,-4,-2];
function waveAt(x) {
  const n=Math.floor(x/4);
  return knots[n&15]+(knots[(n+1)&15]-knots[n&15])*(x/4-n);
}
const vectors=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
// Fades run from one side of the loop to the other, get dark (1) or light (2) in the middle between
// both, or run from the center to all sides, with the dark (3) or the light (4) at the center.
const isRound=mode=>mode>2;
const fadeFields=['mode','from','span','dir','x','y','rx','ry','bias','scale'];
const sameFade=(a,b)=>a===b || !!a && !!b && fadeFields.every(name=>a[name]===b[name]);
function fadeFactor(t,mode) {
  t=Math.max(0,Math.min(1,t));
  if(mode===0 || mode===3)return 1-t;
  if(mode===4)return t;
  const edge=Math.abs(2*t-1);
  return mode===1?1-edge:edge;
}
// The way of a fade across a loop: along the arrow from the first point to the last, or from the
// middle of its frame to the sides. Null for a loop without room.
function fadeSpan(path,dir,mode) {
  const [vx,vy]=vectors[dir],round=isRound(mode);
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const {x,y} of path) {
    const u=round?x:x*vx+y*vy;
    left=Math.min(left,u);right=Math.max(right,u);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<=left || round && bottom<=top)return null;
  return round?{x:(left+right)/2,y:(top+bottom)/2,rx:(right-left)/2,ry:(bottom-top)/2}:{low:left,high:right};
}
function fadeOver({low,high,x,y,rx,ry},dir,mode,px,py) {
  if(!isRound(mode)) {
    const [vx,vy]=vectors[dir];
    return fadeFactor((px*vx+py*vy-low)/(high-low),mode);
  }
  const u=(px-x)/rx,v=(py-y)/ry;
  return fadeFactor(Math.sqrt(u*u+v*v),mode);
}
// A stroke keeps where its first point is on that way, in sixteenths of a page pixel. Translating
// it leaves its pressure curve intact.
function strokeFade(over,dir,mode,px,py) {
  const near=n=>Math.round(16*n);
  if(isRound(mode))return {x:near(px-over.x),y:near(py-over.y),rx:Math.max(1,near(over.rx)),ry:Math.max(1,near(over.ry)),mode};
  const [vx,vy]=vectors[dir];
  return {from:Math.round((px*vx+py*vy-over.low)*16),span:Math.max(1,Math.round((over.high-over.low)*16)),dir,mode};
}
// The same fade for a stroke that starts further on.
function advanceFade(fade,dx,dy) {
  if(isRound(fade.mode))return {...fade,x:fade.x+16*dx,y:fade.y+16*dy};
  const [vx,vy]=vectors[fade.dir];
  return {...fade,from:fade.from+16*(dx*vx+dy*vy)};
}
function fadeAt(fade,dx,dy) {
  if(!isRound(fade.mode)) {
    const [vx,vy]=vectors[fade.dir];
    return fadeFactor((fade.from+16*(dx*vx+dy*vy))/fade.span,fade.mode);
  }
  const u=(fade.x+16*dx)/fade.rx,v=(fade.y+16*dy)/fade.ry;
  return fadeFactor(Math.sqrt(u*u+v*v),fade.mode);
}
// A straight line passes the center of a round fade at step `at`. The way from the center to the side,
// squared, is low there and grows by rise*n*n in n steps.
function passing({x,y,rx,ry},ux,uy) {
  const px=x/rx,py=y/ry,qx=16*ux/rx,qy=16*uy/ry;
  const rise=qx*qx+qy*qy,at=-(px*qx+py*qy)/rise,ox=px+at*qx,oy=py+at*qy;
  return {at,rise,low:ox*ox+oy*oy};
}
// How to draw a line so that it comes out as wide as it should, with the rules of TonePen.java. Only
// lines with a fade or by hand need it, and only since version 1.7.0.
//
// The constant pen has discs of whole quarter pixels. These are the widths in pixels of lines with
// discs of 5 to 9 of them: along the page, diagonal, and the waves along both.
const thin=[[1.05,1.40,1.55,1.90,2.25],[0.74,1.13,1.31,1.73,2.09],[1.05,1.49,1.63,2.02,2.36],[0.88,1.31,1.50,1.86,2.21]];
// Larger ones grow by a step for every four, and lack a bit. The pressure pen draws a line n steps wide
// and a rest, with a whole n that depends on the thickness and the pressure. The least n is a quarter of
// the largest one, or 2.
const steps=[1,1,1.075,1.025],lacks=[0.02,0.14,0.07,0.11],rests=[0.25,0.16,0.22,0.16];
// Where the right width lies between two sizes, some lines get the one and some the other. The number
// even decides, from 0 to 1023. wide is the right width in hundredths of a pixel, steady a line with the
// constant pen: one that keeps its width, or is too thin for the other.
function nib(wide,even,diagonal,wave,hand,fade) {
  const w=wide/100,kind=(wave?2:0)+(diagonal?1:0),sizes=thin[kind],step=steps[kind],rest=rests[kind];
  if(w<sizes[4] || !hand && (!fade || w<3*step+rest)) {
    let size=Math.max(9,Math.floor(4*(w+lacks[kind])/step+even/1024));
    if(w<sizes[4]) {
      let i=0;
      while(i<3 && w>=sizes[i+1])i++;
      size=5+i+((w-sizes[i])/(sizes[i+1]-sizes[i])+even/1024>=1?1:0);
    }
    return {wide,even,kind,steady:true,thickness:25*(size-1),hairline:sizes[0],least:w};
  }
  const most=Math.max(4,Math.floor((w*(hand?1.24:1)-rest)/step+1));
  return {wide,even,kind,steady:false,thickness:100*(most-3),hairline:sizes[0],
    least:step*Math.max(2,Math.floor(most/4+0.5))+rest,step,rest,most};
}
// A fade goes on with the constant pen where a line gets too thin for the pressure pen, in these widths.
function finer({kind,least}) {
  const out=[thin[kind][0],thin[kind][2]];
  for(let n=2;n<8;n++)out.push(steps[kind]*(n+0.25)-lacks[kind]);
  return out.filter(w=>w<least-0.3);
}
// The pressure for a quarter of the largest n, and so on in steps of 1/64 up to all of it.
const press=[
  452,465,479,493,508,523,539,554,571,588,605,623,641,660,680,700,720,741,763,786,809,833,857,882,908,
  935,962,991,1020,1050,1080,1112,1145,1178,1213,1248,1285,1323,1362,1401,1442,1485,1528,1573,1619,1666,
  1715,1765,1817
];
function pressureFor({wide,even,step,rest,most},factor) {
  const n=(wide/100*factor-rest)/step+even/1024-0.5;
  const at=Math.max(0,Math.min(48,64*n/most-16)),i=Math.min(47,Math.floor(at));
  return Math.round(press[i]+(press[i+1]-press[i])*(at-i));
}
function samples(a,b,hand,phase,fade,line) {
  const {seed,offset=0,span}=hand || {};
  const wave=phase!=null;
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.max(dx,Math.abs(dy));
  const ux=dx?1:0,uy=Math.sign(dy);
  const step=dx && dy?9:12;
  const points=[],pressures=[];
  function add(i) {
    let pressure=2048,driftPx=0,factor=1;
    if(hand) {
      const d=i+offset,t=d/step;
      // A smooth difference cancels long runs of high or low pressure.
      const k=Math.floor(t/3),f=t/3-k,u=f*f*(3-2*f);
      const l=noise(k,seed,31),m=noise(k+1,seed,31),r=noise(k+2,seed,31);
      const force=1+0.19*((m-l)*(1-u)+(r-m)*u)+0.05*(noise(Math.floor(t),seed,61)-0.5);
      const tip=Math.max(0,1-Math.min(d,span-d)/step);
      // Cap the total loss on short strokes so corners stay as dark as the body.
      const taper=0.32*Math.min(1,span/(step*4))*tip;
      factor=force*(1-taper);
      pressure=Math.round(2048*force*(1-taper));
      // Integer Note coordinates. Pin both anchors for unambiguous readback.
      const drift=noise(k,seed,17)*(1-u)+noise(k+1,seed,17)*u;
      driftPx=i===0 || i===len ? 0 : Math.round(1.55*(drift-0.5)+0.38*(noise(Math.floor(t),seed,42)-0.5));
    }
    const waveShift=wave?Math.round(waveAt(phase+i))-Math.round(waveAt(phase)):0;
    if(fade) {
      const f=fadeAt(fade,ux*i+(ux?0:waveShift),uy*i+(ux?waveShift:0));
      // Keep the new linear ramp monotone and pin both ends. Older
      // pressure curves remain unchanged when a saved line is cut.
      const adjusted=fade.scale==null
        ? f+(fade.bias??0)/1024*Math.min(1,4*f,4*(1-f))
        : Math.max(.05*f,1-9*(1-f),Math.min(9*f,.95+.05*f,(f*fade.scale+fade.bias)/1024));
      factor*=f;
      pressure=Math.max(1,Math.round(pressure*adjusted));
    }
    if(line)pressure=line.steady?2048:pressureFor(line,factor);
    pressures.push(pressure);
    const shift=driftPx+waveShift;
    points.push({x:a.x+ux*i+(ux?0:shift),y:a.y+uy*i+(ux?shift:0)});
  }
  add(0);
  if(wave) {
    for(let i=4-phase%4;i<len;i+=4)add(i);
  } else if(fade && !hand && isRound(fade.mode)) {
    // Even steps of the way from the center to the sides. The closest point is one of them.
    const {at,rise,low}=passing(fade,ux,uy),count=line?64:128;
    let last=0;
    for(let k=-count;k<=count;k++) {
      const t=k/count,i=Math.round(at+Math.sign(k)*Math.sqrt(Math.max(0,t*t-low)/rise));
      if(i>=len)break;
      if(i>last){add(i);last=i;}
    }
  } else if(fade && !hand) {
    // A plain straight line only needs samples where pressure changes.
    // Anchor the grid to the selection, so a cut preserves the original
    // interior knots and a two-sided fade always samples its turning point.
    const [vx,vy]=vectors[fade.dir],slope=16*(ux*vx+uy*vy);
    // The saved profile selects the original grid on reopen.
    const count=(fade.mode?2:1)*(line?64:fade.scale!=null?128:fade.bias==null?16:64);
    // Skip knots before a clipped line instead of scanning the whole ramp.
    const start=slope>0?fade.from:fade.span-fade.from;
    let last=0;
    for(let k=Math.max(1,Math.floor(start*count/fade.span));slope && k<count;k++) {
      const t=(slope>0?k:count-k)/count;
      const i=Math.round((t*fade.span-fade.from)/slope);
      if(i>=len)break;
      if(i>last){add(i);last=i;}
    }
  } else {
    if(span<=step && offset===0 && len===span && len>1)add(Math.floor(len/2));
    for(let i=step-offset%step;i<len;i+=step)add(i);
  }
  add(len);
  return {points,pressures};
}

module.exports={vectors,isRound,sameFade,fadeSpan,fadeOver,strokeFade,fadeAt,advanceFade,passing,waveAt,noise,linePower,sameHand,nib,finer,samples};
