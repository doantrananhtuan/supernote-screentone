// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
import React,{useCallback,useEffect,useState} from 'react';
import {Alert,AppRegistry,BackHandler,Image,NativeModules,PixelRatio,Pressable,StyleSheet,Text,ToastAndroid,View} from 'react-native';
import {Element,NativePluginManager,PluginManager,PluginCommAPI,PluginFileAPI,PluginNoteAPI} from 'sn-plugin-lib';
import {ToolMenu,Brush,Icon,prepareChart} from './ToolMenu';
import {Sample} from './Sample';
import {Surface,vectorPreview} from './Surface';
import {paperBounds,sizes} from './guides';
import {createController} from './controller';
import {registerToolbar} from './toolbar';

const tool=createController({
  manager:PluginManager,comm:PluginCommAPI,files:PluginFileAPI,note:PluginNoteAPI,
  bridge:NativeModules.ToneCFiles,strokes:NativeModules.ToneCStrokes,strokeType:Element.TYPE_STROKE,vectorPreview,
  notify(message,long) {ToastAndroid.show(message,long?ToastAndroid.LONG:ToastAndroid.SHORT);}
});
const css=StyleSheet.create({
  root:{flex:1,backgroundColor:'white'},
  bar:{position:'absolute',left:0,right:0,height:50,backgroundColor:'white',alignItems:'center',
    flexDirection:'row',paddingHorizontal:6,borderColor:'black',gap:6},
  button:{minWidth:44,height:44,flexDirection:'row',gap:6,alignItems:'center',justifyContent:'center',
    paddingHorizontal:9,borderRadius:4},
  text:{color:'black',fontSize:14,fontWeight:'500'},
  status:{flex:1,fontSize:12,color:'black',textAlign:'center'},
  error:{position:'absolute',top:'38%',alignSelf:'center',width:'90%',maxWidth:340,
    padding:16,gap:14,borderWidth:1,borderColor:'black',backgroundColor:'white'}
});
function Button({label,title,icon,rotate,selected,disabled,onPress,children,compact,stack}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label || title}
    accessibilityState={{selected:!!selected,disabled:!!disabled}} disabled={disabled} onPress={onPress}
    style={[css.button,stack && {flexDirection:'column',minWidth:46,paddingHorizontal:3},compact && {minWidth:40,paddingHorizontal:3},(stack || compact) && {gap:stack?0:2},selected && {backgroundColor:'black'},disabled && {opacity:0.4}]}>
    {icon && <Icon name={icon} size={stack?21:23} rotate={rotate} white={selected}/>}
    {children}
    {title && <Text numberOfLines={1} style={[css.text,stack && {fontSize:11},selected && {color:'white'}]}>{title}</Text>}
  </Pressable>;
}

// One of the five tones. A tap takes it, another one opens its options.
function Tone({tone,number,selected,disabled,open,bottom,onPress}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={'Tone '+number} accessibilityState={{selected,disabled,expanded:open}}
    disabled={disabled} onPress={onPress} hitSlop={{left:1,right:1}}
    style={{width:44,height:44,borderRadius:4,alignItems:'center',justifyContent:'center',gap:1,backgroundColor:selected?'black':'white'}}>
    <View style={{borderWidth:1,borderColor:selected?'white':'black'}}><Sample {...tone} width={34} size={selected?25:34}/></View>
    {selected && <Icon name="chevron" size={11} white rotate={open!==bottom?180:0}/>}
  </Pressable>;
}

function Panel() {
  const [state,setState]=useState(tool.snapshot);
  const [room,setRoom]=useState({width:0,height:0});
  // On an upright Nomad the message needs the room of the word Undo.
  const {width}=room,compact=width<660,narrow=width<460,wide=width>=800;
  const [menu,setMenu]=useState(false),[bottom,setBottom]=useState(false),[spare,setSpare]=useState(0);
  // The options stay open until a tap beside them. A stroke of the pen closes them as well and
  // is drawn. If the pen only taps, that is all, even in scrape mode.
  const close=useCallback(()=>setMenu(false),[]);
  const lift=useCallback(event=>{
    close();
    const tap=event.points.every((n,i)=>Math.abs(n-event.points[i%2])<0.002);
    tool.lift(menu && tap ? {...event,points:[]} : event);
  },[menu,close]);
  const exit=useCallback(()=>{
    close();
    const {phase,unsaved}=tool.snapshot();
    if(phase==='error' && unsaved) {
      Alert.alert('Unsaved strokes','Leave Screentone and discard unsaved strokes? Saved strokes will stay on the page.',[
        {text:'Stay',style:'cancel'},{text:'Discard',onPress:()=>tool.stop(true,true)}
      ]);
    } else void tool.stop();
  },[close]);
  useEffect(()=>{
    const unsub=tool.subscribe(setState);
    tool.reopen();
    return ()=>{unsub();void tool.stop(false);};
  },[]);
  useEffect(()=>{
    const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
      if(menu)setMenu(false);else exit();
      return true;
    });
    return ()=>sub.remove();
  },[menu,exit]);

  const {options,tones,tone,session,size,image,next,marks,under,paper,batches,presented,canDraw,canUndo,phase}=state;
  const {spacing,ink,hand,lineDir}=options,shown=!!image;
  useEffect(()=>{if(shown)prepareChart(options);},[shown,spacing,ink,hand,lineDir]);
  const fill=options.mode==='fill';
  const erase=options.mode==='erase';
  // The hint needs a place of its own. Half of it would be of no use.
  const words=fill?'Loop to fill':erase?'Loop to erase':'Brush to lighten',hint=spare>=words.length*6?words:'';
  // The tone that is on opens and closes its options, and so does the button of the active tool.
  function select(mode) {
    setMenu(mode==='fill' && fill && !menu);
    if(mode!==options.mode)tool.choose({mode});
  }
  function take(i) {
    if(i===tone)setMenu(!menu);
    else tool.pick(i);
  }
  return <View style={css.root} onLayout={e=>setRoom(e.nativeEvent.layout)}>
    {phase==='loading' && !image && <View style={{flex:1,alignItems:'center',justifyContent:'center'}}>
      <Text style={css.text}>{state.message}</Text>
    </View>}
    {image && <Surface session={session} size={size} image={image} next={next} marks={marks} under={under} paper={paper}
      batches={batches} presented={presented} options={options} enabled={canDraw} displayed={tool.displayed} onLift={lift} onTap={close}/>}
    <View style={[css.bar,narrow && {gap:2},bottom?{bottom:0,borderTopWidth:1}:{top:0,borderBottomWidth:1}]}>
      {['fill','scrape','erase'].map((mode,i)=>
        <Button key={mode} icon={mode} title={['Fill','Lighten','Erase'][i]}
          label={['Lasso fill','Lighten','Lasso erase'][i]} compact={narrow} stack={!wide}
          selected={options.mode===mode} disabled={!canDraw} onPress={()=>select(mode)}/>)}
      {!erase && <View style={{width:1,height:26,backgroundColor:'black'}}/>}
      {fill && <View style={{flexDirection:'row',gap:4}}>
        {(narrow?[tone]:width<600?[0,1,Math.max(2,tone)]:[0,1,2,3,4]).map(i=><Tone key={i} tone={tones[i]} number={i+1} selected={i===tone}
          disabled={!canDraw} open={menu} bottom={bottom} onPress={()=>take(i)}/>)}
      </View>}
      {options.mode==='scrape' && sizes.map(mm=><Button key={mm} label={'Brush '+mm+' mm'} compact disabled={!canDraw}
        selected={mm===options.mm} onPress={()=>tool.choose({mm})}>
        <Brush mm={mm} color={mm===options.mm?'white':'black'}/>
      </Button>)}
      <Text style={css.status} numberOfLines={2} onPress={close}
        onLayout={e=>setSpare(e.nativeEvent.layout.width)}>{phase==='closing'?'Closing…':
        phase==='error'||(phase==='loading'&&!image)?'':state.message || hint}</Text>
      <Button icon="undo" label="Undo" title={wide?'Undo':null} compact={compact} disabled={!canUndo} onPress={tool.undo}/>
      <Button icon="dock" rotate={bottom?180:0} label="Move toolbar" compact onPress={()=>setBottom(!bottom)}/>
      <Button icon="done" compact={compact} title={narrow?null:'Done'} label="Done" onPress={exit} disabled={phase==='closing'}/>
    </View>
    {menu && fill && canDraw && <ToolMenu choice={options} bottom={bottom} low={room.height<800} choose={tool.choose}
      zoom={paperBounds(room,size).width*PixelRatio.get()/size.width || 1}/>}
    {phase==='error' && <View style={css.error}>
      <Text accessibilityLiveRegion="polite" style={css.text}>{state.message}</Text>
      <View style={{flexDirection:'row',justifyContent:'space-between'}}>
        <Button title="Close" onPress={exit}/>
        {state.retryable && <Button title={state.unsaved?'Retry save':'Try again'} selected onPress={tool.retry}/>}
      </View>
    </View>}
  </View>;
}

AppRegistry.registerComponent('ScreentoneC',()=>Panel);
PluginManager.init();
const icons={
  off:Image.resolveAssetSource(require('./icons/tone-sheet.png')).uri,
  fill:Image.resolveAssetSource(require('./icons/tone-fill.png')).uri,
  scrape:Image.resolveAssetSource(require('./icons/tone-scrape.png')).uri,
  erase:Image.resolveAssetSource(require('./icons/tone-erase.png')).uri
};
registerToolbar(PluginManager,NativePluginManager,icons,tool).catch(error=>{
  console.warn('Screentone',error.message);
  ToastAndroid.show('Cannot open Screentone. Check the plugin settings.',ToastAndroid.LONG);
});
