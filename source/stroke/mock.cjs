// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Test double for the Note plugin SDK. Stored strokes have plain point lists,
// whereas live handles expose only the SDK's range accessors.
const assert=require('node:assert/strict');
const {pageStore}=require('./page');

function host(width=1404,height=1872,layerName='Tone S') {
  const ok=result=>({success:true,result});
  const clone=structuredClone;
  const state={page:0,file:'/Note/Sketch.note',live:new Set(),closed:false,get next(){return numbers().next().value;},
    layers:[{layerId:1,name:'Tone',isVisible:true},{layerId:0,name:'Main',isVisible:true,isCurrentLayer:true}],
    elements:[{type:0,layerNum:0,userData:'',numInPage:1,stroke:{points:[{x:3,y:5}]}},
      {type:200,layerNum:1,userData:'screentone/1:old',numInPage:2,picture:{picturePath:'old.png'}}],
    writes:[],grants:new Set(),previews:0,serial:0,ignored:false};
  // Note lists a new element last and gives it the lowest number that is free.
  function* numbers() {
    const taken=new Set(state.elements.map(e=>e.numInPage));
    for(let n=1;;n++)if(!taken.has(n))yield n;
  }
  const data=new WeakMap();
  function wrap(item) {
    const e=clone(item);
    e.uuid='uuid'+(++state.serial);
    state.live.add(e.uuid);
    if(e.type===0){
      const arrays={};
      data.set(e,arrays);
      for(const key of ['points','pressures','flagDraw']){
        arrays[key]=e.stroke[key]||[];
        e.stroke[key]={
          size(){assert.ok(state.live.has(e.uuid));return arrays[key].length;},
          getRange(i,count){assert.ok(state.live.has(e.uuid));return clone(arrays[key].slice(i,i+count));},
          setRange(i,j,values){
            assert.ok(state.live.has(e.uuid));assert.equal(i,0);assert.equal(j,values.length-1);
            if(state.badPoint===key)throw Error('Point data rejected');
            arrays[key]=clone(values);return true;
          }
        };
      }
    }
    return e;
  }
  function unpack(e){
    assert.ok(state.live.has(e.uuid));assert.equal(e.type,0);assert.ok(!e.picture);
    const {uuid,stroke,...fields}=e;
    return clone({...fields,stroke:{...stroke,...data.get(e)}});
  }
  function record(op,page,layer,count) {
    assert.equal(page,state.page);
    assert.equal(layer,state.layers.find(l=>l.name===layerName).layerId);
    state.writes.push([op,count]);
  }
  const comm={
    getCurrentFilePath:()=>ok(state.file),getCurrentPageNum:()=>ok(state.page),
    reloadFile:()=>ok(true),
    createElement(type){assert.equal(type,0);return ok(wrap({type,stroke:{},numInPage:1}));},
    recycleElement(uuid){assert.ok(state.live.delete(uuid));},
    insertPageElements(list,page,layer){
      record('add',page,layer,list.length);
      if(state.failBatch===state.writes.length)throw Error('Batch rejected');
      const free=numbers();
      for(const e of list){
        if(state.ignoreOne){state.ignoreOne=false; continue;}
        state.elements.push({...unpack(e),numInPage:free.next().value});
      }
      return ok(true);
    },
    modifyPageElements(list,page,layer){
      record('change',page,layer,list.length);
      for(const e of list){
        const index=state.elements.findIndex(old=>old.numInPage===e.numInPage);
        assert.ok(index>=0 && state.elements[index].layerNum===layer);
        state.elements[index]=unpack(e);
      }
      return ok(list.map(e=>e.numInPage));
    },
    deletePageElements(nums,page,layer){
      if(layer===0 && layerName==='Tone C') {
        assert.equal(page,state.page);
        assert.ok(nums.every(n=>n>2 && state.elements.some(e=>e.numInPage===n && e.type===0 && !e.userData)));
        state.writes.push(['clear',nums.length]);
      } else record('remove',page,layer,nums.length);
      state.elements=state.elements.filter(e=>{
        if(!nums.includes(e.numInPage))return true;
        assert.equal(e.layerNum,layer);
        return false;
      });
      return ok(true);
    },
    setLassoBoxState(value){assert.equal(value,2);state.dismissed=true;return ok(true);}
  };
  const manager={
    init(){},registerButton(){},registerButtonListener(){},
    registerEventListener(name,order,listener){
      assert.equal(name,'event_pen_up');assert.equal(order,1);assert.ok(!state.pen);
      state.pen=listener.onMsg;
      return {remove(){state.pen=null;}};
    },
    registerMotionListener(order,listener){
      assert.equal(order,1);assert.ok(!state.motion);
      state.motion=listener.onMsg;
      return {remove(){state.motion=null;}};
    },
    hasPermission:name=>state.grants.has(name)?1:0,
    requestPermission(name){if(state.denied)return 0;state.grants.add(name);return 1;},
    getPluginDirPath:()=>'/plugin',closePluginView(){state.closed=true;}
  };
  const files={
    getPageSize:()=>ok({width,height}),
    getLayers:()=>ok(clone(state.layers)),
    insertLayer(f,p,l){state.layers.push(clone(l));return ok(true);},
    sortLayers(f,p,ids){state.layers=ids.map(id=>state.layers.find(l=>l.layerId===id));return ok(true);},
    getElements:()=>ok(state.elements.map(wrap)),
    getElementNumList:()=>ok(state.elements.map(e=>e.numInPage)),
    getElement(f,p,num){
      const e=state.elements.find(item=>item.numInPage===num);
      return ok(e?wrap(e):null);
    },
    getLastElement:()=>ok(state.elements.length?wrap(state.elements.at(-1)):null),
    generateNotePng:()=>ok(true)
  };
  const bridge={openFolder(){},settings:()=>({percent:35,size:5}),remember(){},
    previewPath:()=>'/preview/'+(++state.previews)+'.png',releasePreview:async()=>true,
    paper:async(path,marks)=>{state.paper={path,marks};}};
  // The file changes with a save, and only if the page has changed since.
  const note={saveCurrentNote(){state.saved=JSON.stringify([state.layers,state.elements]);return ok(true);}};
  // ToneStrokes, which needs no handles.
  const strokes={
    async stamp(file){assert.equal(file,state.file);return state.saved;},
    async read(file,page,prefix){
      assert.deepEqual([file,page],[state.file,state.page]);
      const owned=state.elements.filter(e=>e.userData.startsWith(prefix));
      return ok({tags:owned.map(e=>e.userData),marks:owned.flatMap(e=>[e.numInPage,e.layerNum,e.type,
        e.stroke.penType,e.stroke.penColor,e.stroke.points.length,...e.stroke.points.flatMap(p=>[p.x,p.y])])});
    },
    async write(page,layer,remove,tags,marks){
      let i=0;
      const added=tags.map(userData=>{
        const [width,penType,penColor,count]=marks.slice(i,i+=4),points=[];
        for(let n=0;n<Math.abs(count);n++,i+=2)points.push({x:marks[i],y:marks[i+1]});
        const pressures=count<0?marks.slice(i,i-=count):points.map(()=>2048);
        return {type:0,layerNum:layer,pageNum:page,thickness:width,userData,
          stroke:{penType,penColor,points,pressures,flagDraw:points.map(()=>true)}};
      });
      assert.equal(i,marks.length);
      assert.ok([...remove,...marks].every(Number.isInteger));
      record(!remove.length?'add':tags.length?'swap':'remove',page,layer,remove.length+tags.length);
      if(state.failBatch)return {success:false,error:{message:'Batch rejected'}};
      const gone=new Set(remove);
      assert.equal(gone.size,remove.length);
      state.elements=state.elements.filter(e=>{
        if(!gone.delete(e.numInPage))return true;
        assert.equal(e.layerNum,layer);
        return false;
      });
      assert.equal(gone.size,0);
      // The worst case: the old strokes are gone and the new ones never came.
      if(state.badPoint)return {success:false,error:{message:'Point data rejected'}};
      const free=numbers();
      for(const e of added){
        if(state.ignoreOne){state.ignoreOne=false; continue;}
        state.elements.push({...e,numInPage:free.next().value});
      }
      return ok(true);
    }
  };
  // A tool that gets no answer carries on through the SDK. Keep the reason for the test.
  for(const [name,call] of Object.entries(strokes))strokes[name]=async(...args)=>{
    try {return await call(...args);}
    catch(error) {state.fault=error;throw error;}
  };
  // The same calls to Note as the SDK's, which a test may have replaced. Note reports trouble in its answer.
  const pass=call=>async(...args)=>{
    try {return await call(...args);}
    catch({message}) {return {success:false,error:{message}};}
  };
  Object.assign(strokes,{save:pass(()=>note.saveCurrentNote()),numbers:pass((...args)=>files.getElementNumList(...args)),
    picture:pass((...args)=>files.generateNotePng(...args))});
  const deps={comm,manager,files,note,bridge,strokeType:0};
  return {state,store:pageStore(deps),wrap,...deps,strokes};
}
module.exports={host};
