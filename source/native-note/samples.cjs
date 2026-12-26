// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Render samples using the same native stroke geometry as the Note writer.
// Run node native-note/samples.cjs to regenerate the menu atlas and proof.
const fs=require('node:fs');
const {deflateSync,crc32}=require('node:zlib');
const {paintTone}=require('./patterns');
const {levels,spacings,overlay,segmentDistance2}=require('../stroke/dots');
const {fadeOver,fadeSpan}=require('../stroke/hand');

function uint(n) {
  const b=Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(name,bytes) {
  const body=Buffer.concat([Buffer.from(name),bytes]);
  return Buffer.concat([uint(bytes.length),body,uint(crc32(body))]);
}

function sheet(cols,rows,size,thumbnail=false) {
  const width=cols*size,height=rows*size,stride=width+1;
  const data=Buffer.alloc(height*stride,255);
  for(let y=0;y<height;y++)data[y*stride]=0;
  function tile(col,row,pattern,percent,spacing,options={}) {
    const margin=32,edge=size+margin,extent=edge+margin;
    const top=options.fade?margin:0,base=extent-top;
    const path=[{x:top,y:top},{x:base,y:top},{x:base,y:base},{x:top,y:base}];
    const marks=paintTone(new Map(),{width:extent,height:extent},path,{pattern,percent,spacing,...options});
    if(options.ink===254)for(let y=row*size;y<(row+1)*size;y++)
      data.fill(0,y*stride+1+col*size,y*stride+1+(col+1)*size);
    const segments=overlay(new Map(),marks,true);
    for(let i=0;i<segments.length;i+=6) {
      const a={x:segments[i],y:segments[i+1]},b={x:segments[i+3],y:segments[i+4]};
      const r=segments[i+2]/2,ink=segments[i+5];
      const left=Math.max(margin,Math.floor(Math.min(a.x,b.x)-r)),right=Math.min(edge,Math.ceil(Math.max(a.x,b.x)+r));
      const start=Math.max(margin,Math.floor(Math.min(a.y,b.y)-r)),end=Math.min(edge,Math.ceil(Math.max(a.y,b.y)+r));
      for(let y=start;y<end;y++)for(let x=left;x<right;x++) {
        const index=(row*size+y-margin)*stride+1+col*size+x-margin;
        const d2=segmentDistance2(x+0.5,y+0.5,a,b);
        // Only UI thumbnails need subpixel coverage for scaling to dp.
        // The full-size proof stays binary, as does the native preview.
        if(thumbnail) {
          const alpha=Math.max(0,Math.min(1,r+0.5-Math.sqrt(d2)));
          data[index]=Math.round(data[index]*(1-alpha));
        } else if(d2<=r*r)data[index]=ink===254?255:ink;
      }
    }
  }
  function dot(cx,cy,r) {
    for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
      const index=y*stride+1+x,alpha=Math.max(0,Math.min(1,r+0.5-Math.hypot(x+0.5-cx,y+0.5-cy)));
      data[index]=Math.round(data[index]*(1-alpha));
    }
  }
  function save(file) {
    const header=Buffer.concat([uint(width),uint(height),Buffer.from([8,thumbnail?4:0,0,0,0])]);
    let pixels=data;
    if(thumbnail) {
      pixels=Buffer.alloc((width*2+1)*height);
      for(let y=0;y<height;y++)for(let x=0;x<width;x++)
        pixels[y*(width*2+1)+2*x+2]=255-data[y*stride+1+x];
    }
    fs.writeFileSync(file,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
      chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]));
  }
  return {tile,dot,save};
}

// The row order is also used by Sample in ToolMenu.js.
const rows=['dot','grain','cross','cross',...Array(4).fill('line'),...Array(4).fill('wave')];
for(const hand of [false,true]) {
  const menu=sheet(levels.length,rows.length*spacings.length,64,true);
  spacings.forEach((pitch,i)=>rows.forEach((kind,r)=>levels.forEach((p,col)=>
    menu.tile(col,i*rows.length+r,kind,p,pitch,{hand,lineDir:r%4}))));
  menu.save(__dirname+(hand?'/swatches-hand.png':'/swatches.png'));
}

// The kinds of fade in the panel, as a round piece of dots each. They fade to the right, ToolMenu.js
// turns them with the arrow.
for(const [name,mode] of [['none'],['linear',0],['band',1],['band-light',2],['center',3],['center-light',4]]) {
  const icon=sheet(1,1,96,true),middle=48,reach=42,pitch=11;
  const over=fadeSpan([{x:middle-reach,y:middle-reach},{x:middle+reach,y:middle+reach}],0,mode??0);
  for(let row=-4;row<=4;row++)for(let col=-4;col<=4;col++) {
    const x=middle+pitch*(col+(row&1)/2),y=middle+pitch*Math.sqrt(3)/2*row;
    if(Math.hypot(x-middle,y-middle)<reach)icon.dot(x,y,5.9*Math.sqrt(mode==null?0.4:fadeOver(over,0,mode,x,y)));
  }
  icon.save(__dirname+'/icons/fade-'+name+'.png');
}

fs.mkdirSync('dist',{recursive:true});
const version=require('./PluginConfig.json').versionName;
const proof=sheet(5,2,200);
['dot','line','cross','grain','wave'].forEach((pattern,col)=>{
  for(const fade of [false,true])proof.tile(col,+fade,pattern,55,1,{fade,fadeDir:2,lineDir:col===4?0:3});
});
proof.save('dist/Screentone-C-'+version+'-patterns.png');

const pressure=sheet(3,3,220);
['line','cross','wave'].forEach((pattern,col)=>{
  for(const fadeMode of [0,1,2])pressure.tile(col,fadeMode,pattern,55,1,
    {fade:true,fadeMode,fadeDir:0,lineDir:pattern==='cross'?3:0});
});
pressure.save('dist/Screentone-C-'+version+'-pressure.png');
