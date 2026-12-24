const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const code=s.slice(s.indexOf('  // A location means'),s.indexOf('  const noMinCount'));
(async()=>{
  const items=[{id:'a',name:'Fuse',active:true},{id:'b',active:true,default_location_id:'p'},{id:'c',active:true},{id:'d',active:false}];
  let fail=false,removed=false,saved=null,notes=[];
  const ctx={S:{items,noLocDrafts:new Map(),offline:false},navigator:{onLine:true},byId:(l,id)=>l.find(x=>x.id===id),itemPositions:id=>id==='c'?[{}]:[],
    ensurePosition:async()=>'pos1',normalizeBin:v=>v.trim(),parseError:e=>e.message,setNotice:m=>notes.push(m),filteredItems:()=>[],document:{getElementById:()=>null},
    sb:{from:()=>({update:p=>({eq:()=>({select:()=>({single:async()=>fail?{data:null,error:new Error('Not allowed')}:(saved=p,{data:{id:'a'},error:null})})})})})}};
  vm.createContext(ctx);vm.runInContext(code+';count=noLocCount;',ctx);
  assert.equal(ctx.count(),1);
  const form={remove:()=>{removed=true;}},button={};
  fail=true;await ctx.saveLocation('a','Workshop','A1',form,button);
  assert.equal(items[0].default_location_id,undefined);assert.equal(removed,false);assert.equal(button.disabled,false);assert.match(notes[0],/not saved/);
  fail=false;await ctx.saveLocation('a','Workshop','A1',form,button);
  assert.equal(saved.default_location_id,'pos1');assert.equal(removed,true);assert.equal(ctx.count(),0);
  console.log('Items with no location can be listed and given one; a failed save keeps the item.');
})().catch(e=>{console.error(e);process.exit(1);});
