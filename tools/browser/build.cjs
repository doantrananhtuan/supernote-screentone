// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const path=require('node:path');
require('esbuild').buildSync({entryPoints:['main.js'],bundle:true,outfile:'out.js',jsx:'automatic',loader:{'.js':'jsx','.png':'dataurl'},
  define:{'process.env.NODE_ENV':'"development"',__DEV__:'true',global:'window'},
  alias:{'react-native':path.resolve('stub-rn.js'),'sn-plugin-lib':path.resolve('stub-sdk.js'),'node:assert/strict':path.resolve('assert.js'),
    react:path.resolve('node_modules/react'),'react-dom':path.resolve('node_modules/react-dom'),'react-native-web':path.resolve('node_modules/react-native-web'),
    '@babel/runtime':path.resolve('node_modules/@babel/runtime')},logLevel:'error'});
