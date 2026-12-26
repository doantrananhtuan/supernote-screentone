// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
import React from 'react';
import {Image,NativeModules,PixelRatio,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {colorFor} from './guides';
import {inks,levels,spacings} from '../stroke/dots';
import {patterns} from './patterns';
import {isRound} from '../stroke/hand';
import {Preview,Sample,sampleOf} from './Sample';

const css=StyleSheet.create({
  menu:{position:'absolute',top:54,bottom:54,left:6,right:6,alignItems:'flex-start'},
  card:{flexGrow:0,width:'100%',maxHeight:'100%',borderWidth:1,borderColor:'black',
    backgroundColor:'white',borderRadius:8},
  body:{padding:18,gap:24,flexDirection:'row'},
  row:{flexDirection:'row',alignItems:'center'},
  text:{fontSize:14,color:'black'},
  small:{fontSize:12,color:'black'},
  tile:{alignItems:'center',justifyContent:'center',borderRadius:6},
  frame:{position:'absolute',top:-4,left:-4,right:-4,bottom:-4,borderWidth:2,borderColor:'black'},
  halo:{position:'absolute',top:-2,left:-2,right:-2,bottom:-2,borderWidth:2,borderColor:'white'},
  button:{height:44,flexDirection:'row',alignItems:'center',justifyContent:'center',
    gap:8,paddingHorizontal:10,borderRadius:6,borderWidth:1,borderColor:'black'},
  selected:{backgroundColor:'black'},
  white:{color:'white'}
});

const assets={
  fill:require('./icons/fill.png'),scrape:require('./icons/scrape.png'),erase:require('./icons/erase.png'),
  dock:require('./icons/dock.png'),done:require('./icons/done.png'),undo:require('./icons/undo.png'),
  arrow:require('./icons/arrow.png'),swap:require('./icons/swap.png'),chevron:require('./icons/chevron.png'),
  none:require('./icons/fade-none.png'),linear:require('./icons/fade-linear.png'),
  band:require('./icons/fade-band.png'),bandLight:require('./icons/fade-band-light.png'),
  center:require('./icons/fade-center.png'),centerLight:require('./icons/fade-center-light.png')
};
export function Icon({name,size=22,white=false,rotate=0}) {
  return <Image accessible={false} pointerEvents="none" source={assets[name]} fadeDuration={0}
    style={{width:size,height:size,tintColor:white?'white':'black',transform:[{rotate:rotate+'deg'}]}}/>;
}
export function Brush({mm,color='black',size=mm*1.5+3}) {
  return <View style={{width:size,height:size,borderRadius:size/2,backgroundColor:color}}/>;
}
// Around a sample. Comes after all samples of its row, so that it lies above them.
const Frame=({left,width})=><View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left,width}}>
  <View style={css.halo}/>
  <View style={css.frame}/>
</View>;

// All tones at a glance: a pattern in every row, from light to dark. One tap picks both.
const names=54,line=38;
// Has these samples drawn before the options open.
export function prepareChart(choice) {
  NativeModules.ToneCFiles?.samples?.(patterns.flatMap(([pattern])=>levels.map(percent=>sampleOf({...choice,pattern,percent},line))));
}
function Chart({choice,choose}) {
  // The samples end on whole pixels of the screen, or gaps show between them.
  const [width,setWidth]=React.useState(0),ratio=PixelRatio.get();
  const edge=i=>Math.round(width*ratio*i/levels.length)/ratio,chosen=levels.indexOf(choice.percent);
  return <View style={{gap:6}}>
    <View style={css.row}>
      <Text style={[css.small,{width:names}]}>%</Text>
      {levels.map(n=><Text key={n} style={[css.small,{flex:1,textAlign:'center'},n===choice.percent && {fontWeight:'bold'}]}>{n}</Text>)}
    </View>
    {patterns.map(([pattern,name],row)=>
      <View key={pattern} style={[css.row,{height:line}]}>
        <Text numberOfLines={1} style={[css.text,{width:names},pattern===choice.pattern && {fontWeight:'bold'}]}>{name}</Text>
        <View style={[css.row,{flex:1}]} onLayout={row?undefined:e=>setWidth(e.nativeEvent.layout.width)}>
          {width>0 && levels.map((percent,i)=>
            <Pressable key={percent} accessibilityRole="button" accessibilityLabel={name+' '+percent+'%'}
              accessibilityState={{selected:pattern===choice.pattern && percent===choice.percent}}
              onPress={()=>choose({pattern,percent})} hitSlop={{top:3,bottom:3}}>
              <Sample {...choice} fade={false} pattern={pattern} percent={percent} width={edge(i+1)-edge(i)} size={line}/>
            </Pressable>)}
          {width>0 && pattern===choice.pattern && <Frame left={edge(chosen)} width={edge(chosen+1)-edge(chosen)}/>}
        </View>
      </View>)}
  </View>;
}

// The preview with an arrow on every side. The tone gets lighter toward the arrow that is on. A band
// gets lighter, or darker, to both sides. Fades around the center have no direction.
const directions=['right','down right','down','down left','left','up left','up','up right'];
const box=138,arrow=32,rim=arrow/2+2,shifts=[[1,.5],[1,1],[.5,1],[0,1],[0,.5],[0,0],[.5,0],[1,0]];
function Way({choice,choose,zoom}) {
  const {fade,fadeMode,fadeDir}=choice,straight=fade && !isRound(fadeMode),band=fadeMode>0;
  return <View style={{padding:rim}}>
    <Preview choice={choice} zoom={zoom} style={{width:box,height:box}}/>
    {straight && shifts.map(([x,y],i)=>{
      const selected=i===fadeDir || band && (i+4)%8===fadeDir;
      return <Pressable key={i} accessibilityRole="button" accessibilityLabel={'Fade '+directions[i]} accessibilityState={{selected}}
        onPress={()=>choose({fadeDir:i})} hitSlop={6}
        style={{position:'absolute',left:rim+x*box-arrow/2,top:rim+y*box-arrow/2,width:arrow,height:arrow,borderRadius:arrow/2,
          alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'black',backgroundColor:selected?'black':'white'}}>
        <Icon name="arrow" rotate={i*45} white={selected} size={20}/>
      </Pressable>;
    })}
  </View>;
}

// Four kinds. Swap trades the light and the dark end of all of them.
function Fades({choice,choose}) {
  const {fade,fadeMode,fadeDir}=choice,light=fadeMode===2 || fadeMode===4;
  const kinds=[['No fade','none',null],['One side','linear',0],['Band',light?'bandLight':'band',light?2:1],['Center',light?'centerLight':'center',light?4:3]];
  return <View style={{flex:1,gap:8}}>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:4}}>
      {kinds.map(([name,icon,mode])=>{
        const selected=mode==null?!fade:fade && mode===fadeMode;
        return <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{selected}}
          onPress={()=>choose(mode==null?{fade:false}:{fade:true,fadeMode:mode})}
          style={[css.tile,{width:'48.5%',height:64,gap:3},selected && css.selected]}>
          <Icon name={icon} size={38} white={selected} rotate={mode==null || isRound(mode)?0:fadeDir*45}/>
          <Text numberOfLines={1} style={[css.small,selected && css.white]}>{name}</Text>
        </Pressable>;
      })}
    </View>
    {fade && <Pressable accessibilityRole="button" accessibilityLabel="Swap light and dark" style={[css.button,{height:40}]}
      onPress={()=>choose(fadeMode?{fadeMode:[0,2,1,4,3][fadeMode]}:{fadeDir:(fadeDir+4)%8})}>
      <Icon name="swap" size={20}/><Text style={css.text}>Swap light and dark</Text>
    </Pressable>}
  </View>;
}

// What is set once and then rarely. The button tells what is on.
const inkNames=['Black','Dark gray','Light gray','White'];
// Keep SDK ink codes and saved choices independent of display order.
const palette=inks.map((ink,i)=>({ink,name:inkNames[i]}));
const axisNames=['Horizontal','Falling','Vertical','Rising'];
function Group({title,value,children}) {
  return <View style={{gap:8}}>
    <Text style={css.small}><Text style={{fontWeight:'bold'}}>{title}</Text>{'  '+value}</Text>
    <View style={[css.row,{gap:12}]}>{children}</View>
  </View>;
}
function Swatch({label,selected,onPress,children}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}} onPress={onPress}
    hitSlop={{top:4,bottom:4,left:6,right:6}} style={{width:36,height:36,borderWidth:1,borderColor:'black'}}>
    {children}{selected && <View pointerEvents="none" style={[css.frame,{top:-5,left:-5,right:-5,bottom:-5}]}/>}
  </Pressable>;
}
function Details({choice,choose,style}) {
  const {pattern,percent,lineDir,hand,spacing,ink}=choice,cross=pattern==='cross',lines=cross || pattern==='line' || pattern==='wave';
  const angles=cross?['Upright','Slanted']:axisNames,angle=cross?lineDir%2:lineDir;
  const mid=Math.max(17,Math.min(35,percent)),sample=over=><Sample {...choice} fade={false} percent={mid} size={34} {...over}/>;
  return <View style={[{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignContent:'flex-start',rowGap:16},style]}>
    <Group title="Size" value={spacing+' mm'}>{spacings.map(n=>
      <Swatch key={n} label={'Spacing '+n+' mm'} selected={n===spacing} onPress={()=>choose({spacing:n})}>{sample({spacing:n})}</Swatch>)}</Group>
    <Group title="Ink" value={inkNames[inks.indexOf(ink)]}>{palette.map(({ink:code,name})=>
      <Swatch key={code} label={'Ink '+name} selected={code===ink} onPress={()=>choose({ink:code})}>
        <View style={{flex:1,backgroundColor:colorFor(code)}}/></Swatch>)}</Group>
    <Group title="Noise" value={hand?'On':'Off'}>{[false,true].map(on=>
      <Swatch key={String(on)} label={on?'Noise on':'Noise off'} selected={hand===on} onPress={()=>choose({hand:on})}>{sample({hand:on})}</Swatch>)}</Group>
    {lines && <Group title="Angle" value={angles[angle]}>{angles.map((name,dir)=>
      <Swatch key={name} label={name} selected={dir===angle}
        onPress={()=>choose({lineDir:cross?lineDir&2|dir:dir})}>{sample({lineDir:dir})}</Swatch>)}</Group>}
  </View>;
}

// Changes the tone that is on in the toolbar. Stays open while the choices are made. Closing it is up
// to the page around it. A low window has the details beside the rest, so that nothing has to scroll.
let wasOpen=false;
export function ToolMenu({choice,choose,bottom,low,zoom}) {
  const [more,setMore]=React.useState(wasOpen);
  const {spacing,ink,hand}=choice,beside=more && low;
  const details=more && <Details choice={choice} choose={choose} style={beside && {width:180}}/>;
  return <View pointerEvents="box-none" style={[css.menu,{justifyContent:bottom?'flex-end':'flex-start'}]}>
    <ScrollView style={[css.card,{maxWidth:beside?626:420}]} bounces={false}>
      <View style={css.body}>
        <View style={{flex:1,gap:18}}>
          <Chart choice={choice} choose={choose}/>
          <View style={{flexDirection:'row',gap:14}}>
            <Way choice={choice} choose={choose} zoom={zoom}/>
            <Fades choice={choice} choose={choose}/>
          </View>
          {!beside && details}
          <Pressable accessibilityRole="button" accessibilityLabel={more?'Less':'More'} onPress={()=>setMore(wasOpen=!more)}
            style={[css.row,{justifyContent:'space-between',height:30}]} hitSlop={{top:8,bottom:12}}>
            <Text style={css.text}>{more?'Less':'More'}</Text>
            <View style={[css.row,{gap:12}]}>
              {!more && <Text style={css.small}>{[spacing+' mm',inkNames[inks.indexOf(ink)],hand && 'Noise'].filter(Boolean).join('  ·  ')}</Text>}
              <Icon name="chevron" size={16} rotate={low?more?90:-90:more?180:0}/>
            </View>
          </Pressable>
        </View>
        {beside && details}
      </View>
    </ScrollView>
  </View>;
}
