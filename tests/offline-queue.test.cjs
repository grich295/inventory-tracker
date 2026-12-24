const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const code=s.slice(s.indexOf('  async function syncOfflineQueue'),s.indexOf('  function setNotice'));
const op=(id,item_id)=>({id,item_id,user_id:'u',type:'USE',quantity:1});
function harness(queue,send){
  const ctx={queue,html:'',buttons:[],alerts:[],notices:[],S:{session:{user:{id:'u'}},syncingOffline:false,offline:false},navigator:{onLine:true}};
  Object.assign(ctx,{
    allOfflineQueue:()=>JSON.parse(JSON.stringify(ctx.queue)),
    saveOfflineQueue:r=>{ctx.queue=JSON.parse(JSON.stringify(r));},
    currentOfflineQueue:()=>ctx.allOfflineQueue().filter(x=>x.user_id==='u'),
    pendingOfflineCount:()=>ctx.currentOfflineQueue().length,
    sendClientStockOperation:o=>send(o,ctx),
    isNetworkError:e=>/network/.test(e.message),parseError:e=>e.message,
    // Matches the app: a full reload clears the sync error.
    loadData:async()=>{ctx.S.offlineSyncError=null;},
    uidNow:()=>'u',startRealtime(){},restoreOfflineSnapshot:()=>true,render(){},closeModal(){},
    recordInventoryClientAlert:(t,m)=>ctx.alerts.push(m),resolveInventoryClientAlert:()=>ctx.alerts.push('resolved'),
    setNotice:(m,t)=>ctx.notices.push([m,t]),
    showModal:h=>{ctx.html=h;},itemName:x=>x,qty:x=>x,esc:x=>String(x??''),confirm:()=>true,
    document:{getElementById:()=>null,querySelectorAll:()=>ctx.buttons=[...ctx.html.matchAll(/data-remove-offline="([^"]+)"/g)].map(m=>({dataset:{removeOffline:m[1]}}))}
  });
  vm.createContext(ctx);vm.runInContext(code,ctx);return ctx;
}
(async()=>{
  const sent=[];
  const c=harness([op('1','a'),op('2','a'),op('3','b')],async o=>{if(o.id==='1')throw new Error('Only 0 is available.');sent.push(o.id);});
  await c.syncOfflineQueue();
  assert.deepEqual(sent,['3'],'other items still sync; same item waits');
  assert.deepEqual(c.queue.map(x=>x.id),['1','2']);
  assert.match(c.S.offlineSyncError,/rejected/);
  assert.match(c.alerts[0],/rejected/);
  c.showOfflineQueue();
  assert.equal(c.buttons.length,1);
  assert.match(c.html,/Waiting for the rejected action/);
  c.buttons[0].onclick();
  await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(sent,['3','2']);assert.equal(c.queue.length,0);assert.equal(c.S.offlineSyncError,null);

  const d=harness([op('1','a')],async(o,ctx)=>{if(o.id==='1')ctx.queue.push(op('late','b'));});
  const got=[];const real=d.sendClientStockOperation;d.sendClientStockOperation=o=>{got.push(o.id);return real(o);};
  await d.syncOfflineQueue();
  assert.deepEqual(got,['1','late'],'an action saved during a sync is not lost');

  const e=harness([op('1','a'),op('2','b')],async()=>{throw new Error('network down');});
  await e.syncOfflineQueue();
  assert.equal(e.queue.length,2);assert.ok(!e.queue[0].last_error);
  console.log('Rejected offline actions do not block other items, can be removed, and nothing queued is lost.');
})().catch(e=>{console.error(e);process.exit(1);});
