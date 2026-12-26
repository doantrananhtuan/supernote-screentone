// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Run with the build JDK on PATH. Compares the Java that draws the temporary picture with the JS
// that decides what is saved, without a tablet or an Android emulator: the points and pressures of
// single strokes (ToneHand), and all strokes of a fill on paper without tone (ToneFill).
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {nib,samples}=require('../stroke/hand');
const {levels,spacings,inks,overlay}=require('../stroke/dots');
const {paintTone,patterns}=require('./patterns');
const {pagePath}=require('./guides');

function strokes() {
  const data=[0];
  let count=0;
  for(const mode of [0,1,2,3])for(const right of [false,true])for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]])for(let i=1;i<=512;i++) {
    const len=i<=20?i:i*3,offset=i%2?0:(i*37)%311,span=offset+len+(i%3?0:201);
    const a={x:123,y:1650},b={x:a.x+len*dx,y:a.y+len*dy},seed=(i*757)&65535;
    const phase=mode===1 || mode===2?i%64:-1,hand=mode%2?null:{seed,span,offset};
    const fade=mode<3 && i%5===0?null:i%7<3?{x:16*((i*13)%len-len)+i%16,y:16*((i*7)%90-45)+i%5,rx:8*len+16+i%9,ry:8*len+400-i%11,mode:3+i%2}:
      {from:16*(i-50),span:16*(len+20),dir:i%8,mode:i%3};
    // Lines in their right width, and those of the versions up to 1.6.0.
    const line=right?nib(60+(i*631)%2600,(i*389)%1024,!!(dx && dy),phase>=0,!!hand,!!fade):undefined;
    if(!line && fade && phase<0 && i%5)fade.bias=(i*37)%481-240;
    if(fade?.bias!=null && !hand && i%3!==1)fade.scale=896+(i*29)%257;
    const {points,pressures}=samples(a,b,hand,phase<0?undefined:phase,fade,line);
    data[0]++;
    data.push(15+3*points.length,a.x,a.y,b.x,b.y,hand?seed:-1,hand?offset:0,hand?span:0,phase,
      fade?.from??fade?.x??0,fade?.span??fade?.rx??0,fade?.dir??fade?.y??0,(fade?.mode??0)+(line?8:0),line?.even??fade?.bias??-1024,line?.wide??fade?.scale??0,fade?.ry??0);
    points.forEach(({x,y},j)=>data.push(x,y,pressures[j]));
    count+=points.length;
  }
  return {data,count};
}

// Loops as a pen draws them, of every size, some across the edge of the page, some crossing themselves.
function fills(count,seed=1) {
  let n=seed;
  const rnd=()=>{n=(Math.imul(n,1103515245)+12345)&0x7fffffff;return n/0x7fffffff;},pick=list=>list[Math.floor(rnd()*list.length)];
  const data=[count];
  let marks=0;
  for(let i=0;i<count;i++) {
    const size=pick([{width:1404,height:1872},{width:1872,height:1404},{width:1920,height:2560}]);
    const cx=rnd()*size.width,cy=rnd()*size.height,r=pick([6,20,60,150,420])*(0.4+rnd()),turns=pick([1,1,1,2]),steps=Math.max(3,Math.round(r*pick([0.2,0.6,1.2])));
    const wobble=pick([0,0.15,0.5]),box=rnd()<0.2,points=[];
    for(let k=0;k<steps;k++) {
      const at=2*Math.PI*turns*k/steps,far=r*(1+wobble*Math.sin(3*at+i)+0.03*rnd());
      const x=box?cx+(k*4<steps||k*4>=3*steps?-r:r):cx+far*Math.cos(at),y=box?cy+(k*2<steps?-r:r):cy+0.8*far*Math.sin(at);
      const snap=pick([1,1,0])?v=>v:Math.round;
      points.push(Math.max(0,Math.min(size.width,snap(x)))/size.width,Math.max(0,Math.min(size.height,snap(y)))/size.height);
    }
    const loop=pagePath(points,size);
    const look={pattern:pick(patterns)[0],percent:pick(levels),spacing:pick(spacings),ink:pick(inks),hand:rnd()<0.35,
      lineDir:Math.floor(rnd()*4),fade:rnd()<0.6,fadeDir:Math.floor(rnd()*8),fadeMode:Math.floor(rnd()*5)};
    const want=overlay(new Map(),paintTone(new Map(),size,loop,look),true,undefined,{compact:true});
    data.push(2*loop.length,...loop.flatMap(p=>[p.x,p.y]),size.width,size.height,patterns.findIndex(([key])=>key===look.pattern),look.percent,look.spacing,look.ink,
      +look.hand,look.lineDir,+look.fade,look.fadeDir,look.fadeMode,want.length);
    for(const v of want)data.push(v);
    marks+=want.length;
  }
  return {data,marks};
}

function check({jdk='',loops=1500,seed=1}={}) {
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'tone-hand-'));
  const run=(tool,...args)=>execFileSync(path.join(jdk,tool),args,{stdio:['ignore','pipe','pipe']});
  try {
    const source=path.join(work,'Compare.java');
    fs.writeFileSync(source,`package net.screentone.selection;
import java.io.*;
public class Compare {
  public static void main(String[] args) throws IOException {
    DataInputStream input=new DataInputStream(new BufferedInputStream(new FileInputStream(args[0])));
    for(int n=input.readInt();n>0;n--) {
      int[] row=new int[input.readInt()];
      for(int i=0;i<row.length;i++)row[i]=input.readInt();
      int[] index={15};
      ToneHand.trace(row[0],row[1],row[2],row[3],row[4],row[5],row[6],row[7],row[8],row[9],row[10],row[11],row[12],row[13],row[14],(x,y,p)->{
        if(row[index[0]++]!=x || row[index[0]++]!=y || row[index[0]++]!=p)throw new AssertionError("sample mismatch");
      });
      if(index[0]!=row.length)throw new AssertionError("missing samples");
    }
    String[] patterns={${patterns.map(([key])=>JSON.stringify(key)).join()}};
    int loops=(int)input.readDouble();
    for(int n=0;n<loops;n++) {
      double[] path=new double[(int)input.readDouble()],o=new double[11];
      for(int i=0;i<path.length;i++)path[i]=input.readDouble();
      for(int i=0;i<o.length;i++)o[i]=input.readDouble();
      String look=n+": "+patterns[(int)o[2]]+java.util.Arrays.toString(o);
      float[] marks=ToneFill.marks(path,(int)o[0],(int)o[1],patterns[(int)o[2]],(int)o[3],o[4],(int)o[5],o[6]!=0,(int)o[7],o[8]!=0,(int)o[9],(int)o[10]);
      int count=(int)input.readDouble();
      for(int i=0;i<count;i++) {
        double want=input.readDouble();
        if(i>=marks.length || marks[i]!=(float)want)
          throw new AssertionError("loop "+look+" number "+i+" of "+count+"/"+marks.length+": "+(i<marks.length?marks[i]:"none")+" instead of "+want);
      }
      if(marks.length!=count)throw new AssertionError("loop "+look+" gives "+marks.length+" numbers instead of "+count);
    }
  }
}`);
    const {data,count}=strokes(),{data:more,marks}=fills(loops,seed);
    const input=Buffer.alloc(4*data.length+8*more.length);
    data.forEach((n,i)=>input.writeInt32BE(n,4*i));
    more.forEach((n,i)=>input.writeDoubleBE(n,4*data.length+8*i));
    run('javac','--release','8','-nowarn','-Xlint:-options','-d',work,...['ToneHand','ToneFill'].map(name=>path.join(__dirname,'android',name+'.java')),source);
    fs.writeFileSync(path.join(work,'input'),input);
    run('java','-cp',work,'net.screentone.selection.Compare',path.join(work,'input'));
    return {strokes:data[0],points:count,loops,numbers:marks};
  } finally {fs.rmSync(work,{recursive:true});}
}
module.exports={check};
if(require.main===module) {
  const {strokes:n,points,loops,numbers}=check({loops:Number(process.argv[2]) || 1500,seed:Number(process.argv[3]) || 1});
  console.log(n,'strokes,',points,'matching coordinates and pressures');
  console.log(loops,'fills,',numbers,'matching numbers');
}
