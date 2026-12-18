/* Chromium browser regression using synthetic data only; no live Supabase requests. 
   Run: node tests/navigation-bins.browser.cjs (requires playwright and Chromium). */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const path=require('node:path');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const loader=fs.readFileSync(path.join(root,'app-loader.js'),'utf8');
const styles=fs.readFileSync(path.join(root,'styles.css'),'utf8');
const fixture={
 session:{user:{id:'tester',email:'test@example.invalid'}},profile:{id:'tester',role:'admin',display_name:'Tester'},fullTransactions:[],
 locations:[
 {id:'a',location_name:'A store',bin_code:'A1',active:true,notes:'[[BIN_PRESET]]'},
 {id:'b',location_name:'B store',bin_code:'B1',active:true,notes:'[[BIN_PRESET]]'},
 {id:'b2',location_name:'B store',bin_code:'B12',active:true,notes:'[[BIN_PRESET]]'},
 {id:'b0',location_name:'B store',bin_code:'',active:true},
 {id:'c',location_name:'C store',bin_code:'C1',active:true},
 {id:'d',location_name:'Inactive',bin_code:'D1',active:false}
 ],
 items:[
 {id:'one',name:'Paint One',item_code:'P1',qr_value:'P1',category:'Paint',container_size_litres:1,default_location_id:'b2',active:true},
 {id:'two',name:'Paint Two',item_code:'P2',qr_value:'P2',category:'Paint',container_size_litres:2.5,parent_item_id:'one',default_location_id:'b0',active:true},
 {id:'three',name:'Screws',item_code:'S3',qr_value:'S3',category:'Hardware',default_location_id:'d',active:true}
 ],
 balances:[{item_id:'one',location_id:'a',quantity:3},{item_id:'one',location_id:'b2',quantity:5},{item_id:'two',location_id:'b0',quantity:4},{item_id:'three',location_id:'c',quantity:2}],
 purchaseOrders:[{id:'order',item_id:'one',status:'OPEN',quantity_ordered:7,quantity_received:2,supplier_name:'Synthetic Supplier'}]
};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try {
 for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
 const context=await browser.newContext({viewport,serviceWorkers:'block'});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
 const url=new URL(r.request().url());
 if(url.hostname!=='inventory.test')return r.abort();
 if(url.pathname==='/app.js')return r.fulfill({contentType:'application/javascript',body:app.replace(/  bootstrap\(\);\s*\}\)\(\);/, '  Object.assign(S,window.fixture); window.testCore={S,openStockAction,openEditItem,openReceiveOrder,findScanned,openItem,render,navigatePage};ensureNavigationHistory();render();\n})();')});
 if(url.pathname==='/app-loader.js')return r.fulfill({contentType:'application/javascript',body:loader});
 if(url.pathname==='/styles.css')return r.fulfill({contentType:'text/css',body:styles});
 return r.fulfill({contentType:'text/html',body:`<link rel="stylesheet" href="/styles.css"><div id="app"></div><script>window.fixture=${JSON.stringify(fixture)};window.APP_CONFIG={supabaseUrl:'https://invalid.example',anonKey:'fake'};window.supabase={createClient:()=>{const query=(table)=>{let rows=table==='items'?window.fixture.items:table==='stock_balances'?window.fixture.balances:[];const q={select:()=>q,eq:(key,value)=>{rows=rows.filter(x=>x[key]===value);return q},in:()=>q,order:()=>q,range:()=>q,limit:()=>q,upsert:()=>q,maybeSingle:async()=>({data:rows[0]||null,error:null}),then:res=>Promise.resolve({data:rows,error:null}).then(res)};return q};return {auth:{onAuthStateChange:()=>{}},from:query,rpc:async()=>({data:null,error:null}),storage:{from:()=>({list:async()=>({data:[],error:null})})}}}};</script><script src="/app-loader.js"></script>`});
 });
 await page.goto('http://inventory.test/');
 await page.waitForFunction(()=>window.testCore);
 const value=async id=>page.locator('#'+id).inputValue();
 const open=async(type,id='one')=>page.evaluate(([t,i])=>testCore.openStockAction(testCore.S.items.find(x=>x.id===i),t),[type,id]);
 await open('ADD');assert.equal(await value('toLocationName'),'B store');assert.equal(await value('toBinRefPreset'),'B12');assert.equal(await value('toBinRef'),'B12');
 await page.selectOption('#toBinRefPreset','B1');assert.equal(await value('toBinRef'),'B1');
 await page.selectOption('#toBinRefPreset','__OTHER__');await page.locator('#toBinRef').pressSequentially('B1-extra');assert.equal(await value('toBinRef'),'B1-extra');assert.equal(await page.locator('#toBinRef').isVisible(),true);
 await page.selectOption('#toLocationName','A store');assert.equal(await value('toBinRef'),'');
 await page.selectOption('#toLocationName','B store');assert.equal(await value('toBinRef'),'B12');
 await open('ADD','two');assert.equal(await value('toBinRefPreset'),'');assert.equal(await value('toBinRef'),'');
 await open('MOVE');assert.equal(await value('fromLocationName'),'B store');assert.equal(await value('fromBinRef'),'B12');assert.equal(await value('toLocationName'),'');await page.selectOption('#fromLocationName','A store');assert.equal(await value('fromBinRefPreset'),'A1');assert.equal(await value('fromBinRef'),'A1');
 await open('USE');assert.equal(await value('fromLocationName'),'B store');assert.equal(await page.locator('#fromBinRef').count(),0);
 await open('ADJUST');assert.equal(await value('fromBinRef'),'B12');
 await page.evaluate(()=>testCore.openReceiveOrder('order'));assert.equal(await value('receiveBinPreset'),'B12');assert.equal(await value('receiveQty'),'5');
 await page.evaluate(()=>testCore.openEditItem(testCore.S.items[1]));assert.equal(await value('defaultLocationName'),'B store');assert.equal(await value('defaultBinRef'),'');
 await page.evaluate(()=>testCore.openEditItem(testCore.S.items[2]));assert.equal(await value('defaultLocationName'),'__KEEP_UNAVAILABLE_DEFAULT__');
 // Navigate from modal and filter via location link; normal Items clears previous filters.
 await page.evaluate(()=>testCore.navigatePage('locations'));await page.locator('[data-location-stock="A store"]').click();assert.equal(await value('itemLocationFilter'),'A store');assert.equal(await page.locator('#itemList [data-item="two"]').count(),0);
 await page.locator('[data-page="items"]').click();assert.equal(await value('itemLocationFilter'),'');assert.equal(await page.locator('#itemList [data-item="two"]').count(),1);
 // Variant link must work even with filters hiding the target.
 await page.selectOption('#itemLocationFilter','A store');await page.locator('#itemList [data-item="one"]').click();
 await page.locator('[data-open-variant-859="two"]').waitFor();await page.locator('[data-open-variant-859="two"]').click();await page.locator('[data-item-detail-id="two"]').waitFor();
 await page.locator('[data-stock-action="ADD"]').click();await page.locator('.paint-tin-badge-858').waitFor();assert.match(await page.locator('.paint-tin-badge-858').textContent(),/2.5 L/);assert.equal(await value('toBinRef'),'');
 // Back from modal returns to item list.
 await page.goBack();await page.locator('#itemSearch').waitFor();assert.equal(await page.locator('#modalBackdrop').count(),0);
 await page.evaluate(()=>testCore.findScanned('Screw'));assert.equal(await value('itemLocationFilter'),'');assert.equal(await page.locator('#itemList [data-item="three"]').count(),1);
 for(const p of ['dashboard','locations','orders','reports','help','stocktake','admin']){
 await page.locator('[data-page="'+p+'"]').click();assert.equal(await page.evaluate(()=>testCore.S.page),p);assert.equal(await page.locator('[data-page="'+p+'"].active').count(),1);
 }
 for(const p of ['users','binsetup','safetybridge','legacy','backup']){
 await page.locator('[data-page="admin"]').click();await page.locator('[data-go="'+p+'"]').click();assert.equal(await page.evaluate(()=>testCore.S.page),p);
 }
 await page.locator('[data-page="reports"]').click();await page.locator('[data-go="history"]').click();assert.equal(await page.evaluate(()=>testCore.S.page),'history');
 assert.deepEqual(errors,[]);console.log('PASS',viewport.width,'px: destinations, source, adjust, receipt, edit, manual entry, location filter, variant, QR fallback, Back and navigation');
 await context.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
