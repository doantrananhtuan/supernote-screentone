// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// node shot.cjs name '{"settings":{...}}' [steps as JSON]
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs');
const [name,opts='{}',steps='[]']=process.argv.slice(2),o=JSON.parse(opts);
const settings={mode:'fill',percent:55,spacing:1,pattern:'dot',mm:5,ink:0,hand:false,fade:true,fadeMode:0,fadeDir:6,lineDir:3,...o.settings};
(async()=>{
  const server=http.createServer((q,r)=>{const f=q.url==='/'?'index.html':q.url.slice(1);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}
    r.setHeader('content-type',f.endsWith('.js')?'text/javascript':'text/html');r.end(fs.readFileSync(f));}).listen(0);
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:o.view ?? {width:749,height:998},deviceScaleFactor:o.scale ?? 1.875});
  page.on('pageerror',e=>console.log('page error',e.message));page.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,300));});
  await page.addInitScript(({settings,extra})=>{window.settings=settings;Object.assign(window,extra);},{settings,extra:o.window ?? {}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForTimeout(500);
  const box=async label=>(await page.getByLabel(label,{exact:true}).first().boundingBox());
  for(const [op,...a] of JSON.parse(steps)) {
    if(op==='tap')await page.getByLabel(a[0],{exact:true}).first().click();
    else if(op==='click')await page.mouse.click(...a);
    else if(op==='pen'){await page.keyboard.down('Shift');await page.mouse.move(a[0][0],a[0][1]);await page.mouse.down();for(const p of a.slice(1))await page.mouse.move(...p);await page.mouse.up();await page.keyboard.up('Shift');}
    else if(op==='wait')await page.waitForTimeout(a[0]);
    else if(op==='is')console.log(a[0],await page.getByLabel(a[0],{exact:true}).count()>0);
    else if(op==='box')console.log(a[0],await box(a[0]));
    else if(op==='eval')console.log(JSON.stringify(await page.evaluate(a[0])));
    else if(op==='shot')await page.screenshot({path:a[0]+'.png'});
    await page.waitForTimeout(60);
  }
  await page.screenshot({path:name+'.png'});
  await browser.close();server.close();
})().catch(e=>{console.error(e.message.slice(0,600));process.exit(1);});
