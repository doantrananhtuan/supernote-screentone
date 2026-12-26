// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// react-native for the browser, plus the parts that react-native-web leaves out.
import React from 'react';
import * as web from 'react-native-web';
export * from 'react-native-web';
const listeners={};
export const DeviceEventEmitter={addListener(name,fn){(listeners[name] ??= new Set()).add(fn);return {remove(){listeners[name].delete(fn);}};},
  emit(name,event){for(const fn of listeners[name] ?? [])fn(event);}};
export const UIManager={getViewManagerConfig:name=>window.noNative?null:({ToneCMarks:1,ToneCInput:1})[name]};
export const ToastAndroid={show(text){(window.toasts ??= []).push(text);},LONG:1,SHORT:0};
export const NativeModules=window.fakeModules;
let back=[];
export const BackHandler={addEventListener(name,fn){back.push(fn);return {remove(){back=back.filter(f=>f!==fn);}};}};
window.pressBack=()=>back.at(-1)?.();
export const PixelRatio={...web.PixelRatio,get:()=>window.devicePixelRatio};
export const AppRegistry={registerComponent(name,get){window.Root=get();}};
// file:// pictures are the page of the mock Note.
export const Image=Object.assign(function Image({source,fadeDuration,resizeMethod,...props}) {
  const uri=source?.uri?.startsWith('file://')?window.pagePicture(source.uri):source;
  return <web.Image source={uri} {...props}/>;
},{resolveAssetSource:x=>({uri:x})});
export const Alert={alert(...args){(window.alerts ??= []).push(args);}};
import {MarksView,InputView} from './views';
export const requireNativeComponent=name=>name==='ToneCMarks'?MarksView:InputView;
