// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
const ok=(v,m)=>{if(!v)throw Error(m || 'assert');};
module.exports=Object.assign(ok,{ok,equal(a,b){ok(a===b,a+' is not '+b);},deepEqual(a,b){ok(JSON.stringify(a)===JSON.stringify(b));}});
