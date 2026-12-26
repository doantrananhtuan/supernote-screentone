// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Same ID as earlier releases, now a standalone main toolbar tool.
async function registerToolbar(manager,native,icons,tool) {
  const button={id:353,name:'Screentone',icon:icons.off,showType:1};
  if(await manager.registerButton(1,['NOTE'],button)===false)
    throw Error('Could not add Screentone to the Note toolbar.');
  const listener=manager.registerButtonListener({
    onButtonPress:event=>{if(event.id===button.id)return tool.reopen();}
  });
  let shown=button.icon;
  const unsubscribe=tool.subscribe(({active,options})=>{
    const icon=active ? icons[options.mode] : icons.off;
    if(icon===shown)return;
    shown=icon;
    // setButtonState(false) would prevent a second tap. Request an icon
    // swap only. The host can ignore this and still open the same menu.
    try {
      Promise.resolve(native?.modifyButtonRes?.({...button,icon})).catch(()=>{});
    } catch { /* Optional bridge method on older firmware. */ }
  });
  return {remove(){unsubscribe();listener?.remove();}};
}
module.exports={registerToolbar};
