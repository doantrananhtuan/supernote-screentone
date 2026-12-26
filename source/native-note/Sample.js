// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
import React,{useMemo} from 'react';
import {Image,PixelRatio,StyleSheet,View} from 'react-native';
import {colorFor} from './guides';
import {levels,spacings} from '../stroke/dots';
import {Marks} from './Surface';

// A large area with this tone, one page pixel to a screen pixel. It shows a cut-out as large as the box.
// Boxes of nearly the same size share a cut-out, whose name tells all of it to the native side. The tone
// goes on beyond it as far as a line or a dot can reach into it.
const drawn=size=>24*Math.ceil(PixelRatio.get()*size/24);
export function sampleOf({pattern,percent,spacing=1,ink=0,hand=false,lineDir=3},size) {
  const side=drawn(size),dir={dot:0,grain:0,cross:lineDir%2}[pattern] ?? lineDir;
  return {name:[pattern,percent,spacing,ink,hand,dir,side].join(' '),side,mode:'fill',pattern,percent,spacing,ink,hand,
    lineDir:dir,fade:false,fadeDir:0,fadeMode:0,zoom:1,margin:-Math.ceil(12*spacing)-(hand?8:0)};
}

// Hosts without native views show a part of the pre-rendered sample sheet instead. Nothing of this is
// written to Note.
export const Sample=React.memo(function Sample({pattern,percent,spacing=1,size=24,width=size,hand=false,ink=0,lineDir=3,fade=false,fadeDir=0,fadeMode=0}) {
  // A fade runs across the box, with little beyond it.
  const look=useMemo(()=>fade?{mode:'fill',pattern,percent,spacing,ink,hand,lineDir,fade,fadeDir,fadeMode,zoom:1,margin:-6}:
    sampleOf({pattern,percent,spacing,ink,hand,lineDir},Math.max(width,size)),
  [pattern,percent,spacing,ink,hand,lineDir,fade,fadeDir,fadeMode,width,size]);
  const row=spacings.indexOf(spacing)*12+({dot:0,grain:1,cross:2+lineDir%2,line:4+lineDir,wave:8+lineDir})[pattern];
  const box={width,height:size,overflow:'hidden',backgroundColor:ink===254?'black':'white'};
  if(Marks)return <Marks pointerEvents="none" style={box} look={look}/>;
  return <View pointerEvents="none" style={box}>
    <Image source={hand?require('./swatches-hand.png'):require('./swatches.png')}
      resizeMethod="scale" fadeDuration={0} resizeMode="stretch"
      style={{position:'absolute',left:-levels.indexOf(percent)*size,top:-row*size,tintColor:colorFor(ink),
        width:levels.length*size,height:spacings.length*12*size}}/>
  </View>;
});

const margin=8;
// A fill with these settings, drawn like the page and in its size. zoom is the number of screen pixels
// for a page pixel.
export const Preview=React.memo(function Preview({choice,zoom=1,style}) {
  const {pattern,percent,spacing,ink,hand,lineDir,fade,fadeDir,fadeMode}=choice;
  const look=useMemo(()=>({mode:'fill',pattern,percent,spacing,ink,hand,lineDir,fade,fadeDir,fadeMode,zoom,margin}),
    [pattern,percent,spacing,ink,hand,lineDir,fade,fadeDir,fadeMode,zoom]);
  return <View accessibilityRole="image" accessibilityLabel="Preview" pointerEvents="none"
    style={[{borderWidth:1,borderRadius:4,borderColor:'black',overflow:'hidden',
      alignItems:'center',justifyContent:'center',backgroundColor:ink===254?'black':'white'},style]}>
    {Marks ? <Marks style={StyleSheet.absoluteFill} look={look}/> : <Sample {...choice} fade={false} size={96}/>}
  </View>;
});
