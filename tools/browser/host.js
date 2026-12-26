// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
import {host} from '../../source/stroke/mock.cjs';
import {Pen} from './pen';
const [w,h]=window.pageSize ?? [1404,1872];
const env=host(w,h,'Tone C'),{state}=env;
state.elements=[];
window.mock=env;
window.fakeSdk={Element:{TYPE_STROKE:0},NativePluginManager:{},PluginManager:{...env.manager,registerButton:async()=>true,registerButtonListener:()=>({remove(){}})},
  PluginCommAPI:env.comm,PluginFileAPI:env.files,PluginNoteAPI:env.note};
window.remembered=[];
window.fakeModules={ToneCFiles:{...env.bridge,settings:async()=>window.settings,remember:(...a)=>window.remembered.push(a)},ToneCStrokes:env.strokes};
// What the page holds, as Note paints it.
window.pagePicture=()=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const p=c.getContext('2d'),pen=new Pen(w,h);
  for(const {thickness,stroke:{points,pressures,penType,penColor}} of state.elements)pen.stroke(points,pressures,thickness,penType===1,penColor);
  p.putImageData(pen.picture(),0,0);
  p.globalCompositeOperation='destination-over';p.fillStyle='white';p.fillRect(0,0,w,h);
  return c.toDataURL();
};
