// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// node native-note/bench.cjs [path to an earlier checkout]
// In-process timings, excluding pen hardware, Android Canvas and Note I/O.
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const {deepStrictEqual}=require('node:assert');
const roots=[...process.argv.slice(2),path.resolve(__dirname,'..')].map(root=>{
  const load=file=>require(path.resolve(root,file));
  return {...load('native-note/controller'),...load('stroke/mock.cjs'),...load('native-note/patterns')};
});
const size={width:1404,height:1872};
const points=Array.from({length:240},(_,i)=>{
  const a=2*Math.PI*i/240,r=1+0.09*Math.sin(a*7);
  return {x:Math.round(702+545*r*Math.cos(a)),y:Math.round(936+700*r*Math.sin(a))};
});
const flat=points.flatMap(p=>[p.x/size.width,p.y/size.height]);
const median=times=>times.sort((a,b)=>a-b)[Math.floor(times.length/2)];
async function run(root,options){
  const env=root.host(size.width,size.height,'Tone C');
  const tool=root.createController({...env,vectorPreview:true},{schedule:()=>0,unschedule:()=>{}});
  await tool.reopen();tool.displayed(tool.snapshot().image);
  const event={...tool.snapshot().options,...options,session:tool.snapshot().session,sequence:1,points:flat};
  const start=performance.now();
  tool.lift(event);
  const ms=performance.now()-start,values=tool.snapshot().marks.length-2;
  await tool.stop(true,true);
  return {ms,values};
}
(async()=>{
  for(const pattern of ['dot','line','cross']) {
    const opts={pattern,hand:pattern!=='dot',percent:35,spacing:1,lineDir:3};
    const stats=roots.map(()=>[]);
    const expected=roots[0].paintTone(new Map(),size,points,opts);
    for(const root of roots)deepStrictEqual(root.paintTone(new Map(),size,points,opts),expected);
    for(let i=0;i<40;i++)for(let j=0;j<roots.length;j++){
      const k=(i+j)%roots.length;
      const result=await run(roots[k],opts);
      if(i>=9)stats[k].push(result);
    }
    console.log(pattern,expected.size,'strokes',stats.map(s=>({
      jsMedianMs:+median(s.map(t=>t.ms)).toFixed(3),numbersSent:s[0].values
    })));
  }
})().catch(e=>{console.error(e);process.exitCode=1});
