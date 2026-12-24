const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const code=s.slice(s.indexOf('  const noMinCount'),s.indexOf('  function refreshItemSearchResults'));
(async()=>{
  const item={id:'a',name:'Fuse',active:true,reorder_level:0};let saved=null,fail=false,removed=false,notes=[];
  const ctx={S:{items:[item,{id:'b',active:true,reorder_level:4},{id:'c',active:false,reorder_level:0}],noMinDrafts:new Map([['a','5']]),offline:false},navigator:{onLine:true},
    num:v=>Number(v)||0,byId:(l,id)=>l.find(x=>x.id===id),qty:x=>x,parseError:e=>e.message,setNotice:m=>notes.push(m),filteredItems:()=>[],document:{getElementById:()=>null},
    sb:{from:()=>({update:p=>({eq:()=>({select:()=>({single:async()=>fail?{data:null,error:new Error('Not allowed')}:(saved=p,{data:{id:'a'},error:null})})})})})}};
  vm.createContext(ctx);vm.runInContext(code+';count=noMinCount;',ctx);
  assert.equal(ctx.count(),1);
  const form={remove:()=>{removed=true;}},button={};
  fail=true;await ctx.saveMinimum('a','5',form,button);
  assert.equal(item.reorder_level,0);assert.equal(removed,false);assert.equal(button.disabled,false);assert.match(notes[0],/not saved/);
  fail=false;await ctx.saveMinimum('a','5',form,button);
  assert.equal(saved.reorder_level,5);assert.equal(item.reorder_level,5);assert.equal(removed,true);assert.equal(ctx.count(),0);assert.equal(ctx.S.noMinDrafts.size,0);
  console.log('Missing minimum quantities can be listed and saved; a failed save keeps the item.');
})().catch(e=>{console.error(e);process.exit(1);});
