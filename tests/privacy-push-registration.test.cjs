const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const start=src.indexOf('  async function enableInventoryPush(){');
const end=src.indexOf('  async function disableInventoryPush(){',start);
assert.ok(start>=0&&end>start);
const fn=src.slice(start,end);
test('push registration sends only required subscription data, not browser identity',async()=>{
  const calls=[];
  const sub={toJSON:()=>({endpoint:'https://push.example.test/a',keys:{p256dh:'synthetic-key',auth:'synthetic-auth'}})};
  const S={pushStatus:'disabled'};
  const context={S,pushSupported:()=>true,Notification:{requestPermission:async()=>'granted'},navigator:{get userAgent(){throw Error('browser identity must not be read')},serviceWorker:{ready:Promise.resolve({pushManager:{getSubscription:async()=>sub}})}},sb:{rpc:async(name,args)=>{calls.push([name,args]);return name==='get_inventory_push_public_key_v872'?{data:'public-test-key'}:{}}},refreshPushStatus:async()=>{S.pushStatus='enabled'}};
  assert.equal(await vm.runInNewContext(fn+'\nenableInventoryPush()',context),true);
  assert.equal(calls.length,2);
  assert.equal(calls[1][0],'save_inventory_push_subscription_v872');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1][1])),{p_endpoint:'https://push.example.test/a',p_p256dh:'synthetic-key',p_auth:'synthetic-auth',p_user_agent:null});
});
