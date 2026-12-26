// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {DeviceEventEmitter,Image,StyleSheet,UIManager,View,requireNativeComponent} from 'react-native';
import {paperBounds,colorFor} from './guides';

function component(name) {
  try {return UIManager.getViewManagerConfig(name) ? requireNativeComponent(name) : null;}
  catch {return null;}
}
const Input=component('ToneCInput');
export const Marks=component('ToneCMarks');
export const vectorPreview=!!Marks;
const absolute=StyleSheet.absoluteFill;

const Delta=React.memo(function Delta({data,under,scale}) {
  if(!data?.length)return null;
  if(Marks)return <Marks pointerEvents="none" marks={data} under={under} style={absolute}/>;
  // Bound React work on hosts that expose modules but not native views.
  // Large edits use the fresh Note background after saving.
  if(data.length>2+6*384)return null;
  const dots=[];
  for(let i=2;i<data.length;i+=6){
    const x=data[i],y=data[i+1],d=Math.abs(data[i+2]);
    const dx=data[i+3]-x,dy=data[i+4]-y,length=Math.hypot(dx,dy);
    dots.push(<View key={i} style={{position:'absolute',left:(x+(dx-length-d)/2)*scale,top:(y+(dy-d)/2)*scale,
      transform:[{rotate:Math.atan2(dy,dx)+"rad"}],
      width:(d+length)*scale,height:d*scale,borderRadius:d*scale/2,backgroundColor:colorFor(data[i+5])}}/>);
  }
  return <View pointerEvents="none" style={absolute}>{dots}</View>;
});

function Trace({points,diameter}) {
  const lines=[];
  const stride=Math.max(1,Math.ceil(points.length/70));
  for(let i=0;i<points.length-1;i+=stride) {
    const a=points[i],b=points[Math.min(i+stride,points.length-1)];
    const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
    if(d<1)continue;
    lines.push(<View key={i} style={{position:'absolute',width:d*0.72,height:1,left:a.x+(x-d*0.72)/2,
      top:a.y+y/2,transform:[{rotate:Math.atan2(y,x)+'rad'}],backgroundColor:'black'}}/>);
  }
  const tip=points[points.length-1];
  return <View pointerEvents="none" style={absolute}>{lines}
    {tip && diameter>0 && <View style={{position:'absolute',left:tip.x-diameter/2,top:tip.y-diameter/2,
      width:diameter,height:diameter,borderRadius:diameter/2,borderWidth:1,borderColor:'black'}}/>}
  </View>;
}

// Compatibility path. Keep raw points outside React, redraw only a bounded
// guide, and discard multi-touch gestures instead of connecting two fingers.
function TouchSurface({sheet,onLift,bounds}) {
  const path=useRef(null),last=useRef(0);
  const [trace,setTrace]=useState([]);
  function cancel() {path.current=null;setTrace([]);}
  function sample({nativeEvent:e}) {
    const pen=path.current;
    if(!pen)return;
    if(e.touches?.length>1 || !Number.isFinite(e.locationX) || !Number.isFinite(e.locationY))return cancel();
    const x=Math.min(bounds.width,Math.max(0,e.locationX)),y=Math.min(bounds.height,Math.max(0,e.locationY));
    pen.path.push({x,y});
    pen.points.push(x/bounds.width,y/bounds.height);
    if(Date.now()-last.current>65) {
      last.current=Date.now();
      setTrace(pen.path.slice());
    }
  }
  return <View style={absolute} collapsable={false}
    onStartShouldSetResponder={()=>!!sheet}
    onResponderGrant={e=>{path.current={sheet,points:[],path:[]};sample(e);}}
    onResponderMove={sample} onResponderTerminate={cancel}
    onResponderRelease={e=>{
      sample(e);
      const pen=path.current;
      cancel();
      if(pen)onLift({...pen.sheet,points:pen.points});
    }}>
    <Trace points={trace} diameter={sheet?.mode==='scrape'?sheet.mm*300/25.4*bounds.width/sheet.pageWidth:0}/>
  </View>;
}

export const Surface=React.memo(function Surface({session,size,image,next,marks,under,paper,batches,presented,options,enabled,displayed,onLift,onTap}) {
  const [screen,setScreen]=useState({width:0,height:0});
  const bounds=useMemo(()=>paperBounds(screen,size),[screen,size]);
  const sheet=useMemo(()=>enabled?{session,pageWidth:size.width,pageHeight:size.height,paper,...options}:null,[session,size,paper,options,enabled]);
  useEffect(()=>{
    if(!Input)return;
    const subs=[DeviceEventEmitter.addListener('tone-c-lift',onLift),DeviceEventEmitter.addListener('tone-c-tap',onTap)];
    return ()=>subs.forEach(sub=>sub.remove());
  },[onLift,onTap]);
  // The input view reports taps on the paper by itself.
  return <View style={{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'white'}}
    onStartShouldSetResponder={e=>e.target===e.currentTarget} onResponderRelease={onTap}
    onLayout={e=>setScreen(e.nativeEvent.layout)}>
    {bounds.width>0 && <View style={[bounds,{overflow:'hidden'}]}>
      {[next,image].filter(Boolean).map(path=><Image key={path} source={{uri:'file://'+path}}
        style={absolute} fadeDuration={0} resizeMode="stretch" resizeMethod="scale"
        onLoad={()=>displayed(path)} onError={()=>displayed(path,true)}/>)}
      <Delta data={marks} under={under} scale={bounds.width/size.width}/>
      {batches?.map((batch,i)=><Delta key={'batch'+i} data={batch} scale={bounds.width/size.width}/>)}
      {Input ? <Input key={session} presented={presented} sheet={sheet} style={absolute}/> :
        <TouchSurface key={session+'-'+bounds.width} sheet={sheet} bounds={bounds} onLift={onLift}/>}
    </View>}
  </View>;
});
