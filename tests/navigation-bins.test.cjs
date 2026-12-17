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
assert.match(loader,/dispatchEvent\(new CustomEvent\('inventory:open-item'/);assert.match(loader,/await itemById\(form.dataset.itemId\)/);assert.match(src,/data-item-id="\$\{esc\(item.id\)\}"/);
assert.match(src,/applyItemDefaultDestination\(item,'receiveLocation','receiveBin'\)/);
assert.match(src,/applyItemDefaultDestination\(item,'fromLocationName','fromBinRef'\)/);
assert.match(src,/defaultLocationId=existing.default_location_id/);
console.log('PASS: synchronous destination/default, manual override, controlled and free-text bins, unallocated default, move source, stale filters, same-page history, modal navigation and exact item contract.');
