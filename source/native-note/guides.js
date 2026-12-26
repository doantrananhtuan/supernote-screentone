// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const {levels,spacings,inks}=require('../stroke/dots');

const {isPattern}=require('./patterns');
const sizes=[2,5,10];
const colorFor=ink=>ink===254?'#ffffff':'rgb('+[ink,ink,ink].join(',')+')';
const defaults={ink:0,hand:false,fade:false,fadeMode:0,fadeDir:2,lineDir:3,mode:'fill',pattern:'dot',percent:35,spacing:2,mm:5};
function valid({mode,percent,spacing,mm,pattern="dot",ink=0,hand=false,fade=false,fadeMode=0,fadeDir=2,lineDir=3}) {
  return inks.includes(ink) && typeof hand==='boolean' && typeof fade==='boolean' &&
    [0,1,2,3,4].includes(fadeMode) && Number.isInteger(fadeDir) && fadeDir>=0 && fadeDir<8 &&
    Number.isInteger(lineDir) && lineDir>=0 && lineDir<4 &&
    isPattern(pattern) && (mode==='fill' || mode==='scrape' || mode==='erase') && levels.includes(percent) &&
    spacings.includes(spacing) && sizes.includes(mm);
}

// The look of a tone. The toolbar keeps five of them within reach, a tap takes one and the options
// change the one that is on.
const look=({pattern,percent,spacing,ink,hand,lineDir,fade,fadeMode,fadeDir})=>({pattern,percent,spacing,ink,hand,lineDir,fade,fadeMode,fadeDir});
const starters=[{fade:true},{pattern:'line'},{pattern:'wave',percent:17,lineDir:0},{pattern:'grain',percent:17},{pattern:'cross',percent:55}]
  .map(tone=>look({...defaults,spacing:1,...tone}));
// The first one starts as the tone that an earlier version has left.
function tonesOf(saved,options) {
  let tones=[];
  try {tones=JSON.parse(saved);} catch { /* None yet. */ }
  return starters.map((tone,i)=>{
    const own=tones?.[i];
    return own instanceof Object && valid({...defaults,...own}) ? look({...defaults,...own}) : i?tone:look(options);
  });
}

function restore(prefs) {
  const saved={...defaults,...prefs};
  if(saved.pattern==='fade'){saved.pattern='dot';saved.fade=true;}
  if(saved.spacing===0.5)saved.spacing=0.65;
  return valid(saved) ? {...look(saved),mode:saved.mode,mm:saved.mm} : defaults;
}

// Both input surfaces send fractions of the paper bounds, independent of
// Android pixel density, the toolbar position and any letterboxing.
// Fractional coordinates can miss an exact pixel by a rounding error
// (360 / 1404 * 1404). Preserve genuine subpixel pen positions.
const pageUnit=n=>Math.abs(n-Math.round(n))<1e-9 ? Math.round(n) : n;
function pagePath(points,{width,height}) {
  if(!Array.isArray(points) || !points.length || points.length%2)return null;
  const path=[];
  for(let i=0;i<points.length;i+=2) {
    const x=points[i],y=points[i+1];
    if(!Number.isFinite(x) || !Number.isFinite(y) || x<0 || x>1 || y<0 || y>1)return null;
    path.push({x:pageUnit(x*width),y:pageUnit(y*height)});
  }
  return path;
}

function paperBounds(screen,size) {
  return {
    width:Math.min(screen.width,screen.height*size.width/size.height),
    height:Math.min(screen.height,screen.width*size.height/size.width)
  };
}
module.exports={look,starters,tonesOf,colorFor,sizes,defaults,restore,valid,pagePath,paperBounds};
