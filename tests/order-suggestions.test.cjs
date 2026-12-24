const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const code=s.slice(s.indexOf('  function suggestedOrderRows'),s.indexOf('  function orderStatusLabel'));
const cases=[ // [reorder level, in stock, on order, monthly use, expected suggestion]
  [4,2,0,0,3],[4,4,0,0,1],[4,5,0,0,0],[4,2,15,0,0],[4,2.5,0,0,2],[0,0,0,0,0],[2,1,0,10,9],[10,0,0,2,11]];
for(const [level,current,onOrder,use,expected] of cases){
  const item={id:'i',name:'x',active:true,reorder_level:level};
  const ctx={S:{items:[item],transactions:use?[{item_id:'i',quantity:use*3,occurred_at:'2026-11-10'}]:[]},
    completedMonthWindows:()=>[{start:new Date('2026-09-01'),end:new Date('2026-10-01')},{start:new Date('2026-10-01'),end:new Date('2026-11-01')},{start:new Date('2026-11-01'),end:new Date('2026-12-01')}],
    orderUsageWindows:()=>[0,1,2].map(()=>({start:new Date(0),end:new Date(0)})),
    countsAsUsage:()=>true,num:v=>Number(v)||0,itemTotal:()=>current,itemOnOrder:()=>onOrder,itemRequested:()=>0,preferredSupplier:()=>null};
  vm.createContext(ctx);vm.runInContext(code,ctx);
  assert.equal(ctx.suggestedOrderRows()[0].suggested,expected,JSON.stringify([level,current,onOrder,use]));
}
assert.ok(s.includes('<canvas data-item="${esc(graphSelected)}" id="trendChart"'));
assert.ok(s.includes('const selected=canvas.dataset.item;'));
console.log('Low stock is suggested for ordering and the graph follows the selected item.');
