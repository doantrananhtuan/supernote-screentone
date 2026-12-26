// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const {noise,sameHand,nib,samples,vectors,isRound,sameFade,fadeSpan,fadeOver}=require('./hand');
// Page coordinates are native Note units at 300 ppi. Keep one entry per pen
// mark, with coverage in thousandths. There is no full-page density buffer.
const levels=[3,6,9,17,26,35,55,67,80];
const pitch=24, step=21, cellArea=pitch*step;
const spacings=[2,1,0.65];
// The previous 24, 12 and 6 px grids stay aligned with existing pages.
const pitchFor=spacing=>spacing===0.65 ? 300*spacing/25.4 : pitch*spacing/2;
const stepFor=spacing=>pitchFor(spacing)*step/pitch;
// Legacy Tone S and Tone C marks are plain coverage numbers (2 mm).
// Finer marks carry their pitch as well, including after a scrape or undo.
const inks=[0,0x9d,0xc9,0xfe];
const inkOf=value=>value?.ink ?? 0;
function mark(power,spacing,kind,ink=0) {
  const value=kind ? {power,spacing,kind} : {power,spacing};
  if(ink)return {...value,ink};
  return kind || spacing!==2 ? value : power;
}
const powerOf=value=>value?.power ?? value;
const spacingOf=value=>value?.spacing ?? 2;
const sameMark=(a,b)=>powerOf(a)===powerOf(b) && spacingOf(a)===spacingOf(b) && a?.kind===b?.kind && inkOf(a)===inkOf(b) && a?.wave===b?.wave && a?.even===b?.even && sameHand(a?.hand,b?.hand) && sameFade(a?.fade,b?.fade);
const areaFor=spacing=>pitchFor(spacing)*stepFor(spacing);
const keyOf=(x,y)=>y*65536+x;
// The lower 32 bits are always a page anchor. The remaining safe integer
// bits distinguish diagonal strokes sharing that anchor, including crosses.
const plane=2**32;
const location=key=>({x:key%65536,y:Math.floor(key/65536)%65536});
const diagonal=(x,y,dy)=>keyOf(x,y)+plane*(2*Math.abs(dy)+(dy<0?1:0));
// Keep the legacy diagonals in the first 2*65536 planes. Horizontal
// and vertical lines have independent ranges so they can cross at a dot.
function lineKey(x,y,length,kind) {
  if(kind==='h' || kind==='v' || kind==='ch' || kind==='cv')return keyOf(x,y)+plane*((kind==='h'||kind==='ch'?2:3)*65536+length);
  return diagonal(x,y,length);
}
function rise(key) {
  const code=Math.floor(key/plane);
  if(code>=2*65536)return code%65536;
  return Math.floor(code/2)*(code%2?-1:1);
}
function endPoint(key) {
  const {x,y}=location(key),dy=rise(key);
  const axis=Math.floor(key/plane/65536);
  if(axis===2)return {x:x+dy,y};
  if(axis===3)return {x,y:y+dy};
  return {x:x+(Math.abs(dy)||1),y:y+dy};
}
const isCross=kind=>kind==='cross'||kind==='ch'||kind==='cv';
function lineWidth({kind,power,spacing}) {
  const p=power/1000;
  // Both diagonal families cover the same fraction of the paper.
  return pitchFor(spacing)*(isCross(kind)?1-Math.sqrt(1-p):p);
}
// The coverage of a line like this one that is w pixels wide.
function powerFor({kind,spacing},w) {
  const p=w/pitchFor(spacing);
  return Math.round(1000*(isCross(kind)?1-(1-p)*(1-p):p));
}

// How to draw a line in its right width. Undefined for plain lines and for those of the versions up to
// 1.6.0, which keep the look that they were made with.
const nibOf=value=>value.even==null?undefined:nib(Math.round(100*lineWidth(value)),value.even,
  value.kind==='line'||value.kind==='cross',value.wave!=null,!!value.hand,!!value.fade);
const isPressed=value=>value.even==null?!!(value.hand || value.fade):!nibOf(value).steady;
const course=(a,b,value)=>samples(a,b,value.hand,value.wave,value.fade,nibOf(value));

// A one-unit horizontal segment with round caps covers pi*r*r + 2*r.
// Use distinct endpoints so a pen renderer cannot discard a zero-length tap.
function thickness(value) {
  const power=powerOf(value);
  if(!power) return 0;
  if(value.even!=null)return nibOf(value).thickness;
  if(value.kind)return Math.max(100,Math.round(lineWidth(value)*100));
  const radius=(Math.sqrt(1+Math.PI*areaFor(spacingOf(value))*power/1000)-1)/Math.PI;
  return Math.max(100,Math.round(200*radius));
}

// On the finest screen a 3% cell is smaller than a one-pixel round-capped
// segment. Keep whole black strokes on a stable subset of the lattice.
function visible(x,y,power,spacing) {
  if(power<4)return false;
  if(areaFor(spacing)*power/1000>=1+Math.PI/4)return true;
  // A low-discrepancy sequence distributes omissions without large gaps.
  const dx=pitchFor(spacing);
  const row=Math.round((y-dx/2)/stepFor(spacing)),col=Math.floor((x+0.5)/dx);
  const rank=(0.5+col*0.569840291+row*0.754877666)%1;
  return rank<areaFor(spacing)*power/1000/(1+Math.PI/4);
}

function segmentDistance2(x,y,a,b) {
  const vx=b.x-a.x, vy=b.y-a.y, dx=x-a.x, dy=y-a.y;
  const len=vx*vx+vy*vy, along=vx*dx+vy*dy;
  const t=along<=0 ? 0 : along>=len ? 1 : along/len;
  const ex=dx-t*vx, ey=dy-t*vy;
  return ex*ex+ey*ey;
}

// Clockwise from east in screen space. The arrow points toward lighter ink.
const varyPower=(power,x,y)=>Math.min(800,Math.round(power*(0.56+0.88*noise(x,y,71))));
function fill(before,{width,height},path,percent,spacing=2,pattern='dot',{ink=0,hand=false,fade=false,fadeDir=2,fadeMode=0}={}) {
  if(path.length<3)return before;
  if(!levels.includes(percent) || !spacings.includes(spacing))throw Error('Invalid tone settings.');
  const next=new Map(before), power=percent*10;
  const edges=path.map((a,i)=>({a,b:path[(i+1)%path.length]}));
  const reach=thickness(mark(pattern==='grain'||hand?800:power,spacing))/200+0.5;
  const dx=pitchFor(spacing),dy=stepFor(spacing),area=areaFor(spacing);
  const over=fade?fadeSpan(path,fadeDir,fadeMode):null;
  let minX=width,maxX=0,minY=height,maxY=0;
  for(const {x,y} of path) {
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);
    minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  if(fade && !over)return before;
  // Include old rows as well as new ones so changing the pitch replaces
  // exactly the centres inside this polygon, even after a native lasso move.
  const rows=new Map();
  for(const key of before.keys()) {
    if(key>=plane)continue;
    const {x,y}=location(key);
    if(x+0.5<minX || x+0.5>=maxX || y<minY || y>=maxY)continue;
    if(!rows.has(y))rows.set(y,{old:[]});
    rows.get(y).old.push(key);
  }
  // Round from the page origin, never from a previous dot or selection.
  for(let row=0;pattern!=='clear';row++) {
    const y=Math.round(dx/2+row*dy);
    if(pattern==='grain') {
      if(y-dy>=maxY)break;
      if(y+dy<minY)continue;
      for(let col=Math.max(0,Math.floor(minX/dx)-1);col*dx<maxX;col++) {
        const x=Math.round(dx*(col+0.08+0.84*noise(col,row,10)));
        const py=Math.round(dy*(row+0.08+0.84*noise(col,row,30)));
        if(x+1>=width || py<minY || py>=maxY || x+0.5<minX || x+0.5>=maxX)continue;
        if(!rows.has(py))rows.set(py,{old:[]});
        const line=rows.get(py);
        if(!line.grains)line.grains=[];
        line.grains.push({x,p:Math.min(800,Math.round(power*(0.54+1.1*noise(col,row,50))))});
      }
      continue;
    }
    if(y>=height || y>=maxY)break;
    if(y<minY)continue;
    if(!rows.has(y))rows.set(y,{old:[]});
    rows.get(y).row=row;
  }
  let placed=0;
  for(const [y,{row,old,grains}] of rows) {
    const hits=[],near=[];
    for(const edge of edges){
      const {a,b}=edge;
      if((a.y>y)!==(b.y>y))hits.push(a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y));
      if(Math.min(a.y,b.y)<=y+reach && Math.max(a.y,b.y)>=y-reach)near.push(edge);
    }
    hits.sort((a,b)=>a-b);
    const offset=row%2 ? dx : dx/2;
    for(let i=1;i<hits.length;i+=2) {
      for(const key of old) {
        const center=location(key).x+0.5;
        if(center>=hits[i-1] && center<hits[i])next.delete(key);
      }
      function place(x,p) {
        if(fade)p=Math.round(p*fadeOver(over,fadeDir,fadeMode,x+0.5,y));
        if(hand)p=varyPower(p,x,y);
        let d2=Math.min(reach,x+0.5,width-x-0.5,y,height-y)**2;
        for(const {a,b} of near) {
          if(x+0.5<Math.min(a.x,b.x)-reach || x+0.5>Math.max(a.x,b.x)+reach)continue;
          d2=Math.min(d2,segmentDistance2(x+0.5,y,a,b));
        }
        const radius=Math.max(0,Math.sqrt(d2)-0.5);
        const amount=d2>=reach*reach ? p :
          Math.min(p,Math.floor((Math.PI*radius*radius+2*radius)*1000/area));
        if(!visible(x,y,amount,spacing))return;
        next.set(keyOf(x,y),mark(amount,spacing,undefined,ink));
        placed++;
      }
      if(grains)for(const {x,p} of grains)if(x+0.5>=hits[i-1] && x+0.5<hits[i])place(x,p);
      if(row==null)continue;
      const start=Math.max(0,Math.floor((hits[i-1]-offset-1)/dx));
      for(let col=start;;col++) {
        const x=Math.round(offset+col*dx);
        if(x+0.5>=hits[i] || x+1>=width)break;
        if(x+0.5>=hits[i-1])place(x,power);
      }
    }
  }
  return placed || pattern==='clear' ? next : before;
}

// The points of a brush stroke that matter. A pen sends one every pixel or two, and every line and dot under
// the brush has to be measured against all of them. What goes lies less than a quarter of a pixel off.
function thin(path,most=0.25) {
  const keep=new Uint8Array(path.length),todo=[0,path.length-1];
  keep[0]=1;
  while(todo.length) {
    const last=todo.pop(),first=todo.pop(),a=path[first],b=path[last];
    let far=most*most,at=0;
    keep[last]=1;
    for(let i=first+1;i<last;i++) {
      const d2=segmentDistance2(path[i].x,path[i].y,a,b);
      if(d2>far){far=d2;at=i;}
    }
    if(at)todo.push(first,at,at,last);
  }
  return path.filter((_,i)=>keep[i]);
}

function scrape(before,path,mm) {
  if(!path.length || !before.size)return before;
  const next=new Map(before), r=mm*300/25.4/2, r2=r*r;
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const {x,y} of path) {
    left=Math.min(left,x-r);right=Math.max(right,x+r);
    top=Math.min(top,y-r);bottom=Math.max(bottom,y+r);
  }
  // Index the centres in reach by cells, strokes repositioned with Note's lasso as well. Then find how
  // near the brush came to each of them.
  const rows=new Map(),found=[];
  for(const key of before.keys()) {
    if(key>=plane)continue;
    const x=key%65536+0.5,y=Math.floor(key/65536);
    if(x<left || x>right || y<top || y>bottom)continue;
    const j=Math.floor(y/pitch),i=Math.floor(x/pitch);
    let row=rows.get(j);
    if(!row)rows.set(j,row=[]);
    (row[i] ??= []).push({key,x,y,d2:r2});
  }
  let a=path[0];
  for(const b of path) {
    const y0=Math.floor((Math.min(a.y,b.y)-r)/pitch), y1=(Math.max(a.y,b.y)+r)/pitch;
    for(let j=y0;j<=y1;j++) {
      const row=rows.get(j);
      if(!row)continue;
      // The part of this piece that reaches into the row of cells.
      let s=0,t=1;
      if(a.y!==b.y) {
        const u=(j*pitch-r-a.y)/(b.y-a.y),v=((j+1)*pitch+r-a.y)/(b.y-a.y);
        s=Math.max(0,Math.min(u,v));t=Math.min(1,Math.max(u,v));
      }
      const xs=a.x+s*(b.x-a.x),xt=a.x+t*(b.x-a.x);
      const x1=(Math.max(xs,xt)+r)/pitch;
      for(let i=Math.max(0,Math.floor((Math.min(xs,xt)-r)/pitch));i<=x1;i++) {
        const cell=row[i];
        if(cell)for(const dot of cell) {
          const d2=segmentDistance2(dot.x,dot.y,a,b);
          if(d2>=dot.d2)continue;
          if(dot.d2===r2)found.push(dot);
          dot.d2=d2;
        }
      }
    }
    a=b;
  }
  for(const {key,x,y,d2} of found) {
    const original=before.get(key),spacing=spacingOf(original),power=powerOf(original);
    const amount=power-Math.round(100*(1-d2/r2));
    if(!visible(x,y,amount,spacing))next.delete(key);
    else if(amount<power)next.set(key,mark(amount,spacing,undefined,inkOf(original)));
  }
  return next;
}

function samePage(before,after) {
  if(before===after)return true;
  if(before.size!==after.size)return false;
  for(const [key,value] of after) {
    const old=before.get(key);
    if(old!==value && !sameMark(old,value))return false;
  }
  return true;
}

function diff(before,after) {
  if(before===after)return {add:[],change:[],remove:[],count:0};
  if(!before.size)return {add:[...after.keys()],change:[],remove:[],count:after.size};
  const add=[],change=[],remove=[];
  for(const [key,power] of after) {
    const old=before.get(key);
    if(old===undefined)add.push(key);
    else if(old!==power && !sameMark(old,power))change.push(key);
  }
  for(const key of before.keys())if(!after.has(key))remove.push(key);
  return {add,change,remove,count:add.length+change.length+remove.length};
}

// Where marks go away or change, the page appears again in whole tiles: first the paper, then the
// marks that stay, cut off at the tiles. The new marks go on top. TonePicture.java paints it.
const tile=32;
function under(base,dots,{change,remove},{width,height}) {
  const cols=Math.ceil(width/tile),rows=Math.ceil(height/tile),dirty=new Uint8Array(cols*rows),tiles=[],stay=[];
  // Notes the tiles that a mark may reach, or tells whether one of them has been noted.
  function reach(key,value,note) {
    const a=location(key),b=value.kind?endPoint(key):{x:a.x+1,y:a.y};
    // The pressure pen is wider than its thickness says. Waves leave their course by 12 pixels.
    const r=thickness(value)/200+(value.hand || value.fade?4:1)+(value.wave==null?0:12);
    const steps=Math.ceil(Math.max(b.x-a.x,Math.abs(b.y-a.y))/tile),dx=(b.x-a.x)/steps,dy=(b.y-a.y)/steps;
    for(let i=0;i<steps;i++) {
      const x=a.x+dx*i,y=a.y+dy*i;
      const left=Math.max(0,Math.floor((x-r)/tile)),right=Math.min(cols-1,Math.floor((x+dx+r)/tile));
      const top=Math.max(0,Math.floor((Math.min(y,y+dy)-r)/tile)),bottom=Math.min(rows-1,Math.floor((Math.max(y,y+dy)+r)/tile));
      for(let row=top;row<=bottom;row++)for(let n=row*cols+left;n<=row*cols+right;n++) {
        if(note)dirty[n]=1;
        else if(dirty[n])return true;
      }
    }
    return false;
  }
  for(const key of change)reach(key,base.get(key),true);
  for(const key of remove)reach(key,base.get(key),true);
  // Most dots are far from all of it, so look at the tile of a dot and its neighbours first.
  const close=new Uint8Array(cols*rows);
  dirty.forEach((on,n)=>{
    if(!on)return;
    tiles.push(n);
    const col=n%cols,row=(n-col)/cols;
    for(let j=Math.max(0,row-1);j<=row+1 && j<rows;j++)close.fill(1,j*cols+Math.max(0,col-1),j*cols+Math.min(cols,col+2));
  });
  const changed=new Set(change);
  for(const [key,value] of dots) {
    if(!value.kind && !close[Math.floor(key/65536/tile)*cols+Math.floor(key%65536/tile)])continue;
    if(!changed.has(key) && base.has(key) && reach(key,value))stay.push(key);
  }
  return {tile,tiles,marks:overlay(base,dots,true,{add:stay,change:[],remove:[]},{compact:true})};
}

function overlay(base,dots,segments=false,edits=diff(base,dots),{compact=false,clear=true,marks=[]}={}) {
  const {add,change,remove}=edits;
  function mark(key,width) {
    const {x,y}=location(key);
    const value=width<0?base.get(key):dots.get(key);
    if(segments && (value.hand || value.fade || value.wave!=null)) {
      // Keep plain segment output for RN fallback and the sample atlas.
      const line=nibOf(value),even=line && !line.steady;
      if(compact) {
        const end=endPoint(key),{seed,offset,span}=value.hand || {seed:-1,offset:0,span:0};
        // Above the ink byte is 1 for straight, 2..65 for wave phase, 128 for the seven fields of a line
        // that changes its width, and 256 for a line by hand with the constant pen. Lines in their right
        // width have 8 more as mode, and their number and width in the place of bias and scale.
        const type=(value.wave==null?1:value.wave+2)+(value.fade || even?128:0)+(value.hand && line?.steady?256:0);
        marks.push(x,y,width/100,end.x,end.y,256*type+(width<0?254:inkOf(value)),seed,offset,span);
        if(value.fade || even) {
          const {from=0,span=0,dir=0,x:left,y:up,rx,ry,mode=0,bias=-1024,scale=0}=value.fade || {};
          marks.push(...(isRound(mode)?[left,rx,up]:[from,span,dir]),
            ...(even?[mode+8,line.even,line.wide]:[mode,bias,scale]),isRound(mode)?ry:0);
        }
        return;
      }
      const {points,pressures}=course({x,y},endPoint(key),value);
      for(let i=1;i<points.length;i++) {
        const a=points[i-1],b=points[i],pressure=(pressures[i-1]+pressures[i])/2;
        const share=0.5441*Math.log(pressure/10+0.77)-1.8329;
        const w=even?line.step*line.most*Math.max(0.25,Math.min(1,share))+line.rest:Math.max(1,Math.abs(width)/100*pressure/2048);
        marks.push(a.x,a.y,width<0?-w:w,b.x,b.y,width<0?254:inkOf(value));
      }
      return;
    }
    marks.push(x,y,width/100);
    if(segments) {
      const end=value.kind?endPoint(key):{x:x+1,y};
      marks.push(end.x,end.y,width<0?254:inkOf(value));
    }
  }
  // Negative widths paint old marks white, where nothing better is at hand. White ink has a positive width.
  if(clear)for(const key of remove)mark(key,-thickness(base.get(key)));
  if(clear)for(const key of change)if(thickness(dots.get(key))<thickness(base.get(key)) || base.get(key).wave!==dots.get(key).wave ||
    base.get(key).even!=null || base.get(key).even!==dots.get(key).even ||
    !sameFade(base.get(key).fade,dots.get(key).fade) || !sameHand(base.get(key).hand,dots.get(key).hand))mark(key,-thickness(base.get(key)));
  for(const key of change)mark(key,thickness(dots.get(key)));
  for(const key of add)mark(key,thickness(dots.get(key)));
  return marks;
}

function editor(s) {
  const history=[];
  function draw(path,percent,diameter) {
    const next=diameter ? scrape(s.dots,path,diameter) : fill(s.dots,s.size,path,percent);
    if(!diff(s.dots,next).count)return false;
    history.push(s.dots);
    if(history.length>20)history.shift();
    s.dots=next;
    return true;
  }
  function undo(){
    if(!history.length)return false;
    s.dots=history.pop();
    return true;
  }
  return {draw,undo,canUndo:()=>history.length>0};
}
module.exports={levels,pitch,step,cellArea,keyOf,location,thickness,fill,scrape,thin,diff,overlay,under,editor,
  samePage,spacings,mark,powerOf,spacingOf,sameMark,areaFor,pitchFor,stepFor,
  inks,inkOf,vectors,varyPower,lineKey,diagonal,rise,endPoint,lineWidth,powerFor,nibOf,isPressed,course,segmentDistance2};
