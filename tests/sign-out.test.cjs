const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const code=s.slice(s.indexOf('  // The saved offline copy holds'),s.indexOf('  let authSerial=0'));
(async()=>{
  let store,asked=0,answer=true,out=0,fail=false,notes=[],queue=[];
  const localStorage=new Proxy({},{get:(_,k)=>k==='removeItem'?n=>delete store[n]:undefined,ownKeys:()=>Object.keys(store),getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})});
  const ctx={localStorage,offlineSnapshotKey:'snap',S:{},currentOfflineQueue:()=>queue,confirm:()=>(asked++,answer),photoSearchCache:new Map(),photoSearchOwner:'',
    sb:{auth:{signOut:async()=>(out++,{error:fail?new Error('offline'):null})}},setNotice:m=>notes.push(m),render(){}};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  store={snap:1,queue:1};ctx.forgetSavedCopy('SIGNED_OUT');assert.deepEqual(Object.keys(store),['queue']);
  store={snap:1,'sb-x-auth-token':1};ctx.forgetSavedCopy('INITIAL_SESSION');assert.ok(store.snap,'kept while a login is still stored (offline restart)');
  store={snap:1};ctx.forgetSavedCopy('INITIAL_SESSION');assert.ok(!store.snap,'leftover from an earlier sign-out is removed');
  queue=[{}];answer=false;await ctx.signOutOfInventory();assert.equal(asked,1);assert.equal(out,0);
  answer=true;fail=true;await ctx.signOutOfInventory();assert.equal(out,1);assert.match(notes[0],/Not signed out/);
  const handlers={};
  vm.runInNewContext(fs.readFileSync('inventory-tracker/sw.js','utf8'),{self:{addEventListener:(n,f)=>handlers[n]=f,location:{origin:'https://app.test'},skipWaiting(){},clients:{}},URL,caches:{open:async()=>({put(){}}),match:async()=>null},fetch:async()=>({ok:false}),Request:class{},Response:{error(){}}});
  let answered=0;
  const hit=u=>handlers.fetch({request:{method:'GET',url:u,mode:'cors'},respondWith:p=>{answered++;p.catch?.(()=>{});}});
  hit('https://x.supabase.co/rest/v1/profiles');hit('https://x.supabase.co/auth/v1/user');assert.equal(answered,0);
  hit('https://app.test/app.js');assert.equal(answered,1);
  console.log('Sign-out removes the saved copy, keeps waiting actions, and server replies are not cached.');
})().catch(e=>{console.error(e);process.exit(1);});
