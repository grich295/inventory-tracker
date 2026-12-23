const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
const code=src.slice(src.indexOf('  const INVENTORY_TABLE_READS='),src.indexOf('  function render() {'));
const calls=[],timers=[];let delayed=null,rendered=0,authHandler,subHandler;
const S={session:null,profile:null,profiles:[],stocktakeDrafts:new Map(),offline:false,page:'dashboard'};
const sb={rpc:async name=>{calls.push(name);return {data:[],error:null}},auth:{getSession:async()=>({data:{session:S.session}}),onAuthStateChange(fn){authHandler=fn},signOut:async()=>{}},channel(){return{on(){return this},subscribe(fn){subHandler=fn;return this}}},removeChannel:async()=>{}};
const ctx={S,sb,navigator:{onLine:true},window:{location:{hash:'',search:''}},document:{getElementById:()=>null,querySelector:()=>null},fetchAll:async (name)=>{calls.push(name);if(delayed&&name==='items')await delayed;return name==='profiles'?[{id:S.session?.user?.id,active:true}]:[]},fetchRecentTransactions:async()=>{calls.push('transactions');return []},byId:(rs,id)=>rs.find(x=>x.id===id),canManage:()=>true,ensureUiMode:()=>{},saveOfflineSnapshot:()=>{},pendingOfflineCount:()=>0,syncOfflineQueue:()=>{},restoreOfflineSnapshot:()=>false,parseError:e=>e.message,render:()=>rendered++,applyLaunchPageFromUrl:()=>{},ensureNavigationHistory:()=>{},setTimeout:(fn,ms)=>{const t={fn,ms,cancelled:false};timers.push(t);return t;},clearTimeout:t=>{if(t)t.cancelled=true},console};
vm.createContext(ctx);vm.runInContext(code,ctx);
const run=async ms=>{const tasks=timers.splice(0);for(const t of tasks){if(!t.cancelled&&t.ms===ms)await t.fn();else if(!t.cancelled)timers.push(t)}await Promise.resolve()};
(async()=>{
 const session={user:{id:'A',user_metadata:{}}};
 await Promise.all([ctx.initialiseInventorySession(session,'INITIAL_SESSION'),ctx.initialiseInventorySession(session,'SIGNED_IN')]);
 assert.equal(calls.filter(x=>x==='profiles').length,1);assert.equal(calls.filter(x=>x==='ensure_stocktake_task').length,1);assert.equal(calls.length,20,'14 core + recent + watchdog + ensure + 3 stocktake');assert.equal(rendered,1);assert.deepEqual(Array.from(ctx.window.InventoryReadModelV8729.items()),[]);
 S.items=[{id:'paint',name:'Sample paint',container_size_litres:5,private_field:'not exposed'}];S.balances=[{item_id:'paint',quantity:2}];assert.equal(ctx.window.InventoryReadModelV8729.items()[0].container_size_litres,5);assert.equal(ctx.window.InventoryReadModelV8729.items()[0].private_field,undefined);assert.equal(ctx.window.InventoryReadModelV8729.balances(['paint'])[0].quantity,2);
 calls.length=0;await ctx.initialiseInventorySession(session,'TOKEN_REFRESHED');assert.equal(calls.length,0);
 await ctx.initialiseInventorySession(session,'SIGNED_IN');assert.equal(calls.length,0);
 await ctx.loadData({transactions:false,tables:['user_item_preferences']});assert.deepEqual(calls,['user_item_preferences']);
 calls.length=0;ctx.queueLiveRefresh('stock_balances');ctx.queueLiveRefresh('transactions');await run(350);assert.equal(calls.length,8);assert(calls.includes('transactions'));assert(!calls.includes('profiles'));assert(!calls.includes('safety_bridge_link_feedback'));
 // Pressure may batch only the preference-only burst; a stock event restores
 // the original immediate schedule and retains all pending tables.
 ctx.TrackerSupabaseEfficiency={optionalInterval:()=>1400,noteDeferred:()=>{}};
 calls.length=0;ctx.queueLiveRefresh('user_item_preferences');await run(350);assert.equal(calls.length,0);
 ctx.queueLiveRefresh('stock_balances');await run(350);assert(calls.includes('stock_balances'));assert(calls.includes('user_item_preferences'));
 delete ctx.TrackerSupabaseEfficiency;
 calls.length=0;ctx.queueLiveRefresh('profiles');await run(350);assert.equal(calls.length,16);
 calls.length=0;S.page='scan';ctx.queueLiveRefresh('user_item_preferences');await run(350);assert.equal(calls.length,0);S.page='dashboard';ctx.flushLiveRefreshSoon();await run(60);await run(350);assert.deepEqual(calls,['user_item_preferences']);
 let release;delayed=new Promise(r=>release=r);const stale=ctx.loadData({tables:['items'],transactions:false});await Promise.resolve();await Promise.resolve();authHandler('SIGNED_OUT',null);release();await stale;assert.equal(S.session,null);assert.equal(S.items.length,0);assert.equal(ctx.window.InventoryReadModelV8729.items(),null);
 console.log('Inventory baseline 20 calls instead of 32–64, repeated auth events 0 calls, stock events 8, preference events 1, camera deferral and account isolation passed');
})().catch(e=>{console.error(e);process.exitCode=1});

// A successful stock submission must not be retried after a failed scoped refresh.
const submission=src.slice(src.indexOf('await sendClientStockOperation(op);',src.indexOf('const finishStock=')),src.indexOf('function openAddLocation'));
assert.match(submission,/await sendClientStockOperation\(op\);\s*}catch\(err\)/);
assert.match(submission,/Only a failed submission can enter the offline queue/);
assert.match(submission,/loadData\(\{tables:\[\.\.\.STOCK_READS,\.\.\.STOCKTAKE_READS\],transactions:true\}\)/);
assert.equal((submission.match(/await consumeSafetyFinalWarning\(/g)||[]).length,1);
