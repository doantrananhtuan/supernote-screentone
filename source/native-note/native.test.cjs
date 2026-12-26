// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const assert=require('node:assert/strict');
const test=require('node:test');
const mock=require('../stroke/mock.cjs');
const {fill,scrape,keyOf,lineKey,endPoint,rise,powerOf,nibOf,isPressed,course,lineWidth}=require('../stroke/dots');
const {createController}=require('./controller');

const box=[{x:120,y:195},{x:360,y:195},{x:360,y:435},{x:120,y:435},{x:120,y:195}];
const cut=[{x:115,y:264},{x:350,y:264},{x:115,y:264}];
const moved=box.map(p=>({...p,x:p.x+440}));
const paint={ink:0,hand:false,fade:false,fadeMode:0,fadeDir:2,lineDir:3,mode:'fill',pattern:'dot',percent:35,spacing:2,mm:5};
const scratch={mode:'scrape',mm:5};
// sdk.test.cjs runs all of this once more on a host that has no ToneStrokes.
const sdkOnly=!!process.env.SDK_ONLY;
function host(...args) {
  const env=mock.host(...args);
  if(sdkOnly)delete env.strokes;
  return env;
}
// Where strokes go to Note and come from, on either path.
const writer=({strokes,comm})=>strokes?[strokes,'write']:[comm,'insertPageElements'];
const reader=({strokes,files})=>strokes?[strokes,'read']:[files,'getElements'];
function fixture(width=1404,height=1872,extras={}) {
  const env=host(width,height,'Tone C');
  const {state,bridge,manager,comm}=env,notices=[],released=[];
  manager.registerEventListener=manager.registerMotionListener=comm.setLassoBoxState=()=>assert.fail('No Note input or Lasso APIs');
  let prefs;
  bridge.settings=async()=>prefs;
  bridge.remember=(mode,percent,spacing,mm,pattern,ink,hand,fadeDir,lineDir,fade,fadeMode,tones,tone)=>{
    prefs={mode,percent,spacing,mm,pattern,ink,hand,fadeDir,lineDir,fade,fadeMode,tones,tone};
  };
  bridge.releasePreview=async path=>released.push(path);
  let time=0,timer;
  const clock={
    now:()=>time,delay:async ms=>{time+=ms;state.onWait?.();},
    schedule(fn,ms){return timer={fn,at:time+ms};},
    unschedule(id){if(timer===id)timer=null;}
  };
  async function advance(ms) {
    const end=time+ms;
    while(timer && timer.at<=end) {
      const {at,fn}=timer;
      time=at;timer=null;
      await fn();
    }
    time=Math.max(time,end);
  }
  const create=()=>createController({...env,vectorPreview:true,notify:text=>notices.push(text),...extras},clock);
  const tool=create();
  async function start(opts,session=tool) {
    await session.reopen();
    const {image}=session.snapshot();
    if(image)session.displayed(image);
    if(opts)session.choose(opts);
    assert.ok(session.snapshot().canDraw,session.snapshot().message);
  }
  function draw(path,session=tool) {
    const {session:id,options}=session.snapshot();
    session.lift({session:id,...options,points:path.flatMap(p=>[p.x/width,p.y/height])});
  }
  function idle() {
    assert.ifError(state.fault);
    assert.equal(tool.snapshot().phase,'idle');
    assert.equal(state.live.size,0);
    assert.ok(!state.pen && !state.motion && !timer);
    assert.equal(state.previews,released.length);
  }
  return {...env,tool,notices,advance,start,draw,dots:()=>stored(state),idle,create,
    released,size:{width,height}};
}

test('plugin identity and file permissions',()=>{
  const config=require('./PluginConfig.json');
  assert.equal(config.pluginID.length,16);
  // Installed copies update in place only while both of these stay the same.
  assert.equal(config.pluginID,'tn24native2026c1');
  assert.equal(config.pluginKey,'ScreentoneC');
  assert.deepEqual(config['uses-permissions'],['plugin.permission.FILE:READ','plugin.permission.FILE:WRITE']);
});

const {pitchFor,stepFor,location,levels,spacings,mark,spacingOf,thickness,diff,areaFor}=require('../stroke/dots');
function stored(state) {
  const result=new Map();
  for(const e of state.elements) {
    if(!e.userData?.startsWith('toneC/1/'))continue;
    const [, , ,power,spacing='2',kind,dy,tag]=e.userData.split('/');
    const [shape,fade]=(tag??'').replace(/k\d+$/,'').split(/[fc]/),even=/k(\d+)$/.exec(tag);
    const value=mark(Number(power),Number(spacing),kind,e.stroke.penColor);
    const {x,y}=e.stroke.points[0],key=kind?lineKey(x,y,+dy,kind):keyOf(x,y);
    if(shape?.startsWith('w'))value.wave=Number(shape.slice(1).split('p')[0]);
    if(shape?.includes('p')) {
      const [seed,offset,span]=shape.split('p')[1].split('.').map(Number);
      value.hand={seed,offset,span};
    }
    if(fade) {
      const round=tag.includes('c'),numbers=fade.split('.').map(Number),[mode,bias,scale]=numbers.slice(round?4:3);
      const [a,b,c,d]=numbers;
      value.fade=round?{x:a,y:b,rx:c,ry:d,mode}:{from:a,span:b,dir:c,mode};
      if(bias!=null)value.fade.bias=bias;
      if(scale!=null)value.fade.scale=scale;
    }
    if(even)value.even=Number(even[1]);
    assert.equal(e.stroke.penType,isPressed(value)?1:10);
    if(value.fade || value.hand || value.wave!=null) {
      const expected=course({x,y},endPoint(key),value);
      assert.deepEqual(e.stroke.points,expected.points);
      assert.deepEqual(e.stroke.pressures,expected.pressures);
    } else if(kind)assert.deepEqual(e.stroke.points,[{x,y},endPoint(key)]);
    assert.equal(thickness(value),e.thickness);
    assert.equal(e.stroke.penColor,value.ink??0);
    assert.ok(!result.has(key));
    result.set(key,value);
  }
  return result;
}

test('three pitches use whole black strokes, stable integer centres and distinct coverage at all nine levels',()=>{
  const size={width:1404,height:1872},path=[{x:0,y:0},{x:560,y:0},{x:560,y:560},{x:0,y:560}];
  for(const spacing of spacings) {
    let prior=0;
    for(const percent of levels) {
      const filled=fill(new Map(),size,path,percent,spacing);
      let sum=0;
      for(const [key,value] of filled) {
        const {x,y}=location(key);
        const diameter=thickness(value)/100;
        assert.ok(Number.isInteger(x) && Number.isInteger(y) && diameter>=1);
        assert.equal(spacingOf(value),spacing);
        // Sample a whole number of interior cells. Edge marks deliberately
        // shrink to stay inside the outline.
        if(x>=24 && x<528 && y>=21 && y<525)sum+=Math.PI*diameter**2/4+diameter;
      }
      const coverage=sum*100/(504*504);
      assert.ok(coverage>prior && Math.abs(coverage-percent)<0.3,[spacing,percent,coverage].join(' / '));
      prior=coverage;
      if(percent===35) {
        const pos=Array.from(filled.keys(),location);
        const rows=[...new Set(pos.map(p=>p.y))];
        const first=pos.filter(p=>p.y===rows[0]);
        assert.ok(Math.abs((first.at(-1).x-first[0].x)/(first.length-1)-pitchFor(spacing))<0.02);
        assert.ok(Math.abs(rows[12]-rows[0]-12*stepFor(spacing))<1);
        assert.ok(Math.abs(filled.size/(560**2/areaFor(spacing))-1)<0.05);
      }
      if(percent===3 && spacing===0.65)assert.deepEqual(fill(new Map(),size,path,percent,spacing),filled);
    }
  }
});

const {pagePath,paperBounds,restore,look,starters,tonesOf}=require('./guides');
const {overlay}=require('../stroke/dots');

test('0.65 mm stays aligned on integer positions across adjacent and overlapping selections',()=>{
  assert.deepEqual(spacings,[2,1,0.65]);
  assert.equal(pitchFor(0.65)*25.4/300,0.65);
  const size={width:1920,height:2560};
  const band=(a,b)=>[{x:a,y:50},{x:b,y:50},{x:b,y:300},{x:a,y:300}];
  const left=fill(new Map(),size,band(0,1024),35,0.65);
  const joined=fill(left,size,band(1024,1920),35,0.65);
  const whole=fill(new Map(),size,band(0,1920),35,0.65);
  assert.deepEqual([...joined.keys()].sort(),[...whole.keys()].sort());
  assert.deepEqual(fill(joined,size,band(0,1920),35,0.65),whole);
  assert.throws(()=>fill(left,size,box,35,0.5));
});

test('page mapping uses actual paper bounds in portrait and landscape with no toolbar offset',()=>{
  for(const [width,height] of [[1404,1872],[1920,2560],[1872,1404],[2560,1920]]) {
    const size={width,height};
    assert.deepEqual(paperBounds({width:width/2,height:height/2},size),{width:width/2,height:height/2});
    assert.deepEqual(pagePath([0,0,0.5,0.5,1,1],size),[{x:0,y:0},{x:width/2,y:height/2},{x:width,y:height}]);
  }
  assert.deepEqual(paperBounds({width:1000,height:600},{width:1404,height:1872}),{width:450,height:600});
});

test('Nomad and Manta use an independent pen surface for consecutive loops and no handwriting events',async()=>{
  for(const dims of [[1404,1872],[1920,2560]]) {
    const {state,tool,start,advance,draw,dots,idle,size}=fixture(...dims);
    const originals=structuredClone(state.elements);
    await start({...paint,spacing:1,percent:55});
    assert.ok(!state.closed && !state.pen && !state.motion);
    draw(box.slice(0,-1));
    assert.ok(tool.snapshot().marks.length>2);
    await advance(199);
    assert.deepEqual(state.writes,[]);
    await advance(1);
    const first=fill(new Map(),size,box,55,1);
    assert.deepEqual(dots(),first);
    assert.ok(tool.snapshot().next);
    tool.displayed(tool.snapshot().next);
    assert.deepEqual(tool.snapshot().marks,[]);
    await advance(120000);
    assert.equal(state.previews,2);
    draw(moved);await advance(200);
    assert.deepEqual(dots(),fill(first,size,moved,55,1));
    assert.equal(state.layers[0].name,'Tone C');
    assert.deepEqual(state.elements.slice(0,originals.length),originals);
    assert.equal(state.previews,3);
    assert.ok(tool.snapshot().canDraw);
    tool.undo();await tool.stop();
    assert.deepEqual(dots(),first);
    assert.ok(state.closed);
    idle();
  }
});

test('rapid lifts get immediate previews, one save pass and independent undo steps',async()=>{
  const {tool,state,start,advance,draw,dots,size,idle,note}=fixture();
  await start();
  let saves=0;
  note.saveCurrentNote=()=>{saves++;return {success:true,result:true};};
  draw(box);
  await advance(100);
  tool.choose({spacing:0.65,percent:17});
  draw(moved);
  await advance(199);
  assert.deepEqual(state.writes,[]);
  const first=fill(new Map(),size,box,35);
  const both=fill(first,size,moved,17,0.65);
  assert.deepEqual(tool.snapshot().marks.slice(2),overlay(new Map(),both,true));
  await advance(1);
  assert.equal(saves,2); // one before layer setup, one after insertion
  assert.deepEqual(dots(),both);
  tool.undo();await tool.stop();
  assert.deepEqual(dots(),first);
  idle();
});

test('a new lift while Note inserts an earlier batch is visible immediately and saved in order',async()=>{
  const env=fixture(),{tool,start,advance,draw,dots,size,idle}=env;
  await start(paint);
  const [api,call]=writer(env),insert=api[call];
  let resumed=false;
  api[call]=(...args)=>{
    if(!resumed){
      resumed=true;
      assert.ok(tool.snapshot().canDraw);
      draw(moved);
    }
    return insert(...args);
  };
  draw(box);await advance(200);
  assert.ok(resumed);
  const first=fill(new Map(),size,box,35);
  assert.deepEqual(dots(),first);
  await advance(200);
  assert.deepEqual(dots(),fill(first,size,moved,35));
  await tool.stop();
  idle();
});

test('brush swipes apply once per lift, remain active and ignore regular ink',async()=>{
  const {tool,state,start,advance,draw,dots,idle}=fixture();
  const original=structuredClone(state.elements);
  await start(paint);draw(box);await advance(200);
  const before=dots();
  tool.choose(scratch);
  draw(cut);await advance(50);draw(cut);await advance(200);
  const first=scrape(before,cut,5);
  assert.deepEqual(dots(),scrape(first,cut,5));
  assert.equal(dots().get(keyOf(156,264)),150);
  assert.ok(tool.snapshot().canDraw);
  tool.undo();await advance(200);
  assert.deepEqual(dots(),first);
  draw(cut);draw(cut);draw(cut);
  await tool.stop();
  assert.ok(!dots().has(keyOf(156,264)));
  assert.deepEqual(state.elements.slice(0,original.length),original);
  assert.ok(!state.writes.some(([op])=>op==='clear'));
  idle();
});

test('mode, spacing, level and brush survive controller restart and menu reopening',async()=>{
  const {tool,bridge,start,draw,create,state,advance}=fixture();
  await start();
  tool.choose({percent:67,spacing:0.65,pattern:'grain'});
  tool.choose({mode:'scrape',mm:10});
  const chosen={...paint,mode:'scrape',spacing:0.65,percent:67,mm:10,pattern:'grain'},{tones,tone,...saved}=await bridge.settings();
  assert.deepEqual(saved,chosen);
  await tool.stop();
  const reopened=create();
  await start(null,reopened);
  assert.deepEqual(reopened.snapshot().options,chosen);
  draw(cut,reopened);await advance(200);
  assert.equal(state.writes.length,0);
  assert.ok(reopened.snapshot().canDraw);
  reopened.choose({mode:'fill'});
  assert.equal(reopened.snapshot().options.spacing,0.65);
  await reopened.stop();
  assert.deepEqual(restore({...paint,spacing:0.5}),{...paint,spacing:0.65});
  assert.deepEqual(restore({percent:1000,mm:-1}),paint);
});

test('the toolbar keeps five tones, a choice changes only the one that is on',async()=>{
  const {tool,bridge,start,draw,create,dots,advance}=fixture();
  // What an earlier version has left becomes the first tone.
  const old={...paint,mode:'scrape',mm:10,pattern:'grain',percent:26,spacing:0.65};
  bridge.remember('scrape',26,0.65,10,'grain',0,false,2,3,false,0);
  await start();
  const now=()=>tool.snapshot(),ready=now().tones;
  assert.equal(ready.length,5);
  assert.deepEqual([now().tone,now().options],[0,old]);
  assert.deepEqual(ready[0],look(old));
  assert.deepEqual(ready.slice(1),starters.slice(1));
  // To take a tone means to fill with it. The size of the brush stays.
  tool.pick(3);
  assert.deepEqual([now().tone,now().options],[3,{...old,...starters[3],mode:'fill'}]);
  tool.choose({percent:80,ink:157,fade:true,fadeMode:4});
  const mine={...starters[3],percent:80,ink:157,fade:true,fadeMode:4};
  assert.deepEqual(now().tones,ready.map((tone,i)=>i===3?mine:tone));
  tool.pick(4);tool.pick(3);
  assert.deepEqual(look(now().options),mine);
  // Neither another tool nor its brush touches the tones.
  tool.choose({mode:'scrape'});tool.choose({mm:2});
  assert.deepEqual(now().tones[3],mine);
  tool.pick(3);
  draw(box);await advance(300);
  assert.ok(dots().size && [...dots().values()].every(mark=>inkOf(mark)===157));
  for(const i of [-1,5,1.5,undefined])tool.pick(i);
  assert.equal(now().tone,3);
  await tool.stop();
  const again=create();
  await start(null,again);
  assert.deepEqual([again.snapshot().tone,again.snapshot().tones,again.snapshot().options],[3,now().tones,now().options]);
  await again.stop();
  again.pick(1);
  assert.equal(again.snapshot().tone,3);
});

test('damaged tones are replaced one by one',()=>{
  const own={...starters[1],percent:67,hand:true},options={...paint,percent:9};
  const list=[look(options),...starters.slice(1)];
  for(const saved of [undefined,null,'','[','null','7','{}','[]'])assert.deepEqual(tonesOf(saved,options),list);
  assert.deepEqual(tonesOf(JSON.stringify([{pattern:'dot',percent:36},own,null,'x',{...own,spacing:3},own]),options),[list[0],own,...list.slice(2)]);
  // A tone of the future with more to it, or one of the past with less, keeps what is known.
  assert.deepEqual(tonesOf(JSON.stringify([{...own,glitter:1},{percent:17}]),options).slice(0,2),[own,look({...paint,percent:17})]);
});

test('the pen down settings identify each path, and stale or malformed lifts are ignored',async()=>{
  const {tool,dots,state,start,size,advance,idle}=fixture();
  await start();
  const first=tool.snapshot().session;
  await tool.stop();await start({percent:3,spacing:0.65});
  const session=tool.snapshot().session;
  const valid=box.flatMap(p=>[p.x/size.width,p.y/size.height]);
  tool.lift({...paint,session:first,points:valid});
  for(const points of [null,[],[1],[-1,0,1,1,0,0],[0,0,NaN,0,0,1],[0,0,0,1,2,0]])tool.lift({...paint,session,points});
  for(const bad of [{mode:'unknown'},{mm:0},{spacing:0.5},{percent:23}])tool.lift({...paint,session,points:valid,...bad});
  await advance(300);
  assert.equal(state.writes.length,0);
  tool.lift({...paint,session,points:valid});
  await tool.stop();
  assert.deepEqual(dots(),fill(new Map(),size,box,35));
  idle();
});

test('an older 0.5 mm page reads, scrapes and undoes with its original pitch',async()=>{
  const {tool,state,start,draw,advance,dots,idle}=fixture();
  const legacy=mark(350,0.5);
  state.elements.push({type:0,numInPage:state.next,userData:'toneC/1/old/350/0.5',
    layerNum:2,thickness:thickness(legacy),stroke:{points:[{x:156,y:264},{x:157,y:264}],penType:10,penColor:0}});
  state.layers.unshift({layerId:2,name:'Tone C',isVisible:true});
  await start({...scratch,spacing:0.65});
  const before=dots();
  draw(cut);await advance(200);
  assert.deepEqual(dots(),scrape(before,cut,5));
  const {image,next}=tool.snapshot();
  assert.ok(image && next && image!==next);
  assert.ok(tool.snapshot().under.tiles.length);
  tool.displayed(next);
  assert.equal(tool.snapshot().image,next);
  assert.deepEqual(tool.snapshot().marks,[]);
  tool.undo();await tool.stop();
  assert.deepEqual(dots(),before);
  idle();
});

test('changed page, file, hidden or full layers cannot receive new marks',async()=>{
  for(const issue of ['page','file','hidden','full']) {
    const {tool,state,start,advance,draw,idle}=fixture();
    const before=structuredClone(state.elements);
    await start();
    if(issue==='page')state.page++;
    if(issue==='file')state.file='Elsewhere.note';
    if(issue==='hidden')state.layers.unshift({name:'Tone C',layerId:2,isVisible:false});
    if(issue==='full')state.layers.unshift({name:'F',layerId:2},{name:'G',layerId:3});
    draw(box);await advance(300);
    assert.equal(tool.snapshot().phase,'error',issue);
    assert.ok(!tool.snapshot().canDraw && tool.snapshot().retryable);
    await tool.stop();
    assert.ok(!state.closed);
    assert.deepEqual(state.elements,before);
    assert.deepEqual(state.writes,[]);
    await tool.stop(true,true);
    idle();
  }
});

test('partial or silently ignored writes remain visible and retry only the missing changes',async()=>{
  for(const fault of [{ignoreOne:true},{failBatch:2},{badPoint:'pressures'}]) {
    const {tool,state,start,advance,draw,dots,idle,size}=fixture();
    const original=structuredClone(state.elements);
    await start({...paint,spacing:1});
    Object.assign(state,fault);
    draw(box);await advance(200);
    assert.equal(tool.snapshot().phase,'error');
    assert.match(tool.snapshot().message,/unsaved/);
    assert.ok(tool.snapshot().marks.length>2);
    state.badPoint=null;state.failBatch=null;
    await tool.retry();
    assert.equal(tool.snapshot().phase,'armed');
    assert.deepEqual(dots(),fill(new Map(),size,box,35,1));
    assert.deepEqual(state.elements.slice(0,original.length),original);
    await tool.stop();
    idle();
  }
});

test('failed page access, background export and decoding never enable a blank writing surface',async()=>{
  for(const issue of ['denied','export','decode']){
    const {tool,state,files,idle}=fixture();
    if(issue==='denied')state.denied=true;
    if(issue==='export')files.generateNotePng=()=>({success:false});
    await tool.reopen();
    if(issue==='decode')tool.displayed(tool.snapshot().image,true);
    assert.equal(tool.snapshot().phase,'error');
    assert.ok(!tool.snapshot().canDraw);
    await tool.stop();
    assert.equal(state.layers.length,2);
    assert.deepEqual(state.writes,[]);
    idle();
  }
});

test('closing immediately after lift or unmounting flushes work and never closes a different panel',async()=>{
  for(const close of [true,false]) {
    const {tool,state,start,draw,size,dots,idle}=fixture();
    await start();
    draw(box);
    await Promise.all([tool.stop(close),tool.stop(close)]);
    assert.equal(state.closed,close);
    assert.deepEqual(dots(),fill(new Map(),size,box,35));
    idle();
  }
});

test('Done during an insertion drains the already previewed second loop without accepting later events',async()=>{
  const env=fixture(),{tool,start,advance,draw,dots,size,idle}=env;
  await start();
  const [api,call]=writer(env),insert=api[call];
  let done;
  api[call]=(...args)=>{
    if(!done) {
      draw(moved);
      done=tool.stop();
      draw(box.map(p=>({...p,y:p.y+700})));
    }
    return insert(...args);
  };
  draw(box);await advance(200);
  await done;
  idle();
  assert.deepEqual(dots(),fill(fill(new Map(),size,box,35),size,moved,35));
});

test('undo while saving restores the last immutable page even before the first write finishes',async()=>{
  const env=fixture(),{tool,start,advance,draw,dots,idle}=env;
  await start();
  const [api,call]=writer(env),insert=api[call];
  let undone=false;
  api[call]=(...args)=>{
    if(!undone){tool.undo();undone=true;}
    return insert(...args);
  };
  draw(box);await advance(500);
  assert.ok(undone);
  assert.equal(dots().size,0);
  assert.equal(tool.snapshot().phase,'armed');
  await tool.stop();
  idle();
});

test('no layer creation on a tap, missed swipe, cancelled gesture or immediate undo',async()=>{
  const {tool,state,start,draw,advance,idle}=fixture();
  await start();
  draw([box[0]]);
  tool.choose(scratch);
  draw(cut);
  tool.choose(paint);
  draw(box);tool.undo();await advance(500);
  assert.equal(state.layers.length,2);
  assert.deepEqual(state.writes,[]);
  await tool.stop();
  idle();
});

test('overlaps use the requested spacing only within each polygon, including after reopening',async()=>{
  const {tool,state,size,start,draw,advance,idle}=fixture();
  let expected=new Map();
  for(const [spacing,offset] of [[2,0],[1,110],[0.65,239]]) {
    const path=box.map(p=>({...p,x:p.x+offset}));
    await start({...paint,spacing});
    draw(path);await advance(200);
    expected=fill(expected,size,path,35,spacing);
    assert.deepEqual(stored(state),expected);
    assert.equal(diff(expected,fill(expected,size,path,35,spacing)).count,0);
    await tool.stop();idle();
  }
  const seen=new Set();
  for(const [key,value] of expected) {
    const x=location(key).x+0.5;
    assert.equal(spacingOf(value),x<230?2:x<359?1:0.65);
    seen.add(spacingOf(value));
  }
  assert.equal(seen.size,3);
  await start(scratch);
  const swipe=[{x:10,y:300},{x:660,y:300}];
  draw(swipe);await advance(200);
  assert.deepEqual(stored(state),scrape(expected,swipe,5));
  tool.undo();await tool.stop();
  assert.deepEqual(stored(state),expected);
  idle();
});

test('a foreign edit made during the session is never overwritten',async()=>{
  const {tool,state,start,draw,advance,idle}=fixture();
  await start();draw(box);await advance(200);
  const n=state.writes.length;
  state.elements.at(-1).stroke.points[0].x++;
  tool.undo();await advance(200);
  assert.equal(state.writes.length,n);
  assert.match(tool.snapshot().message,/changed/);
  await tool.stop(true,true);
  idle();
});

test('large fallback previews wait for a decoded background and ignore stale image events',async()=>{
  const {tool,start,draw,advance,idle}=fixture(1404,1872,{vectorPreview:false});
  await start({...paint,spacing:1});
  const original=tool.snapshot().image;
  draw(box);await advance(200);
  const stale=tool.snapshot().next;
  assert.ok(stale && tool.snapshot().image===original);
  draw(moved);await advance(200);
  const final=tool.snapshot().next;
  tool.displayed(stale);
  assert.equal(tool.snapshot().image,original);
  tool.displayed(final);
  assert.equal(tool.snapshot().image,final);
  assert.deepEqual(tool.snapshot().marks,[]);
  await tool.stop();
  idle();
});

const {registerToolbar}=require('./toolbar');
const icons={off:'off.png',fill:'fill.png',scrape:'scrape.png',erase:'erase.png'};
test('one Note-only toolbar icon opens the remembered tool directly on the first tap',async()=>{
  const {tool,manager,state,idle}=fixture();
  const calls=[],buttons=[];
  let listener;
  manager.registerButton=(...args)=>{calls.push(args);return true;};
  manager.registerButtonListener=fn=>{listener=fn;return {remove(){listener=null;}};};
  const native={modifyButtonRes:b=>{buttons.push(b.icon);return true;}};
  const sub=await registerToolbar(manager,native,icons,tool);
  assert.deepEqual(calls,[[1,['NOTE'],{id:353,name:'Screentone',icon:icons.off,showType:1}]]);
  await listener.onButtonPress({id:352});
  assert.equal(state.previews,0);
  await listener.onButtonPress({id:353});
  tool.displayed(tool.snapshot().image);
  assert.ok(tool.snapshot().canDraw);
  tool.choose(scratch);
  tool.choose({mode:'erase'});
  await tool.stop();
  assert.deepEqual(buttons,[icons.fill,icons.scrape,icons.erase,icons.off]);
  sub.remove();
  assert.ok(!listener);
  idle();
});

test('a toolbar tap after the host hides the view opens the new notebook, dropping obsolete lift events',async()=>{
  const {tool,state,start,advance,idle}=fixture();
  await start({spacing:0.65});
  const old=tool.snapshot().session;
  state.file='/Note/Other.note';
  await tool.reopen();
  tool.displayed(tool.snapshot().image);
  assert.ok(tool.snapshot().canDraw);
  assert.notEqual(tool.snapshot().session,old);
  assert.equal(tool.snapshot().options.spacing,0.65);
  tool.lift({...paint,session:old,points:[0,0,0.1,0,0.1,0.1]});
  await advance(400);
  assert.deepEqual(state.writes,[]);
  await tool.stop();
  idle();
});

test('a second lift and undo while a large preview is decoding still show the stored marks',async()=>{
  const {tool,start,draw,advance,idle}=fixture(1404,1872,{vectorPreview:false});
  await start({...paint,spacing:1});
  draw(box);await advance(200);
  const stale=tool.snapshot().next;
  draw(moved);tool.undo();await advance(200);
  const current=tool.snapshot().next;
  assert.ok(current && current!==stale);
  tool.displayed(stale);
  tool.displayed(current);
  assert.equal(tool.snapshot().image,current);
  assert.deepEqual(tool.snapshot().marks,[]);
  await tool.stop();
  idle();
});

const {patterns,paintTone,scrapeTone}=require('./patterns'),before=require('./patterns-1.6.0.cjs');
test('all 135 pattern, pitch and level choices repeat exactly and stay within a concave outline',()=>{
  const size={width:410,height:410};
  const l=[{x:0,y:0},{x:410,y:0},{x:410,y:160},{x:175,y:160},{x:175,y:410},{x:0,y:410}];
  for(const [pattern] of patterns)for(const spacing of spacings)for(const percent of levels) {
    const opt={pattern,spacing,percent};
    const a=paintTone(new Map(),size,l,opt);
    assert.ok(a.size,JSON.stringify(opt));
    assert.equal(diff(a,paintTone(a,size,l,opt)).count,0,JSON.stringify(opt));
    for(const [k,value] of a) {
      const p=location(k),q=endPoint(k);
      assert.ok(thickness(value)>=100 && p.x>=0 && q.x<410);
      if(value.wave==null)assert.ok(Math.min(p.y,q.y)>=0 && Math.max(p.y,q.y)<410);
      if(value.wave!=null) {
        for(const {x,y} of samples(p,q,value.hand,value.wave).points)
          assert.ok(x>=0 && y>=0 && x<410 && y<410 && (x<175 || y<160));
      } else if(value.kind) {
        assert.equal(q.x-p.x,Math.abs(rise(k)));
        if(pattern==='line')assert.ok(rise(k)<0);
        for(let x=p.x;x<=q.x;x++)assert.ok(x<175 || p.y+(x-p.x)*Math.sign(rise(k))<160);
      } else assert.ok(p.x<175 || p.y<160);
    }
  }
});

test('Lighten takes from every dot and pixel what the nearest point of the stroke says, however many points the pen sends',()=>{
  const size={width:520,height:520},all=[{x:10,y:10},{x:510,y:10},{x:510,y:510},{x:10,y:510}];
  let seed=1;
  const rnd=()=>{seed=Math.imul(seed^(seed>>>15),0x2c1b3c6d)+0x9e3779b9|0;return (seed>>>0)/2**32;};
  // A pen sends a point every pixel or two. This one goes in curves and crosses its own way.
  function drawn(turn) {
    let x=200,y=180,a=6*rnd();
    return Array.from({length:240},()=>{
      a+=turn+(rnd()-0.5)*0.2;
      x+=(1+rnd()*2)*Math.cos(a);y+=(1+rnd()*2)*Math.sin(a);
      return {x,y};
    });
  }
  const strokes=[[{x:260.3,y:241.8}],[{x:100,y:90},{x:430,y:371}],[{x:90,y:300},{x:440,y:300}],[{x:300,y:80},{x:300,y:450},{x:300,y:200}],
    drawn(0.01),drawn(0.06)];
  // What is left of the tone, by dot or by line and pixel. Pixels of a line come with their place on the page.
  function left(page) {
    const out=new Map();
    for(const [key,value] of page) {
      const {x,y}=location(key),power=powerOf(value);
      if(!value.kind){out.set(x+' '+y,{x:x+0.5,y,power});continue;}
      const length=rise(key),upright=value.kind==='v'||value.kind==='cv',flat=value.kind==='h'||value.kind==='ch';
      const sign=upright||flat?0:Math.sign(length),phase=value.wave==null?null:(value.wave-(upright?y:x))&63;
      const [from,at]=upright?[y,x]:[x,y],b=at-sign*from-(phase==null?0:Math.round(waveAt(value.wave)));
      for(let i=from;i<from+Math.abs(length);i++) {
        const j=b+sign*(i+0.5)+(phase==null?0:waveAt(i+0.5+phase));
        out.set([value.kind,sign,b,i].join(' '),{x:upright?j:i+0.5,y:upright?i+0.5:j,power});
      }
    }
    return out;
  }
  for(const [pattern] of patterns)for(const lineDir of pattern==='dot'||pattern==='grain'?[0]:pattern==='cross'?[0,1]:[0,1,2,3])
    for(const [n,path] of strokes.entries()) {
      const mm=[2,5,10][n%3],r=mm*150/25.4,lines=pattern!=='dot' && pattern!=='grain';
      const base=paintTone(new Map(),size,all,{...paint,pattern,lineDir,spacing:1,percent:55});
      const before=left(base),after=left(scrapeTone(base,path,mm));
      const taken=d=>d>=r?0:lines?20*Math.round(5*(1-d*d/r/r)):Math.round(100*(1-d*d/r/r));
      const xs=path.map(p=>p.x),ys=path.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      let most=0;
      for(const [name,{x,y,power}] of before) {
        // A small dot at the edge of the tone may go away as a whole.
        if(power<250)continue;
        const lost=power-(after.get(name)?.power ?? 0);
        if(x<x0-r || x>x1+r || y<y0-r || y>y1+r){assert.equal(lost,0);continue;}
        const d=Math.sqrt(Math.min(...path.map((p,i)=>segmentDistance2(x,y,path[Math.max(0,i-1)],p))));
        // The stroke is followed to a quarter of a pixel.
        assert.ok(lost<=taken(Math.max(0,d-0.251)) && lost>=taken(d+0.251),[pattern,lineDir,n,name,d,lost].join());
        most=Math.max(most,lost);
      }
      assert.ok(most>=(mm>2?90:20),pattern);
      assert.ok([...after.keys()].every(name=>before.has(name)));
    }
});

test('new screens save as native ink, reopen, scrape once per lift and undo without touching nearby ink',async()=>{
  for(const [pattern] of patterns) {
    const {tool,create,draw,start,dots,size,advance}=fixture();
    const opts={...paint,pattern,spacing:1};
    await start(opts);
    draw(box);draw(moved);
    await tool.stop();
    const a=paintTone(new Map(),size,box,opts);
    const all=paintTone(a,size,moved,opts);
    assert.deepEqual(dots(),all);
    const b=create();
    await start(null,b);
    assert.deepEqual(b.snapshot().options,opts);
    b.choose(scratch);
    draw(cut,b);await advance(200);
    const once=scrapeTone(all,cut.slice(0,2),5);
    assert.ok(diff(all,once).count);
    assert.deepEqual(dots(),once);
    for(const [key,value] of all)if(location(key).x>=560)assert.deepEqual(once.get(key),value);
    draw(cut,b);await advance(200);
    assert.ok(diff(once,dots()).count);
    b.undo();await b.stop();
    assert.deepEqual(dots(),once);
  }
});

test('replacing part of a cross screen splits only affected strokes and restores the originals on undo',async()=>{
  const {tool,draw,start,advance,dots,size,idle}=fixture();
  await start({...paint,pattern:'cross'});
  draw(box);await advance(200);
  const all=dots();
  const patch=[{x:200,y:180},{x:280,y:180},{x:280,y:450},{x:200,y:450}];
  const opts={...paint,pattern:'dot',fade:true,spacing:1};
  tool.choose(opts);draw(patch);await advance(200);
  const changed=dots();
  assert.deepEqual(changed,paintTone(all,size,patch,opts));
  const fade=[];
  for(const [key,value] of changed) {
    if(value.kind)assert.ok(location(key).x>=280 || endPoint(key).x<=200);
    else fade.push([location(key).y,powerOf(value)]);
  }
  assert.ok(fade.length>10);
  fade.sort((a,b)=>a[0]-b[0]);
  assert.ok(fade[0][1]>fade.at(-1)[1]);
  tool.undo();await tool.stop();
  assert.deepEqual(dots(),all);
  idle();
});

test('edited native diagonal endpoint stops a write before any deletion',async()=>{
  const {tool,draw,start,state,advance,idle}=fixture();
  await start({...paint,pattern:'line'});
  draw(box);await advance(200);
  const n=state.writes.length;
  state.elements.at(-1).stroke.points[1].x++;
  tool.undo();await advance(200);
  assert.equal(state.writes.length,n);
  assert.match(tool.snapshot().message,/changed/);
  await tool.stop(true,true);
  idle();
});

const {eraseTone}=require('./patterns');
test('lasso eraser auto-closes, trims only enclosed tone and retains both sides of long strokes',()=>{
  const size={width:1404,height:1872};
  const strip=[{x:200,y:160},{x:280,y:160},{x:280,y:480},{x:200,y:480}];
  for(const [pattern] of patterns)for(const spacing of spacings) {
    const a=paintTone(new Map(),size,box,{...paint,pattern,spacing});
    const b=eraseTone(a,size,strip);
    assert.ok(diff(a,b).count && b.size);
    for(const [k,v] of b) {
      if(v.kind)assert.ok(location(k).x>=280 || endPoint(k).x<=200);
      else assert.ok(location(k).x<200 || location(k).x>=280);
    }
    assert.deepEqual(eraseTone(b,size,strip),b);
    assert.deepEqual(eraseTone(a,size,moved),a);
    assert.equal(eraseTone(a,size,box).size,0);
    assert.deepEqual(eraseTone(a,size,strip.slice(0,2)),a);
  }
});

test('rapid eraser loops update immediately, persist across reopening, undo and preserve other Note elements',async()=>{
  const {tool,draw,start,advance,dots,state,idle}=fixture();
  const original=structuredClone(state.elements);
  await start({...paint,pattern:'cross'});
  draw(box);tool.choose({pattern:'grain'});draw(moved);
  await tool.stop();
  await start({mode:'erase'});
  const n=state.writes.length;
  draw(box);
  assert.ok(tool.snapshot().under.tiles.length && tool.snapshot().under.marks.length===0);
  draw(moved);
  assert.equal(state.writes.length,n);
  assert.equal(tool.snapshot().options.mode,'erase');
  await advance(200);
  assert.equal(dots().size,0);
  tool.undo();await tool.stop();
  assert.deepEqual(dots(),paintTone(new Map(),{width:1404,height:1872},moved,{...paint,pattern:'grain'}));
  await start();assert.equal(tool.snapshot().options.mode,'erase');
  draw(moved);await tool.stop();
  assert.deepEqual(state.elements,original);
  idle();
});

test('native pen-up batches only append new ink and retire a duplicate preview',async()=>{
  const {tool,state,advance,start,size,dots,idle}=fixture();
  await start({...paint,spacing:1});
  let sequence=0;
  const loop=path=>tool.lift({...tool.snapshot().options,session:tool.snapshot().session,
    sequence:++sequence,points:path.flatMap(p=>[p.x/size.width,p.y/size.height])});
  loop(box);
  const first=tool.snapshot().marks;
  await advance(375);
  loop(moved);
  assert.equal(tool.snapshot().marks,first);
  assert.deepEqual(tool.snapshot().batches[0].slice(2),overlay(new Map(),fill(new Map(),size,moved,35,1),true));
  loop(moved);
  assert.equal(tool.snapshot().presented,3);
  assert.equal(tool.snapshot().batches.length,1);
  await advance(479);
  assert.equal(state.writes.length,0);
  await advance(1);
  const combined=fill(fill(new Map(),size,box,35,1),size,moved,35,1);
  assert.deepEqual(dots(),combined);
  assert.equal(state.previews,2); // opening page and one export for the batch
  assert.ok(tool.snapshot().next);
  tool.choose({percent:9});
  loop(box);
  assert.equal(tool.snapshot().batches,undefined);
  assert.deepEqual(tool.snapshot().marks.slice(2),overlay(new Map(),fill(combined,size,box,9,1),true));
  tool.undo();await tool.stop();assert.deepEqual(dots(),combined);idle();
});

test('a pen tap that only closes the options changes nothing and retires its temporary picture',async()=>{
  const {tool,state,start,draw,advance,dots,idle}=fixture();
  await start({...paint,percent:55});
  draw(box);await advance(200);
  const before=dots(),writes=state.writes.length;
  for(const [i,mode] of ['fill','scrape','erase'].entries()) {
    tool.choose({mode});
    tool.lift({...tool.snapshot().options,session:tool.snapshot().session,sequence:i+7,points:[]});
    assert.equal(tool.snapshot().presented,i+7);
  }
  await advance(1000);
  assert.equal(state.writes.length,writes);
  await tool.stop();assert.deepEqual(dots(),before);idle();
});

test('native preview compaction and erasing a pending fill are lossless on immediate exit',async()=>{
  const {tool,start,size,dots,idle}=fixture();
  await start();
  let sequence=0;
  const loop=path=>tool.lift({...tool.snapshot().options,session:tool.snapshot().session,
    sequence:++sequence,points:path.flatMap(p=>[p.x/size.width,p.y/size.height])});
  let expected=new Map();
  for(let i=0;i<12;i++) {
    const path=box.map(({x,y})=>({x:x+i%4*300,y:y+Math.floor(i/4)*300}));
    loop(path);
    expected=fill(expected,size,path,35,2);
    const {marks,batches=[]}=tool.snapshot();
    assert.ok(batches.length<=8);
    assert.deepEqual([marks,...batches].flatMap(b=>b.slice(2)),overlay(new Map(),expected,true));
  }
  tool.choose({mode:'erase'});loop(box);
  assert.equal(tool.snapshot().batches,undefined);
  await tool.stop();
  assert.deepEqual(dots(),eraseTone(expected,size,box));idle();
});

const {under}=require('../stroke/dots');
test('where tone goes away or changes, whole tiles of the page are painted again with all marks that stay in them',()=>{
  const size={width:1404,height:1872},cols=44;
  const loop=(x,y,r)=>[...Array(24).keys()].map(i=>({x:x+r*Math.cos(i*Math.PI/12),y:y+r*Math.sin(i*Math.PI/12)}));
  let base=new Map();
  for(const [i,[pattern]] of patterns.entries())
    base=paintTone(base,size,loop(200+130*i,300,120),{...paint,pattern,hand:i%2===0,spacing:1,percent:35,lineDir:i%4,fade:i>1,fadeDir:i,fadeMode:i});
  for(const edited of [scrapeTone(base,loop(420,300,60),2),eraseTone(base,size,loop(500,290,90)),
    paintTone(base,size,loop(640,300,100),{...paint,hand:true,spacing:0.65,percent:55})]) {
    const edit=diff(base,edited),{tile,tiles,marks}=under(base,edited,edit,size),dirty=new Set(tiles);
    assert.ok(edit.change.length+edit.remove.length>20 && tiles.length>4 && tiles.length<400);
    // Every tile that a segment of these marks reaches, by brute force.
    function reached(page,key) {
      const found=new Set(),data=overlay(new Map(),page,true,{add:[key],change:[],remove:[]});
      for(let i=0;i<data.length;i+=6)for(let j=0;j<=4;j++) {
        const [x,y,w,ex,ey]=data.slice(i,i+5),px=x+(ex-x)*j/4,py=y+(ey-y)*j/4;
        for(let k=0;k<8;k++)found.add(Math.floor((py+w/2*Math.sin(k*Math.PI/4))/tile)*cols+Math.floor((px+w/2*Math.cos(k*Math.PI/4))/tile));
      }
      return found;
    }
    for(const key of [...edit.change,...edit.remove])for(const n of reached(base,key))assert.ok(dirty.has(n));
    const fresh=new Set([...edit.change,...edit.add]),stay=[];
    for(const key of edited.keys())if(!fresh.has(key) && [...reached(edited,key)].some(n=>dirty.has(n)))stay.push(key);
    const kept=new Set();
    const length=code=>code<256?6:code>>8&128?16:9;
    for(let i=0;i<marks.length;i+=length(marks[i+5]))kept.add(marks.slice(i,i+5).join());
    const data=overlay(new Map(),edited,true,{add:stay,change:[],remove:[]},{compact:true});
    assert.ok(stay.length);
    for(let i=0;i<data.length;i+=length(data[i+5]))assert.ok(kept.has(data.slice(i,i+5).join()));
  }
});

test('the page without tone is ready for edits, lasts as long as the session and has a way round',async()=>{
  const opts={...paint,percent:55,spacing:1};
  for(const trouble of [false,true]) {
    const {tool,state,bridge,start,draw,advance,dots,size,released,idle}=fixture();
    if(trouble)bridge.paper=async()=>{throw Error('No memory');};
    // Nothing to take away yet. The first picture is the page without tone.
    await start(opts);
    const first=tool.snapshot().image;
    assert.equal(tool.snapshot().paper,undefined);
    if(!trouble)assert.deepEqual(state.paper,{path:first,marks:[size.width,size.height]});
    draw(box);await advance(200);
    assert.equal(tool.snapshot().paper,trouble?undefined:first);
    assert.equal(tool.snapshot().under,undefined);
    tool.displayed(tool.snapshot().next);
    assert.deepEqual(released,trouble?[first]:[]);
    // Another tone in its place.
    const before=dots();
    tool.choose({percent:9});draw(box);
    const after=fill(before,size,box,9,1),{marks,under:below}=tool.snapshot();
    if(trouble) {
      assert.ok(marks[4]<0);
      assert.equal(below,undefined);
    } else {
      assert.deepEqual(marks.slice(2),overlay(before,after,true,undefined,{clear:false}));
      assert.deepEqual(below,{paper:first,...under(before,after,diff(before,after),size)});
    }
    await advance(200);
    tool.displayed(tool.snapshot().next);
    assert.equal(tool.snapshot().under,undefined);
    await tool.stop();
    assert.equal(new Set(released).size,released.length);
    idle();
    // The next session finds tone in its first picture.
    await start({mode:'erase'});
    const {image}=tool.snapshot();
    if(!trouble)assert.deepEqual(state.paper,{path:image,marks:overlay(new Map(),after,true,undefined,{compact:true,marks:[size.width,size.height]})});
    draw(box);
    assert.equal(tool.snapshot().under?.paper,trouble?undefined:image);
    await tool.stop();
    assert.equal(dots().size,0);
    idle();
  }
});

test('a page without tone that arrives after the session has ended is given back',async()=>{
  const {tool,bridge,released,state}=fixture();
  let arrive;
  bridge.paper=()=>new Promise(done=>{arrive=done;});
  const reading=tool.reopen();
  await settle();
  tool.displayed(tool.snapshot().image);
  assert.ok(arrive);
  await tool.stop();
  const count=released.length;
  arrive();await reading;
  assert.equal(released.length,count+1);
  assert.equal(new Set(released).size,state.previews);
});

const {inkOf,vectors,inks,segmentDistance2}=require('../stroke/dots');
test('each compass arrow fades toward its tip and preserves the 0.8 default',()=>{
  const size={width:1920,height:2560};
  const opts={...paint,percent:67,spacing:1,pattern:'dot',fade:true};
  for(const [fadeDir,[dx,dy]] of vectors.entries()){
    const marks=paintTone(new Map(),size,box,{...opts,fadeDir});
    const points=[];
    for(const [key,value] of marks) {
      const {x,y}=location(key);
      if(x>145 && x<335 && y>220 && y<410)points.push([x*dx+y*dy,powerOf(value)]);
    }
    points.sort((a,b)=>a[0]-b[0]);
    assert.ok(points.length>150);
    assert.ok(points[0][1]-points.at(-1)[1]>400);
    for(let i=1;i<points.length;i++)assert.ok(points[i][1]<=points[i-1][1]);
    if(fadeDir===2)assert.deepEqual(marks,paintTone(new Map(),size,box,opts));
  }
});

test('four line orientations keep endpoints, native colors and varied weights through save, cut, scrape and undo', async()=>{
  for(const [lineDir,ink] of inks.entries()) {
    const {tool,start,draw,dots,state,size,advance,idle}=fixture();
    const opts={...paint,pattern:'line',ink,hand:true,lineDir,spacing:1};
    await start(opts);draw(box);await tool.stop();
    const original=dots();
    assert.deepEqual(original,paintTone(new Map(),size,box,opts));
    assert.ok(new Set([...original.values()].map(powerOf)).size>5);
    assert.ok(state.elements.filter(e=>e.userData?.startsWith('toneC/1/')).every(e=>e.stroke.penColor===ink));
    for(const [key,value] of original) {
      const a=location(key),b=endPoint(key),x=b.x-a.x,y=b.y-a.y;
      assert.ok([x>0 && !y,x===y && y>0,!x && y>0,x===-y && x>0][lineDir]);
      assert.equal(inkOf(value),ink);
    }
    await start();assert.deepEqual(tool.snapshot().options,opts);
    const middle=[{x:180,y:255},{x:300,y:255},{x:300,y:375},{x:180,y:375}];
    tool.choose({mode:'erase'});draw(middle);await advance(200);
    assert.ok(diff(original,dots()).count);
    for(const key of dots().keys()) {
      const a=location(key),b=endPoint(key);
      assert.ok(segmentDistance2(240,315,a,b)>=60**2);
    }
    tool.undo();await advance(200);assert.deepEqual(dots(),original);
    tool.choose(scratch);draw(cut);await advance(200);
    assert.ok(diff(original,dots()).count);
    assert.ok([...dots().values()].every(v=>inkOf(v)===ink));
    tool.undo();await tool.stop();assert.deepEqual(dots(),original);idle();
  }
});

test('changing only ink updates existing strokes, keeps white ink distinct from removal and survives reopen',async()=>{
  const {tool,draw,start,dots,advance,state,idle}=fixture();
  await start();draw(box);await advance(200);
  const n=state.elements.length;
  for(const ink of inks.slice(1)) {
    tool.choose({ink});draw(box);
    assert.equal(tool.snapshot().marks[7],ink);
    assert.ok(tool.snapshot().marks[4]>0);
    await advance(200);
    assert.equal(state.elements.length,n);
    assert.ok([...dots().values()].every(v=>inkOf(v)===ink));
  }
  await tool.stop();await start();
  tool.choose(scratch);draw(cut);await advance(200);
  assert.ok([...dots().values()].every(v=>inkOf(v)===254));
  tool.choose({mode:'erase'});draw(box);await tool.stop();
  assert.equal(dots().size,0);idle();
});

test('hand-drawn screens are repeatable, stay editable and remember both compass settings',async()=>{
  const {size,tool,start,draw,dots,idle}=fixture();
  for(const [pattern] of patterns) {
    const opts={...paint,hand:true,pattern,ink:157,fadeDir:7,lineDir:2};
    const a=paintTone(new Map(),size,box,opts);
    assert.ok(diff(a,paintTone(new Map(),size,box,{...opts,hand:false})).count);
    assert.equal(diff(a,paintTone(a,size,box,opts)).count,0);
    assert.ok([...a.values()].every(m=>inkOf(m)===157 && powerOf(m)<=800));
  }
  await start({pattern:'dot',fade:true,hand:true,ink:201,fadeDir:7,lineDir:0});draw(box);await tool.stop();
  await start();assert.deepEqual(tool.snapshot().options,{...paint,pattern:'dot',fade:true,hand:true,ink:201,fadeDir:7,lineDir:0});
  assert.ok([...dots().values()].every(m=>inkOf(m)===201));
  await tool.stop();idle();
});

const {samples,advanceFade,fadeSpan,fadeOver,waveAt}=require('../stroke/hand');
// The width in pixels that Note gives a line with these pressures, see TonePen.java.
function drawnWidths(value,pressures) {
  const {step,rest,most,steady}=nibOf(value);
  assert.ok(!steady);
  return pressures.map(p=>step*Math.max(2,most*Math.max(0.25,Math.min(1,0.5441*Math.log(p/10+0.77)-1.8329)))+rest);
}
const mean=list=>list.reduce((a,b)=>a+b,0)/list.length;
test('hand lines use a single pressure pen stroke, mild weight spread and at most one pixel of drift',async()=>{
  for(const pattern of ['line','cross']) {
    const {tool,state,start,draw,dots,size,idle}=fixture(1920,2560);
    const opts={...paint,pattern,hand:true,spacing:1,percent:55,ink:157};
    await start(opts);
    draw(box);await tool.stop();
    const rows=state.elements.slice(2),values=[...dots().values()];
    assert.equal(rows.length,values.length);
    // One for each stripe, as without Noise. Only short ones in the corners can be missing.
    assert.ok(Math.abs(rows.length-paintTone(new Map(),size,box,{...opts,hand:false}).size)<=4);
    let bent=0;
    rows.forEach((e,i)=>{
      const {points,pressures,flagDraw,penType,penColor}=e.stroke,wide=lineWidth({kind:pattern,power:550,spacing:1});
      assert.equal(penType,1);
      assert.equal(penColor,157);
      assert.equal(points.length,pressures.length);
      assert.deepEqual(flagDraw,Array(points.length).fill(true));
      const a=points[0],b=points.at(-1);
      for(const p of points) {
        assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y));
        const d2=segmentDistance2(p.x,p.y,a,b);
        assert.ok(d2<=1.0001);
        if(d2>0.1)bent++;
        assert.ok(p.x>=120 && p.x<=360 && p.y>=195 && p.y<=435);
      }
      assert.ok(pressures.every(p=>Number.isInteger(p) && p>=452 && p<=1817));
      if(points.length>16) {
        const widths=drawnWidths(values[i],pressures),mid=widths.slice(1,-1);
        assert.ok(new Set(mid).size>5);
        // Its number moves a line by half a pixel at most, so that the steps of the pen even out.
        assert.ok(Math.abs(mean(mid)/wide-1)<0.05+0.5/wide,mean(mid)+' '+wide);
        assert.ok(widths[0]<mean(mid) && widths.at(-1)<mean(mid));
      }
    });
    assert.ok(bent>10);
    await start();await tool.stop();idle();
  }
});

test('lines too thin for the pressure pen have the constant one, by hand and in the light part of a fade',async()=>{
  for(const [look,pressed] of [[{hand:true,percent:17,pattern:'cross'},0],[{hand:true,percent:55},1],[{fade:true,percent:17},0],[{fade:true,percent:55},0.5],
    [{fade:true,hand:true,percent:67,pattern:'wave'},0.5]]) {
    const {tool,state,start,draw,dots,idle}=fixture();
    await start({...paint,pattern:'line',spacing:1,...look});
    draw(box);await tool.stop();
    const strokes=toneOf(state),values=[...dots().values()],pens=strokes.map(e=>e.stroke.penType);
    assert.ok(values.every(v=>v.even>=0 && v.even<1024));
    const share=pens.filter(p=>p===1).length/pens.length;
    assert.ok(pressed===0.5?share>0.2 && share<0.8:share===pressed,JSON.stringify(look)+' '+share);
    strokes.forEach((e,i)=>{
      if(e.stroke.penType===1)return assert.ok(e.stroke.points.length>2 && (values[i].fade || values[i].hand));
      assert.ok(!values[i].fade && e.stroke.pressures.every(p=>p===2048));
      assert.ok(e.thickness>=100 && e.thickness%25===0);
      // Two points are enough for a straight line of one width.
      if(!values[i].hand && values[i].wave==null)assert.equal(e.stroke.points.length,2);
    });
    idle();
  }
});

test('scrape and eraser preserve the pressure phase and wobble beyond the cut, including after repeated splits',()=>{
  const size={width:1404,height:1872};
  for(const lineDir of [0,1,2,3]) {
    const base=paintTone(new Map(),size,box,{...paint,pattern:'line',lineDir,spacing:1,percent:55,hand:true});
    const originals=new Map();
    for(const [key,v] of base)originals.set(v.hand.seed,{power:v.power,...course(location(key),endPoint(key),v)});
    const scraped=scrapeTone(base,[{x:210,y:310}],5);
    const after=eraseTone(scraped,size,[{x:233,y:260},{x:302,y:260},{x:302,y:362},{x:233,y:362}]);
    let compared=0;
    for(const [key,v] of after) {
      if(!v.hand.offset)continue;
      const original=originals.get(v.hand.seed),a=location(key),b=endPoint(key);
      const part=course(a,b,v);
      const axis=lineDir===2?'y':'x';
      for(let i=1;i<part.points.length-1;i++) {
        const pt=part.points[i],j=original.points.findIndex(p=>p[axis]===pt[axis]);
        assert.deepEqual(pt,original.points[j]);
        // What the brush has only touched is thinner now.
        if(v.power!==original.power)continue;
        assert.equal(part.pressures[i],original.pressures[j]);
        compared++;
      }
    }
    assert.ok(compared>5);
  }
});

test('switching between pressure and fixed pen at identical anchors retries a partial replacement safely',async()=>{
  const {pageStore}=require('../stroke/page');
  const env=host(1404,1872,'Tone C');
  const store=pageStore({...env,profile:{prefix:'toneC/1/',layerName:'Tone C'}});
  const session=await store.load(),key=lineKey(100,180,156,'h');
  const fixed=new Map([[key,{kind:'h',power:350,spacing:1}]]);
  const hand=new Map([[key,{...fixed.get(key),hand:{seed:54,offset:0,span:156}}]]);
  await store.write(session,fixed);
  env.state.badPoint='pressures';
  await assert.rejects(store.write(session,hand),/Point data rejected/);
  env.state.badPoint=null;
  await store.write(session,hand);
  assert.deepEqual((await store.load()).dots,hand);
  assert.ok(env.state.elements[2].stroke.points.length>10);
  await store.write(session,fixed);
  assert.deepEqual((await store.load()).dots,fixed);
  assert.equal(env.state.elements.length,3);
  assert.equal(env.state.elements[2].stroke.penType,10);
  assert.equal(env.state.elements[2].stroke.points.length,2);
  assert.equal(env.state.live.size,0);
});

test('two crossings within one segment do not split a continuous hairline',()=>{
  const size={width:200,height:200};
  const original=new Map([[lineKey(55,80,100,'h'),{power:30,spacing:1,kind:'h'}]]);
  // An extremely narrow vertical notch centred between x=100 and x=101.
  // Use a diagonal so both adjacent integer vertices clear the 0.5 px cap.
  const diagonal=new Map([[lineKey(55,55,100,'line'),{power:30,spacing:1,kind:'line'}]]);
  const notch=[{x:100.47,y:100.55},{x:100.55,y:100.47},{x:120,y:85}];
  assert.deepEqual(eraseTone(original,size,notch),original);
  assert.deepEqual(eraseTone(diagonal,size,notch),diagonal);
});

test('native preview transfers one descriptor per hand stroke and fallback retains expanded segments',async()=>{
  // Lines that change their width have seven numbers more than those with the constant pen.
  for(const vectorPreview of [true,false])for(const [percent,type,size] of [[55,129,16],[17,257,9]]) {
    const opts={...paint,hand:true,spacing:1,pattern:'cross',percent,ink:201};
    const {start,draw,tool,size:page,dots,idle}=fixture(1404,1872,{vectorPreview});
    await start(opts);draw(box);
    const current=paintTone(new Map(),page,box,opts);
    const marks=tool.snapshot().marks.slice(2);
    const expanded=overlay(new Map(),current,true);
    if(vectorPreview) {
      assert.equal(marks.length,current.size*size);
      assert.ok(marks.length<expanded.length/2);
      let i=0;
      for(const [key,value] of current) {
        const a=location(key),b=endPoint(key),{seed,offset,span}=value.hand;
        assert.deepEqual(marks.slice(i,i+9),[a.x,a.y,thickness(value)/100,b.x,b.y,256*type+201,seed,offset,span]);
        if(size>9)assert.deepEqual(marks.slice(i+9,i+16),[0,0,0,8,value.even,Math.round(100*lineWidth(value)),0]);
        i+=size;
      }
      const removal=overlay(current,new Map(),true,undefined,{compact:true});
      assert.equal(removal[5],256*type+254);
      assert.ok(removal[2]<0);
    } else assert.deepEqual(marks,expanded);
    await tool.stop();assert.deepEqual(dots(),current);idle();
  }
});

test('old Fade preferences become Dots with Fade enabled and keep both directions',()=>{
  assert.deepEqual(restore({pattern:'fade',fadeDir:5,lineDir:2,hand:true}),
    {...paint,pattern:'dot',fade:true,fadeDir:5,lineDir:2,hand:true});
  assert.equal(restore({pattern:'line',fadeDir:3}).fade,false);
  assert.equal(restore({fade:true,fadeMode:4}).fadeMode,4);
  assert.equal(restore({fade:true,fadeMode:5}).fadeMode,0);
});

test('all five patterns fade toward each of the eight tips and repeat the same marks',()=>{
  const size={width:1404,height:1872};
  for(const [pattern] of patterns)for(const [fadeDir,[vx,vy]] of vectors.entries()) {
    const opts={...paint,percent:67,spacing:1,pattern,fadeDir,fade:true,lineDir:fadeDir%4};
    const marks=paintTone(new Map(),size,box,opts);
    assert.deepEqual(paintTone(marks,size,box,opts),marks);
    const ink=[0,0],segments=overlay(new Map(),marks,true);
    for(let i=0;i<segments.length;i+=6) {
      const [x,y,w,ex,ey]=segments.slice(i,i+5);
      const len=Math.hypot(ex-x,ey-y),count=Math.ceil(len/4);
      for(let j=0;j<count;j++) {
        const t=(j+0.5)/count;
        const proj=(x+t*(ex-x)-240)*vx+(y+t*(ey-y)-315)*vy;
        if(Math.abs(proj)>36)ink[proj>0?1:0]+=len*w/count;
      }
    }
    assert.ok(ink[0]>1.4*ink[1] && ink[1]>0,JSON.stringify({pattern,fadeDir,ink}));
  }
});

test('round fades run from the center to all sides, with every pattern and angle',()=>{
  const size={width:1404,height:1872};
  const loop=[{x:100,y:200},{x:500,y:200},{x:500,y:440},{x:100,y:440}];
  for(const [pattern] of patterns)for(const lineDir of [0,1,2,3])for(const hand of [false,true])for(const fadeMode of [3,4]) {
    const opts={...paint,percent:55,spacing:1,pattern,lineDir,hand,fade:true,fadeMode};
    const marks=paintTone(new Map(),size,loop,opts),what=JSON.stringify({pattern,lineDir,hand,fadeMode});
    assert.deepEqual(paintTone(marks,size,loop,opts),marks);
    assert.deepEqual(paintTone(new Map(),size,loop,{...opts,fadeDir:7}),marks,'the arrow has no part in it');
    // The ink in four rings of the same area.
    const ink=[0,0,0,0],segments=overlay(new Map(),marks,true);
    for(let i=0;i<segments.length;i+=6) {
      const [x,y,w,ex,ey]=segments.slice(i,i+5),len=Math.hypot(ex-x,ey-y),count=Math.ceil(len/4);
      for(let j=0;j<count;j++) {
        const t=(j+0.5)/count,ring=Math.floor(4*(((x+t*(ex-x)-300)/200)**2+((y+t*(ey-y)-320)/120)**2));
        if(ring<4)ink[ring]+=len/count*w;
      }
    }
    if(fadeMode===4)ink.reverse();
    assert.ok(ink[2]<0.95*ink[0] && ink[3]<0.95*ink[1] && ink[3]<0.7*ink[0],what+' '+ink);
  }
  // Without room to one side there is no way to the sides.
  assert.equal(paintTone(new Map(),size,[{x:100,y:200},{x:300,y:200},{x:200,y:200}],{...paint,fade:true,fadeMode:3}).size,0);
});

test('a line keeps its pressure around the center of a round fade after a cut',()=>{
  for(const mode of [3,4])for(const [dx,dy] of [[1,0],[1,1],[0,1],[1,-1]])for(const [x,y] of [[-1610,-333],[-900,700],[-2400,0]]) {
    const fade={x,y:dy<0?-y:y,rx:3208,ry:1603,mode,bias:40,scale:1010},at=n=>({x:300+n*dx,y:900+n*dy});
    const whole=samples(at(0),at(240),null,null,fade),{points,pressures}=whole;
    assert.ok(points.length>20 && points.length<=241);
    // One way up to the closest point, the other way from there.
    const far=points.map(p=>((x+16*(p.x-300))/3208)**2+((fade.y+16*(p.y-900))/1603)**2),low=far.indexOf(Math.min(...far));
    pressures.forEach((p,i)=>{
      const f=mode===3?1-Math.min(1,Math.sqrt(far[i])):Math.min(1,Math.sqrt(far[i]));
      assert.ok(Math.abs(p-2048*f)<=2*(40+14)+2);
      if(i)assert.ok((i<=low)===(mode===3) ? p>=pressures[i-1] : p<=pressures[i-1]);
    });
    // A part of the line has the same points and pressures in between.
    const list=({points:p,pressures:n})=>p.map((q,k)=>[q.x,q.y,n[k]].join()),along=p=>Math.max((p.x-300)*dx,(p.y-900)*dy);
    assert.deepEqual(list(samples(at(70),at(200),null,null,advanceFade(fade,70*dx,70*dy))).slice(1,-1),
      list(whole).filter((_,k)=>along(points[k])>70 && along(points[k])<200));
  }
});

test('Waves and rotated Cross persist after fading, scraping, lasso cuts and undo',async()=>{
  for(const pattern of ['wave','cross','line'])for(const lineDir of [0,1,2,3])for(const fadeMode of [lineDir%3,3+(lineDir>>1)]) {
    const {tool,create,start,draw,dots,size,advance}=fixture();
    const opts={...paint,pattern,fade:true,fadeMode,fadeDir:5,ink:157,hand:lineDir%2===0,lineDir,spacing:1,percent:55};
    await start(opts);draw(box);await tool.stop();
    const initial=paintTone(new Map(),size,box,opts);
    assert.deepEqual(dots(),initial);
    const reopened=create();
    await start(null,reopened);
    assert.deepEqual(reopened.snapshot().options,opts);
    reopened.choose(scratch);draw(cut,reopened);await advance(200);
    const scraped=scrapeTone(initial,cut,5);
    assert.ok(diff(initial,scraped).count);
    assert.deepEqual(dots(),scraped);
    const area=[{x:181,y:206},{x:302,y:206},{x:302,y:410},{x:181,y:410}];
    reopened.choose({mode:'erase'});draw(area,reopened);await advance(200);
    const trimmed=eraseTone(scraped,size,area);
    assert.ok(diff(scraped,trimmed).count);
    assert.deepEqual(dots(),trimmed);
    for(const [key,v] of trimmed) {
      const a=location(key),b=endPoint(key);
      const pts=v.wave!=null || v.hand || v.fade?samples(a,b,v.hand,v.wave,v.fade).points:[a,b];
      for(const p of pts)assert.ok(p.x<=181 || p.x>=302 || p.y<=206 || p.y>=410);
    }
    reopened.undo();await reopened.stop();
    assert.deepEqual(dots(),scraped);
    const last=create();await start(null,last);await last.stop();
  }
});

// The strokes of each stripe in turn, with the places where they start and end along it.
function byStripe(marks) {
  const found=new Map();
  for(const [key,value] of marks) {
    const a=location(key),b=endPoint(key),{kind}=value,upright=kind==='v' || kind==='cv';
    // A wave starts off its course, by what it has there.
    const bend=value.wave==null?0:Math.round(waveAt(value.wave));
    const line=upright?a.x-bend:kind==='line' || kind==='cross'?a.y-bend-Math.sign(b.y-a.y)*a.x:a.y-bend;
    const id=[kind,Math.sign(b.y-a.y),line].join();
    if(!found.has(id))found.set(id,[]);
    found.get(id).push({value,from:upright?a.y:a.x,to:upright?b.y:b.x,a,b});
  }
  for(const list of found.values())list.sort((a,b)=>a.from-b.from);
  return found;
}
test('a fading line goes on in a few steps down to a hairline, without gaps, and ends where its turn comes',()=>{
  const size={width:1404,height:1872},loop=[{x:100,y:200},{x:740,y:200},{x:740,y:840},{x:100,y:840}];
  for(const pattern of ['line','cross','wave'])for(const hand of [true,false])for(const percent of [17,55,80])for(const spacing of [1,2])for(const fadeMode of [0,1,2,3,4]) {
    const opts={...paint,pattern,hand,percent,spacing,lineDir:0,fade:true,fadeDir:0,fadeMode},what=JSON.stringify(opts);
    const over=fadeSpan(loop,0,fadeMode),at=(x,y)=>fadeOver(over,0,fadeMode,x,y);
    const ends=[],plain=byStripe(paintTone(new Map(),size,loop,{...opts,fade:false}));
    for(const [id,list] of byStripe(paintTone(new Map(),size,loop,opts))) {
      // The edge of the loop cuts the tops of some waves off.
      if(plain.get(id)?.length!==1)continue;
      const across=list[0].value.kind==='cv',light=fadeMode===2 || fadeMode===4;
      if(across && fadeMode<3) {
        // The line lies across the fade, so all of it is as wide as the fade leaves it.
        assert.ok(list.length===1 && !list[0].value.fade,what);
        continue;
      }
      assert.ok(list.length<=(fadeMode===0?8:16),what);
      const gaps=list.slice(1).filter((part,i)=>part.from!==list[i].to);
      assert.ok(gaps.length<=(light?1:0),what);
      const widths=list.map(({value})=>lineWidth(value));
      // Darker parts are wider, and the thinnest have about a pixel.
      const shades=list.map(({a,b})=>at((a.x+b.x)/2,(a.y+b.y)/2));
      for(let i=1;i<list.length;i++)if(Math.abs(shades[i]-shades[i-1])>0.02)assert.equal(widths[i]>widths[i-1],shades[i]>shades[i-1],what);
      // No knots: a thicker part between two thinner ones is not a dot.
      for(let i=1;i<list.length-1;i++)if(widths[i]>Math.max(widths[i-1],widths[i+1]))
        assert.ok(list[i].to-list[i].from>=Math.min(16,(list[i+1].to-list[i-1].from)/8),what);
      if(fadeMode===0) {
        const last=list.at(-1);
        assert.ok(widths.at(-1)<=Math.max(1.05+0.35,Math.min(...widths)+0.01) && last.to<740,what);
        ends.push(at(last.to,last.b.y)*lineWidth({...last.value,power:percent*10})/Math.max(1.05,widths.at(-1)));
      }
    }
    // Some lines end early, some late, and the others in between.
    if(fadeMode===0 && spacing===1)for(const [low,high] of [[0,0.25],[0.25,0.5],[0.5,0.75],[0.75,1.05]])
      assert.ok(Math.abs(ends.filter(e=>e>=low && e<high).length/ends.length-0.25)<0.12,what+' '+ends);
  }
});

test('fades of version 1.6.0 have one pressure stroke for each stripe, even with Noise',()=>{
  const size={width:1404,height:1872};
  for(const pattern of ['line','cross','wave'])for(const hand of [true,false]) {
    const opts={...paint,pattern,hand,lineDir:pattern==='cross'?3:0,spacing:1,percent:55,fadeDir:0};
    const plain=before.paintTone(new Map(),size,box,opts);
    for(const fadeMode of [0,1,2]) {
      const marks=before.paintTone(new Map(),size,box,{...opts,fade:true,fadeMode});
      // Staggered tips may shorten a stripe, never split it.
      assert.ok(marks.size>0 && marks.size<=plain.size);
      if(pattern==='wave' || fadeMode===2)assert.deepEqual([...marks.keys()],[...plain.keys()]);
      if(pattern==='line')assert.equal(new Set([...marks.keys()].map(k=>location(k).y)).size,plain.size);
      const packed=overlay(new Map(),marks,true,undefined,{compact:true});
      assert.equal(packed.length,16*marks.size);
      let i=0;
      for(const [key,v] of marks) {
        const {x}=location(key);
        assert.equal(v.fade.from,16*(x-120));
        assert.ok((packed[i+5]>>8)&128);
        assert.deepEqual(packed.slice(i+9,i+16),[v.fade.from,240*16,0,fadeMode,v.fade.bias??-1024,v.fade.scale??0,0]);
        i+=16;
        const {pressures,points}=samples(location(key),endPoint(key),v.hand,v.wave,v.fade);
        assert.ok(pressures.every(p=>Number.isInteger(p) && p>=1 && p<=2500));
        if(hand)continue;
        for(let j=0;j<points.length;j++) {
          const t=(points[j].x-120)/240;
          const f=[1-t,2*Math.min(t,1-t),Math.abs(1-2*t)][fadeMode];
          const bound=pattern==='wave'?0:Math.min(240,1024/thickness(v)*100)+Math.abs(v.fade.scale-1024)*f;
          assert.ok(Math.abs(pressures[j]-f*2048)<=2*bound+2);
          if(j && fadeMode===0)assert.ok(pressures[j]<=pressures[j-1]);
        }
      }
    }
  }
});

test('reversing a fade or changing its profile updates saved pressure and tapered tips',async()=>{
  const {tool,start,draw,advance,state,dots,size}=fixture();
  const opts={...paint,pattern:'line',lineDir:0,fade:true,fadeDir:0,percent:55};
  await start(opts);
  for(const [fadeDir,fadeMode] of [[0,0],[4,0],[4,1],[4,2]]) {
    tool.choose({fadeDir,fadeMode});
    draw(box);await advance(200);
    assert.deepEqual(dots(),paintTone(new Map(),size,box,{...opts,fadeDir,fadeMode}));
    // The dark part of the first line has the pressure pen, on both sides if it is light in the middle.
    const {y}=toneOf(state)[0].stroke.points[0],line=toneOf(state).filter(e=>e.stroke.points[0].y===y);
    const parts=line.filter(e=>e.stroke.penType===1).map(e=>e.stroke).sort((a,b)=>a.points[0].x-b.points[0].x);
    assert.equal(parts.length,fadeMode===2?2:1);
    assert.ok(line.length>parts.length);
    for(const {flagDraw} of parts)assert.ok(flagDraw.every(Boolean));
    const [{points,pressures:p}]=parts;
    if(fadeMode===1) {
      const center=points.findIndex(pt=>pt.x===240);
      assert.ok(center>0 && center<p.length-1);
      assert.ok(p.every((n,i)=>i===0 || (i<=center?n>=p[i-1]:n<=p[i-1])) && p[center]>p[0] && p[center]>p.at(-1));
    } else {
      assert.equal(p[0]>p.at(-1),fadeMode===2 || fadeDir===0);
      if(fadeMode===2)assert.ok(parts[1].pressures[0]<parts[1].pressures.at(-1));
    }
  }
  await tool.stop();
});

test('pressure follows the same projection after erasing through a noisy wave in every orientation',()=>{
  const size={width:1404,height:1872};
  const hole=[{x:180,y:255},{x:300,y:255},{x:300,y:375},{x:180,y:375}];
  for(const lineDir of [0,1,2,3])for(const [fadeDir,[vx,vy]] of vectors.entries()) {
    const opts={...paint,pattern:'wave',fade:true,fadeDir,fadeMode:2,hand:true,lineDir,spacing:1,percent:67};
    const marks=paintTone(new Map(),size,box,opts);
    const low=Math.min(...box.map(p=>p.x*vx+p.y*vy));
    const trimmed=eraseTone(scrapeTone(marks,cut,5),size,hole);
    let parts=0;
    for(const [key,value] of trimmed) {
      // Where a line is thin, only its ends show the fade.
      if(!value.hand.offset || !value.fade)continue;
      const {x,y}=location(key);
      assert.equal(value.fade.from,16*(x*vx+y*vy-low));
      parts++;
    }
    // Lines across the fade are as wide as it leaves them, with nothing more to change.
    const across=[vy===0 && lineDir===2,vx===0 && lineDir===0,vx+vy===0 && lineDir===1,vx===vy && lineDir===3];
    assert.equal(parts>0,!across.includes(true),lineDir+' '+fadeDir);
  }
});

test('old 16-interval pressure strokes reopen, survive a lasso cut and coexist with staggered fills',async()=>{
  const {state,start,tool,draw,advance,dots,create}=fixture();
  state.layers.unshift({layerId:2,name:'Tone C',isVisible:true});
  const points=Array.from({length:17},(_,i)=>({x:100+i*20,y:300}));
  state.elements.push({type:0,numInPage:state.next,userData:'toneC/1/old/550/1/h/320/f0.5120.0.0',
    layerNum:2,thickness:660,stroke:{penColor:0,penType:1,points,
      pressures:points.map((_,i)=>Math.max(1,2048-i*128)),flagDraw:points.map(()=>true)}});
  await start({mode:'erase'});
  draw(box);await advance(200);
  const parts=dots();
  assert.equal(parts.size,2);
  for(const v of parts.values())assert.equal(v.fade.bias,undefined);
  tool.choose({...paint,pattern:'line',lineDir:0,spacing:1,percent:55,fade:true,fadeDir:0});
  draw(moved);await tool.stop();
  const mixed=dots();
  assert.ok([...mixed.values()].some(v=>v.fade && v.even==null) && [...mixed.values()].some(v=>v.fade && v.even!=null));
  const again=create();
  await start(null,again);await again.stop();
  assert.deepEqual(dots(),mixed);
});

test('lines of a fade get thinner at different places',()=>{
  const size={width:1404,height:1872};
  const path=[{x:32,y:32},{x:352,y:32},{x:352,y:352},{x:32,y:352}];
  const opts={...paint,pattern:'line',percent:55,spacing:1,fade:true,fadeDir:0,lineDir:0};
  const marks=paintTone(new Map(),size,path,opts);
  const tips=new Set(),steps=new Set(),lines=[...byStripe(marks).values()];
  assert.equal(lines.length,paintTone(new Map(),size,path,{...opts,fade:false}).size);
  for(const list of lines) {
    tips.add(list.at(-1).to);
    const [{value,a,b}]=list,{points,pressures}=course(a,b,value);
    assert.ok(points.length<=65 && points.length>30);
    const widths=drawnWidths(value,pressures).map(Math.round);
    steps.add(points[widths.findIndex(w=>w<5)].x);
  }
  assert.ok(tips.size>12 && steps.size>7);
  assert.deepEqual(paintTone(marks,size,path,opts),marks);
});

test('1.2.1 pressure tags keep the 64-interval grid after reopening and cutting',async()=>{
  const {state,start,tool,draw,advance,dots,create}=fixture();
  state.layers.unshift({layerId:2,name:'Tone C',isVisible:true});
  const points=Array.from({length:65},(_,i)=>({x:100+i*5,y:300}));
  state.elements.push({type:0,numInPage:state.next,userData:'toneC/1/prev/550/1/h/320/f0.5120.0.0.0',
    layerNum:2,thickness:660,stroke:{penColor:0,penType:1,points,
      pressures:points.map((_,i)=>Math.max(1,2048-i*32)),flagDraw:points.map(()=>true)}});
  await start({mode:'erase'});
  draw(box);await advance(200);
  const parts=dots();
  assert.equal(parts.size,2);
  for(const v of parts.values()){
    assert.equal(v.fade.bias,0);
    assert.equal(v.fade.scale,undefined);
  }
  tool.choose({...paint,pattern:'line',lineDir:0,spacing:1,percent:55,fade:true,fadeDir:0});
  draw(moved);await tool.stop();
  const mixed=dots();
  assert.ok([...mixed.values()].some(v=>v.fade && v.even==null) && [...mixed.values()].some(v=>v.fade && v.even!=null));
  const again=create();await start(null,again);await again.stop();
  assert.deepEqual(dots(),mixed);
});

test('new straight ramps support 128 intervals per side and omit duplicate pixels',()=>{
  for(const length of [11,512])for(const mode of [0,1,2])for(const dir of [0,4]){
    const fade={from:dir?16*length:0,span:16*length,dir,mode,bias:0,scale:1024};
    const {points,pressures}=samples({x:0,y:0},{x:length,y:0},null,null,fade);
    assert.equal(points.length,Math.min(length,mode?256:128)+1);
    assert.ok(points.slice(1).every((p,i)=>p.x>points[i].x));
    if(length===512)assert.equal(new Set(pressures).size,129);
  }
});

test('each fill swaps the approximate overlay for Note’s decoded page without changing saved strokes',async()=>{
  for(const [pattern] of patterns) {
    const {start,draw,advance,tool,state,files,idle}=fixture();
    await start({...paint,pattern,fade:true,percent:55,spacing:1});
    const original=tool.snapshot().image;
    const exports=[];
    files.generateNotePng=opts=>{
      assert.ok(state.elements.some(e=>e.userData?.startsWith('toneC/1/')));
      assert.equal(opts.times,1);
      assert.equal(opts.page,state.page);
      exports.push(opts.pngPath);
      return {success:true,result:true};
    };
    draw(box);
    const approx=tool.snapshot().marks;
    assert.ok(approx.length>0);
    await advance(200);
    const {image,next,marks,canDraw}=tool.snapshot();
    assert.ok(next && next!==original && canDraw);
    assert.equal(image,original);
    assert.equal(marks,approx);
    assert.deepEqual(exports,[next]);
    const saved=structuredClone(state.elements);
    tool.displayed(next);
    assert.equal(tool.snapshot().image,next);
    assert.equal(tool.snapshot().batches,undefined);
    assert.deepEqual(tool.snapshot().marks,[]);
    assert.ok(tool.snapshot().canUndo);
    await tool.stop();
    assert.deepEqual(state.elements,saved);
    assert.equal(exports.length,1);
    idle();
  }
});

test('a lift during page export keeps both fills visible until the latest Note image is ready',async()=>{
  const {start,draw,advance,tool,files,idle,released,state}=fixture();
  await start({...paint,pattern:'cross',fade:true,spacing:1});
  const original=tool.snapshot().image;
  const render=files.generateNotePng;
  let stale;
  files.generateNotePng=opts=>{
    if(!stale){
      stale=opts.pngPath;
      assert.ok(tool.snapshot().canDraw);
      draw(moved);
    }
    return render(opts);
  };
  draw(box);await advance(200);
  assert.ok(released.includes(stale));
  assert.ok(!tool.snapshot().next);
  await advance(200);
  const final=tool.snapshot().next;
  assert.ok(final && final!==stale);
  tool.displayed(stale);
  assert.equal(tool.snapshot().image,original);
  assert.ok(tool.snapshot().marks.length>0);
  tool.displayed(final);
  assert.equal(tool.snapshot().image,final);
  assert.deepEqual(tool.snapshot().marks,[]);
  tool.undo();await tool.stop();
  assert.equal(state.previews,3);
  idle();
});

test('a failed export or decode keeps the immediate preview and permits the next fill',async()=>{
  for(const fail of ['export','decode']) {
    const {start,draw,advance,tool,files,idle,notices}=fixture();
    await start({...paint,pattern:'line',fade:true});
    const render=files.generateNotePng;
    if(fail==='export')files.generateNotePng=()=>({success:false});
    draw(box);await advance(200);
    if(fail==='decode')tool.displayed(tool.snapshot().next,true);
    assert.ok(tool.snapshot().marks.length && tool.snapshot().canDraw);
    assert.equal(notices.length,1);
    files.generateNotePng=render;
    draw(moved);await advance(200);
    assert.ok(tool.snapshot().next);
    tool.displayed(tool.snapshot().next);
    assert.deepEqual(tool.snapshot().marks,[]);
    await tool.stop();idle();
  }
});

// Note's own tools can change tone while the plugin is closed.
const {pageStore}=require('../stroke/page');
const {sameMark}=require('../stroke/dots');
const profile={prefix:'toneC/1/',layerName:'Tone C'};
const toneOf=({elements})=>elements.filter(e=>e.userData?.startsWith('toneC/1/'));
const without=(state,left)=>stored({elements:state.elements.filter(e=>!left.includes(e))});
const everywhere=[{x:10,y:10},{x:1300,y:10},{x:1300,y:1300},{x:10,y:1300}];
function reshape(elements,fn) {
  for(const e of elements)e.stroke.points=e.stroke.points.map((p,i,all)=>{
    const [x,y]=fn(p.x,p.y,i,all.length);
    return {x:Math.round(x),y:Math.round(y)};
  });
}
function paste(state,elements,fn=(x,y)=>[x,y]) {
  const copies=structuredClone(elements);
  reshape(copies,fn);
  for(const e of copies) {
    e.numInPage=state.next;
    state.elements.push(e);
  }
  return copies;
}

test('tone resized, turned or flipped with the Lasso stays as regular ink and no longer locks the page',async()=>{
  const lasso={
    resized:(x,y)=>[240+(x-240)*1.4,315+(y-315)*1.4],
    turned:(x,y)=>[240-(y-315),315+(x-240)],
    flipped:(x,y)=>[480-x,630-y]
  };
  for(const [name,fn] of Object.entries(lasso))for(const look of [
    {pattern:'line'},{pattern:'cross',hand:true},{pattern:'wave',lineDir:0},{pattern:'line',lineDir:2,fade:true}
  ]) {
    const {tool,state,start,draw,advance,notices,idle}=fixture();
    await start({...paint,...look,spacing:1});
    draw(box);await tool.stop();
    const changed=toneOf(state).filter((e,i)=>i%4===1);
    reshape(changed,fn);
    const before=structuredClone(changed),rest=without(state,changed);
    await start(scratch);
    assert.deepEqual(notices,[changed.length+' tone strokes were changed in Note. Screentone leaves them as regular ink.'],name);
    draw(cut);await advance(200);
    assert.deepEqual(without(state,changed),scrapeTone(rest,cut,5));
    tool.undo();await advance(200);
    assert.deepEqual(without(state,changed),rest);
    tool.choose({mode:'erase'});
    draw(everywhere);await tool.stop();
    assert.deepEqual(toneOf(state),before);
    // Told once, however often the page is opened.
    await start();await tool.stop();
    assert.equal(notices.length,1);
    idle();
  }
});

test('a Lasso move that ends between pixels keeps the strokes editable at their new place',async()=>{
  for(const look of [{pattern:'dot'},{lineDir:0},{lineDir:3},{lineDir:1,hand:true},{lineDir:2,fade:true},{pattern:'wave',lineDir:0}])
  for(const rounded of [true,false]) {
    const env=fixture(),{tool,state,start,draw,advance,notices,idle}=env;
    await start({...paint,pattern:'line',spacing:1,...look});
    draw(box);await tool.stop();
    const original=stored(state),n=state.writes.length;
    // Either Note rounds and puts the ends one pixel apart, or it does not.
    if(rounded)reshape(toneOf(state),(x,y,i,count)=>[x+440+(i>=count/2?1:0),y+31]);
    else for(const e of toneOf(state))for(const p of e.stroke.points){p.x+=440.4;p.y+=30.7;}
    const {dots}=await pageStore({...env,profile}).load();
    assert.deepEqual(dots,new Map([...original].map(([key,value])=>[key+keyOf(440,31),value])));
    await start({mode:'erase'});
    draw([{x:640,y:200},{x:700,y:200},{x:700,y:480},{x:640,y:480}]);await advance(200);
    assert.equal(tool.snapshot().phase,'armed');
    assert.ok(state.writes.length>n && toneOf(state).length);
    draw(everywhere);await tool.stop();
    assert.equal(toneOf(state).length,0);
    assert.deepEqual(notices,[]);
    idle();
  }
});

test('pasted copies are edited one by one, and copies on top of each other act as one mark',async()=>{
  for(const look of [{pattern:'dot'},{pattern:'cross',spacing:1},{pattern:'wave',hand:true,spacing:1}]) {
    const {tool,state,start,draw,advance,notices,idle}=fixture();
    await start({...paint,...look});
    draw(box);await tool.stop();
    const first=stored(state);
    const copies=paste(state,toneOf(state),(x,y)=>[x+440,y]);
    await start(scratch);
    draw(cut);await advance(200);
    assert.deepEqual(without(state,copies),scrapeTone(first,cut,5));
    tool.undo();await advance(200);
    assert.deepEqual(without(state,copies),first);
    tool.choose({mode:'erase'});
    draw([{x:500,y:150},{x:900,y:150},{x:900,y:480},{x:500,y:480}]);await tool.stop();
    assert.deepEqual(stored(state),first);
    // The same region once more, dropped exactly on its original.
    paste(state,toneOf(state));
    await start(scratch);
    draw(cut);await advance(200);
    const once=scrapeTone(first,cut,5),marks=new Map();
    for(const e of toneOf(state)) {
      const [key]=stored({elements:[e]}).keys();
      marks.set(key,(marks.get(key) || 0)+1);
    }
    assert.deepEqual(new Set(marks.keys()),new Set(once.keys()));
    for(const [key,count] of marks)assert.equal(count,first.has(key) && sameMark(once.get(key),first.get(key))?2:1);
    tool.choose({mode:'erase'});draw(everywhere);await tool.stop();
    assert.equal(toneOf(state).length,0);
    assert.deepEqual(notices,[]);
    idle();
  }
});

test('tone on another layer, in the main layer, recoloured, off the page or with an unknown tag is left alone',async()=>{
  const {tool,state,start,draw,size,notices,idle}=fixture();
  await start({...paint,pattern:'line',lineDir:0,spacing:1});
  draw(box);await tool.stop();
  const strokes=toneOf(state),home=strokes[0].layerNum;
  const changes=[
    e=>{e.layerNum=1;},
    e=>{e.layerNum=0;},
    e=>{e.stroke.penColor=0x40;},
    e=>{e.userData+='/p1.0.900';},
    e=>{e.userData+='/w1/from/a/later/version';},
    e=>{for(const p of e.stroke.points)p.x+=size.width-200;},
    e=>{e.stroke.points.length=1;}
  ];
  changes.forEach((change,i)=>change(strokes[i]));
  const left=strokes.slice(0,changes.length),before=structuredClone(left);
  await start({mode:'erase'});
  assert.match(notices[0],/^7 tone strokes/);
  draw(everywhere);await tool.stop();
  assert.deepEqual(toneOf(state),before);
  // One of them still fits its tag, on a layer of the user. New tone must not
  // follow it there.
  await start({...paint,pattern:'dot'});
  draw(moved);await tool.stop();
  assert.deepEqual(without(state,left),fill(new Map(),size,moved,35));
  assert.ok(toneOf(state).filter(e=>!left.includes(e)).every(e=>e.layerNum===home));
  idle();
});

test('a stroke with a broken tag is left alone',async()=>{
  const {tool,state,start,draw,notices,idle}=fixture();
  await start({...paint,pattern:'line',lineDir:0,spacing:1,percent:55,fade:true,fadeMode:4});
  draw(box);await tool.stop();
  const tag=/c(-?\d+)\.(-?\d+)\.(\d+)\.(\d+)\.4k(\d+)$/,strokes=toneOf(state).filter(e=>e.stroke.penType===1),thin=toneOf(state).filter(e=>e.stroke.penType===10);
  assert.ok(strokes.every(e=>tag.test(e.userData)) && thin.every(e=>/\/k\d+$/.test(e.userData)));
  const broken=['c$1.$2.0.$4.4k$5','c$1.$2.$3.0.4k$5','c$1.$2.$3.$4.5k$5','c$1.$2.$3.4k$5','c$1.$2.$3.$4.4.1k$5','c$1.$2.$3.$4.4k','c$1.$2.$3.$4.4k1024','c$1.$2.$3.$4.4k$5.1','f$1.$2.$3.4k$5','c$1.$2.$3.$4.4.900','k$5'];
  broken.forEach((to,i)=>{strokes[i].userData=strokes[i].userData.replace(tag,to);});
  // A thin line has no fade, and the constant pen.
  thin[0].userData=thin[0].userData.replace('/k','/c1.1.900.900.4k');
  thin[1].stroke.penType=1;
  const changed=[...strokes.slice(0,broken.length),...thin.slice(0,2)],before=structuredClone(changed);
  await start({mode:'erase'});
  assert.match(notices[0],new RegExp('^'+changed.length+' tone strokes'));
  draw(everywhere);await tool.stop();
  assert.equal(toneOf(state).length,changed.length);
  for(const e of before)assert.deepEqual(toneOf(state).find(({userData})=>userData===e.userData),e);
  idle();
});

test('tone on a renamed layer stays editable, apart from strokes that were moved elsewhere',async()=>{
  const env=fixture(),{tool,state,start,draw,notices,idle}=env;
  await start({...paint,pattern:'cross'});
  draw(box);await tool.stop();
  const original=stored(state);
  state.layers.find(l=>l.name==='Tone C').name='Shade';
  toneOf(state)[2].layerNum=1;
  const s=await pageStore({...env,profile}).load();
  assert.equal(s.dots.size,original.size-1);
  assert.equal(s.layer,state.layers.find(l=>l.name==='Shade').layerId);
  await start();
  assert.deepEqual(notices,['1 tone stroke was changed in Note. Screentone leaves it as regular ink.']);
  await tool.stop();
  idle();
});

// How many times a call reaches Note.
function count(api,name) {
  const original=api[name];
  let calls=0;
  api[name]=(...args)=>{calls++;return original(...args);};
  return ()=>calls;
}
test('adding tone never reads the page back, and other edits do so once, or never while the note stays as it was left',async()=>{
  const env=fixture(),{tool,state,start,draw,advance,dots,size,idle}=env,once=sdkOnly?1:0;
  await start({...paint,spacing:1});
  const reads=count(...reader(env));
  let expected=new Map(),seen=0;
  const same=times=>{
    assert.deepEqual(dots(),expected);
    assert.equal(tool.snapshot().phase,'armed');
    assert.equal(reads()-seen,times);
    seen=reads();
  };
  draw(box);await advance(200);
  expected=fill(expected,size,box,35,1);same(0);
  draw(moved);await advance(200);
  expected=fill(expected,size,moved,35,1);same(0);
  tool.choose(scratch);draw(cut);await advance(200);
  expected=scrape(expected,cut,5);same(once);
  tool.undo();await advance(200);
  expected=fill(fill(new Map(),size,box,35,1),size,moved,35,1);same(once);
  tool.choose({...paint,spacing:1,pattern:'cross'});draw(box);await advance(200);
  expected=paintTone(expected,size,box,{...paint,spacing:1,pattern:'cross'});same(once);
  const below=box.map(p=>({...p,y:p.y+500}));
  draw(below);await advance(200);
  expected=paintTone(expected,size,below,{...paint,spacing:1,pattern:'cross'});same(0);
  tool.choose({mode:'erase'});draw(everywhere);await advance(200);
  expected=new Map();same(once);
  assert.equal(state.elements.length,2);
  await tool.stop();idle();
});

test('saves stay correct whatever way Note numbers its strokes, and check the whole page when in doubt',async()=>{
  // Do something else right after Note has changed the page.
  const after=(api,name,act)=>{
    const original=api[name];
    api[name]=(...args)=>{const reply=original(...args);act(...args);return reply;};
  };
  const hosts={
    // Numbers close up after a deletion.
    dense({state,comm,strokes}) {
      const close=()=>state.elements.forEach((e,i)=>{e.numInPage=i+1;});
      for(const name of ['deletePageElements','insertPageElements'])after(comm,name,close);
      if(strokes)after(strokes,'write',close);
      return [0,0,1,1];
    },
    // New strokes go on after the highest number that there ever was.
    rising(env) {
      const {state}=env,known=new WeakSet(state.elements);
      let top=state.elements.length;
      after(...writer(env),()=>{
        for(const e of state.elements)if(!known.has(e)){known.add(e);e.numInPage=++top;}
      });
      return sdkOnly?[0,0,1,1]:[0,0,0,0];
    },
    // The top layer comes first. The first save finds out by itself.
    reversed(env) {
      const {state}=env;
      after(...writer(env),(...args)=>{
        const {length}=args[sdkOnly?0:3];
        state.elements.unshift(...state.elements.splice(state.elements.length-length));
        state.elements.forEach((e,i)=>{e.numInPage=i+1;});
      });
      return [1,0,1,1];
    },
    // Edits are not confirmed stroke by stroke.
    silent({comm}) {
      const original=comm.modifyPageElements;
      comm.modifyPageElements=(...args)=>{original(...args);return {success:true,result:true};};
      return sdkOnly?[0,0,2,2]:[0,0,0,0];
    },
    // The file tells nothing, so somebody may have changed the page meanwhile.
    blind({strokes}) {
      if(strokes)strokes.stamp=async()=>null;
      return [0,0,1,1];
    },
    // Hosts before SDK 0.1.65, or a failing call.
    unnumbered({files}) {
      files.getElementNumList=()=>({success:false});
      return [2,2,2,2];
    },
    missing({files}) {
      delete files.getElementNumList;
      return [2,2,2,2];
    }
  };
  for(const [name,setup] of Object.entries(hosts)) {
    const env=fixture(),{tool,start,draw,advance,dots,size,idle}=env;
    const expected=setup(env);
    await start(paint);
    const reads=count(...reader(env)),seen=[];
    draw(box);await advance(200);seen.push(reads());
    draw(moved);await advance(200);seen.push(reads());
    const both=fill(fill(new Map(),size,box,35),size,moved,35);
    assert.deepEqual(dots(),both);
    tool.choose(scratch);draw(cut);await advance(200);seen.push(reads());
    assert.deepEqual(dots(),scrape(both,cut,5));
    tool.undo();await advance(200);seen.push(reads());
    assert.deepEqual(dots(),both);
    assert.deepEqual(seen.map((n,i)=>n-(seen[i-1] || 0)),expected,name);
    await tool.stop();idle();
  }
});

test('an erasure that Note accepts but does not carry out is reported and tried again',async()=>{
  const env=fixture(),{tool,comm,strokes,start,draw,advance,dots,size,idle}=env;
  await start(paint);
  draw(box);await advance(200);
  const [api,call]=sdkOnly ? [comm,'deletePageElements'] : [strokes,'write'],erase=api[call];
  api[call]=()=>({success:true,result:true});
  tool.undo();await advance(200);
  assert.match(tool.snapshot().message,/unsaved.*were not saved/);
  assert.deepEqual(dots(),fill(new Map(),size,box,35));
  api[call]=erase;
  await tool.retry();
  assert.equal(tool.snapshot().phase,'armed');
  assert.equal(dots().size,0);
  await tool.stop();idle();
});

test('a save that fails twice, with another loop in between, still ends on the latest page',async()=>{
  const {tool,comm,strokes,start,draw,advance,dots,size,idle}=fixture();
  await start(paint);
  draw(box);await advance(200);
  const {insertPageElements,modifyPageElements,deletePageElements}=comm,locked=()=>({success:false,error:{message:'File is locked'}});
  const write=strokes?.write;
  comm.insertPageElements=comm.deletePageElements=locked;
  comm.modifyPageElements=(...args)=>{
    // The first region is already lighter when the next loop erases it.
    tool.choose({mode:'erase'});draw(box);
    return modifyPageElements(...args);
  };
  if(strokes)strokes.write=async(page,layer,remove)=>{
    // Here it is gone, and the lighter one did not come.
    tool.choose({mode:'erase'});draw(box);
    await write(page,layer,remove,[],[]);
    strokes.write=locked;
    return locked();
  };
  tool.choose({percent:17});draw(box);draw(moved);await advance(200);
  assert.match(tool.snapshot().message,/unsaved.*Insert strokes/);
  await tool.retry();
  assert.match(tool.snapshot().message,sdkOnly?/unsaved.*Erase tone/:/unsaved.*Insert strokes/);
  Object.assign(comm,{insertPageElements,modifyPageElements,deletePageElements});
  if(strokes)strokes.write=write;
  await tool.retry();
  assert.equal(tool.snapshot().phase,'armed');
  assert.deepEqual(dots(),fill(new Map(),size,moved,17));
  await tool.stop();idle();
});

test('a page that changed behind the open tool gets the full check, and foreign tone still stops a save',async()=>{
  const env=fixture(),{tool,state,start,draw,advance,dots,size,idle}=env;
  await start(paint);
  draw(box);await advance(200);
  const reads=count(...reader(env));
  const ink={type:0,layerNum:0,userData:'',numInPage:state.next,stroke:{points:[{x:700,y:700},{x:720,y:750}]}};
  state.elements.push(structuredClone(ink));
  draw(moved);await advance(200);
  assert.equal(reads(),1);
  assert.deepEqual(dots(),fill(fill(new Map(),size,box,35),size,moved,35));
  assert.deepEqual(state.elements.filter(e=>e.numInPage===ink.numInPage),[ink]);
  paste(state,toneOf(state).slice(0,1));
  const n=state.writes.length;
  draw(box.map(p=>({...p,y:p.y+500})));await advance(200);
  assert.match(tool.snapshot().message,/changed\. Reopen/);
  assert.equal(state.writes.length,n);
  await tool.stop(true,true);
  idle();
});

test('a note that stays as the tool left it opens without a read, and any change to it brings one',{skip:sdkOnly},async()=>{
  const env=fixture(),{tool,state,start,draw,advance,dots,size,idle}=env,reads=count(...reader(env));
  await start(paint);
  draw(box);draw(moved);await tool.stop();
  assert.equal(reads(),1);
  let expected=fill(fill(new Map(),size,box,35),size,moved,35);
  for(const change of [()=>{},()=>state.elements[0].stroke.points[0].x++,()=>{toneOf(state)[0].stroke.points[0].x+=9;}]) {
    change();
    const n=reads()+(change.toString()==='()=>{}'?0:1),before=dots();
    await start(scratch);
    assert.equal(reads(),n);
    draw(cut);await advance(200);
    expected=scrape(before,cut,5);
    assert.deepEqual(dots(),expected);
    tool.undo();await tool.stop();
    assert.deepEqual(dots(),before);
    assert.equal(reads(),n);
  }
  idle();
});

test('a save that failed is never taken for the state of the note by the next session',{skip:sdkOnly},async()=>{
  const env=fixture(),{tool,state,strokes,start,draw,advance,dots,size,idle}=env;
  await start(paint);
  draw(box);await advance(200);
  const {write}=strokes;
  strokes.write=async(...args)=>{await write(...args);return {success:false,error:{message:'File is locked'}};};
  draw(moved);await advance(200);
  assert.match(tool.snapshot().message,/unsaved.*File is locked/);
  await tool.stop(true,true);
  strokes.write=write;
  // The second region did arrive, only the answer was wrong.
  const both=fill(fill(new Map(),size,box,35),size,moved,35),reads=count(...reader(env));
  assert.deepEqual(dots(),both);
  await start(scratch);
  assert.equal(reads(),1);
  draw(cut);await tool.stop();
  assert.deepEqual(dots(),scrape(both,cut,5));
  assert.equal(state.elements.length,2+dots().size);
  idle();
});

test('a region too large for one call goes in portions, and a retry sends only what is missing',{skip:sdkOnly},async()=>{
  const {tool,state,strokes,start,draw,advance,dots,size,idle}=fixture();
  const page=[{x:60,y:200},{x:1340,y:200},{x:1340,y:700},{x:60,y:700}];
  await start({...paint,spacing:1});
  const {write}=strokes,sent=[];
  strokes.write=async(...args)=>{
    sent.push(args[3].length);
    return sent.length===2 ? {success:false,error:{message:'File is locked'}} : write(...args);
  };
  draw(page);await advance(200);
  const expected=fill(new Map(),size,page,35,1);
  const most=2048,rest=expected.size-2*most;
  assert.ok(rest>0 && rest<most);
  assert.deepEqual(sent,[most,most]);
  assert.match(tool.snapshot().message,/unsaved.*Insert strokes/);
  assert.equal(dots().size,most);
  await tool.retry();
  assert.equal(tool.snapshot().phase,'armed');
  assert.deepEqual(sent.slice(2),[most,rest]);
  assert.deepEqual(dots(),expected);
  // A lighter tone replaces every stroke. All old ones go with the first call.
  tool.choose({percent:17});draw(page);await advance(200);
  const lighter=fill(expected,size,page,17,1),{add,change,remove}=diff(expected,lighter);
  assert.deepEqual(state.writes.slice(-3),[['swap',change.length+remove.length+most],['add',most],['add',change.length+add.length-2*most]]);
  assert.deepEqual(dots(),lighter);
  tool.undo();await tool.stop();
  assert.deepEqual(dots(),expected);
  idle();
});

test('a long save counts up on screen, whether it adds or replaces strokes',async()=>{
  const {tool,strokes,start,draw,advance,size,dots,idle}=fixture(),page=[{x:60,y:200},{x:1340,y:200},{x:1340,y:700},{x:60,y:700}];
  let seen=[];
  tool.subscribe(({message})=>{
    const step=/^Saving (\d+) %$/.exec(message);
    if(step && +step[1]!==seen.at(-1))seen.push(+step[1]);
  });
  await start({...paint,spacing:1});
  let before=new Map();
  for(const percent of [35,17]) {
    seen=[];
    tool.choose({percent});draw(page);await advance(200);
    const {count}=diff(before,fill(before,size,page,percent,1));
    before=dots();
    assert.ok(seen.length>=(sdkOnly?count/256-1:3) && seen.length<=count/256+1,seen.join(' '));
    assert.ok(seen.every((n,i)=>n>(seen[i-1] ?? 0)));
    assert.equal(seen.at(-1),100);
  }
  if(!sdkOnly) {
    // The second native call fails. The SDK starts to count what is left.
    const {write}=strokes;
    let calls=0;
    strokes.write=async(...args)=>{if(++calls===2)throw Error('NoSuchMethodError');return write(...args);};
    seen=[];
    tool.choose({percent:55});draw(page);await advance(200);
    assert.deepEqual(dots(),fill(before,size,page,55,1));
    const again=seen.findIndex((n,i)=>n<seen[i-1]);
    assert.ok(again>0 && seen[again]<20 && Math.max(...seen)===100,seen.join(' '));
    assert.equal(seen.at(-1),100);
  }
  await tool.stop();idle();
});

test('hand-drawn lines with many points stay within the size of one call',{skip:sdkOnly},async()=>{
  const {tool,strokes,start,draw,dots,size,idle}=fixture();
  const opts={...paint,spacing:0.65,pattern:'cross',hand:true},page=[{x:0,y:100},{x:1400,y:100},{x:1400,y:1800},{x:0,y:1800}];
  await start(opts);
  const {write}=strokes,sent=[];
  strokes.write=async(...args)=>{sent.push(args[4].length);return write(...args);};
  draw(page);await tool.stop();
  assert.deepEqual(dots(),paintTone(new Map(),size,page,opts));
  assert.ok(sent.length>1 && Math.max(...sent)<65000,sent.join(' '));
  idle();
});

test('once a native call has failed on a host, the SDK does the rest, and never twice',{skip:sdkOnly},async()=>{
  const fail=async()=>{throw Error('NoSuchMethodError');};
  const faults={
    stamp:({strokes})=>{strokes.stamp=fail;},
    read:({strokes})=>{strokes.read=fail;},
    write:({strokes})=>{strokes.write=fail;},
    // It breaks off when the old strokes are gone and only some of the new ones have come.
    halfway({strokes}) {
      const {write}=strokes;
      strokes.write=async(page,layer,remove,tags,marks)=>{
        if(!remove.length)return write(page,layer,remove,tags,marks);
        await write(page,layer,remove,tags.slice(0,9),marks.slice(0,9*8));
        return fail();
      };
    }
  };
  for(const [name,fault] of Object.entries(faults)) {
    const env=fixture(),{tool,state,strokes,start,draw,advance,dots,size,idle}=env;
    fault(env);
    const calls=Object.keys(strokes).map(call=>count(strokes,call)),asked=()=>calls.map(n=>n());
    await start(paint);
    draw(box);await advance(200);
    const first=fill(new Map(),size,box,35);
    assert.deepEqual(dots(),first);
    tool.choose({percent:17});draw(box);await advance(200);
    const lighter=fill(first,size,box,17);
    assert.deepEqual(dots(),lighter,name);
    assert.equal(tool.snapshot().phase,'armed');
    const before=asked();
    tool.choose(scratch);draw(cut);await advance(200);
    assert.deepEqual(dots(),scrape(lighter,cut,5));
    tool.undo();await tool.stop();
    assert.deepEqual(dots(),lighter);
    await start({mode:'erase'});
    draw(everywhere);await tool.stop();
    assert.equal(state.elements.length,2);
    assert.deepEqual(asked(),before);
    idle();
  }
});

test('strokes that a native read finds without their points are read through the SDK, not taken for changed ones',{skip:sdkOnly},async()=>{
  const env=await opened(paint),{tool,state,strokes,files,draw,notices,dots,before,held,reading,idle}=env;
  const owned=state.elements.filter(e=>e.userData.startsWith('toneC/1/')),reads=count(files,'getElements');
  await held.release({success:true,result:{tags:owned.map(e=>e.userData),marks:owned.flatMap(e=>[e.numInPage,e.layerNum,0,10,0,0])}});
  await reading;
  assert.equal(reads(),1);
  assert.deepEqual(notices,[]);
  strokes.write=()=>assert.fail('native call');
  tool.choose(scratch);draw(cut);await tool.stop();
  assert.deepEqual(dots(),scrape(before,cut,5));
  idle();
});

const settle=()=>new Promise(resolve=>setImmediate(resolve));
// Make an SDK call wait until the test lets it go, with another reply if given.
function hold(api,name) {
  const original=api[name],waiting=[];
  api[name]=(...args)=>new Promise(resolve=>{waiting.push(reply=>resolve(reply ?? original(...args)));});
  return {
    get waiting(){return waiting.length;},
    async release(reply) {
      api[name]=original;
      for(const go of waiting.splice(0))go(reply);
      await settle();
    }
  };
}

test('Done during a page export returns to Note at once and removes the late image',async()=>{
  for(const close of [true,false]) {
    const {tool,state,files,start,draw,advance,dots,size,released,notices,idle}=fixture();
    await start(paint);
    const page=hold(files,'generateNotePng');
    draw(box);
    const saving=advance(200);
    await settle();
    assert.equal(page.waiting,1);
    assert.equal(tool.snapshot().message,'Updating preview…');
    assert.deepEqual(dots(),fill(new Map(),size,box,35));
    await tool.stop(close);
    assert.equal(page.waiting,1);
    assert.equal(tool.snapshot().phase,'idle');
    assert.equal(state.closed,close);
    assert.equal(released.length,1);
    await page.release();await saving;
    assert.equal(released.length,2);
    assert.deepEqual(notices,[]);
    idle();
  }
});

test('no save overlaps a page export, and loops drawn meanwhile share one save after it',async()=>{
  for(const leave of [false,true]) {
    const {tool,state,files,start,draw,advance,dots,size,idle}=fixture();
    await start(paint);
    const page=hold(files,'generateNotePng');
    draw(box);
    const first=advance(200);
    await settle();
    const {length}=state.writes;
    draw(moved);
    const second=leave ? tool.stop() : advance(200);
    await settle();
    if(!leave)draw(box.map(p=>({...p,y:p.y+500})));
    await settle();
    assert.equal(state.writes.length,length);
    assert.ok(!state.closed);
    let expected=fill(fill(new Map(),size,box,35),size,moved,35);
    if(!leave)expected=fill(expected,size,box.map(p=>({...p,y:p.y+500})),35);
    await page.release();await first;await second;
    assert.deepEqual(dots(),expected);
    if(!leave) {
      assert.equal(tool.snapshot().phase,'armed');
      tool.displayed(tool.snapshot().next);
      assert.deepEqual(tool.snapshot().marks,[]);
      await tool.stop();
    }
    assert.ok(state.closed);
    idle();
  }
});

test('undo during an export of the page it returns to keeps that image',async()=>{
  const {tool,files,start,draw,advance,dots,size,idle}=fixture();
  await start(paint);
  const page=hold(files,'generateNotePng');
  draw(box);
  const first=advance(200);
  await settle();
  draw(moved);
  const second=advance(200);
  await settle();
  tool.undo();
  await page.release();await first;await second;
  assert.deepEqual(dots(),fill(new Map(),size,box,35));
  const {next}=tool.snapshot();
  assert.ok(next);
  tool.displayed(next);
  assert.deepEqual(tool.snapshot().marks,[]);
  await tool.stop();idle();
});

test('a new session waits until Note has finished with the last one',async()=>{
  const {tool,state,files,note,start,draw,advance,idle}=fixture();
  await start(paint);
  const page=hold(files,'generateNotePng'),saves=count(note,'saveCurrentNote');
  draw(box);
  const saving=advance(200);
  await settle();
  await tool.stop();
  const n=saves();
  const opening=tool.reopen();
  await settle();
  assert.equal(tool.snapshot().message,'Opening page…');
  assert.equal(saves(),n);
  // Leaving again must not wait either.
  await tool.stop();
  const again=tool.reopen();
  await settle();
  assert.equal(saves(),n);
  await page.release();
  await Promise.all([saving,opening,again]);
  assert.equal(saves(),n+1);
  tool.displayed(tool.snapshot().image);
  assert.ok(tool.snapshot().canDraw);
  await tool.stop();
  assert.equal(state.previews,3);
  idle();
});

test('a reply that Note never sends after closing does not lock the tool',async()=>{
  const {tool,files,note,start,draw,advance,dots}=fixture();
  await start(paint);
  const png=files.generateNotePng,saves=count(note,'saveCurrentNote');
  hold(files,'generateNotePng');
  draw(box);
  void advance(200);
  await settle();
  await tool.stop();
  files.generateNotePng=png;
  const n=saves(),opening=tool.reopen();
  await advance(9000);
  assert.equal(saves(),n);
  await advance(1000);
  await opening;
  tool.displayed(tool.snapshot().image);
  assert.ok(tool.snapshot().canDraw);
  const before=dots();
  draw(moved);await tool.stop();
  assert.ok(before.size && dots().size>before.size);
});

// Open a page that already holds two regions, but do not let Note read it.
async function opened(opts,look=paint) {
  const env=fixture(),{tool,state,start,draw}=env;
  await start(look);
  draw(box);draw(moved);await tool.stop();
  // Something was written meanwhile, or there would be nothing to read.
  state.elements.push({type:0,layerNum:0,userData:'',numInPage:state.next,stroke:{points:[{x:8,y:9}]}});
  const before=env.dots(),held=hold(...reader(env));
  env.state.writes=[];
  env.reading=tool.reopen();
  await settle();
  tool.displayed(tool.snapshot().image);
  assert.ok(tool.snapshot().canDraw && held.waiting===1);
  tool.choose(opts);
  return {...env,before,held};
}
test('the pen works as soon as the page is shown, and earlier loops are applied in order once its strokes are read',async()=>{
  const {tool,state,draw,advance,dots,size,before,held,reading,idle}=await opened({...paint,percent:80,spacing:1});
  const below=box.map(p=>({...p,y:p.y+500}));
  let expected=before;
  assert.ok(!tool.snapshot().canUndo && !tool.snapshot().message && !tool.snapshot().unsaved);
  draw(box);expected=fill(expected,size,box,80,1);
  assert.deepEqual(tool.snapshot().marks.slice(2),overlay(new Map(),fill(new Map(),size,box,80,1),true));
  assert.equal(tool.snapshot().message,'Reading page…');
  draw(below);expected=fill(expected,size,below,80,1);
  tool.choose(scratch);draw(cut);expected=scrape(expected,cut,5);
  const prior=expected;
  tool.choose({mode:'erase'});draw(moved);expected=eraseTone(expected,size,moved);
  await advance(5000);
  assert.deepEqual(state.writes,[]);
  assert.deepEqual(dots(),before);
  await held.release();await reading;
  assert.deepEqual(tool.snapshot().marks.slice(2),overlay(before,expected,true,undefined,{clear:false}));
  await advance(200);
  assert.deepEqual(dots(),expected);
  tool.undo();await tool.stop();
  assert.deepEqual(dots(),prior);
  idle();
});

test('undo takes back a loop that still waits for the strokes below it',async()=>{
  for(const mode of ['fill','erase']) {
    const {tool,draw,advance,dots,before,held,reading,idle}=await opened({...paint,percent:80,mode});
    draw(moved);
    tool.undo();
    assert.ok(!tool.snapshot().canUndo && !tool.snapshot().message);
    assert.deepEqual(tool.snapshot().marks,[]);
    await held.release();await reading;await advance(200);
    assert.deepEqual(dots(),before);
    assert.ok(!tool.snapshot().canUndo);
    await tool.stop();idle();
  }
});

test('native pen lifts made before the strokes are read retire their temporary ink and share one save',async()=>{
  const {tool,state,advance,dots,size,before,held,reading,idle}=await opened({...paint,spacing:0.65});
  const loops=Array.from({length:9},(_,i)=>box.map(p=>({x:p.x+(i%3)*260,y:p.y+500+Math.floor(i/3)*260})));
  let expected=before;
  loops.forEach((path,i)=>{
    tool.lift({...tool.snapshot().options,session:tool.snapshot().session,sequence:i+1,
      points:path.flatMap(p=>[p.x/size.width,p.y/size.height])});
    expected=fill(expected,size,path,35,0.65);
    assert.equal(tool.snapshot().presented,i+1);
  });
  await held.release();await reading;
  await advance(480);
  assert.deepEqual(dots(),expected);
  assert.ok(state.writes.every(([op])=>op==='add'));
  assert.equal(state.previews,3); // two openings and one export for this save
  await tool.stop();idle();
});

test('Done while the page is being read leaves at once, unless a loop still has to be saved',async()=>{
  for(const drawn of [false,true]) {
    const {tool,state,draw,dots,size,before,held,reading,idle}=await opened(paint);
    const path=box.map(p=>({...p,y:p.y+500}));
    state.closed=false;
    if(drawn)draw(path);
    else draw(path.slice(0,1)); // a tap changes nothing
    const done=tool.stop();
    await settle();
    assert.equal(state.closed,!drawn);
    assert.equal(tool.snapshot().phase,drawn?'closing':'idle');
    await held.release();await done;await reading;
    assert.ok(state.closed);
    assert.deepEqual(dots(),drawn?fill(before,size,path,35):before);
    if(!drawn)assert.deepEqual(state.writes,[]);
    idle();
  }
});

test('a failed read keeps the loops for another try, and holds back nobody who has not drawn',async()=>{
  for(const drawn of [true,false]) {
    const {tool,state,draw,advance,dots,size,before,held,reading,idle}=await opened(paint);
    const path=box.map(p=>({...p,y:p.y+500}));
    state.closed=false;
    if(drawn)draw(path);
    await held.release({success:false,error:{message:'File is locked'}});await reading;
    const {phase,message,retryable,unsaved,canDraw,marks}=tool.snapshot();
    assert.deepEqual([phase,message,retryable,unsaved,canDraw],['error','Read strokes · File is locked',true,drawn,false]);
    assert.equal(marks.length>0,drawn);
    await tool.stop();
    assert.equal(state.closed,!drawn);
    if(drawn) {
      await tool.retry();await advance(200);
      assert.equal(tool.snapshot().phase,'armed');
      await tool.stop();
    }
    assert.deepEqual(dots(),drawn?fill(before,size,path,35):before);
    idle();
  }
});

test('the tool keeps working when Note refuses to close it during a read',async()=>{
  for(const ended of [false,true]) {
    const env=await opened(paint),{tool,manager,draw,advance,dots,size,before,held,reading,idle}=env;
    const path=box.map(p=>({...p,y:p.y+500})),closing=hold(manager,'closePluginView');
    const done=tool.stop();
    await settle();
    if(ended)await held.release(); // the read stops halfway, because nobody needs it
    await closing.release(false);await done;
    assert.equal(tool.snapshot().message,'Cannot close Screentone.');
    assert.ok(tool.snapshot().retryable && !tool.snapshot().unsaved);
    const reads=count(...reader(env)),again=tool.retry();
    draw(path);
    if(!ended)await held.release();
    await reading;await again;await advance(200);
    assert.equal(reads(),ended?1:0);
    assert.deepEqual(dots(),fill(before,size,path,35));
    await tool.stop();idle();
  }
});

test('a hidden tone layer is reported before the page is exported or drawn on',async()=>{
  const {tool,state,idle}=fixture();
  state.layers.unshift({name:'Tone C',layerId:2,isVisible:false});
  await tool.reopen();
  const {phase,message,image,canDraw,retryable}=tool.snapshot();
  assert.deepEqual([phase,message,image,canDraw,retryable],['error','Show the layer named Tone C.',undefined,false,false]);
  assert.equal(state.previews,0);
  await tool.stop();idle();
});

// Every call that crosses to Note, including the ones on single strokes. The double of
// ToneStrokes hands some of them on to the doubles of the SDK, where they count.
function meter({comm,files,note,strokes={}}) {
  let calls=0;
  function watch(api) {
    for(const [name,fn] of Object.entries(api))if(typeof fn==='function' && !['save','numbers','picture'].includes(name))api[name]=(...args)=>{
      calls++;
      const reply=fn(...args),items=[reply?.result].flat();
      for(const e of items)if(e?.uuid && e.stroke)for(const attr of ['points','pressures','flagDraw'])watch(e.stroke[attr]);
      return reply;
    };
  }
  for(const api of [comm,files,note,strokes])watch(api);
  return ()=>{const n=calls;calls=0;return n;};
}
test('calls to Note on a page with 7000 dots stay within budget',async()=>{
  const budget=sdkOnly ? {fill:35500,open:16,add:1100,scrape:7400} : {fill:50,open:16,add:26,scrape:28};
  const env=fixture(),{tool,start,draw,advance,dots,idle}=env,calls=meter(env);
  const loop=(cx,cy,rx,ry)=>Array.from({length:240},(_,i)=>{
    const a=2*Math.PI*i/240,r=1+0.09*Math.sin(a*7);
    return {x:Math.round(cx+rx*r*Math.cos(a)),y:Math.round(cy+ry*r*Math.sin(a))};
  });
  await start({...paint,spacing:1});calls();
  draw(loop(702,936,500,560));await tool.stop();
  const large=dots().size,filling=calls();
  assert.equal(large,6992);
  assert.ok(filling<budget.fill,'fill '+filling);
  const held=hold(...reader(env)),reading=tool.reopen();
  await settle();
  tool.displayed(tool.snapshot().image);
  assert.ok(tool.snapshot().canDraw);
  const opening=calls();
  assert.ok(opening<budget.open,'open '+opening);
  await held.release();await reading;calls();
  draw(loop(250,1700,90,90));await tool.stop();
  const added=dots().size-large,adding=calls();
  assert.equal(added,199);
  assert.ok(adding<budget.add,'add '+adding);
  await start(scratch);calls();
  const before=dots(),brush=[{x:600,y:936},{x:800,y:936}];
  draw(brush);await tool.stop();
  const scraping=calls();
  assert.deepEqual(dots(),scrape(before,brush,5));
  assert.ok(diff(before,dots()).count>50);
  assert.ok(scraping<budget.scrape,'scrape '+scraping);
  await advance(0);idle();
});
// During a call of the SDK the screen stands still, for seconds on a full page.
test('the slow calls to Note all go through ToneStrokes',{skip:sdkOnly},async()=>{
  const env=fixture(),{tool,start,draw,advance,dots,idle,strokes}=env,others=[];
  let own=0;
  for(const name of ['save','numbers','picture']) {
    const call=strokes[name];
    strokes[name]=async(...args)=>{own++;try {return await call(...args);} finally {own--;}};
  }
  for(const api of [env.note,env.files,env.comm])for(const name of ['saveCurrentNote','getElementNumList',
    'generateNotePng','getElements','insertPageElements','modifyPageElements','deletePageElements']) {
    const call=api[name];
    if(call)api[name]=(...args)=>{if(!own)others.push(name);return call(...args);};
  }
  await start(paint);
  draw(box);await advance(1000);
  assert.ok(tool.snapshot().next);
  await tool.stop();
  await start(scratch);
  const before=dots();
  draw(cut);await tool.stop();
  assert.ok(diff(before,dots()).count);
  assert.deepEqual(others,[]);
  idle();
});
