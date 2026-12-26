// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// node panel.cjs WIDTH HEIGHT [pageWidth pageHeight] : every choice keeps the options open and changes only the tone that is on.
// Only a tap or a stroke beside them, the tone itself, another tool, Back and Done close them. Nothing is cut off or overlaps.
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict');
const [width,height,pw=1404,ph=1872]=process.argv.slice(2).map(Number),wide=width>=800,slots=width<600?3:5;
(async()=>{
  const server=http.createServer((q,r)=>{const f=q.url==='/'?'index.html':q.url.slice(1);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}
    r.setHeader('content-type',f.endsWith('.js')?'text/javascript':'text/html');r.end(fs.readFileSync(f));}).listen(0);
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1.875});
  let checks=0,fault;
  page.on('pageerror',e=>{fault ??= e;});
  await page.addInitScript(({pageSize})=>{window.pageSize=pageSize;
    window.settings={mode:'fill',percent:55,spacing:1,pattern:'dot',mm:5,ink:0,hand:false,fade:true,fadeMode:0,fadeDir:6,lineDir:3};},{pageSize:[pw,ph]});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForTimeout(500);
  const get=label=>page.getByLabel(label,{exact:true}).first(),has=async label=>await page.getByLabel(label,{exact:true}).count()>0;
  const open=()=>has('Preview'),tap=async label=>{await get(label).click();await page.waitForTimeout(35);};
  const is=async(want,what)=>{assert.equal(await open(),want,width+': '+what);checks++;};
  const pen=async points=>{await page.keyboard.down('Shift');await page.mouse.move(...points[0]);await page.mouse.down();
    for(const p of points.slice(1))await page.mouse.move(...p);await page.mouse.up();await page.keyboard.up('Shift');await page.waitForTimeout(60);};
  const strokes=()=>page.evaluate(()=>window.mock.state.elements.length);
  const names=['mode','percent','spacing','mm','pattern','ink','hand','fadeDir','lineDir','fade','fadeMode','tones','tone'];
  const saved=()=>page.evaluate(names=>{const a=window.remembered.at(-1);return a && Object.fromEntries(names.map((n,i)=>[n,n==='tones'?JSON.parse(a[i]):a[i]]));},names);
  const spot=width>height?[width-60,height-60]:[width/2,height-24];
  // Every text and every button is inside the screen, no text is cut, and no button covers another one.
  const layout=async what=>{
    const bad=await page.evaluate(()=>{
      const out=[],W=innerWidth,H=innerHeight,shown=e=>{const b=e.getBoundingClientRect();return b.width>0 && b.height>0;};
      const scroller=[...document.querySelectorAll('div')].find(e=>getComputedStyle(e).overflowY==='auto' && e.scrollHeight>e.clientHeight+1);
      for(const e of document.querySelectorAll('[dir=auto]'))if(shown(e)){const b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const t=r.getBoundingClientRect();
        if(t.width>b.width+1)out.push('cut: '+e.textContent);if(b.left<-1||b.right>W+1)out.push('outside: '+e.textContent);}
      const all=[...document.querySelectorAll('[role=button]')].filter(shown),list=all.map(e=>[e.getAttribute('aria-label'),e.getBoundingClientRect(),e]);
      for(const [n,b,e] of list)if(b.left<-1||b.right>W+1||!(scroller?.contains(e)) && (b.top<-1||b.bottom>H+1))out.push('button outside: '+n);
      for(let i=0;i<list.length;i++)for(let k=i+1;k<list.length;k++){const [n,a,p]=list[i],[m,b,q]=list[k];
        const over=Math.min(a.right,b.right)-Math.max(a.left,b.left),down=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
        const bar=e=>!e.closest('[data-panel]');
        if(over>1.5 && down>1.5 && !(scroller && (scroller.contains(p)!==scroller.contains(q))))out.push('overlap: '+n+' / '+m);}
      return [...new Set(out)];
    });
    assert.deepEqual(bad,[],width+': '+what);checks++;
  };
  await layout('toolbar');
  if(width<460){await tap('Tone 1');await tap('More');await layout('details');await tap('Less');await tap('Lighten');await layout('Lighten');await tap('Lasso erase');await layout('Erase');await browser.close();server.close();return console.log(width+': layout only');}
  // The tone that is on opens and closes its options, and so does the button of the tool.
  await is(false,'closed at first');
  await tap('Tone 1');await is(true,'the tone that is on opens its options');
  await tap('Tone 1');await is(false,'and closes them');
  await tap('Lasso fill');await is(true,'so does Fill');
  await tap('Lasso fill');await is(false,'and closes them');
  await tap('Tone 2');await is(false,'another tone is taken, and that is all');
  assert.equal((await saved()).tone,1);
  await tap('Tone 2');await is(true,'its options');
  await tap('Tone 3');await is(true,'with the options open the other tone shows its own');
  await layout('options');
  if(await has('More'))await tap('More');
  await is(true,'More');await layout('details');
  // Every choice of every pattern and fade.
  const choices=()=>page.evaluate(()=>[...document.querySelectorAll('[role=button]')].map(e=>e.getAttribute('aria-label')).filter(l=>
    !/^(Lasso fill|Lighten|Lasso erase|Tone \d|Undo|Move toolbar|Done|More|Less)$/.test(l)));
  const seen=new Set();
  for(const [pattern,fade] of [['Dots','No fade'],['Hatch','One side'],['Cross','Band'],['Waves','Center'],['Grain','One side']]) {
    await tap(pattern+' 35%');await tap(fade);
    const now=await saved();
    assert.equal(now.pattern,{Dots:'dot',Hatch:'line',Cross:'cross',Waves:'wave',Grain:'grain'}[pattern]);
    assert.equal(now.percent,35);
    assert.equal(now.fade,fade!=='No fade');
    await layout(pattern+', '+fade);
    const straight=['One side','Band'].includes(fade),lines=['Hatch','Cross','Waves'].includes(pattern),list=await choices();
    assert.equal(list.filter(l=>/^Fade /.test(l)).length,straight?8:0,pattern+': arrows');
    assert.equal(list.includes('Swap light and dark'),fade!=='No fade');
    assert.deepEqual(list.filter(l=>/^(Horizontal|Falling|Vertical|Rising|Upright|Slanted)$/.test(l)),!lines?[]:pattern==='Cross'?['Upright','Slanted']:['Horizontal','Falling','Vertical','Rising']);
    for(const label of list.filter(l=>/^(Fade |Swap|Spacing|Ink|Noise|Horizontal|Falling|Vertical|Rising|Upright|Slanted)/.test(l) || l.startsWith(pattern))) {
      const before=await saved();
      await tap(label);await is(true,pattern+' > '+label);
      const after=await saved();
      // The other tones are as they were, and the one that is on is what was chosen.
      assert.deepEqual(after.tones.filter((_,i)=>i!==after.tone),before.tones.filter((_,i)=>i!==after.tone));
      const {mode,mm,tones,tone,...look}=after;
      assert.deepEqual(tones[tone],look);
      seen.add(label);
    }
    await tap(pattern+' 35%');
  }
  // Light and dark change places, and back.
  for(const [kind,modes] of [['Band',[1,2]],['Center',[3,4]]]) {
    await tap(kind);
    const a=(await saved()).fadeMode;assert(modes.includes(a));
    await tap('Swap light and dark');assert.equal((await saved()).fadeMode,modes[0]+modes[1]-a);
    await tap(kind);assert.equal((await saved()).fadeMode,modes[0]+modes[1]-a,kind+' stays as it is');
    await tap('Swap light and dark');assert.equal((await saved()).fadeMode,a);
  }
  await tap('One side');await tap('Fade right');await tap('Swap light and dark');assert.deepEqual([(await saved()).fadeDir,(await saved()).fadeMode],[4,0]);
  await tap('Move toolbar');await is(true,'moving the toolbar');await layout('toolbar below');
  await tap('Move toolbar');await is(true,'and back');
  await tap('Less');await is(true,'Less');
  // Beside the options.
  await page.mouse.click(...spot);await page.waitForTimeout(60);await is(false,'a finger beside the options');
  await tap('Tone 3');assert(await has('More'),'the details stay closed');
  const n=await strokes();
  await pen([spot,[spot[0]+0.4,spot[1]]]);await is(false,'a tap of the pen');
  await page.waitForTimeout(700);assert.equal(await strokes(),n,'which draws nothing');
  if(width>=700) {
    await tap('Tone 3');
    await pen([spot,[spot[0]+30,spot[1]],[spot[0]+30,spot[1]+20],[spot[0],spot[1]+20]]);await is(false,'a loop of the pen');
    await page.waitForTimeout(900);assert(await strokes()>n,'which is filled');
    await tap('Tone 3');await tap('Undo');await is(true,'Undo keeps them open');
    await page.waitForTimeout(900);assert.equal(await strokes(),n,'undone');
    await tap('Tone 3');
  }
  // The other tools have no options of their own.
  await tap('Tone 3');await tap('Lighten');await is(false,'Lighten');await layout('Lighten');
  for(const mm of [2,5,10]){await tap(`Brush ${mm} mm`);assert.deepEqual([(await saved()).mode,(await saved()).mm],['scrape',mm]);}
  await tap('Lighten');await is(false,'Lighten again');
  await tap('Lasso erase');await is(false,'Erase');assert.equal((await saved()).mode,'erase');await layout('Erase');
  await tap('Lasso fill');await is(false,'back to Fill');assert.equal((await saved()).tone,2);
  await tap('Tone 3');
  await page.evaluate(()=>window.pressBack());await page.waitForTimeout(60);await is(false,'Back');
  await tap('Tone 3');await tap('Done');await page.waitForTimeout(200);await is(false,'Done');
  assert.ifError(fault);
  await browser.close();server.close();
  console.log(width+' x '+height+':',checks,'checks,',seen.size,'choices');
})().catch(e=>{console.error(process.argv.slice(2).join(' '),e.message.slice(0,1200));process.exit(1);});
