// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Runs the Java side on a computer, with stand-ins for the plugin host and for Android's drawing in
// android/test. It needs the native toolchain (see docs/BUILD.md), a machine without it skips this.
const assert=require('node:assert/strict');
const test=require('node:test'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {levels,spacings,inks,diff,overlay,under}=require('../stroke/dots');
const {paintTone,scrapeTone,eraseTone,patterns}=require('./patterns'),before=require('./patterns-1.6.0.cjs');
const {fadeSpan,fadeOver}=require('../stroke/hand');
const {check}=require('./check-hand.cjs');
const {JAVA_HOME,ANDROID_JAR,REACT_JAR,KOTLIN_JAR}=process.env;
// Set these to try more, or other, random edits.
const {EDITS=25,SEED=1}=process.env;

const needs=(...paths)=>({skip:!paths.every(Boolean) && 'needs the native toolchain'});
const source=name=>path.join(__dirname,'android',name+'.java');
function run(t,name,jars,{files,sourcepath=[],input,args=[]}) {
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'tone-java-'));
  t.after(()=>fs.rmSync(out,{recursive:true}));
  const all=jars(out),java=(tool,...args)=>execFileSync(path.join(JAVA_HOME,'bin',tool),args,{stdio:['ignore','pipe','pipe'],encoding:'utf8'});
  java('javac','-nowarn','-Xlint:-options','--release','8','-d',out,'-cp',all.join(path.delimiter),
    '-sourcepath',[`${__dirname}/android/test`,...sourcepath].join(path.delimiter),
    ...files.map(source),source('test/net/screentone/selection/'+name));
  if(input)fs.writeFileSync(path.join(out,'input'),input);
  return java('java','-Djava.awt.headless=true','-cp',[out,...all].join(path.delimiter),'net.screentone.selection.'+name,out,path.join(out,'input'),...args);
}

test('ToneNote reads a page and edits it, and leaves nothing in the cache of the host',
  needs(JAVA_HOME,ANDROID_JAR,REACT_JAR,KOTLIN_JAR),t=>{
  const sdk=path.join(__dirname,'../node_modules/sn-plugin-lib/android');
  run(t,'ToneNoteTest',out=>{
    const common=path.join(out,'common.jar');
    fs.writeFileSync(common,execFileSync('unzip',['-p',`${sdk}/libs/plugincommonlib.aar`,'classes.jar'],{maxBuffer:1<<26}));
    return [ANDROID_JAR,REACT_JAR,KOTLIN_JAR,common];
  },{files:['ToneNote'],sourcepath:[`${sdk}/src/main/java`]});
});

test('the picture at the pen lift has the very marks that will be saved',needs(JAVA_HOME),()=>{
  check({jdk:path.join(JAVA_HOME,'bin'),loops:400,seed:+SEED});
});

// Pictures that Note made on a Nomad. note-page.png has the fills of note-page.json by version 1.6.0. Its
// steps are those of the self-checking build, see "How Note paints strokes" in docs/DEVELOPMENT.md. note-pens.png
// has those of note-pens.json by version 1.7.0, whose lines change from one pen to the other.
for(const {what,name,paint,most,reach} of [
  {what:'thirty tones look',name:'note-page',paint:before.paintTone,most:400,reach:32},
  {what:'lines of two pens look',name:'note-pens',paint:paintTone,most:20,reach:12}
])test(what+' as Note has drawn them',needs(JAVA_HOME),t=>{
  const size={width:1404,height:1872},none=new Map(),file=type=>path.join(__dirname,name+type);
  const plain={pattern:'dot',spacing:1,ink:0,hand:false,lineDir:3,fade:false,fadeDir:2,fadeMode:0};
  const input=JSON.parse(fs.readFileSync(file('.json'),'utf8')).filter(([step])=>step==='fill').reduce((marks,[,{area:[left,top,right,bottom],look}])=>
    overlay(none,paint(none,size,[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}],{...plain,...look}),true,undefined,{compact:true,marks}),
  [size.width,size.height]).join(' ');
  t.diagnostic(run(t,'TonePenTest',()=>[],{files:['TonePen','ToneHand'],input,args:[file('.png'),most,reach].map(String)}).trim());
});

test('tone with Noise or a fade is as dark as it should be once Note has drawn it',needs(JAVA_HOME),t=>{
  const size={width:1404,height:1872},plain={ink:0,hand:false,fade:false,fadeDir:0,fadeMode:0};
  const [left,top,right,bottom]=[60,200,860,1000],loop=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
  const cases=[],angles={line:[0,1,2,3],cross:[0,1],wave:[0,1,2,3]};
  function add(look,boxes,want) {
    const marks=overlay(new Map(),paintTone(new Map(),size,loop,{...plain,...look}),true,undefined,{compact:true,marks:[size.width,size.height]});
    cases.push({what:JSON.stringify(look),want,line:[marks,...boxes].map(l=>l.join(' ')).join('|')});
  }
  for(const pattern of ['line','cross','wave'])for(const lineDir of angles[pattern])for(const spacing of spacings)for(const percent of levels)
    add({pattern,lineDir,spacing,percent,hand:true},[[160,300,760,900]],[percent]);
  const plainCases=cases.length;
  // Nine boxes in each area. Both families of a Cross leave the same share of white.
  for(const pattern of ['line','cross','wave'])for(const lineDir of [0,3])for(const spacing of [1,0.65])for(const percent of [17,35,67])for(const hand of [false,true])for(const fadeMode of [0,1,2,3,4]) {
    const over=fadeSpan(loop,0,fadeMode),boxes=[],want=[];
    for(let k=0;k<9;k++) {
      const x=left+20+k%3*255,y=top+20+Math.floor(k/3)*255;
      let sum=0;
      for(let i=0;i<625;i++) {
        const f=fadeOver(over,0,fadeMode,x+5+10*(i%25),y+5+10*Math.floor(i/25));
        sum+=pattern==='cross'?1-(1-(1-Math.sqrt(1-percent/100))*f)**2:percent/100*f;
      }
      boxes.push([x,y,x+250,y+250]);want.push(sum/6.25);
    }
    add({pattern,lineDir,spacing,percent,hand,fade:true,fadeMode},boxes,want);
  }
  const shares=run(t,'ToneShadeTest',()=>[],{files:['TonePen','ToneHand'],input:cases.map(c=>c.line).join('\n')}).trim().split('\n').map(l=>l.split(' ').map(Number));
  assert.equal(shares.length,cases.length);
  let most=0,sum=0,count=0,faded=0;
  cases.forEach(({what,want},i)=>shares[i].forEach((share,k)=>{
    const off=Math.abs(share-want[k]);
    assert.ok(off<(i<plainCases?2:4),`${what}: ${share.toFixed(1)} instead of ${want[k].toFixed(1)} %`);
    if(i<plainCases)most=Math.max(most,off);
    else {sum+=share-want[k];faded=Math.max(faded,off);count++;}
  }));
  assert.ok(Math.abs(sum/count)<0.5,sum/count);
  t.diagnostic(`Noise: at most ${most.toFixed(1)} points off in ${plainCases} tones. Fades: at most ${faded.toFixed(1)} in ${count} boxes, ${(sum/count).toFixed(2)} on average`);
});

// The marks before and after, those that the edit takes away, those that it adds, the tiles to paint
// again, and the marks that stay in those. Six lines of numbers for each edit.
function edits(count,seed) {
  const size={width:480,height:360},none=new Map();
  let n=seed;
  const rnd=()=>{n=(Math.imul(n,1103515245)+12345)&0x7fffffff;return n/0x7fffffff;},pick=list=>list[Math.floor(rnd()*list.length)];
  function loop() {
    const cx=rnd()*size.width,cy=rnd()*size.height,r=30+rnd()*170,wave=rnd()*0.4;
    return Array.from({length:40},(_,i)=>{
      const a=i*Math.PI/20,far=r*(1+wave*Math.sin(3*a));
      return {x:Math.min(size.width,Math.max(0,cx+far*Math.cos(a))),y:Math.min(size.height,Math.max(0,cy+far*Math.sin(a)))};
    });
  }
  // Pages can have lines of the versions up to 1.6.0 as well.
  const paint=page=>(rnd()<0.3?before:{paintTone}).paintTone(page,size,loop(),{pattern:pick(patterns)[0],percent:pick(levels),spacing:pick(spacings),
    ink:pick([0,0,0,254,...inks]),hand:rnd()<0.3,lineDir:pick([0,1,2,3]),fade:rnd()<0.6,fadeDir:Math.floor(rnd()*8),fadeMode:pick([0,1,2,3,4])});
  const lines=[[count]];
  for(let i=0;i<count;i++) {
    let base=none;
    for(let k=pick([1,2,3]);k-->0;)base=paint(base);
    let page=base;
    for(let k=pick([1,1,2,3]);k-->0;) {
      const kind=pick(['fill','fill','scrape','erase']);
      page=kind==='fill'?paint(page):kind==='erase'?eraseTone(page,size,loop()):scrapeTone(page,loop(),pick([2,5,10]));
    }
    // Note paints what an edit has changed after the marks that stay.
    const edit=diff(base,page),fresh=new Set([...edit.change,...edit.add]);
    const show=(marks,keys)=>overlay(none,marks,true,{add:[...keys],change:[],remove:[]},{compact:true});
    const {tiles,marks}=under(base,page,edit,size);
    lines.push(show(base,base.keys()),show(page,[...[...page.keys()].filter(key=>!fresh.has(key)),...fresh]),
      show(base,[...edit.change,...edit.remove]),overlay(base,page,true,edit,{compact:true,clear:false}),tiles,marks);
  }
  return lines.map(l=>l.join(' ')+'\n').join('');
}
test('taps, loops and edits on the screen look as they will once Note has drawn them',needs(JAVA_HOME,REACT_JAR,KOTLIN_JAR),t=>{
  t.diagnostic(run(t,'ToneDrawTest',()=>[REACT_JAR,KOTLIN_JAR],{
    files:['ToneDots','ToneInput','TonePicture','TonePen','TonePaper','ToneFill','ToneHand'],input:edits(+EDITS,+SEED)}).trim());
});
