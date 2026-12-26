// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {zipSync}=require('fflate');
const metro=require('metro');
const dir='native-note';
const root=path.resolve(__dirname,dir);
const manifest=require(path.join(root,'PluginConfig.json'));

async function build(){
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'screentone-release-'));
  // A release without Java changes can reuse the app.npk of an earlier one.
  // It then needs neither a JDK nor the Android SDK.
  const prebuilt=process.env.NATIVE_PACKAGE;
  const native=prebuilt?path.resolve(prebuilt):path.join(work,'app.npk');
  if(manifest.nativeCodePackage && !prebuilt)
    execFileSync('sh',[path.join(root,'android/build.sh'),native],{stdio:'inherit'});
  const config=await metro.loadConfig({cwd:process.cwd(),maxWorkers:2});
  const bundle=await metro.runBuild(config,{entry:dir+'/index.js',platform:'android',dev:false,minify:true,assets:true});
  const files={
    'PluginConfig.json':fs.readFileSync(path.join(root,'PluginConfig.json')),
    'tone-icon.png':fs.readFileSync(path.join(root,'icons/tone-sheet.png')),
    [manifest.pluginKey+'.bundle']:Buffer.from(bundle.code),
  };
  if(manifest.nativeCodePackage)files['app.npk']=fs.readFileSync(native);
  const cli=path.dirname(require.resolve('@react-native/community-cli-plugin/package.json'));
  const dest=require(path.join(cli,'dist/commands/bundle/getAssetDestPathAndroid.js')).default;
  for(const asset of bundle.assets)asset.scales.forEach((scale,i)=>{files[dest(asset,scale)]=fs.readFileSync(asset.files[i]);});
  const output=path.resolve('dist',manifest.name.replace(/ /g,'-')+'-'+manifest.versionName+'.snplg');
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,zipSync(files));
  console.log(output);
}
build().catch(e=>{console.error(e);process.exitCode=1;});
