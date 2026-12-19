// Execute the production functions with a minimal synthetic DOM; no network or writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const loader=fs.readFileSync(require('node:path').join(__dirname,'../app-loader.js'),'utf8');
function between(a,b){return src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length))}
const nodes={};
class Element {
 constructor(id=''){this.id=id;this._value='';this.options=[];this.hidden=false;this.events={};this.parentNode={insertBefore:el=>nodes[el.id]=el}}
 set value(v){this._value=String(v)}
 get value(){return this._value}
 set innerHTML(v){this.options=[...v.matchAll(/<option value="([^"]*)"[^>]*>/g)].map(x=>({value:x[1]}));this._value=this.options[0]?.value??''}
 addEventListener(n,f){(this.events[n]??=[]).push(f)}
 dispatchEvent(e){this['on'+e.type]?.(e);for(const f of this.events[e.type]||[])f(e)}
 focus(){}
}
const locations=[{id:'a',location_name:'A',bin_code:'A1',active:true,notes:'[[BIN_PRESET]]'},{id:'b',location_name:'B',bin_code:'B1',active:true,notes:'[[BIN_PRESET]]'},{id:'b2',location_name:'B',bin_code:'B12',active:true,notes:'[[BIN_PRESET]]'},{id:'b0',location_name:'B',bin_code:'',active:true},{id:'c',location_name:'C',bin_code:'C1',active:true}];
const item={id:'i',default_location_id:'b2'};
const S={locations,items:[item],balances:[{item_id:'i',location_id:'a',quantity:2},{item_id:'i',location_id:'b2',quantity:5}],page:'locations',search:'old',categoryFilter:'old',locationFilter:'old',showArchived:true};
let renders=0,pushes=0,replaces=0;
const ctx=vm.createContext({S,document:{getElementById:id=>nodes[id],createElement:()=>new Element()},history:{state:{},pushState(){pushes++},replaceState(){replaces++}},location:{href:'http://test/'},navState:()=>({}),effectiveRole:()=> 'admin',render:()=>renders++,flushLiveRefreshSoon(){},closeModal(){delete nodes.modalBackdrop},byId:(arr,id)=>arr.find(x=>x.id===id),num:v=>Number(v||0),esc:v=>String(v),Event:class{constructor(type){this.type=type}},setTimeout(){throw Error('Deferred bin selection must not run')}});
vm.runInContext(between('  const effectiveBinCode =','  const orderRemaining =')+between('  function bindBinRefSuggestions','  function findPosition')+between('  function navigatePage','  function pushModalHistory'),ctx);
function setup(name='A'){for(const id of Object.keys(nodes))delete nodes[id];for(const id of ['loc','bin','list'])nodes[id]=new Element(id);nodes.loc.options=['A','B','C'].map(value=>({value}));nodes.loc.value=name}
function run(code){return vm.runInContext(code,ctx)}
function bind(def='b2',source=false){run(`bindBinRefSuggestions('loc','bin','list',activeLocations(), 'i', ${source}, S.locations.find(x=>x.id==='${def}'))`)}
function select(id,value){nodes[id].value=value;nodes[id].dispatchEvent({type:'change'})}
setup();bind();assert.equal(run("applyItemDefaultDestination(S.items[0],'loc','bin')"),true);assert.equal(nodes.loc.value,'B');assert.equal(nodes.bin.value,'B12');assert.equal(nodes.binPreset.value,'B12');
select('binPreset','B1');assert.equal(nodes.bin.value,'B1');
select('binPreset','__OTHER__');nodes.bin.value='B1';nodes.bin.dispatchEvent({type:'input'});assert.equal(nodes.bin.hidden,false);nodes.bin.value='B1-extra';nodes.bin.dispatchEvent({type:'change'});assert.equal(nodes.bin.hidden,false);
select('loc','A');assert.equal(nodes.bin.value,'');select('loc','B');assert.equal(nodes.bin.value,'B12');
setup('B');bind('b0');run("applyItemDefaultDestination({default_location_id:'b0'},'loc','bin')");assert.equal(nodes.binPreset.value,'');assert.equal(nodes.bin.value,'');
setup('A');bind('b2',true);assert.equal(nodes.bin.value,'A1');assert.equal(nodes.binPreset.value,'A1');select('loc','B');assert.equal(nodes.bin.value,'B12');
setup('C');bind('b0');assert.equal(nodes.bin.value,'C1');
run("navigatePage('items')");assert.equal(S.search,'');assert.equal(S.categoryFilter,'');assert.equal(S.locationFilter,'');assert.equal(S.showArchived,false);assert.equal(pushes,1);
run("navigatePage('items')");assert.equal(pushes,1);S.locationFilter='B';run("navigatePage('items',{keepItemFilters:true})");assert.equal(S.locationFilter,'B');
nodes.modalBackdrop={};ctx.history.state={modal:true};run("navigatePage('orders')");assert.equal(replaces,1);assert.equal(S.page,'orders');
assert.match(loader,/dispatchEvent\(new CustomEvent\('inventory:open-item'/);assert.match(loader,/await itemById\(form.dataset.itemId,\{cached:true\}\)/);assert.match(src,/data-item-id="\$\{esc\(item.id\)\}"/);
assert.match(src,/applyItemDefaultDestination\(item,'receiveLocation','receiveBin'\)/);
assert.match(src,/applyItemDefaultDestination\(item,'fromLocationName','fromBinRef'\)/);
assert.match(src,/defaultLocationId=existing.default_location_id/);
console.log('PASS: synchronous destination/default, manual override, controlled and free-text bins, unallocated default, move source, stale filters, same-page history, modal navigation and exact item contract.');

// Additional workflow cases: execute actual production functions, not copies.
const extra=between('  function findScanned','  function bindItems')+
 between('  function filteredItems','  function itemsHtml')+
 between('  function activityTransactions','  function reportsHtml')+
 between('  function stocktakeDraftKey','  function stocktakeHtml')+
 between('  function bindExpectedDelivery','  function openCreateOrder');
let opened=[],notices=[];
Object.assign(ctx,{openItem:id=>opened.push(id),setNotice:m=>notices.push(m),
 locationNameForId:id=>locations.find(l=>l.id===id)?.location_name||'',
 binRefForId:id=>locations.find(l=>l.id===id)?.bin_code||'',
 orderLocalDate:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
vm.runInContext(extra,ctx);
Object.assign(S,{items:[{id:'i',name:'Screw',qr_value:'QR-1',active:true,reorder_level:8},{id:'j',name:'QR-1',qr_value:'QR-2',active:true,reorder_level:0}],search:'',categoryFilter:'',locationFilter:'',positionFilter:'',showArchived:false,lowStockFilter:true});
assert.deepEqual(Array.from(run('filteredItems()'),i=>i.id),['i']);
S.lowStockFilter=false;S.positionFilter='b2';assert.deepEqual(Array.from(run('filteredItems()'),i=>i.id),['i']);
run("findScanned('QR-1')");assert.equal(opened.pop(),'i');
S.items.push({id:'duplicate',qr_value:'QR-1',active:true});run("findScanned('QR-1')");assert.equal(S.positionFilter,'');assert.equal(opened.length,0);assert.match(notices.pop(),/Multiple exact/);
S.report={period:'all',location:'A',bin:'B12'};S.transactions=[{id:'transfer',from_location_id:'a',to_location_id:'b2'}];
assert.equal(run('activityTransactions().length'),0);
S.report.location='B';assert.equal(run('activityTransactions().length'),1);
S.profile={id:'user'};S.stocktakeDrafts=new Map();ctx.row={id:'row',task_id:'task',item_id:'i',location_id:'a',expected_quantity:2};
run("S.stocktakeDrafts.set(stocktakeDraftKey(row),'0')");assert.equal(run('stocktakeDraftValue(row)'),'0');ctx.row.expected_quantity=3;assert.equal(run('stocktakeDraftValue(row)'),'');
ctx.select=new Element();ctx.date=new Element();ctx.expected=new Element();ctx.suppliers=[{id:'a',lead_time_days:2},{id:'b',lead_time_days:5}];ctx.date.value='2026-12-18';ctx.select.value='a';
run('bindExpectedDelivery(select,date,expected,suppliers)');assert.equal(ctx.expected.value,'2026-12-20');ctx.select.value='b';ctx.select.dispatchEvent({type:'change'});assert.equal(ctx.expected.value,'2026-12-23');ctx.expected.value='2026-12-30';ctx.expected.dispatchEvent({type:'input'});ctx.select.value='a';ctx.select.dispatchEvent({type:'change'});assert.equal(ctx.expected.value,'2026-12-30');
assert.match(src,/auto_source_location:type==='USE'&&!positionId/);
assert.match(src,/requestStockAction\(i,b.dataset.stockAction,b.dataset.positionId\|\|null\)/);
assert.match(src,/if\(saving\|\|saved\)return/);
console.log('PASS: low-stock and exact-bin drilldowns, QR collision/ambiguity, transfer report endpoints, stocktake drafts, automatic supplier dates and stock action routing.');

// Visual matching regressions: representative synthetic stock labels and installed
// fitting views. Tests use generated pixels, never production item photos.
const photo=require('../photo-match.js');
function photoFixture(kind,{rotate=0,scale=1,light=1,flat=false}={}){
 const size=96,data=new Uint8ClampedArray(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let u=(x/size-.5)/scale,v=(y/size-.5)/scale;
  for(let r=0;r<rotate;r++)[u,v]=[v,-u];
  let c=[215,210,198];
  if(!flat){
   if(Math.abs(u)<.25&&Math.abs(v)<.36)c=[50,70,95];
   if(kind==='A'&&Math.abs(u)<.18&&v>-.29&&v<-.07)c=[230,65,45];
   if(kind==='A'&&Math.abs(u)<.16&&v>.08&&v<.25)c=[230,230,230];
   if(kind==='B'&&Math.abs(v)<.22&&u>-.20&&u<-.05)c=[230,65,45];
   if(kind==='B'&&Math.abs(v)<.22&&u>.08&&u<.2)c=[230,230,230];
   // An installed fitting with a different shape and material.
   if(kind==='F'){c=[210,210,205];if(u*u+v*v<.31*.31)c=[75,75,72];if(u*u+v*v<.22*.22)c=[240,235,196];if(Math.abs(u)<.045&&Math.abs(v)<.17)c=[140,140,130];}
  }
  data.set([...c.map(a=>a*light),255],(y*size+x)*4);
 }
 return photo.describe(data,size,size);
}
const stockA=photoFixture('A'),stockB=photoFixture('B'),fitting=photoFixture('F');
assert.equal(photo.version,3);
assert.ok(photo.similarity(stockA,stockA)>.99);
assert.ok(photo.similarity(stockA,photoFixture('A',{rotate:1}))>.95);
assert.ok(photo.similarity(stockA,photoFixture('A',{light:.7}))>photo.similarity(stockA,stockB));
assert.ok(photo.similarity(stockA,photoFixture('A',{scale:1.22}))>photo.similarity(stockA,stockB));
assert.ok(photo.similarity(photoFixture('F',{light:.75,rotate:1}),fitting)>photo.similarity(photoFixture('F',{light:.75,rotate:1}),stockA));
assert.ok(photo.similarity(photoFixture('A',{flat:true}),photoFixture('A',{flat:true}))<.6);
assert.equal(photo.similarity({version:2},stockA),0);
vm.runInContext(between('  function photoMatchConfidence','  const photoReferenceCache')+between('  function photoSearchResultLabel','  async function openPhotoSearch'),ctx);
ctx.photoItems=[{id:'bulb',active:true,qr_value:'BULB-01'},{id:'archived',active:false,qr_value:'BULB-01'}];
assert.equal(run("exactPhotoQrItem(photoItems,' bulb-01 ').id"),'bulb');
ctx.photoItems.push({id:'duplicate',active:true,qr_value:'BULB-01'});
assert.equal(run("exactPhotoQrItem(photoItems,'BULB-01')"),null);
ctx.photoResults=[{score:.96},{score:.94},{score:.6}];
assert.notEqual(run('photoSearchResultLabel(photoResults,0).level'),'high');
assert.notEqual(run('photoSearchResultLabel(photoResults,1).level'),'high');
assert.match(src,/itemRowHtml\(path\?\{\.\.\.item,primary_photo_path:path\}:item\)/);
assert.match(src,/paths:item.primary_photo_path\?\[item.primary_photo_path\]:\[\]/);
console.log('PASS: photo rotation, lighting, scale, installed fitting, flat-photo rejection, QR ambiguity, confidence and reference fallback.');

