const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const start=s.indexOf('  // Adding stock for an item that is on order');
const end=s.indexOf('    try{',s.indexOf('  async function requestStockAction'));
const code=s.slice(start,end)+'}';
const els={};
const ctx={
  S:{purchaseOrders:[
    {id:'o1',item_id:'a',status:'OPEN',quantity_ordered:15,quantity_received:0,supplier_name:'Acme',ordered_at:'2026-12-07'},
    {id:'o2',item_id:'a',status:'PART_RECEIVED',quantity_ordered:10,quantity_received:4,supplier_name:'Bolt',ordered_at:'2026-12-08'},
    {id:'o3',item_id:'b',status:'REQUESTED',quantity_ordered:5,quantity_received:0},
    {id:'o4',item_id:'c',status:'COMPLETED',quantity_ordered:5,quantity_received:5}]},
  num:v=>Number(v)||0,qty:v=>String(v),esc:v=>String(v),fmtShortDate:v=>String(v),
  calls:[],html:'',
  safetyBridgeEnabled:()=>false,safetyLinksForItem:()=>[],
  document:{getElementById:id=>els[id]||(els[id]={}),querySelectorAll:sel=>sel==='[data-onorder-receive]'?['o1','o2'].map(id=>({dataset:{onorderReceive:id}})):[]}
};
ctx.showModal=h=>{ctx.html=h;ctx.calls.push('popup');};
ctx.openReceiveOrder=id=>ctx.calls.push('receive:'+id);
ctx.openStockAction=(i,t)=>ctx.calls.push('action:'+i.id+':'+t);
vm.createContext(ctx);
vm.runInContext(`const orderRemaining=o=>Math.max(0,num(o.quantity_ordered)-num(o.quantity_received));
const openOrdersForItem=id=>S.purchaseOrders.filter(o=>o.item_id===id&&['OPEN','PART_RECEIVED'].includes(o.status));
${code}`,ctx);
(async()=>{
  await ctx.requestStockAction({id:'a',name:'Fuse'},'ADD');
  assert.deepEqual(ctx.calls,['popup']);
  assert.match(ctx.html,/21 on order/);
  assert.equal((ctx.html.match(/data-onorder-receive=/g)||[]).length,2);
  ctx.calls.length=0;
  await ctx.requestStockAction({id:'b',name:'Tape'},'ADD');
  await ctx.requestStockAction({id:'c',name:'Old'},'ADD');
  await ctx.requestStockAction({id:'a',name:'Fuse'},'USE');
  assert.deepEqual(ctx.calls,['action:b:ADD','action:c:ADD','action:a:USE']);
  console.log('Add on an item with an open order asks first; requests, finished orders and Use are unchanged.');
})().catch(e=>{console.error(e);process.exit(1);});
