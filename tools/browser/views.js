// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// The two Android views of the plugin, for the browser.
import React from 'react';
import {View} from 'react-native-web';
import {DeviceEventEmitter} from 'react-native';
import {paintTone} from '../../source/native-note/patterns';
import {overlay} from '../../source/stroke/dots';
import {Pen} from './pen';
const none=new Map(),full={position:'absolute',left:0,top:0,width:'100%',height:'100%'};
export function MarksView({marks,look,style}) {
  const ref=React.useRef(null);
  React.useLayoutEffect(()=>{
    const el=ref.current;
    let pen,beyond=0;
    if(look) {
      const m=Math.max(0,look.margin),z=look.zoom,size=n=>Math.floor(n*devicePixelRatio/z)+2*beyond;
      beyond=Math.max(0,-look.margin);
      const w=size(el.offsetWidth),h=size(el.offsetHeight);
      if(w<=2*m || h<=2*m)return;
      pen=new Pen(w,h);
      pen.marks(overlay(none,paintTone(none,{width:w,height:h},[{x:m,y:m},{x:w-m,y:m},{x:w-m,y:h-m},{x:m,y:h-m}],look),true,undefined,{compact:true}));
      el.width=w-2*beyond;el.height=h-2*beyond;
    } else {
      if(!(marks?.length>2)){el.width=1;el.height=1;return;}
      pen=new Pen(marks[0],marks[1]);
      pen.marks(marks,2);
      el.width=marks[0];el.height=marks[1];
    }
    el.getContext('2d').putImageData(pen.picture(),-beyond,-beyond);
  },[marks,look]);
  return <View style={style} pointerEvents="none"><canvas ref={ref} style={full}/></View>;
}

// With Shift held down the mouse is the pen, without it a finger.
let serial=0;
export function InputView({sheet,style}) {
  const pen=React.useRef(null);
  const point=e=>{const b=e.currentTarget.getBoundingClientRect();return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height];};
  return <View style={style}><div style={{position:'absolute',inset:0,touchAction:'none'}}
    onPointerDown={e=>{if(sheet)pen.current={finger:!e.shiftKey,points:point(e)};}}
    onPointerMove={e=>{if(pen.current)pen.current.points.push(...point(e));}}
    onPointerUp={e=>{const p=pen.current;pen.current=null;if(!p)return;
      if(p.finger)DeviceEventEmitter.emit('tone-c-tap',{session:sheet.session});
      else DeviceEventEmitter.emit('tone-c-lift',{...sheet,points:[...p.points,...point(e)],sequence:++serial});}}/></View>;
}
