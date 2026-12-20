// Run with Playwright and CHROME_PATH. All network requests are intercepted.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
 const errors=[];page.setDefaultTimeout(5000);page.on('pageerror',err=>{console.log(err.stack.slice(0,400));errors.push(err.message)});
 await page.route('**/*',route=>{
  const u=new URL(route.request().url()),file=u.pathname.slice(1)||'index.html';
  if(u.host==='inventory.test'&&/^[\w.-]+$/.test(file)&&fs.existsSync(file)&&!['master-login.js','safe-boot.js','config.js'].includes(file))return route.fulfill({path:path.resolve(file)});
  return route.fulfill({contentType:'application/javascript',body:''});
 });
 await page.addInitScript(()=>{
  const user={id:'employee',email:'test@example.invalid'},session={user,access_token:'mock'};
  const data={profiles:[{...user,active:true,role:'admin',display_name:'Inventory tester'}],
   items:[{id:'lamp',name:'Sample bulb',item_code:'BULB',active:true,category:'Electrical',qr_value:'QR1',default_location_id:'l2',reorder_level:2},{id:'kit',name:'Sample kit',active:true,item_code:'KIT',category:'Electrical'}],
   stock_locations:[{id:'l1',location_name:'Annex',active:true,bin_code:'A1'},{id:'l2',location_name:'Workshop',active:true,bin_code:'W2'}],
   stock_balances:[{item_id:'lamp',location_id:'l2',quantity:7},{item_id:'kit',location_id:'l1',quantity:2}],
   purchase_orders:[{id:'po',item_id:'lamp',supplier_name:'Fixture supplier',quantity_ordered:10,quantity_received:2,status:'PART_RECEIVED',order_reference:'PO-001'}]};
  window.fixtureCalls=[];
  function query(table,single=false){return new Proxy({},{get(_,key){
   if(key==='then')return resolve=>resolve({data:structuredClone(single?data[table]?.[0]||null:data[table]||[]),error:null});
   return ()=>query(table,single||key==='single'||key==='maybeSingle')
  }})}
  const auth={getUser:async()=>({data:{user}}),getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{}})};
  window.APP_CONFIG={supabaseUrl:'https://test.invalid',anonKey:'fixture'};
  window.supabase={createClient:()=>({auth,from:query,channel:()=>query(),removeChannel(){},storage:{from:query},rpc:async(name,p)=>{
   window.fixtureCalls.push({name,p});
   if(name==='receive_purchase_order')data.purchase_orders[0].quantity_received+=p.p_quantity;
   if(name==='get_or_create_stock_position')return {data:data.stock_locations.find(l=>l.location_name===p.p_location_name)?.id};
   return {data:[],error:null};
  }})};
 });
 await page.goto('https://inventory.test/');
 const el=s=>page.locator(s),click=s=>el(s).first().click(),fill=(s,v)=>el(s).fill(v);
 await el('#homeSearch').waitFor();
 for(const width of [360,390,768,1366]){
  await page.setViewportSize({width,height:850});
  const result=await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('.daily-nav').scrollWidth,document.querySelector('.daily-nav').clientWidth]);
  console.log('Layout',width,result);assert(result[0]<=width+1&&result[1]<=result[2]+1);
 }
 await page.setViewportSize({width:390,height:844});
 assert.deepEqual(await el('.daily-nav button').allTextContents(),['Home','Stock','Scan','Orders','Management']);
 await fill('#homeSearch','W2');await click('#homeMatches [data-quick=USE]');
 assert.equal(await el('#fromLocationName').inputValue(),'Workshop');
 await fill('#actionQty','1');page.once('dialog',d=>d.dismiss());await click('[data-close]');assert(await el('#actionQty').isVisible());
 const backPrompt=page.waitForEvent('dialog');await page.evaluate(()=>history.back());await (await backPrompt).dismiss();
 assert.equal(await el('#actionQty').inputValue(),'1');
 await click('#confirmStockActionBtn');await el('#stockActionForm').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>fixtureCalls.filter(c=>c.name==='apply_use_stock_from_location_v845').length),1);
 console.log('Home search, cancel protection and Use passed');
 await click('#homeFind button');assert.equal(await el('#itemSearch').inputValue(),'W2');
 await click('[data-quick=ADD]');assert.equal(await el('#toBinRef').inputValue(),'W2');await page.keyboard.press('Escape');await el('#stockActionForm').waitFor({state:'detached'});
 await click('[data-quick=MOVE]');assert.equal(await el('#fromBinRef').inputValue(),'W2');assert.equal(await el('#toLocationName').inputValue(),'');await click('[data-close]');
 await click('.daily-nav [data-page=orders]');await click('[data-order-tab=open]');await fill('.order-search input','missing');assert.equal(await el('.order-card:visible').count(),0);
 await fill('.order-search input','PO-001');await click('[data-receive-order]');await fill('#receiveQty','3');
 assert.match(await el('#receiptPreview').innerText(),/5 will remain/);assert.equal(await el('#receiveBin').inputValue(),'W2');
 await click('#receiveOrderForm button[type=submit]');await el('#receiveOrderForm').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>fixtureCalls.filter(c=>c.name==='receive_purchase_order').length),1);
 console.log('Default bins, Move, order filters and partial receipt passed');
 await page.goBack();await el('#itemSearch').waitFor();assert.equal(await el('#itemSearch').inputValue(),'W2');
 await click('.daily-nav [data-page=reports]');await el('#reportAdvanced').waitFor();assert(!await el('#reportUser').isVisible());await click('#reportAdvanced summary');assert(await el('#reportUser').isVisible());
 await click('#viewModeBtn');assert.deepEqual(await el('.daily-nav button').allTextContents(),['Home','Stock','Scan']);
 await click('#dashReceiveDeliveries');await el('[data-receive-order]').first().waitFor();await click('[data-close]');
 await fill('#homeSearch','bulb');await click('#homeMatches [data-quick=ADD]');await fill('#actionQty','1');await el('#scanNext').check();await click('#confirmStockActionBtn');await el('#scanText').waitFor();
 console.log('Back, reports, staff view, staff deliveries and repeat scanning passed');assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
