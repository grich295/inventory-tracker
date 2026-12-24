const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('inventory-tracker/app.js','utf8');
const code=s.slice(s.indexOf('  // One row per item on screen'),s.indexOf('  // A location means'));
const locs=[{id:'w1',location_name:'Workshop',bin_code:'A1'},{id:'s1',location_name:'Store',bin_code:'B2'}];
const items=[{id:'a',name:'Fuse',item_code:'F1',qr_value:'QR-F1',default_location_id:'w1'},{id:'b',name:'Tape',item_code:'T1'}];
const ctx={S:{locations:locs,locationFilter:'',positionFilter:''},byId:(l,id)=>l.find(x=>x.id===id),effectiveBinCode:l=>l?.bin_code||'',
  itemPositions:id=>id==='a'?[{location_id:'s1'},{location_id:'w1'}]:[],itemDefaultPosition:i=>locs.find(l=>l.id===i.default_location_id)||null};
vm.createContext(ctx);vm.runInContext(code,ctx);
const run=()=>JSON.parse(JSON.stringify(ctx.labelFileRows(items)));
assert.deepEqual(run()[1],['Fuse','F1','Workshop','A1','QR-F1']);
assert.deepEqual(run()[2],['Tape','T1','','','T1']);
ctx.S.locationFilter='Store';
assert.deepEqual(run()[1],['Fuse','F1','Store','B2','QR-F1']);
console.log('Labels file has the right place and QR value for each item shown.');
