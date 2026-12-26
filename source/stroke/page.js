// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const {sameHand,sameFade,isRound}=require('./hand');
const {keyOf,location,thickness,diff,spacings,mark,powerOf,spacingOf,sameMark,samePage,
  lineKey,inks,inkOf,rise,endPoint,lineWidth,isPressed,course}=require('./dots');

const PREFIX='toneS/1/';
const batchSize=64;
// The most that one native call carries, which keeps Note busy for about three
// seconds. A hand-drawn line can have hundreds of points, so the numbers count
// as well as the strokes.
const nativeStrokes=2048,nativeNumbers=60000;
// Note may store pen positions on a finer grid than the page. After a Lasso
// move they can lie between pixels, or the ends of a line can round to pixels
// one apart.
const slack=1;
let serial=0;

function checked(reply,label) {
  if(!reply?.success || reply.result==null || reply.result===false)
    throw Error(label+' · '+(reply?.error?.message || 'No response from Note.'));
  return reply.result;
}

// Finish every outstanding SDK call before returning native handles to the host.
async function parallel(items,fn) {
  const settled=await Promise.allSettled(items.map(fn));
  const error=settled.find(item=>item.status==='rejected');
  if(error)throw error.reason;
  return settled.map(item=>item.value);
}

async function chunks(items,fn) {
  for(let i=0;i<items.length;i+=batchSize)await fn(items.slice(i,i+batchSize));
}
const sameNumbers=(a,b)=>!!a && !!b && a.length===b.length && a.every((n,i)=>n===b[i]);
const curved=({hand,wave,fade})=>!!hand || !!fade || wave!=null;
const widthOf=value=>value.kind?100*lineWidth(value):thickness(value);
// Whether two marks have the same points and pressures at the same place. A line in its right width has
// other pressures for every width.
const samePath=(a,b)=>a.wave===b.wave && sameHand(a.hand,b.hand) && sameFade(a.fade,b.fade) &&
  (a.even==null && b.even==null || !isPressed(a) && !isPressed(b));
const newId=()=>Date.now().toString(36)+'-'+(++serial).toString(36);

function pageStore({manager,comm,files,note,bridge,strokes,strokeType,profile}) {
  const prefix=profile?.prefix ?? PREFIX;
  const layerName=profile?.layerName ?? 'Tone S';
  const conflict='Strokes on '+layerName+' changed. Reopen the tool to refresh the page.';
  // Note gives new strokes the lowest free numbers and lists them last. False
  // once this host turns out to have other habits.
  let orderly=true,last;
  // ToneStrokes passes any number of strokes in one call. It also makes the slow
  // calls on a thread of its own, since the screen stands still during those of
  // the SDK. Without it, or once it has failed on this host, the SDK does it all.
  let native=strokes;
  async function ask(call,...args) {
    try {return await native?.[call](...args);}
    catch {native=null;}
  }
  async function permission(kind,why) {
    const name='plugin.permission.FILE:'+kind;
    if(await manager.hasPermission(name)>0)return;
    if(await manager.requestPermission(name,why)>0)return;
    throw Error(why+' Enable permissions for '+(profile?.name ?? 'Screentone Stroke')+' in Settings → Apps → Plugins.');
  }
  async function here(){
    const file=checked(await comm.getCurrentFilePath(),'Read file name');
    const page=checked(await comm.getCurrentPageNum(),'Read page number');
    return {file,page};
  }
  async function assertPage(s) {
    // Native Note can start a new stroke during an asynchronous SDK call.
    // Re-check the page after waiting, just before each mutation.
    for(;;) {
      if(s.waitIdle)await s.waitIdle();
      const current=await here();
      if(current.file!==s.file || current.page!==s.page)throw Error('Page changed. Reopen '+layerName+'.');
      if(!s.isBusy?.())return;
    }
  }
  async function save(s) {
    await assertPage(s);
    checked(await ask('save') ?? await note.saveCurrentNote(),'Save note');
    await assertPage(s);
  }
  async function reload(s) {
    await assertPage(s);
    checked(await comm.reloadFile(),'Reload note');
    await assertPage(s);
  }
  // Saving writes the file only if a page has changed, whoever changed it. So
  // while the file stays the one that we left, all that we know about the page
  // still holds, down to the number of each stroke.
  const stamp=s=>ask('stamp',s.file);
  async function layers(s) {
    return checked(await files.getLayers(s.file,s.page),'Read layers');
  }
  async function layerFor(s) {
    const all=await layers(s);
    const current=all.find(l=>l.layerId>0 && l.layerId<=3 &&
      (s.layer==null ? l.name===layerName : l.layerId===s.layer));
    if(s.layer!=null && !current)throw Error('The '+layerName+' layer changed. Reopen the tool.');
    if(current?.isVisible===false)throw Error('Show the layer named '+layerName+'.');
    const id=current?.layerId ?? [1,2,3].find(n=>!all.some(l=>l.layerId===n));
    if(!id)throw Error('Make a free layer available for '+layerName+'.');
    const order=all.map(l=>l.layerId).filter(n=>n>=0 && n<=3);
    if(!current || order[0]!==id) {
      if(s.liveNote)throw Error('Layer order changed. Reopen '+layerName+'.');
      await assertPage(s);
      if(!current)checked(await files.insertLayer(s.file,s.page,{
        layerId:id,name:layerName,isCurrentLayer:false,isVisible:true
      }),'Create layer '+layerName);
      await assertPage(s);
      checked(await files.sortLayers(s.file,s.page,[id,...order.filter(n=>n!==id)]),'Reorder layer '+layerName);
      await reload(s);
      s.stamp=null;
    }
    s.layer=id;
  }

  function recycle(elements) {
    for(const e of elements)if(e.uuid)comm.recycleElement(e.uuid);
  }

  // The mark that a stroke stands for at its present place, and how many
  // pixels it strays from that. Null when it no longer has the shape in its tag.
  function place(s,points,dy,value) {
    const inside=p=>p.x>=0 && p.x<s.size.width && p.y>=0 && p.y<s.size.height;
    if(!points.length)return null;
    const x=Math.round(points[0].x),y=Math.round(points[0].y);
    if(!inside({x,y}))return null;
    if(!dy)return {key:keyOf(x,y),off:0};
    const key=lineKey(x,y,dy,value.kind),end=endPoint(key);
    const path=curved(value) ? course({x,y},end,value).points : [{x,y},end];
    if(path.length!==points.length || !path.every(inside))return null;
    const off=Math.max(...path.map((p,i)=>Math.max(Math.abs(p.x-points[i].x),Math.abs(p.y-points[i].y))));
    return off<=slack ? {key,off} : null;
  }
  // A native read brings the points along. The SDK has them fetched.
  async function position(s,e,dy,value) {
    const {points}=e.stroke;
    let count=2;
    if(curved(value)) {
      count=await points.size();
      if(count<2 || count>Math.abs(dy)+1)return null;
    }
    const list=await points.getRange(0,count);
    if(!list?.length)throw Error('Cannot read stroke positions on '+layerName+'.');
    return place(s,list,dy,value);
  }
  const positions=(s,items)=>Array.isArray(items[0]?.e.stroke.points) ?
    items.map(({e,dy,value})=>place(s,e.stroke.points,dy,value)) :
    parallel(items,({e,dy,value})=>position(s,e,dy,value));

  // Null for a tag that this version cannot read, or a pen changed in Note.
  function parse(s,e) {
    const [uid,value,pitch,kind,length,shape,tail]=e.userData.slice(prefix.length).split('/');
    const power=Number(value);
    const spacing=pitch==null ? 2 : Number(pitch);
    const dy=kind==null?0:Number(length);
    if(kind!=null && (!profile || !spacings.includes(spacing) || !['line','cross','h','v','ch','cv'].includes(kind) ||
       !Number.isInteger(dy) || !dy || ((kind==='h'||kind==='v'||kind==='ch'||kind==='cv') && dy<0) ||
       Math.abs(dy)>=(kind==='h'||kind==='ch'?s.size.width:kind==='v'||kind==='cv'?s.size.height:Math.min(s.size.width,s.size.height))))return null;
    if(e.type!==strokeType || !e.stroke || !uid || tail!=null ||
       (!spacings.includes(spacing) && spacing!==0.5) || (pitch!=null && !profile) ||
       !Number.isInteger(power) || power<4 || power>800 || !Number.isInteger(e.numInPage) ||
       e.numInPage<1 || ![1,2,3].includes(e.layerNum))return null;
    const ink=profile ? e.stroke.penColor ?? 0 : 0;
    if(!inks.includes(ink))return null;
    const item=mark(power,spacing,kind,ink);
    if(shape!=null) {
      // Waves, pen by hand, a fade (f across the loop, c from its center), and k for the right width.
      const match=/^(?:w(\d{1,2}))?(?:p(\d{1,5})\.(\d{1,5})\.(\d{1,5}))?(?:(?:f(-?\d{1,7})\.(\d{1,7})\.([0-7])\.([0-2])|c(-?\d{1,6})\.(-?\d{1,6})\.(\d{1,6})\.(\d{1,6})\.([34]))(?:\.(-?\d{1,3})(?:\.(\d{3,4}))?)?)?(?:k(\d{1,4}))?$/.exec(shape);
      const faded=match && (match[5] || match[9]);
      if(!kind || !shape || !match)return null;
      if(match[1]) {
        item.wave=Number(match[1]);
        if(item.wave>63 || !['h','v','line'].includes(kind))return null;
      }
      if(match[2]) {
        const [seed,offset,span]=match.slice(2,5).map(Number);
        if(seed>65535 || offset+Math.abs(dy)>span || span>=65536)return null;
        item.hand={seed,offset,span};
      }
      if(faded) {
        const [from,span,dir,mode,x,y,rx,ry,round,bias,scale]=match.slice(5,16).map(n=>n==null?undefined:Number(n));
        item.fade=match[5]?{from,span,dir,mode}:{x,y,rx,ry,mode:round};
        if(span<1 || rx<1 || ry<1)return null;
        if(bias!=null) {
          if(Math.abs(bias)>240 || item.wave!=null)return null;
          item.fade.bias=bias;
          if(scale!=null) {
            if(scale<896 || scale>1152 || item.hand)return null;
            item.fade.scale=scale;
          }
        }
      }
      if(match[16]) {
        item.even=Number(match[16]);
        // A thin line has no fade, and the pressure pen is for a line that changes its width.
        if(item.even>1023 || item.fade?.bias!=null || (isPressed(item)?!item.hand && !item.fade:item.fade))return null;
      }
      if(e.stroke.penType!==(isPressed(item)?1:10))return null;
    }
    return {e,uid,dy,value:item};
  }

  // At open, judge every stroke on its own and by its native position (the
  // user may have moved a selection). Note can also resize, recolour or copy
  // tone, or put it on another layer. Strokes that no longer fit their tag
  // stay on the page as ordinary ink. They must not lock the others.
  async function survey(s,owned,stopped) {
    const fits=[],uses=new Map();
    await chunks(owned,async group=>{
      if(stopped())throw Error('Closed while reading strokes.');
      const parsed=group.map(e=>parse(s,e)).filter(Boolean);
      const places=await positions(s,parsed);
      parsed.forEach((item,i)=>{
        uses.set(item.uid,(uses.get(item.uid) || 0)+1);
        if(places[i])fits.push({...item,...places[i]});
      });
    });
    s.layer=fits.length ? await homeOf(s,fits) : null;
    const kept=fits.filter(({e})=>e.layerNum===s.layer);
    // A pasted copy shares the tag of its original, so later reads tell those
    // apart by position. Strokes that were left out are known by their tag.
    s.twins=new Set([...uses.keys()].filter(uid=>uses.get(uid)>1));
    s.loose=new Set(kept.filter(({off})=>off).map(({uid})=>uid));
    s.foreign=new Set(uses.keys());
    for(const {uid} of kept)s.foreign.delete(uid);
    s.skipped=owned.length-kept.length;
    return kept;
  }
  // Tone belongs on the layer with our name, never on one that the user draws
  // on. If there is none, it was renamed. Then take the layer that holds most
  // of the strokes.
  async function homeOf(s,fits) {
    const all=await layers(s),count=new Map();
    for(const {e} of fits)count.set(e.layerNum,(count.get(e.layerNum) || 0)+1);
    const named=all.find(l=>l.name===layerName && l.layerId>0 && l.layerId<=3);
    const id=named?.layerId ?? [...count.keys()].reduce((a,b)=>count.get(b)>count.get(a)?b:a);
    if(!all.some(l=>l.layerId===id && l.isVisible))throw Error('Show the layer named '+layerName+'.');
    return id;
  }

  // Later reads recognize the same strokes by their private tags, never by
  // layer alone. Tone that appeared or changed layer since is a conflict.
  // Tone that vanished or changed style fails the comparison of the page.
  async function recall(s,owned) {
    const found=[],copies=[],seen=new Set();
    for(const e of owned) {
      const item=parse(s,e);
      if(!item)continue;
      const {uid,dy}=item,home=e.layerNum===s.layer;
      if(s.twins.has(uid)) {
        if(home){copies.push(item);found.push(item);}
      } else if(!s.foreign.has(uid)) {
        item.key=s.ids.get(uid);
        if(item.key==null || rise(item.key)!==dy || seen.has(uid) || !home)throw Error(conflict);
        seen.add(uid);
        found.push(item);
      }
    }
    await chunks(copies,async group=>{
      const places=await positions(s,group);
      group.forEach((item,i)=>Object.assign(item,places[i]));
    });
    return found.filter(({key})=>key!=null);
  }

  // The strokes on the page that carry our tag, and the handles to give back.
  async function fetch(s) {
    const reply=await ask('read',s.file,s.page,prefix);
    if(reply) {
      const {tags,marks}=checked(reply,'Read strokes');
      let i=0;
      const owned=tags.map(userData=>{
        const [numInPage,layerNum,type,penType,penColor,count]=marks.slice(i,i+=6),points=[];
        for(const end=i+2*count;i<end;i+=2)points.push({x:marks[i],y:marks[i+1]});
        return {numInPage,layerNum,type,userData,stroke:{penType,penColor,points}};
      });
      // Every stroke has points. Without them all tone would look like tone
      // that was changed in Note, so have the SDK take a look.
      if(owned.every(({type,stroke})=>type!==strokeType || stroke.points.length))return {all:[],owned};
      native=null;
    }
    const all=checked(await files.getElements(s.page,s.file),'Read strokes');
    return {all,owned:all.filter(e=>typeof e.userData==='string' && e.userData.startsWith(prefix))};
  }
  async function read(s,recognize,visit) {
    const {all,owned}=await fetch(s);
    try {
      const dots=new Map(),records=new Map(),ids=new Map();
      for(const item of await recognize(owned)) {
        const {uid,key,value}=item,stack=records.get(key);
        if(!s.twins.has(uid))ids.set(uid,key);
        // Copies can end up on top of each other. They count as one mark,
        // the widest, and are erased or replaced together.
        if(stack)stack.push(item);
        else records.set(key,[item]);
        if(!stack || widthOf(value)>widthOf(dots.get(key)))dots.set(key,value);
      }
      return await visit({dots,records,ids});
    } finally {recycle(all);}
  }

  // The number of every element on the page, whoever drew it, for the price
  // of one call. Null when the host cannot tell.
  async function numbers(s) {
    try {
      const {success,result}=await ask('numbers',s.file,s.page) ?? await files.getElementNumList(s.file,s.page);
      return success && Array.isArray(result) ? result : null;
    } catch {return null;}
  }

  async function open() {
    await permission('READ','Allow file access to read this page.');
    await permission('WRITE','Allow file edits to save tone strokes.');
    if(bridge)await bridge.openFolder(await manager.getPluginDirPath());
    const s=await here();
    await save(s);
    s.stamp=await stamp(s);
    s.size=checked(await files.getPageSize(s.file,s.page),'Read page size');
    const {width,height}=s.size;
    if(![width,height].every(n=>Number.isInteger(n) && n>0 && n<65536) || width*height>10000000)
      throw Error('Unsupported page size for Nomad or Manta.');
    // Say so before anyone draws. New tone would be saved out of sight.
    if((await layers(s)).some(l=>l.name===layerName && l.isVisible===false))
      throw Error('Show the layer named '+layerName+'.');
    return s;
  }
  // Which numbers the strokes of each mark have, to find them without a read.
  const hold=records=>new Map([...records].map(([key,list])=>
    [key,list.map(({uid,e})=>({uid,num:e.numInPage}))]));
  // The tool is often closed for a look at the page and opened again. If the
  // note is still the same, take over what the last session knew. Note may have
  // loaded it anew, so make sure that it did not number the strokes again.
  async function recover(s) {
    const old=last;
    if(!old?.held || old.interrupted || !s.stamp || s.stamp!==old.stamp ||
       s.file!==old.file || s.page!==old.page || !sameNumbers(await numbers(s),old.numbers))return false;
    for(const key of ['saved','ids','held','numbers','twins','loose','foreign','skipped','layer'])s[key]=old[key];
    old.held=null;
    return true;
  }
  // Read the tone that is already there. A full page takes Note seconds, so
  // the caller can show the page and accept the pen before it.
  async function scan(s,stopped=()=>false) {
    if(!await recover(s)) {
      await read(s,owned=>survey(s,owned,stopped),({dots,records,ids})=>{
        s.saved=dots;
        s.ids=ids;
        s.held=native ? hold(records) : null;
      });
      s.numbers=await numbers(s);
    }
    s.dots=s.saved;
    last=s;
    return s;
  }
  const load=async()=>scan(await open());

  async function preview(s,cache=bridge) {
    // A read-only snapshot of the existing notebook, never inserted into Note.
    await assertPage(s);
    const path=await cache.previewPath(),picture={notePath:s.file,page:s.page,times:1,pngPath:path,type:1};
    try {
      checked(await ask('picture',picture) ?? await files.generateNotePng(picture),'Display page');
      return path;
    } catch(error) {
      await cache.releasePreview(path);
      throw error;
    }
  }

  // How Note keeps a mark. Later reads recognize the stroke by its tag.
  function look(uid,value,key) {
    const spacing=spacingOf(value);
    let userData=prefix+uid+'/'+powerOf(value)+
      (value.kind ? '/'+spacing+'/'+value.kind+'/'+rise(key) : spacing===2 ? '' : '/'+spacing);
    if(curved(value) || value.even!=null)userData+='/';
    if(value.wave!=null)userData+='w'+value.wave;
    if(value.hand) {
      const {seed,offset,span}=value.hand;
      userData+='p'+seed+'.'+offset+'.'+span;
    }
    if(value.fade) {
      const {from,span,dir,x,y,rx,ry,mode,bias,scale}=value.fade;
      userData+=[...(isRound(mode)?['c'+x,y,rx,ry]:['f'+from,span,dir]),mode].join('.');
      if(bias!=null)userData+='.'+bias;
      if(scale!=null)userData+='.'+scale;
    }
    if(value.even!=null)userData+='k'+value.even;
    return {userData,thickness:thickness(value),penType:isPressed(value)?1:10,penColor:inkOf(value)};
  }
  function shape(value,key) {
    const a=location(key),b=endPoint(key);
    return curved(value) ? course(a,b,value) : {points:[a,b],pressures:[2048,2048]};
  }
  function style(e,uid,value,key) {
    const {userData,thickness:width,penType,penColor}=look(uid,value,key);
    Object.assign(e,{userData,thickness:width});
    Object.assign(e.stroke,{penType,penColor});
  }
  async function insert(s,keys,target) {
    const handles=[];
    try {
      const elements=await parallel(keys,async key=>{
        const e=checked(await comm.createElement(strokeType),'Create stroke');
        handles.push(e);
        const uid=newId();
        s.ids.set(uid,key);
        e.pageNum=s.page;
        e.layerNum=s.layer;
        const value=target.get(key);
        style(e,uid,value,key);
        const {points,pressures}=shape(value,key);
        for(const [attr,values] of [
          ['points',points],['pressures',pressures],['flagDraw',Array(points.length).fill(true)]
        ]) {
          if(!await e.stroke[attr].setRange(0,values.length-1,values))throw Error('Cannot create stroke · '+attr);
        }
        return e;
      });
      await assertPage(s);
      checked(await comm.insertPageElements(elements,s.page,s.layer),'Insert strokes');
      return elements.map(e=>e.userData);
    } finally {recycle(handles);}
  }
  // Note skips strokes that it no longer holds in memory without an error.
  // The number of elements gives that away, and one sample tells the new
  // strokes from anything else. False means look at the whole page.
  async function landed(s,after,count,tags) {
    if(after?.length!==count)return false;
    if(!tags.size || !orderly)return true;
    let e;
    try {
      e=(await files.getElement(s.file,s.page,after[count-1]))?.result;
      return e?.layerNum===s.layer && tags.has(e.userData);
    } catch {return false;}
    finally {if(e)recycle([e]);}
  }

  // If the SDK stopped between batches, allow replay only of the original
  // transition. A foreign edit to any dot must stop the write.
  function checkVersion(s,actual) {
    if(!s.interrupted) {
      if(!samePage(s.saved,actual))throw Error(conflict);
      return;
    }
    for(const key of new Set([...s.saved.keys(),...actual.keys(),...s.interrupted.keys()])) {
      // A replacement may have stopped between delete and re-insert.
      if(!actual.has(key) && s.replacing?.has(key))continue;
      if(!sameMark(actual.get(key),s.saved.get(key)) && !sameMark(actual.get(key),s.interrupted.get(key)))
        throw Error(conflict);
    }
  }
  // Check actual anchors before editing existing strokes. Never overwrite
  // a lasso move made while the editor is open.
  async function unmoved(s,items) {
    await chunks(items.filter(({off})=>off==null),async group=>{
      const places=await positions(s,group);
      group.forEach(({uid,key},i)=>{
        const now=places[i];
        if(now?.key!==key || (now.off && !s.loose.has(uid)))throw Error(conflict);
      });
    });
  }
  // The page as it is now against the target. A retry can have another target
  // than the attempt before it, and can fail as well, so it starts over from
  // what is on the page by now.
  function compare(s,dots,target) {
    checkVersion(s,dots);
    if(s.interrupted){s.saved=dots;s.replacing=null;}
    return diff(dots,target);
  }
  async function reread(s,target) {
    await read(s,owned=>recall(s,owned),({dots,records,ids})=>{
      if(!samePage(dots,target))throw Error(profile ? 'Some strokes were not saved. Reopen '+layerName+' to check.' :
        'Some dots were not saved. Retry to finish saving.');
      s.ids=ids;
      s.held=native ? hold(records) : null;
    });
  }

  // Take the strokes with these numbers off the page and put one there for each
  // of these marks, in as few calls as they fit in. Gives the ids of the new
  // ones, or nothing if a call failed on this host.
  async function send(s,gone,keys,target,tick) {
    const uids=[];
    if(!keys.length && !gone.length)return uids;
    do {
      const first=!uids.length,start=uids.length,tags=[],marks=[];
      while(uids.length<keys.length && tags.length<nativeStrokes && marks.length<nativeNumbers) {
        const key=keys[uids.length],value=target.get(key),uid=newId();
        const {userData,thickness:width,penType,penColor}=look(uid,value,key),{points,pressures}=shape(value,key);
        const even=pressures.every(p=>p===2048);
        uids.push(uid);
        s.ids.set(uid,key);
        tags.push(userData);
        marks.push(width,penType,penColor,even?points.length:-points.length);
        for(const {x,y} of points)marks.push(x,y);
        if(!even)for(const p of pressures)marks.push(p);
      }
      await assertPage(s);
      const reply=await ask('write',s.page,s.layer,first?gone:[],tags,marks);
      if(!native)return;
      checked(reply,tags.length?'Insert strokes':'Erase tone strokes');
      tick(uids.length-start);
    } while(uids.length<keys.length);
    return uids;
  }
  // The numbers of the strokes that we just sent, or null if it takes a look at
  // the page to tell. When nothing was erased, the last stroke has the number
  // that we expect only if all of them have arrived.
  async function arrived(s,rest,erased,uids,keys) {
    const taken=new Set(rest),count=uids.length,free=[];
    if(orderly && count && !erased) {
      for(let n=1;free.length<count;n++)if(!taken.has(n))free.push(n);
      if(await newest(s,uids[count-1],keys[count-1],free[count-1])) {
        s.numbers=[...rest,...free];
        return free;
      }
    }
    s.numbers=await numbers(s);
    if(s.numbers?.length!==rest.length+count)return null;
    if(!orderly)return [];
    const nums=s.numbers.filter(n=>!taken.has(n));
    if(nums.length!==count)return null;
    return !count || await newest(s,uids[count-1],keys[count-1],nums[count-1]) ? nums : null;
  }
  // Whether the last stroke on the page is this one, with this number and in
  // its place.
  async function newest(s,uid,key,num) {
    let e;
    try {
      e=(await files.getLastElement())?.result;
      const item=e && parse(s,e);
      return item?.uid===uid && e.numInPage===num && (await position(s,e,item.dy,item.value))?.key===key;
    } catch {return false;}
    finally {if(e)recycle([e]);}
  }
  // Swap strokes in as few calls as possible. That needs the numbers of the old
  // ones, which take a read to find unless the note is still as we left it.
  // Nothing means that the SDK has to do it, or to finish it.
  async function swap(s,target,known,before,tick) {
    if(!native)return;
    let edits=diff(s.saved,target),held=known && orderly ? s.held : null;
    if(s.interrupted || !sameNumbers(before,s.numbers) || (!held && edits.count>edits.add.length))
      await read(s,owned=>recall(s,owned),async ({dots,records})=>{
        edits=compare(s,dots,target);
        await unmoved(s,[...edits.change,...edits.remove].flatMap(key=>records.get(key)));
        held=hold(records);
      });
    if(!native)return;
    // A stroke can only get another look by another stroke in its place.
    const {add,change,remove}=edits,old=[...change,...remove],keys=[...change,...add];
    const gone=old.flatMap(key=>held.get(key)).map(({num})=>num).sort((a,b)=>b-a);
    const total=keys.length+remove.length;
    s.interrupted=target;
    s.replacing=new Set(change);
    let left=remove.length;
    const uids=await send(s,gone,keys,target,n=>{tick(n+left,total);left=0;});
    if(!uids)return;
    await save(s);
    s.stamp=await stamp(s);
    const erased=new Set(gone),rest=before?.filter(n=>!erased.has(n));
    const nums=rest && await arrived(s,rest,gone.length,uids,keys);
    if(nums) {
      for(const key of old) {
        for(const {uid} of held.get(key))s.ids.delete(uid);
        held.delete(key);
      }
      if(orderly)keys.forEach((key,i)=>held?.set(key,[{uid:uids[i],num:nums[i]}]));
      s.held=orderly ? held : null;
    } else {
      await reread(s,target);
      // Nothing is missing, so this host numbers new strokes in another order.
      if(s.numbers?.length===rest?.length+uids.length)orderly=false;
    }
    return total;
  }

  // The same through the SDK, which takes a few calls for each stroke.
  async function patch(s,target,before,tick) {
    const tags=new Set();
    let {add,change,remove}=diff(s.saved,target),erased=[];
    let total=add.length,sure=!!before;
    // New ink never touches what lies below it. While the page still holds
    // the elements of the last save, adding tone needs no read at all.
    if(s.interrupted || change.length || remove.length || !before || !sameNumbers(before,s.numbers))
      await read(s,owned=>recall(s,owned),async ({dots,records})=>{
        ({add,change,remove}=compare(s,dots,target));
        // A pen change can shrink the point list. Replace the entire element
        // rather than leaving trailing points in the native range accessor.
        const restyle=[];
        for(const key of change) {
          const old=dots.get(key),next=target.get(key);
          if(records.get(key).length===1 && samePath(old,next))restyle.push(key);
          else {remove.push(key);add.push(key);}
        }
        total=add.length+remove.length+restyle.length;
        await unmoved(s,[...restyle,...remove].flatMap(key=>records.get(key)));
        s.interrupted=target;
        await chunks(restyle,async keys=>{
          const elements=keys.map(key=>{
            const [{uid,e}]=records.get(key);
            style(e,uid,target.get(key),key);
            return e;
          });
          await assertPage(s);
          const changed=checked(await comm.modifyPageElements(elements,s.page,s.layer),'Update strokes');
          if(!Array.isArray(changed))sure=false;
          else if(!elements.every(e=>changed.includes(e.numInPage)))throw Error('Note only updated some strokes.');
          tick(keys.length,total);
        });
        if(remove.length) {
          for(const key of remove)if(target.has(key)) {
            if(!s.replacing)s.replacing=new Set();
            s.replacing.add(key);
          }
          erased=remove.flatMap(key=>records.get(key));
          await assertPage(s);
          checked(await comm.deletePageElements(erased.map(({e})=>e.numInPage).sort((a,b)=>b-a),s.page,s.layer),'Erase tone strokes');
          tick(remove.length,total);
        }
      });
    // The handles of the page are released by now. Note keeps only the new
    // batch in memory, however full the page is.
    s.interrupted=target;
    await chunks(add,async keys=>{
      for(const tag of await insert(s,keys,target))tags.add(tag);
      tick(keys.length,total);
    });
    await save(s);
    const after=before && await numbers(s),count=before?.length-erased.length+add.length;
    if(sure && await landed(s,after,count,tags)) {
      for(const {uid} of erased)s.ids.delete(uid);
    } else {
      await reread(s,target);
      // Only the sample was wrong. This host numbers new strokes in some
      // other order, so go by the count from now on.
      if(sure && after?.length===count)orderly=false;
    }
    s.numbers=after;
    return total;
  }

  async function write(s,target,onProgress=()=>{}) {
    if(!s.interrupted && samePage(s.saved,target))return 0;
    await save(s);
    const kept=!!s.stamp && s.stamp===await stamp(s);
    // Prepare the private Note layer inside the first write transaction, so
    // opening it does not need a second save and layer lookup before reading.
    if(profile && !s.liveNote)await prepareNative(s);
    else await layerFor(s);
    const before=kept && s.stamp ? s.numbers : await numbers(s);
    const known=kept && !!before && sameNumbers(before,s.numbers);
    let done=0;
    const tick=(n,total)=>onProgress(done+=n,total);
    let count=await swap(s,target,known,before,tick);
    if(count===undefined) {
      // The rest has a count of its own.
      done=0;
      count=await patch(s,target,before,tick);
    }
    s.saved=target;
    if(s.liveNote)s.dots=target;
    s.interrupted=null;
    s.replacing=null;
    s.changed=true;
    return count;
  }
  async function prepareNative(s) {
    await layerFor(s);
    await assertPage(s);
    const current=await layers(s);
    const first=current.find(l=>l.layerId>=0 && l.layerId<=3);
    if(first?.isVisible===false)throw Error('Show the layer named '+layerName+'.');
    if(first?.layerId!==s.layer)
      throw Error('Could not move '+layerName+' to the top.');
    s.liveNote=true;
  }
  return {open,scan,load,write,preview,reload,prepareNative,save,assertPage};
}
module.exports={pageStore,PREFIX,batchSize,checked};
