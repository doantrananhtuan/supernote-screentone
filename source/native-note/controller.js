// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const {pageStore}=require('../stroke/page');
const {paintTone,scrapeTone,eraseTone}=require('./patterns');
const {diff,overlay,samePage,under}=require('../stroke/dots');
const {defaults,restore,valid,pagePath,look,starters,tonesOf}=require('./guides');

const profile={name:'Screentone',layerName:'Tone C',prefix:'toneC/1/'};
const quietMs=200;
const burstMs=480;
const maxBatches=8;
const leaveMs=10000;
const detail=error=>String(error?.message || error);
const isNative=({sequence})=>Number.isInteger(sequence) && sequence>0;
const edit=(page,size,path,event)=>event.mode==='fill' ? paintTone(page,size,path,event) :
  event.mode==='erase' ? eraseTone(page,size,path) : scrapeTone(page,path,event.mm);
// Work that the note does not hold yet. Loops that were drawn before the
// strokes below them are known wait in the queue.
const unsaved=c=>c.read ? !!c.s.interrupted || c.target!==c.s.saved : c.queue.length>0;

// Only the plugin surface supplies paths. The Note pen, its selections and
// its handwriting events are never observed, converted or deleted.
function createController(deps,{schedule=setTimeout,unschedule=clearTimeout}={}) {
  const {manager,bridge,notify}=deps;
  const store=pageStore({...deps,profile});
  const subscribers=new Set();
  const told=new Set();
  let current=null,serial=0,options=defaults,tones=starters,tone=0,snapshot,leftover;

  function update() {
    const c=current;
    const active=!!c?.ready && !c.closing;
    const dirty=!!c && unsaved(c);
    snapshot={
      active,session:c?.id,presented:c?.presented || 0,batches:c?.batches,options,tones,tone,size:c?.s?.size,image:c?.image,next:c?.next?.path,marks:c?.marks,under:c?.under,
      paper:c?.target?.size?c.paper:undefined,
      canDraw:active && !c.error,canUndo:active && !!c.last && !c.error,
      phase:!c?'idle':c.error?'error':c.closing?'closing':!c.ready?'loading':
        c.running || dirty?'saving':'armed',
      message:c?.error || c?.progress || (dirty?c.read?'Saving…':'Reading page…':
        c?.exporting || c?.next?'Updating preview…':''),
      retryable:!!c?.ready && !!c.error,unsaved:dirty
    };
    for(const fn of subscribers)fn(snapshot);
  }
  update();
  function subscribe(fn) {
    subscribers.add(fn);fn(snapshot);
    return ()=>subscribers.delete(fn);
  }
  async function drop(path) {
    if(path)try {await bridge.releasePreview(path);} catch { /* Reclaimed on the next open. */ }
  }
  function choose(patch) {
    if(!snapshot.canDraw)return;
    const next={...options,...patch};
    if(!valid(next))return;
    options=next;
    tones=tones.map((old,i)=>i===tone?look(next):old);
    bridge.remember(next.mode,next.percent,next.spacing,next.mm,next.pattern,next.ink,next.hand,next.fadeDir,next.lineDir,next.fade,next.fadeMode,
      JSON.stringify(tones),tone);
    update();
  }
  // Take another tone from the toolbar.
  function pick(i) {
    if(!snapshot.canDraw || !tones[i])return;
    tone=i;
    choose({mode:'fill',...tones[i]});
  }
  async function load(c) {
    try {
      if(!bridge)throw Error('Note could not load Screentone.');
      // Note may still be rendering a page that an earlier session left.
      await leftover;
      if(c.closing)return;
      const saved=await bridge.settings();
      options=restore(saved);
      tones=tonesOf(saved?.tones,options);
      tone=tones[saved?.tone]?saved.tone:0;
      options={...options,...tones[tone]};
      const s=await store.open();
      if(c.closing)return;
      const image=await store.preview(s);
      if(c.closing)return drop(image);
      c.s=s;
      c.image=image;
      c.base=c.target=new Map();
      c.progress='Loading preview…';
      update();
    } catch(error) {
      c.error=detail(error);
      update();
      return;
    }
    await scan(c);
  }
  // The image is enough to draw on. Read the strokes behind it meanwhile,
  // unless the user leaves without having drawn anything.
  async function scan(c) {
    if(c.read)return;
    let left;
    try {
      await store.scan(c.s,()=>left=!!c.closing && !c.queue.length);
      await findPaper(c);
      replay(c);
      if(!c.closing)report(c.s);
    } catch(error) {
      if(!left)c.error=detail(error);
    }
    update();
  }
  // The page without the tone that is on it now, for the places where tone goes away. Its name is that
  // of the first page picture, which has to stay as long.
  async function findPaper(c) {
    if(!deps.vectorPreview || c.closing)return;
    const {saved,size}=c.s,path=c.image;
    try {
      await bridge.paper(path,overlay(new Map(),saved,true,undefined,{compact:true,marks:[size.width,size.height]}));
      c.paper=path;
      if(c.over)void drop(path);
    } catch { /* Old tone is painted white until Note has drawn the page. */ }
  }
  // Loops drawn so far were shown on an empty page. Apply them again, in the
  // same order, to the strokes that are really there.
  function replay(c) {
    const undone=!c.last;
    c.read=true;
    c.last=null;
    c.base=c.target=c.s.saved;
    for(const {path,event} of c.queue.splice(0)) {
      const next=edit(c.target,c.s.size,path,event);
      if(samePage(c.target,next))continue;
      c.last=c.target;
      c.target=next;
    }
    if(undone)c.last=null;
    renderMarks(c);
    if(unsaved(c))scheduleWrite(c);
  }
  // Tell once that some tone is out of reach for Scrape, Erase and Undo.
  function report({file,page,skipped}) {
    const id=[file,page,skipped].join('/');
    if(!skipped || told.has(id))return;
    told.add(id);
    notify?.(skipped===1 ? '1 tone stroke was changed in Note. Screentone leaves it as regular ink.' :
      skipped+' tone strokes were changed in Note. Screentone leaves them as regular ink.',true);
  }
  function reopen() {
    if(current?.closing)return current.closing.then(()=>current ? undefined : reopen());
    if(current?.ready)return checkPage(current);
    if(current)return current.loading;
    const c=current={id:++serial,progress:'Opening page…',marks:[],queue:[]};
    update();
    return c.loading=load(c);
  }
  async function checkPage(c) {
    // Some hosts hide the React view instead of unmounting it. In that
    // case a new toolbar tap may be for a completely different notebook.
    try {await store.assertPage(c.s);}
    catch(error) {
      if(current!==c || c.closing)return;
      if(c.running || unsaved(c)) {
        c.error=detail(error);
        update();
        return;
      }
      await stop(false);
      return reopen();
    }
  }
  // Keep the old background on screen until its replacement has decoded.
  // A later pen lift may have already advanced the target in the meantime.
  function displayed(path,failed=false) {
    const c=current;
    if(!c || c.closing)return;
    if(path===c.image && !c.ready) {
      if(failed)c.error='Cannot load the page preview.';
      else {c.ready=true;c.progress='';}
    } else if(path===c.next?.path) {
      if(failed) {
        void drop(path);
        notify?.('Tone saved. Tap Done to see the updated page.');
      } else {
        if(c.image!==c.paper)void drop(c.image);
        c.image=path;
        c.base=c.next.base;
        renderMarks(c);
      }
      c.next=null;
    } else return;
    update();
  }

  function renderMarks(c,append) {
    // Once the saved page is decoded there is no delta to scan or redraw.
    const {size}=c.s,edits=append || diff(c.base,c.target),old=edits.change.length+edits.remove.length>0;
    const marks=edits.count?overlay(append?c.last:c.base,c.target,true,edits,{
      compact:deps.vectorPreview,clear:!c.paper,marks:[size.width,size.height]
    }):[];
    // Note's own picture replaces all of this once the strokes are saved.
    c.refresh=edits.count>0;
    c.canAppend=c.refresh && !old;
    // Reuse the already mounted Android views for disjoint fills. Replace the
    // entire delta for destructive edits, undo, page swaps and compaction.
    if(append)c.batches=[...(c.batches || []),marks];
    else {
      c.marks=marks;
      c.under=old && c.paper?{paper:c.paper,...under(c.base,c.target,edits,size)}:undefined;
      c.batches=undefined;
    }
  }
  function stage(c,target,append) {
    if(c.next) {
      void drop(c.next.path);
      c.next=null;
    }
    c.target=target;
    renderMarks(c,append);
    update();
    scheduleWrite(c);
  }

  function lift(event) {
    const c=current;
    if(!snapshot.canDraw || event?.session!==c.id || !valid(event))return;
    // Whatever comes of it, the temporary picture of this stroke has done its work.
    const native=isNative(event),path=pagePath(event.points,c.s.size);
    if(native)c.presented=event.sequence;
    if(!path)return native ? update() : undefined;
    const before=c.target;
    const next=edit(before,c.s.size,path,event);
    // Without strokes to edit yet, even an erasure may have work to do later.
    const waits=!c.read && (event.mode==='scrape' || path.length>2);
    if(waits)c.queue.push({path,event});
    let append,edits;
    if(native && deps.vectorPreview && event.mode==='fill' && c.canAppend &&
       before!==c.base && next!==before && (c.batches?.length || 0)<maxBatches) {
      edits=diff(before,next);
      if(edits.add.length && !edits.change.length && !edits.remove.length)
        append=edits;
    }
    if(edits ? !edits.count : samePage(before,next)) {
      if(waits)c.last=before;
      if(native || waits)update(); // Retire temporary ink even on a repeated fill.
      return;
    }
    c.last=before;
    c.burst=native && event.mode==='fill';
    stage(c,next,append);
  }
  function undo() {
    if(!snapshot.canUndo)return;
    const c=current,before=c.last;
    c.last=null;
    if(!c.read)c.queue.pop();
    stage(c,before);
  }
  function scheduleWrite(c) {
    unschedule(c.timer);
    if(!c.read || c.closing || c.running || c.error)return;
    // Let consecutive loops share a write. Do not postpone persistence
    // indefinitely when the pen keeps moving. Done always drains immediately.
    const now=Date.now();
    if(c.burst && !c.deadline)c.deadline=now+2000;
    const delay=c.burst ? Math.max(0,Math.min(burstMs,c.deadline-now)) : quietMs;
    c.timer=schedule(()=>{c.deadline=0;return sync(c);},delay);
  }
  async function commit(c) {
    // Never change the page while Note may still be rendering it.
    await c.exporting;
    const {s,target}=c;
    if(!s.interrupted && samePage(s.saved,target)){c.target=s.saved;return;}
    let shown=0;
    await store.write(s,target,(n,total)=>{
      if(n!==total && n>=shown && n<shown+256)return;
      shown=n;
      c.progress='Saving '+Math.floor(100*n/total)+' %';
      update();
    });
  }
  // One immutable target per SDK write. Later gestures update the screen
  // immediately and share the next write, including undo during a save.
  function save(c) {
    if(c.running)return c.running;
    if(!c.read || c.error || !unsaved(c))return;
    c.running=commit(c).catch(error=>{
      c.error=(c.s.interrupted?'Some strokes may be unsaved. ':'')+detail(error);
    }).finally(()=>{
      c.progress='';
      c.running=null;
      if(unsaved(c))scheduleWrite(c);
      update();
    });
    return c.running;
  }
  // Swap the approximate overlay for Note's own rendering of the saved page.
  // The strokes are safe by now, so Done never waits for this image.
  function refresh(c) {
    if(!c.refresh || c.next || c.exporting || c.running || c.closing || c.error || unsaved(c))return;
    const {target}=c;
    const wanted=()=>!c.closing && target===c.target;
    c.exporting=store.preview(c.s).then(path=>{
      if(!wanted())return drop(path);
      c.next={path,base:target};
    },()=>{
      if(wanted())notify?.('Tone saved. Tap Done to see the updated page.');
    }).then(()=>{
      c.exporting=null;
      update();
    });
    update();
  }
  async function sync(c) {
    await save(c);
    refresh(c);
    await c.exporting;
  }
  function retry() {
    const c=current;
    if(!snapshot.retryable)return;
    c.error='';
    update();
    if(c.read)return sync(c);
    return c.loading=c.loading.then(()=>scan(c));
  }
  async function finish(c,close,discard) {
    if(discard)c.queue=[];
    if(c.queue.length)await c.loading;
    unschedule(c.timer);
    await c.running;
    if(!discard)await save(c);
    if(c.error && close && !discard && unsaved(c)) {
      c.closing=null;
      update();
      return;
    }
    if(c.error && !close)notify?.(c.error);
    if(close) {
      try {
        if(await manager.closePluginView()===false)throw Error('Cannot close Screentone.');
      } catch(error) {
        c.closing=null;
        c.error=detail(error);
        update();
        return;
      }
    }
    // Nobody needs the rest of a read or an export. Let it end by itself, but
    // keep it apart from the next session. Do not hold that back for good: with
    // the view closed, a reply from Note may never come.
    leftover=new Promise(done=>{
      const timer=schedule(done,leaveMs);
      Promise.all([c.loading,c.exporting]).then(()=>{unschedule(timer);done();});
    });
    c.over=true;
    await Promise.all([...new Set([c.image,c.paper,c.next?.path])].map(drop));
    current=null;
    update();
  }
  function stop(close=true,discard=false) {
    const c=current;
    if(!c)return;
    if(!c.closing) {
      c.closing=finish(c,close,discard);
      update();
    }
    return c.closing;
  }
  return {reopen,displayed,choose,pick,lift,undo,retry,stop,subscribe,snapshot:()=>snapshot};
}
module.exports={createController};
