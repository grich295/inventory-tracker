/* Inventory Tracker v8.7.39 CLEAN - local photo search suggestions. */
(() => {
  'use strict';

  const app = document.getElementById('app');
  const cfg = window.APP_CONFIG || {};
  const LIVE_APP_URL = 'https://grich295.github.io/inventory-tracker/';
  const configured = cfg.supabaseUrl && cfg.anonKey && !cfg.supabaseUrl.includes('YOUR_PROJECT') && !cfg.anonKey.includes('YOUR_SUPABASE');
  const IOS_SCANNER = /iP(?:hone|ad|od)/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const APP_VERSION = window.INVENTORY_BUILD_VERSION || '8.7.39';

  if (!configured || !window.supabase) {
    app.innerHTML = `
      <div class="setup card">
        <h1>Inventory Tracker</h1>
        <p class="muted">The app is built. Connect it to Supabase to start using shared multi-user inventory.</p>
        <ol>
          <li>Create a free Supabase project.</li>
          <li>Run <code>supabase/schema.sql</code> in the Supabase SQL Editor.</li>
          <li>Copy <code>config.example.js</code> to <code>config.js</code> and paste your Project URL and anon key.</li>
          <li>Optionally run <code>supabase/seed_instock.sql</code> to import the supplied InStock history.</li>
          <li>Serve this folder over HTTPS (Cloudflare Pages, Netlify, GitHub Pages, or similar).</li>
        </ol>
        <p>See <strong>README.md</strong> for the complete setup, user-invite and password-reset instructions.</p>
      </div>`;
    return;
  }

  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.anonKey, {
    global: globalThis.TrackerSupabaseEfficiency?{fetch:globalThis.TrackerSupabaseEfficiency.wrap(fetch.bind(globalThis))}:{},
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  const S = {
    session: null,
    profile: null,
    profiles: [],
    items: [],
    locations: [],
    balances: [],
    transactions: [],
    fullTransactions: null,
    fullTransactionsLoading: false,
    fullTransactionsError: '',
    categories: [],
    itemSuppliers: [],
    purchaseOrders: [],
    userPrefs: [],
    stocktakeSettings: null,
    stocktakeTasks: [],
    stocktakeItems: [],
    safetyBridgeSettings: null,
    safetyBridgeLinks: [],
    safetyCatalogue: [],
    safetyCatalogueLoading: false,
    safetyCatalogueAttempted: false,
    safetyBridgeEvents: [],
    safetyEventsState: 'idle',
    stocktakeDrafts: new Map(),
    safetyBridgeFeedback: [],
    safetySuggestions: [],
    safetySuggestionsGenerated: false,
    safetyGate: null,
    backupRunning: false,
    backupStatus: '',
    binSetupLocation: '',
    orderTab: 'suggested',
    showAllOrderItems: false,
    page: 'dashboard',
    search: '',
    categoryFilter: '',
    locationFilter: '',
    positionFilter: '',
    lowStockFilter: false,
    noMinFilter: false,
    noMinDrafts: new Map(),
    noLocFilter: false,
    noLocDrafts: new Map(),
    addedDays: '',
    picked: new Set(),
    categoryModel: null,
    selectedItemId: null,
    showArchived: false,
    legacyItemFilter: '',
    legacyFrom: '',
    legacyTo: '',
    scanner: null,
    cameraStream: null,
    cameraTrack: null,
    scanFrame: null,
    scanGeneration: 0,
    scanBusy: false,
    smallQrMode: false,
    torchOn: false,
    cameraBaseZoom: null,
    cameraCaps: null,
    cameraZoom: null,
    chart: null,
    liveChannel: null,
    liveTimer: null,
    liveRefreshPending: false,
    notice: null,
    passwordMode: false,
    uiMode: null,
    uiModeUserId: null,
    offline: !navigator.onLine,
    offlineSnapshotAt: null,
    syncingOffline: false,
    offlineSyncError: null,
    watchdogIssues: [],
    pushStatus: 'unknown',
    pushBusy: false,
    pushPreferences: null,
    pendingSafetyGrace: null,
    report: { period: 'month', item: '', graphItem: '', user: '', location: '', bin: '', from: '', to: '' }
  };

  // Browser/PWA navigation history. Android's Back button should move back
  // through Inventory Tracker before it is allowed to leave the app.
  // Transient preferences belong to this signed-in session and role only.
  const work={owner:'',home:'',orders:'',repeat:false,advanced:false,positions:new Map()};
  function scopeWork(){
    const owner=S.session?.user?.id?S.session.user.id+'|'+effectiveRole():'';
    if(work.owner===owner)return;
    if(work.owner){
      Object.assign(S,{search:'',positionFilter:'',locationFilter:'',categoryFilter:'',showArchived:false,lowStockFilter:false,noMinFilter:false,noLocFilter:false,addedDays:'',selectedItemId:null,orderTab:'suggested'});S.picked.clear();
      document.getElementById('modalBackdrop')?.remove();modalParent=null;
    }
    Object.assign(work,{owner,home:'',orders:'',repeat:false,advanced:false});work.positions.clear();
  }
  function rememberPage(){
    if(history.state?.inventoryTracker&&!history.state.modal&&history.state.page===S.page)
      history.replaceState(navState({modal:false,y:window.scrollY}),'',location.href);
  }
  function restoreY(y){
    const page=S.page,owner=work.owner;
    requestAnimationFrame(()=>{if(S.page===page&&owner===work.owner)window.scrollTo(0,y||0)});
  }
  let suppressNextPopstate = false;
  const navState = (extra={}) => ({ inventoryTracker:true, page:S.page, owner:work.owner, y:window.scrollY, home:work.home, orderQuery:work.orders, itemFilters:{search:S.search,categoryFilter:S.categoryFilter,locationFilter:S.locationFilter,positionFilter:S.positionFilter,noMinFilter:S.noMinFilter,noLocFilter:S.noLocFilter,addedDays:S.addedDays,lowStockFilter:S.lowStockFilter,showArchived:S.showArchived,inStockOnly:!!S.inStockOnly},orderTab:S.orderTab, ...extra });
  function ensureNavigationHistory() {
    if(!S.session || S.passwordMode) return;
    const state=history.state;
    scopeWork();
    const current=navState({modal:false,guard:false});
    // Installed PWAs often launch with a single history entry. Seed a protected
    // root entry plus the current app entry so Android Back always has an
    // in-app destination instead of immediately closing the PWA.
    if(!state?.inventoryTracker){
      history.replaceState(navState({modal:false,guard:true,page:'dashboard'}),'',location.href);
      history.pushState(current,'',location.href);
      return;
    }
    if(state.guard){
      history.pushState(current,'',location.href);
      return;
    }
    history.replaceState({...state,...current,modal:!!state.modal,guard:false},'',location.href);
  }
  function applyLaunchPageFromUrl(){
    if(!S.session||S.passwordMode)return;
    const requested=new URL(location.href).searchParams.get('page');
    if(!requested)return;
    const allowed=new Set(['dashboard','scan','items','locations','orders','stocktake','reports','history','help','alerts','admin','users','binsetup','safetybridge','legacy','backup']);
    if(!allowed.has(requested))return;
    let page=requested;
    if(effectiveRole()==='staff'){
      const blocked=['locations','orders','reports','history','admin','users','binsetup','safetybridge','legacy','backup'];
      if(blocked.includes(page)||(page==='stocktake'&&!assignedOpenStocktake()))page='dashboard';
    }
    if(['admin','users','binsetup','safetybridge','legacy','backup'].includes(page)&&!canAdmin())page='dashboard';
    S.page=page;
    try{history.replaceState(history.state||{},'',location.pathname);}catch(_){}
  }
  function navigatePage(page,{replace=false,keepItemFilters=false,confirmed=false}={}) {
    if(!page) return;
    const previousPage=S.page;
    if(typeof rememberPage==='function'&&previousPage!==page)rememberPage();
    if(['admin','users','binsetup','safetybridge','legacy','backup'].includes(page)&&!canAdmin())page='dashboard';
    if(effectiveRole()==='staff'){
      const blocked=['locations','orders','reports','history','admin','users','binsetup','safetybridge','legacy','backup'];
      if(blocked.includes(page)||(page==='stocktake'&&!assignedOpenStocktake()))page='dashboard';
    }
    const modal=document.getElementById('modalBackdrop');
    if(modal){
      if(!confirmed&&typeof allowExit==='function'&&!allowExit(modal))return;
      closeModal(true);
      // Replace the modal entry rather than leaving an empty modal in Back history.
      if(history.state?.modal) replace=true;
    }
    if(page==='items'&&!keepItemFilters){
      S.search='';S.categoryFilter='';S.locationFilter='';S.positionFilter='';S.lowStockFilter=false;S.noMinFilter=false;S.noLocFilter=false;S.addedDays='';S.showArchived=false;S.inStockOnly=false;
    }
    S.page=page;
    S.selectedItemId=null;
    const state=navState({modal:false,y:0});
    if(replace) history.replaceState(state,'',location.href);
    else if(previousPage!==page||history.state?.modal) history.pushState(state,'',location.href);
    render();
    if(typeof restoreY==='function'&&previousPage!==page)restoreY(0);
    if((previousPage==='scan'||previousPage==='stocktake')&&S.page!==previousPage) flushLiveRefreshSoon();
  }
  function pushModalHistory() {
    if(!S.session || S.passwordMode) return;
    // A chain of modal actions counts as one screen for Back. This prevents
    // repeated modal replacements from creating a long stack of dead views.
    if(history.state?.inventoryTracker && history.state.modal) return;
    rememberPage();
    history.pushState(navState({modal:true}),'',location.href);
  }

  const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const num = v => Number(v || 0);
  const qty = v => Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 3 });
  const money = v => v == null || v === '' ? '—' : `£${Number(v).toFixed(2)}`;
  const fmtDate = v => v ? new Date(v).toLocaleString() : '—';
  const fmtShortDate = v => v ? new Date(v).toLocaleDateString() : '—';
  const todayISO = () => new Date().toISOString().slice(0,10);
  const orderLocalDate = v => {
    const d=v?new Date(v):new Date();
    if(!Number.isFinite(d.getTime()))return '';
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  };
  const orderTimestampForDay = value => {
    // Date inputs emit YYYY-MM-DD. Earlier dates are allowed, including across
    // months and years; only impossible calendar dates are rejected.
    const input=String(value||'').trim();
    const match=/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(input);
    if(!match)throw new Error('Select a valid order/request date.');
    const day=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]),12,0,0);
    if(!Number.isFinite(day.getTime())||orderLocalDate(day)!==input){
      throw new Error('Select a valid order/request date.');
    }
    return input===orderLocalDate()?new Date().toISOString():day.toISOString();
  };
  const backupStorageKey = 'inventoryTrackerLastBackupAt';
  const lastBackupAt = () => localStorage.getItem(backupStorageKey) || '';
  const backupDue = () => {
    const v=lastBackupAt();
    if(!v) return true;
    const age=Date.now()-new Date(v).getTime();
    return !Number.isFinite(age) || age >= 7*24*60*60*1000;
  };
  const monthStartISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; };
  const byId = (arr, id) => arr.find(x => x.id === id);
  const actualRole = () => String(S.profile?.role||'staff');
  const actualCanAdmin = () => actualRole()==='admin';
  const uiModeKey = uid => `inventoryTrackerUiMode:${uid||'unknown'}`;
  function ensureUiMode(){const uid=S.profile?.id||null;if(!actualCanAdmin()){S.uiMode='full';S.uiModeUserId=uid;return}if(S.uiModeUserId!==uid||!['full','user'].includes(S.uiMode)){try{S.uiMode=localStorage.getItem(uiModeKey(uid))==='user'?'user':'full'}catch{S.uiMode='full'}S.uiModeUserId=uid}}
  const isAdminUserMode = () => actualCanAdmin()&&S.uiMode==='user';
  const effectiveRole = () => isAdminUserMode()?'staff':actualRole();
  const canManage = () => ['admin','manager'].includes(effectiveRole());
  const canAdmin = () => effectiveRole()==='admin';
  const roleLabel = r => ({admin:'Admin',manager:'Manager',staff:'User'})[String(r||'staff')] || 'User';
  function toggleAdminUserMode(){if(!actualCanAdmin())return;S.uiMode=isAdminUserMode()?'full':'user';try{localStorage.setItem(uiModeKey(S.profile?.id),S.uiMode)}catch{}if(isAdminUserMode()&&['locations','orders','stocktake','reports','history','admin','users','binsetup','safetybridge','legacy','backup'].includes(S.page))S.page='dashboard';setNotice(isAdminUserMode()?'User mode on — your account remains Admin.':'Admin mode restored.');render()}
  const countsAsUsage = t => t?.transaction_type==='USE' && !t?.exclude_from_usage && (!t?.legacy_import || !t?.legacy_classification || t.legacy_classification==='USE');
  const itemPref = itemId => S.userPrefs.find(x=>x.item_id===itemId&&x.user_id===S.profile?.id) || null;
  // Database rows still represent exact stock positions, but users only manage
  // Locations. Bin Ref is free text entered when assigning/moving stock. Older
  // area_name/bin_code values remain readable so existing stock is preserved.
  const effectiveBinCode = l => {
    if(!l) return '';
    const area=String(l.area_name||'').trim();
    const bin=String(l.bin_code||'').trim();
    if(area && bin) return `${area} / ${bin}`;
    return bin || area || '';
  };
  const binLabel = l => { const b=effectiveBinCode(l); return b ? `Bin Ref ${b}` : 'No bin ref'; };
  const locationLabel = l => !l ? '—' : `${l.location_name}${effectiveBinCode(l) ? ` → ${effectiveBinCode(l)}` : ''}`;
  const activeLocations = () => S.locations.filter(l=>l.active);
  const locationNames = (rows=activeLocations()) => [...new Set(rows.map(l=>String(l.location_name||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const positionsForLocation = (name, rows=activeLocations()) => rows.filter(l=>l.location_name===name).sort((a,b)=>effectiveBinCode(a).localeCompare(effectiveBinCode(b)));
  const locationNameForId = id => byId(S.locations,id)?.location_name || '';
  const binRefForId = id => effectiveBinCode(byId(S.locations,id));
  const normalizeBin = v => String(v||'').trim();
  const BIN_PRESET_MARKER='[[BIN_PRESET]]';
  const isLegacyControlledBinNote = note => /^Controlled\s+.+\s+bin$/i.test(String(note||'').trim());
  const isBinPresetRow = row => {
    if(!row || !row.active || !effectiveBinCode(row)) return false;
    const note=String(row.notes||'');
    return note.includes(BIN_PRESET_MARKER) || isLegacyControlledBinNote(note);
  };
  const presetRowsForLocation = locationName => S.locations
    .filter(l=>l.location_name===locationName && isBinPresetRow(l))
    .sort((a,b)=>effectiveBinCode(a).localeCompare(effectiveBinCode(b),undefined,{numeric:true,sensitivity:'base'}));
  const controlledBinPresetRefs = locationName => {
    const refs=[...new Set(presetRowsForLocation(locationName).map(effectiveBinCode).filter(Boolean))].sort(naturalBinSort);
    return refs.length ? refs : null;
  };
  const controlledBinSummary = locationName => {
    const refs=controlledBinPresetRefs(locationName);
    if(!refs?.length) return '';
    const parsed=refs.map(r=>String(r).match(/^(.*?)(\d+)$/));
    if(parsed.every(Boolean)){
      const prefix=parsed[0][1];
      const nums=parsed.map(x=>Number(x[2]));
      const samePrefix=parsed.every(x=>x[1]===prefix);
      const sorted=[...nums].sort((a,b)=>a-b);
      const continuous=sorted.every((n,i)=>i===0||n===sorted[i-1]+1);
      if(samePrefix&&continuous&&new Set(nums).size===refs.length){
        return `Controlled bins: ${prefix}${sorted[0]}–${prefix}${sorted[sorted.length-1]}`;
      }
    }
    return `Controlled bins: ${refs.length} configured`;
  };
  const addPresetMarker = note => {
    const n=String(note||'').trim();
    if(n.includes(BIN_PRESET_MARKER)||isLegacyControlledBinNote(n)) return n || BIN_PRESET_MARKER;
    return n ? `${n} ${BIN_PRESET_MARKER}` : BIN_PRESET_MARKER;
  };
  const stripPresetMarker = note => {
    const n=String(note||'').trim();
    if(isLegacyControlledBinNote(n)) return '';
    const stripped=n.replaceAll(BIN_PRESET_MARKER,'').replace(/\s{2,}/g,' ').trim();
    return isLegacyControlledBinNote(stripped)?'':stripped;
  };
  const naturalBinSort = (a,b) => String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'});
  const itemDefaultPosition = item => {
    if(!item?.default_location_id) return null;
    return byId(S.locations,item.default_location_id) || null;
  };
  const itemDefaultLabel = item => {
    const p=itemDefaultPosition(item);
    return p ? locationLabel(p) : 'Not set';
  };
  function applyItemDefaultDestination(item, locationSelectId, binInputId) {
    const p=itemDefaultPosition(item);
    if(!p || !p.active) return false;
    const loc=document.getElementById(locationSelectId), bin=document.getElementById(binInputId);
    if(!loc || !bin) return false;
    const hasOption=[...loc.options].some(o=>o.value===p.location_name);
    if(!hasOption) return false;
    loc.value=p.location_name;
    // Apply the exact stored position synchronously, including an unallocated bin.
    loc.dispatchEvent(new Event('change',{bubbles:true}));
    bin.value=effectiveBinCode(p)||'';
    const preset=document.getElementById(binInputId+'Preset');
    if(preset&&!preset.hidden){preset.value=bin.value;bin.hidden=true;}
    bin.dispatchEvent(new Event('input',{bubbles:true}));
    bin.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
  }
  const itemTotal = itemId => S.balances.filter(b => b.item_id === itemId).reduce((a,b) => a + num(b.quantity), 0);
  const itemPositions = itemId => S.balances.filter(b => b.item_id === itemId && num(b.quantity) > 0).sort((a,b) => num(b.quantity)-num(a.quantity));
  const orderRemaining = o => Math.max(0, num(o.quantity_ordered) - num(o.quantity_received));
  const openOrdersForItem = itemId => S.purchaseOrders.filter(o=>o.item_id===itemId && ['OPEN','PART_RECEIVED'].includes(o.status));
  const itemOnOrder = itemId => openOrdersForItem(itemId).reduce((a,o)=>a+orderRemaining(o),0);
  const requestsForItem = itemId => S.purchaseOrders.filter(o=>o.item_id===itemId && o.status==='REQUESTED');
  const itemRequested = itemId => requestsForItem(itemId).reduce((a,o)=>a+num(o.quantity_ordered),0);

  // Read-only status beside every item, including User mode and QR results.
  function itemOrderSummaryHtml(itemId) {
    // Show REQUESTED and ON ORDER independently. Neither stage should push the
    // other off the item row, even if there are many supplier orders.
    const rows=S.purchaseOrders.filter(o=>o.item_id===itemId&&['REQUESTED','OPEN','PART_RECEIVED'].includes(o.status));
    const requested=rows.filter(o=>o.status==='REQUESTED');
    const ordered=rows.filter(o=>['OPEN','PART_RECEIVED'].includes(o.status));
    if(!requested.length&&!ordered.length)return '';
    const newest=(items,field)=>items.reduce((latest,o)=>!latest||new Date(o[field]||0)>new Date(latest[field]||0)?o:latest,null);
    const chips=[];
    if(requested.length){
      const latest=newest(requested,'requested_at');
      const total=requested.reduce((sum,o)=>sum+num(o.quantity_ordered),0);
      chips.push(`<div class="item-order-preview"><span class="badge warn">Requested ${qty(total)}</span><small>Requested ${esc(fmtShortDate(latest.requested_at))}</small></div>`);
    }
    if(ordered.length){
      const latest=newest(ordered,'ordered_at');
      const total=ordered.reduce((sum,o)=>sum+orderRemaining(o),0);
      const expected=ordered.filter(o=>o.expected_date).sort((a,b)=>String(a.expected_date).localeCompare(String(b.expected_date)))[0];
      chips.push(`<div class="item-order-preview"><span class="badge order">On order ${qty(total)}</span><small>Ordered ${esc(fmtShortDate(latest.ordered_at))}${expected?' · Expected '+esc(fmtShortDate(expected.expected_date)):''}</small></div>`);
    }
    return chips.join('');
  }
  function itemOrderDetailHtml(itemId) {
    const rows=S.purchaseOrders.filter(o=>o.item_id===itemId&&['REQUESTED','OPEN','PART_RECEIVED'].includes(o.status))
      .sort((a,b)=>new Date(b.ordered_at||b.requested_at||b.updated_at)-new Date(a.ordered_at||a.requested_at||a.updated_at));
    if(!rows.length)return '<p class="muted">No requests or outstanding supplier orders.</p>';
    return rows.map(o=>{
      const requested=o.status==='REQUESTED';
      const amount=requested?num(o.quantity_ordered):orderRemaining(o);
      return `<div class="item-order-detail">
        <div><span class="badge ${requested?'warn':'order'}">${esc(orderStatusLabel(o.status))}</span> <strong>${qty(amount)} ${requested?'requested':'still on order'}</strong></div>
        <div class="muted">Supplier: ${esc(o.supplier_name||'Not selected')}</div>
        ${o.requested_at?`<div>Requested: <strong>${esc(fmtShortDate(o.requested_at))}</strong> · ${esc(userName(o.requested_by))}</div>`:''}
        ${o.ordered_at?`<div>Ordered: <strong>${esc(fmtShortDate(o.ordered_at))}</strong> · ${esc(userName(o.ordered_by))}</div>`:''}
        ${o.expected_date?`<div>Expected delivery: <strong>${esc(fmtShortDate(o.expected_date))}</strong></div>`:!requested?'<div class="muted">Expected delivery date not set</div>':''}
        ${o.order_reference?`<div class="muted">PO reference: ${esc(o.order_reference)}</div>`:''}
        ${o.notes?`<div class="muted">Notes: ${esc(o.notes)}</div>`:''}
        ${canManage()&&requested?`<div class="actions"><button class="btn good small" data-item-confirm-request="${o.id}" type="button">Confirm ordered</button><button class="btn ghost small" data-item-edit-request="${o.id}" type="button">Edit request</button></div>`:''}
      </div>`;
    }).join('');
  }

  const suppliersForItem = itemId => S.itemSuppliers.filter(s=>s.item_id===itemId).sort((a,b)=>num(a.supplier_slot)-num(b.supplier_slot));
  const preferredSupplier = itemId => suppliersForItem(itemId).find(s=>s.preferred) || suppliersForItem(itemId)[0] || null;
  const globalSupplierNames = () => [...new Set([...S.itemSuppliers.map(s=>s.supplier_name),...S.purchaseOrders.map(o=>o.supplier_name)].map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const userName = id => id ? (byId(S.profiles,id)?.display_name || 'Unknown user') : 'Legacy import';
  const itemName = id => byId(S.items,id)?.name || 'Unknown item';
  const locName = id => locationLabel(byId(S.locations,id));
  const slug = v => String(v || '').trim().replace(/[^a-z0-9._-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,80) || 'file';
  const fileExt = f => (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g,'');


  const offlineSnapshotKey = 'inventoryTrackerOfflineSnapshotV1';
  const offlineQueueKey = 'inventoryTrackerOfflineQueueV1';
  const clientRef = id => `CLIENT:${id}`;
  const makeClientId = () => (crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const isNetworkError = e => {
    const m=String(e?.message||e||'').toLowerCase();
    return !navigator.onLine || e?.name==='AbortError' || m.includes('failed to fetch') || m.includes('network') || m.includes('load failed') || m.includes('fetch');
  };
  function allOfflineQueue(){
    try{const v=JSON.parse(localStorage.getItem(offlineQueueKey)||'[]');return Array.isArray(v)?v:[];}catch(_){return [];}
  }
  function saveOfflineQueue(rows){localStorage.setItem(offlineQueueKey,JSON.stringify(rows));}
  function currentOfflineQueue(){const uid=S.session?.user?.id;return uid?allOfflineQueue().filter(x=>x.user_id===uid):[];}
  function pendingOfflineCount(){return currentOfflineQueue().length;}
  function saveOfflineSnapshot(){
    if(!S.session?.user?.id||!S.profile)return;
    const payload={
      saved_at:new Date().toISOString(),user_id:S.session.user.id,profile:S.profile,
      profiles:S.profiles,items:S.items,locations:S.locations,balances:S.balances,transactions:S.transactions,
      categories:S.categories,itemSuppliers:S.itemSuppliers,purchaseOrders:S.purchaseOrders,userPrefs:S.userPrefs,
      stocktakeSettings:S.stocktakeSettings,stocktakeTasks:S.stocktakeTasks,stocktakeItems:S.stocktakeItems
    };
    try{localStorage.setItem(offlineSnapshotKey,JSON.stringify(payload));S.offlineSnapshotAt=payload.saved_at;}
    catch(e){
      try{payload.transactions=S.transactions.slice(0,500);localStorage.setItem(offlineSnapshotKey,JSON.stringify(payload));S.offlineSnapshotAt=payload.saved_at;}catch(_){}
    }
  }
  function restoreOfflineSnapshot(){
    try{
      const p=JSON.parse(localStorage.getItem(offlineSnapshotKey)||'null');
      if(!p||p.user_id!==S.session?.user?.id)return false;
      S.profile=p.profile||null;S.profiles=p.profiles||[];S.items=p.items||[];S.locations=p.locations||[];S.balances=p.balances||[];S.transactions=p.transactions||[];
      S.categories=p.categories||[];S.itemSuppliers=p.itemSuppliers||[];S.purchaseOrders=p.purchaseOrders||[];S.userPrefs=p.userPrefs||[];S.categoryModel=null;
      S.stocktakeSettings=p.stocktakeSettings||null;S.stocktakeTasks=p.stocktakeTasks||[];S.stocktakeItems=p.stocktakeItems||[];S.offlineSnapshotAt=p.saved_at||null;
      return !!S.profile;
    }catch(_){return false;}
  }
  function offlineStatusHtml(){
    const n=pendingOfflineCount();
    if(!S.offline&&!n)return '';
    const when=S.offlineSnapshotAt?` Last saved ${esc(fmtDate(S.offlineSnapshotAt))}.`:'';
    if(S.offline)return `<div class="offline-banner"><strong>Offline mode.</strong> Using the last saved stock data.${when} Scan/search and Add, Use, Move and Adjust will be queued. Counts may be stale until the connection returns.${n?` <strong>${n} action${n===1?'':'s'} pending sync.</strong>`:''}<div class="actions"><button class="btn ghost small" id="reviewOfflineBtn">Pending actions</button></div></div>`;
    return `<div class="offline-banner syncing"><strong>${n} stock action${n===1?'':'s'} waiting to sync.</strong>${S.offlineSyncError?` ${esc(S.offlineSyncError)}`:''}<div class="actions"><button class="btn small" id="syncOfflineBtn" ${S.syncingOffline?'disabled':''}>${S.syncingOffline?'Syncing…':'Sync now'}</button><button class="btn ghost small" id="reviewOfflineBtn">Review</button></div></div>`;
  }
  function localPosition(locationName,binRef){
    let p=findPosition(locationName,binRef);if(p)return p;
    p={id:`offline-pos:${makeClientId()}`,location_name:locationName,area_name:'',bin_code:normalizeBin(binRef),active:true,notes:'Pending offline stock position',_offline:true};
    S.locations.push(p);return p;
  }
  function localBalance(itemId,locationId){
    let b=S.balances.find(x=>x.item_id===itemId&&x.location_id===locationId);
    if(!b){b={id:`offline-bal:${makeClientId()}`,item_id:itemId,location_id:locationId,quantity:0,updated_at:new Date().toISOString(),_offline:true};S.balances.push(b);}
    return b;
  }
  function applyLocalStockOperation(op){
    const now=op.created_at||new Date().toISOString();
    let fromPos=null,toPos=null,old=0;
    if(op.from_location_name && !(op.type==='USE'&&op.auto_source_location)){fromPos=localPosition(op.from_location_name,op.from_bin_ref||'');op.from_local_id=fromPos.id;}
    if(op.to_location_name){toPos=localPosition(op.to_location_name,op.to_bin_ref||'');op.to_local_id=toPos.id;}
    if(op.type==='ADD'){
      const b=localBalance(op.item_id,toPos.id);old=num(b.quantity);b.quantity=old+num(op.quantity);b.updated_at=now;
    }else if(op.type==='USE'&&op.auto_source_location){
      const plan=localUseAllocations(op.item_id,op.from_location_name,num(op.quantity));
      if(plan.remaining>0) throw new Error('Insufficient stock at this location.');
      for(const part of plan.allocations){
        const b=localBalance(op.item_id,part.location.id);
        old+=num(part.quantity);
        b.quantity=Math.max(0,num(b.quantity)-num(part.quantity));
        b.updated_at=now;
        if(!fromPos)fromPos=part.location;
      }
      op.from_local_id=fromPos?.id||null;
    }else if(op.type==='USE'){
      const b=localBalance(op.item_id,fromPos.id);old=num(b.quantity);b.quantity=Math.max(0,old-num(op.quantity));b.updated_at=now;
    }else if(op.type==='MOVE'){
      const f=localBalance(op.item_id,fromPos.id),t=localBalance(op.item_id,toPos.id);old=num(f.quantity);f.quantity=Math.max(0,old-num(op.quantity));t.quantity=num(t.quantity)+num(op.quantity);f.updated_at=t.updated_at=now;
    }else if(op.type==='ADJUST'){
      const b=localBalance(op.item_id,fromPos.id);old=num(b.quantity);op.previous_quantity=old;b.quantity=num(op.new_quantity);b.updated_at=now;
    }
    const existing=S.transactions.find(t=>t.reference===clientRef(op.id));
    if(!existing){
      S.transactions.unshift({id:`offline-tx:${op.id}`,item_id:op.item_id,transaction_type:op.type,quantity:op.type==='ADJUST'?Math.abs(num(op.new_quantity)-old):num(op.quantity),from_location_id:fromPos?.id||null,to_location_id:toPos?.id||null,new_quantity:op.new_quantity??null,reason:op.reason||null,reference:clientRef(op.id),notes:[op.notes,'Pending offline sync'].filter(Boolean).join(' · '),user_id:op.user_id,occurred_at:now,_offline_pending:true});
    }
  }
  function queueStockOperation(op){
    const rows=allOfflineQueue();
    if(!rows.some(x=>x.id===op.id)){applyLocalStockOperation(op);rows.push(op);saveOfflineQueue(rows);saveOfflineSnapshot();}
    S.offline=true;
  }
  async function resolveServerPosition(name,binRef){
    const {data,error}=await sb.rpc('get_or_create_stock_position',{p_location_name:name,p_bin_ref:normalizeBin(binRef)});if(error)throw error;return data;
  }
  async function sendClientStockOperation(op){
    if(op.type==='USE'&&op.auto_source_location){
      const {error}=await sb.rpc('apply_use_stock_from_location_v845',{
        p_item_id:op.item_id,
        p_location_name:op.from_location_name,
        p_quantity:num(op.quantity),
        p_reason:op.reason||null,
        p_client_reference:clientRef(op.id),
        p_notes:op.notes||null
      });
      if(error)throw error;
      return;
    }
    let from=null,to=null;
    if(op.from_location_name)from=await resolveServerPosition(op.from_location_name,op.from_bin_ref||'');
    if(op.to_location_name)to=await resolveServerPosition(op.to_location_name,op.to_bin_ref||'');
    if(op.type==='MOVE'&&from===to)throw new Error('Choose a different destination Location / Bin Ref.');
    const {error}=await sb.rpc('apply_client_stock_transaction',{p_item_id:op.item_id,p_type:op.type,p_quantity:num(op.quantity),p_from_location_id:from,p_to_location_id:to,p_new_quantity:op.new_quantity==null?null:num(op.new_quantity),p_reason:op.reason||null,p_client_reference:clientRef(op.id),p_notes:op.notes||null});
    if(error)throw error;
  }
  async function syncOfflineQueue(){
    if(S.syncingOffline||!navigator.onLine||!S.session)return;
    const uid=S.session.user.id;if(!allOfflineQueue().some(x=>x.user_id===uid)){try{await loadData();if(uid!==uidNow())return;S.offline=false;S.offlineSyncError=null;startRealtime();render();}catch(e){if(uid!==uidNow())return;S.offline=true;setNotice('Could not reconnect to inventory. Showing previously saved stock.','error');render();}return;}
    S.syncingOffline=true;S.offline=false;S.offlineSyncError=null;render();
    let synced=0,failure='',rejected=0;
    // Always re-read the stored queue: an action saved while this sync is running must not be overwritten.
    // A rejected action holds back later actions for the same item (their order matters), not other items.
    const tried=new Set(),heldItems=new Set();
    while(uid===uidNow()){
      const op=allOfflineQueue().find(x=>x.user_id===uid&&!tried.has(x.id));
      if(!op)break;
      tried.add(op.id);
      if(heldItems.has(op.item_id))continue;
      try{
        await sendClientStockOperation(op);saveOfflineQueue(allOfflineQueue().filter(x=>x.id!==op.id));synced++;
      }catch(e){
        if(isNetworkError(e)){S.offline=true;failure='Connection was lost during sync.';break;}
        heldItems.add(op.item_id);rejected++;
        const message=parseError(e);
        saveOfflineQueue(allOfflineQueue().map(x=>x.id===op.id?{...x,last_error:message}:x));
        failure=`${rejected} action${rejected===1?' was':'s were'} rejected: ${message} Open Review to remove ${rejected===1?'it':'them'}.`;
      }
    }
    try{if(navigator.onLine){await loadData();S.offline=false;startRealtime();}}catch(e){if(restoreOfflineSnapshot())S.offline=true;}
    S.syncingOffline=false;
    S.offlineSyncError=failure||null;
    if(S.offlineSyncError&&navigator.onLine){
      void recordInventoryClientAlert('OFFLINE_SYNC_FAILED',S.offlineSyncError,{pending:currentOfflineQueue().length});
    }else if(!S.offlineSyncError&&navigator.onLine){
      void resolveInventoryClientAlert('OFFLINE_SYNC_FAILED');
    }
    if(synced&&!S.offlineSyncError)setNotice(`${synced} offline stock action${synced===1?'':'s'} synced.`);
    else if(failure)setNotice(failure,'error');
    render();
  }
  function showOfflineQueue(){
    const rows=currentOfflineQueue();
    const canRemove=navigator.onLine&&!S.offline&&!S.syncingOffline,blocked=new Set();
    const rowNote=op=>{
      if(op.last_error){blocked.add(op.item_id);return `<div class="notice error compact">${esc(op.last_error)}</div>${canRemove?`<button class="btn danger small" type="button" data-remove-offline="${esc(op.id)}">Remove this action</button>`:''}`;}
      return blocked.has(op.item_id)?'<div class="muted">Waiting for the rejected action above.</div>':'';
    };
    showModal(`<header><div><h2>Pending offline stock actions</h2><div class="muted">These are kept on this device until they are accepted by Supabase.</div></div><button class="close" data-close>×</button></header>${rows.length?`<div class="item-list">${rows.map(op=>`<div class="item-row"><div><strong>${esc(itemName(op.item_id))}</strong><div class="muted">${esc(op.type)} · ${op.type==='ADJUST'?`new count ${qty(op.new_quantity)}`:qty(op.quantity)} · ${esc(op.from_location_name||op.to_location_name||'')}</div>${rowNote(op)}</div><span class="badge warn">Pending</span></div>`).join('')}</div>`:'<div class="notice success">No pending stock actions.</div>'}<div class="actions">${navigator.onLine&&rows.length?'<button class="btn" id="modalSyncOffline">Sync now</button>':''}<button class="btn ghost" data-close>Close</button></div>`);
    const b=document.getElementById('modalSyncOffline');if(b)b.onclick=()=>{closeModal();syncOfflineQueue();};
    document.querySelectorAll('[data-remove-offline]').forEach(btn=>btn.onclick=()=>{
      if(!confirm('Remove this action? It will NOT be applied to stock. Check the count afterwards.'))return;
      const id=btn.dataset.removeOffline,uid=S.session?.user?.id;
      saveOfflineQueue(allOfflineQueue().filter(x=>!(x.id===id&&x.user_id===uid)));
      if(!pendingOfflineCount()){S.offlineSyncError=null;void resolveInventoryClientAlert('OFFLINE_SYNC_FAILED');}
      closeModal();syncOfflineQueue();
    });
  }

  function setNotice(message, type='success') {
    const notice={message,type};S.notice=notice;
    const host=document.querySelector('#modalBackdrop .modal')||document.querySelector('main.content');
    if(host){
      let el=host.querySelector(':scope > .app-inline-notice');
      if(!el){el=document.createElement('div');el.className='app-inline-notice';host.prepend(el);}
      el.className=`notice app-inline-notice ${type==='error'?'error':'success'}`;el.setAttribute('role',type==='error'?'alert':'status');el.textContent=message;
    }
    setTimeout(()=>{
      if(S.notice!==notice)return;
      S.notice=null;document.querySelectorAll('.app-inline-notice').forEach(el=>el.remove());
    },type==='error'?12000:4500);
  }

  function noticeHtml() {
    if (!S.notice) return '';
    return `<div class="notice app-inline-notice ${S.notice.type === 'error' ? 'error' : 'success'}">${esc(S.notice.message)}</div>`;
  }

  function parseError(e) {
    return e?.message || e?.error_description || String(e || 'Something went wrong');
  }

  const PUSH_DEFAULTS = Object.freeze({
    alert_low_stock:true,
    alert_overdue_orders:true,
    alert_watchdog:true,
    alert_stocktake:true,
    alert_sync_failure:true
  });
  const pushSupported=()=>('serviceWorker' in navigator)&&('PushManager' in window)&&('Notification' in window);
  function urlBase64ToUint8Array(base64String){
    const padding='='.repeat((4-base64String.length%4)%4);
    const base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/');
    const raw=atob(base64);
    return Uint8Array.from([...raw].map(ch=>ch.charCodeAt(0)));
  }
  async function currentPushSubscription(){
    if(!pushSupported())return null;
    const reg=await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }
  async function refreshPushStatus(){
    if(!pushSupported()){S.pushStatus='unsupported';return S.pushStatus;}
    if(Notification.permission==='denied'){S.pushStatus='blocked';return S.pushStatus;}
    try{
      const sub=await currentPushSubscription();
      if(!sub){S.pushStatus='disabled';S.pushPreferences={...PUSH_DEFAULTS};return S.pushStatus;}
      const {data,error}=await sb.rpc('get_inventory_push_preferences_v873',{p_endpoint:sub.endpoint});
      if(error)throw error;
      const row=Array.isArray(data)?data[0]:data;
      if(!row?.enabled){S.pushStatus='disabled';S.pushPreferences={...PUSH_DEFAULTS};return S.pushStatus;}
      S.pushPreferences=Object.fromEntries(Object.keys(PUSH_DEFAULTS).map(key=>[key,row[key]===true]));
      S.pushStatus='enabled';
    }catch(e){S.pushStatus='error';throw e;}
    return S.pushStatus;
  }
  async function enableInventoryPush(){
    if(!pushSupported())throw new Error('Phone alerts are not supported by this browser.');
    const permission=await Notification.requestPermission();
    if(permission!=='granted')throw new Error(permission==='denied'?'Phone notifications are blocked in browser settings.':'Notification permission was not granted.');
    const {data:key,error:keyError}=await sb.rpc('get_inventory_push_public_key_v872');
    if(keyError)throw keyError;
    if(!key)throw new Error('Phone alerts are still initialising. Try again in a moment.');
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!sub){
      sub=await reg.pushManager.subscribe({
        userVisibleOnly:true,
        applicationServerKey:urlBase64ToUint8Array(String(key))
      });
    }
    const json=sub.toJSON();
    const {error}=await sb.rpc('save_inventory_push_subscription_v872',{
      p_endpoint:json.endpoint,
      p_p256dh:json.keys?.p256dh||'',
      p_auth:json.keys?.auth||'',
      p_user_agent:null
    });
    if(error)throw error;
    await refreshPushStatus();
    if(S.pushStatus!=='enabled')throw new Error('Phone notifications could not be confirmed on the server.');
    return true;
  }
  async function disableInventoryPush(){
    if(!pushSupported())throw new Error('Phone alerts are not supported by this browser.');
    const sub=await currentPushSubscription();
    if(sub){
      // Server-side deletion must succeed before claiming notifications are off.
      const {error}=await sb.rpc('delete_inventory_push_subscription_v872',{p_endpoint:sub.endpoint});
      if(error)throw error;
      try{await sub.unsubscribe();}catch(_){}
    }
    S.pushPreferences={...PUSH_DEFAULTS};
    S.pushStatus='disabled';
  }
  async function updateInventoryPushPreferences(next){
    if(S.pushStatus!=='enabled')throw new Error('Enable phone alerts on this device first.');
    const sub=await currentPushSubscription();
    if(!sub)throw new Error('Phone notification registration is missing.');
    const prefs={...PUSH_DEFAULTS,...S.pushPreferences,...next};
    const {error}=await sb.rpc('set_inventory_push_preferences_v873',{
      p_endpoint:sub.endpoint,
      p_low_stock:prefs.alert_low_stock,
      p_overdue_orders:prefs.alert_overdue_orders,
      p_watchdog:prefs.alert_watchdog,
      p_stocktake:prefs.alert_stocktake,
      p_sync_failure:prefs.alert_sync_failure
    });
    if(error)throw error;
    S.pushPreferences=prefs;
    return true;
  }
  async function testInventoryPhoneDisplay(){
    if(S.pushStatus!=='enabled'||Notification.permission!=='granted')throw new Error('Enable phone alerts before testing.');
    const reg=await navigator.serviceWorker.ready;
    await reg.showNotification('Inventory Tracker · test',{
      body:'This phone can display Inventory notifications.',
      icon:'./icon.svg',
      badge:'./icon.svg',
      tag:'inventory-phone-display-test',
      data:{url:'./'}
    });
  }
  async function recordInventoryClientAlert(type,message,details={}){
    if(!S.session||!navigator.onLine)return;
    try{
      await sb.rpc('record_inventory_client_alert_v872',{
        p_alert_type:type,
        p_message:message,
        p_details:details||{}
      });
    }catch(_){}
  }
  async function resolveInventoryClientAlert(type){
    if(!S.session||!navigator.onLine)return;
    try{await sb.rpc('resolve_inventory_client_alert_v872',{p_alert_type:type});}catch(_){}
  }
  function watchdogSeverity(){
    if(!S.watchdogIssues?.length)return 'OK';
    return S.watchdogIssues.some(x=>x.severity==='CRITICAL')?'CRITICAL':'WARN';
  }
  function showWatchdogDetails(){
    const rows=S.watchdogIssues||[];
    showModal(`<header><div><h2>Inventory system health</h2><div class="muted">Automatic integrity checks run every hour.</div></div><button class="close" data-close>×</button></header>
      ${rows.length?rows.map(x=>`<div class="notice ${x.severity==='CRITICAL'?'error':'warn'}"><strong>${esc(x.title)}</strong><div class="muted">${esc(x.category)} · first seen ${esc(fmtDate(x.first_seen_at))}</div><div class="muted">${esc(JSON.stringify(x.details||{}))}</div></div>`).join(''):'<div class="notice success"><strong>No open integrity issues.</strong> Stock, site links, orders and stocktakes passed the latest watchdog checks.</div>'}
      <div class="actions"><button class="btn ghost" data-close>Close</button></div>`);
  }

  async function fetchAll(table, select='*', orderCol=null, ascending=true) {
    let out = [], from = 0;
    while (true) {
      let q = sb.from(table).select(select).range(from, from + 999);
      if (orderCol) q = q.order(orderCol, { ascending });
      const { data, error } = await q;
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
      from += 1000;
    }
    return out;
  }

  const recentTransactionCutoff=()=>{
    const d=new Date();
    d.setDate(d.getDate()-420);
    return d.toISOString();
  };
  async function fetchRecentTransactions(){
    let out=[],from=0;
    const cutoff=recentTransactionCutoff();
    while(true){
      const {data,error}=await sb.from('transactions').select('*')
        .gte('occurred_at',cutoff)
        .order('occurred_at',{ascending:false})
        .range(from,from+999);
      if(error)throw error;
      out.push(...(data||[]));
      if(!data||data.length<1000)break;
      from+=1000;
    }
    return out;
  }
  function historyLoadingHtml(title='History'){
    if(S.offline)return `<div class="card"><h2>${esc(title)}</h2><div class="notice warn"><strong>Full history needs a connection.</strong> Day-to-day stock remains available from the saved recent data on this device.</div></div>`;
    if(S.fullTransactionsError)return `<div class="card"><h2>${esc(title)}</h2><div class="notice error">Could not load the complete transaction history: ${esc(S.fullTransactionsError)}</div><div class="actions"><button class="btn" id="retryFullHistory">Try again</button></div></div>`;
    return `<div class="card"><h2>${esc(title)}</h2><p class="muted">Loading complete transaction history… Day-to-day screens use only the latest 420 days so the tracker stays fast as the audit log grows.</p></div>`;
  }
  async function ensureFullTransactions(){
    if(S.fullTransactions||S.fullTransactionsLoading||S.offline||!navigator.onLine)return;
    const uid=uidNow(),revision=fullHistoryRevision,epoch=readEpoch;
    S.fullTransactionsLoading=true;
    S.fullTransactionsError='';
    if(['reports','history','legacy'].includes(S.page))render();
    try{
      const rows=await fetchAll('transactions','*','occurred_at',false);
      if(uid===uidNow()&&epoch===readEpoch&&revision===fullHistoryRevision)S.fullTransactions=rows;
    }catch(e){
      if(uid===uidNow()&&epoch===readEpoch)S.fullTransactionsError=parseError(e);
    }finally{
      if(uid!==uidNow()||epoch!==readEpoch)return;
      S.fullTransactionsLoading=false;
      if(['reports','history','legacy'].includes(S.page))render();
    }
  }

  // Read collections by their existing RLS-protected queries. Targeted reads
  // are allowed only after a complete baseline for this authenticated session.
  const INVENTORY_TABLE_READS=Object.freeze({
    profiles:['profiles','display_name',true],items:['items','name',true],
    stock_locations:['locations','location_name',true],stock_balances:['balances'],
    item_suppliers:['itemSuppliers','supplier_slot',true],purchase_orders:['purchaseOrders','updated_at',false],
    inventory_categories:['categories','sort_order',true],user_item_preferences:['userPrefs','last_viewed_at',false],
    stocktake_settings:['stocktakeSettings'],stocktake_tasks:['stocktakeTasks','created_at',false],stocktake_task_items:['stocktakeItems'],
    safety_bridge_settings:['safetyBridgeSettings'],safety_bridge_item_links:['safetyBridgeLinks','linked_at',false],safety_bridge_link_feedback:['safetyBridgeFeedback','decided_at',false]
  });
  const STOCKTAKE_READS=['stocktake_settings','stocktake_tasks','stocktake_task_items'];
  const STOCK_READS=['items','stock_locations','stock_balances','purchase_orders'];
  const EVENT_READS=Object.freeze({
    stock_balances:[...STOCK_READS,...STOCKTAKE_READS,'transactions'],
    transactions:[...STOCK_READS,...STOCKTAKE_READS,'transactions'],
    items:['items','inventory_categories','stock_locations','stock_balances','item_suppliers','purchase_orders','safety_bridge_settings','safety_bridge_item_links','safety_bridge_link_feedback'],
    stock_locations:[...STOCK_READS,...STOCKTAKE_READS],
    item_suppliers:['items','item_suppliers','purchase_orders'],
    purchase_orders:[...STOCK_READS,'transactions'],
    inventory_categories:['items','inventory_categories'],
    user_item_preferences:['user_item_preferences'],
    stocktake_tasks:[...STOCKTAKE_READS,...STOCK_READS,'transactions'],
    stocktake_task_items:[...STOCKTAKE_READS,...STOCK_READS,'transactions']
  });
  let readOwner=null,readEpoch=0,readTail=Promise.resolve(),baselineOwner=null,fullHistoryRevision=0,watchdogLastRead=0;
  const uidNow=()=>S.session?.user?.id||null;
  function resetInventoryReads(uid){
    readOwner=uid;readEpoch++;readTail=Promise.resolve();baselineOwner=null;fullHistoryRevision++;watchdogLastRead=0;
  }
  function loadData(options={}){
    const uid=uidNow();if(!uid)return Promise.resolve(false);
    if(readOwner!==uid)resetInventoryReads(uid);
    const epoch=readEpoch;
    const current=()=>uid===uidNow()&&epoch===readEpoch;
    const job=readTail.catch(()=>{}).then(()=>current()?loadDataNow(options,current,uid):false);
    readTail=job;return job;
  }
  async function loadDataNow({transactions=true,tables=null}={},current,uid){
    const scoped=Array.isArray(tables)&&baselineOwner===uid&&tables.every(t=>Object.hasOwn(INVENTORY_TABLE_READS,t));
    const keys=scoped?[...new Set(tables)]:Object.keys(INVENTORY_TABLE_READS);
    // Recover a complete baseline if a scoped request arrives before sign-in finishes.
    if(!scoped&&baselineOwner!==uid)transactions=true;
    const result=await Promise.all(keys.map(async table=>{
      const [target,orderCol,ascending]=INVENTORY_TABLE_READS[table];
      return [target,await fetchAll(table,'*',orderCol,ascending)];
    }));
    const recent=transactions?await fetchRecentTransactions():null;
    if(!current())return false;
    for(const [target,rows] of result){
      if(target==='stocktakeSettings')S[target]=rows[0]||null;
      else if(target==='safetyBridgeSettings')S[target]=rows[0]||{enabled:false,safety_tracker_url:'https://grich295.github.io/Safety-tracker/'};
      else S[target]=rows;
    }
    if(keys.includes('items')||keys.includes('inventory_categories'))S.categoryModel=null;
    if(keys.includes('profiles')){S.profile=byId(S.profiles,uid)||S.profile;ensureUiMode();}
    if(transactions){S.transactions=recent;S.fullTransactions=null;S.fullTransactionsError='';fullHistoryRevision++;}
    if(!scoped||Date.now()-watchdogLastRead>=300000){
      if(!scoped)S.watchdogIssues=[];
      if(canManage()&&navigator.onLine){
        try{const {data,error}=await sb.rpc('inventory_watchdog_summary_v872');if(current()&&!error){S.watchdogIssues=data||[];watchdogLastRead=Date.now();}}catch(_){}
      }
    }
    if(!current())return false;
    if(!scoped&&transactions)baselineOwner=uid;
    S.offline=false;if(!scoped)S.offlineSyncError=null;saveOfflineSnapshot();return true;
  }

  const variantFields=['id','parent_item_id','variant_label','item_code','qr_value','name','category','container_size_litres','unit_cost','reorder_level','default_location_id','primary_photo_path','is_chemical','risk_rating','acknowledgement_required','active','created_by'];
  const variantReadAvailable=()=>!!uidNow()&&S.profile?.id===uidNow()&&(baselineOwner===uidNow()||S.offline);
  window.InventoryReadModelV8729={
    owner:uidNow,
    items:()=>variantReadAvailable()?S.items.map(row=>Object.fromEntries(variantFields.map(k=>[k,row[k]]))):null,
    balances:ids=>variantReadAvailable()?S.balances.filter(row=>ids.includes(row.item_id)).map(row=>({item_id:row.item_id,quantity:row.quantity})):null
  };

  const pendingLiveTables=new Set();
  let liveBusy=null;
  function liveBlocked(){return S.page==='scan'||S.cameraStream||S.scanBusy||document.getElementById('modalBackdrop')||document.querySelector('[data-stocktake-item]');}
  async function stopRealtime(){
    if(S.liveTimer){clearTimeout(S.liveTimer);S.liveTimer=null;}
    pendingLiveTables.clear();S.liveRefreshPending=false;liveBusy=null;
    const channel=S.liveChannel;S.liveChannel=null;
    if(channel){try{await sb.removeChannel(channel);}catch(_){}}
  }
  function eventRefreshOptions(events){
    // A profile/access change or an unknown event always gets the full refresh.
    if(events.some(t=>!Object.hasOwn(EVENT_READS,t)))return {};
    const all=[...new Set(events.flatMap(t=>EVENT_READS[t]))];
    return {tables:all.filter(t=>t!=='transactions'),transactions:all.includes('transactions')};
  }
  function queueLiveRefresh(table){
    if(typeof table==='string')pendingLiveTables.add(table);
    else if(!pendingLiveTables.size)pendingLiveTables.add('*');
    S.liveRefreshPending=true;
    clearTimeout(S.liveTimer);S.liveTimer=null;
    if(!S.session||S.offline||!navigator.onLine||liveBlocked()||liveBusy)return;
    // Coalesce preference-only events under load. Any stock, role, or unknown
    // event immediately restores the ordinary 350ms schedule.
    const usage=globalThis.TrackerSupabaseEfficiency;
    const preferenceOnly=pendingLiveTables.size===1&&pendingLiveTables.has('user_item_preferences');
    const delay=preferenceOnly&&usage?usage.optionalInterval(350,1400):350;
    if(delay>350)usage.noteDeferred();
    S.liveTimer=setTimeout(async()=>{
      S.liveTimer=null;
      if(!S.session||S.offline||!navigator.onLine||liveBlocked()||liveBusy)return;
      const uid=uidNow(),epoch=readEpoch,events=[...pendingLiveTables];pendingLiveTables.clear();
      if(!events.length)return;
      const busy={};liveBusy=busy;let succeeded=false;
      try{
        const ok=await loadData(eventRefreshOptions(events));
        if(!ok||uid!==uidNow()||epoch!==readEpoch)return;
        if(S.profile?.active===false){await sb.auth.signOut();return;}
        succeeded=true;if(!liveBlocked())render();
      }catch(e){
        if(uid===uidNow()&&epoch===readEpoch){
          // Preserve pending work for the next event or foreground/navigation retry.
          events.forEach(t=>pendingLiveTables.add(t));console.warn('Live refresh failed',e);
        }
      }finally{
        if(liveBusy!==busy)return;liveBusy=null;S.liveRefreshPending=pendingLiveTables.size>0;
        // New events received during a successful query are never discarded.
        if(succeeded&&S.liveRefreshPending&&uid===uidNow()&&epoch===readEpoch)flushLiveRefreshSoon();
      }
    },delay);
  }
  function flushLiveRefreshSoon(){
    if(!S.liveRefreshPending||!S.session||S.offline||!navigator.onLine||liveBlocked()||liveBusy)return;
    setTimeout(()=>{if(S.liveRefreshPending)queueLiveRefresh()},60);
  }
  function startRealtime(){
    if(S.liveChannel||!S.session||S.offline||!navigator.onLine)return;
    const uid=uidNow(),epoch=readEpoch;
    let c=sb.channel('inventory-live');
    for(const table of ['stock_balances','transactions','items','stock_locations','profiles','item_suppliers','purchase_orders','inventory_categories','user_item_preferences','stocktake_tasks','stocktake_task_items']){
      c=c.on('postgres_changes',{event:'*',schema:'public',table},()=>{if(uid===uidNow()&&epoch===readEpoch)queueLiveRefresh(table)});
    }
    let subscribed=false;
    S.liveChannel=c.subscribe(status=>{
      if(uid!==uidNow()||epoch!==readEpoch)return;
      if(status==='SUBSCRIBED'){if(subscribed)queueLiveRefresh('*');subscribed=true;}
    });
  }

  // The saved offline copy holds stock and staff details, so it goes when nobody is signed in.
  // Stock actions still waiting to send are kept separately and are not touched.
  function forgetSavedCopy(event){
    try{
      const stillStored=Object.keys(localStorage).some(k=>/^sb-.*-auth-token$/.test(k));
      if(event==='SIGNED_OUT'||!stillStored){localStorage.removeItem(offlineSnapshotKey);S.offlineSnapshotAt=null;}
    }catch(_){}
  }
  async function signOutOfInventory(){
    const waiting=currentOfflineQueue().length;
    if(waiting&&!confirm(`${waiting} stock action${waiting===1?' is':'s are'} still waiting to send. ${waiting===1?'It stays':'They stay'} on this phone and will send next time you sign in. Sign out?`))return;
    photoSearchCache.clear();photoSearchOwner='';
    const {error}=await sb.auth.signOut();
    if(error){setNotice('Not signed out. Connect to the internet and try again.','error');render();}
  }

  let authSerial=0,sessionJob=null,sessionJobOwner='',initialisedOwner=null;
  function clearInventoryAccount(){
    void stopRealtime();resetInventoryReads(null);initialisedOwner=null;sessionJob=null;sessionJobOwner='';
    S.picked?.clear();S.noMinDrafts?.clear();S.noLocDrafts?.clear();
    S.stocktakeDrafts.clear();S.safetyEventsState='idle';S.safetyBridgeEvents=[];S.safetyCatalogue=[];S.safetyCatalogueAttempted=false;
    S.profile=null;S.uiMode=null;S.uiModeUserId=null;
    for(const [target] of Object.values(INVENTORY_TABLE_READS))S[target]=['stocktakeSettings','safetyBridgeSettings'].includes(target)?null:[];
    S.transactions=[];S.fullTransactions=null;S.fullTransactionsLoading=false;S.fullTransactionsError='';S.categoryModel=null;S.watchdogIssues=[];
  }
  async function initialiseInventorySession(session,event){
    const uid=session?.user?.id||null,previous=uidNow();
    if(uid!==previous)clearInventoryAccount();
    S.session=session;
    if(event==='PASSWORD_RECOVERY'||session?.user?.user_metadata?.must_set_password===true)S.passwordMode=true;
    if(!uid){S.passwordMode=false;applyLaunchPageFromUrl();ensureNavigationHistory();render();return;}
    if(sessionJob&&sessionJobOwner===uid)return sessionJob;
    // INITIAL_SESSION and getSession commonly arrive together; a repeated
    // SIGNED_IN or token rotation for this already loaded account is not a data change.
    if(initialisedOwner===uid&&!S.offline&&event!=='USER_UPDATED'&&event!=='PASSWORD_RECOVERY'){if(S.passwordMode)render();return;}
    const job=(async()=>{
      try{
        if(!await loadData()||uid!==uidNow())return;
        if(S.profile?.active===false){await sb.auth.signOut();return;}
        try{
          const r=await sb.rpc('ensure_stocktake_task',{p_force:false});
          if(!r.error&&uid===uidNow())await loadData({transactions:false,tables:STOCKTAKE_READS});
        }catch(_){}
        if(uid!==uidNow())return;initialisedOwner=uid;startRealtime();
        if(pendingOfflineCount())setTimeout(syncOfflineQueue,250);
      }catch(e){
        if(uid!==uidNow())return;
        if(restoreOfflineSnapshot()){S.offline=true;S.offlineSyncError=null;S.notice={message:`Offline mode: showing saved inventory from ${fmtDate(S.offlineSnapshotAt)}.`,type:'success'};}
        else S.notice={message:parseError(e),type:'error'};
      }
      if(uid!==uidNow())return;
      applyLaunchPageFromUrl();ensureNavigationHistory();render();
    })();
    sessionJob=job;sessionJobOwner=uid;
    try{await job;}finally{if(sessionJob===job){sessionJob=null;sessionJobOwner='';}}
  }
  async function bootstrap(){
    const serial=authSerial,{data:{session}}=await sb.auth.getSession();
    if(serial!==authSerial)return;
    const hash=window.location.hash,qs=window.location.search;
    S.passwordMode=hash.includes('type=recovery')||hash.includes('type=invite')||qs.includes('type=recovery')||qs.includes('type=invite')||session?.user?.user_metadata?.must_set_password===true;
    await initialiseInventorySession(session,'INITIAL_SESSION');
  }
  sb.auth.onAuthStateChange((event,session)=>{
    const serial=++authSerial;
    if(!session)forgetSavedCopy(event);
    const uid=session?.user?.id||null;if(uid!==uidNow()){clearInventoryAccount();S.passwordMode=false;}S.session=session;
    if(event==='PASSWORD_RECOVERY'||session?.user?.user_metadata?.must_set_password===true)S.passwordMode=true;
    // Do not await Supabase requests inside the auth callback's auth lock.
    setTimeout(()=>{if(serial===authSerial)void initialiseInventorySession(session,event);},0);
  });

  function render() {
    stopScanner();
    ensureUiMode();
    scopeWork();
    if(S.session&&effectiveRole()==='staff'){
      const blocked=['locations','orders','reports','history','admin','users','binsetup','safetybridge','legacy','backup'];
      if(blocked.includes(S.page)||(S.page==='stocktake'&&!assignedOpenStocktake()))S.page='dashboard';
    }
    if(S.session&&!canAdmin()&&['admin','users','binsetup','safetybridge','legacy','backup'].includes(S.page))S.page='dashboard';
    if (!S.session) return renderLogin();
    if (S.passwordMode) return renderPasswordUpdate();
    const focused=document.activeElement;
    const resume=focused&&['homeSearch','itemSearch'].includes(focused.id)?[focused.id,focused.selectionStart,focused.selectionEnd]:null;
    const parent=['users','binsetup','safetybridge','legacy','backup'].includes(S.page)?'admin':S.page==='history'?'reports':null;
    app.innerHTML = shellHtml((parent?`<div class="toolbar"><button class="btn ghost" data-go="${parent}">← ${parent==='admin'?'Admin':'Reports'}</button></div>`:'')+pageHtml());
    bindShell();
    bindPage();
    if(resume){const el=document.getElementById(resume[0]);if(el){el.focus({preventScroll:true});el.setSelectionRange(resume[1],resume[2])}}
  }

  function renderLogin() {
    app.innerHTML = `
      <div class="login">
        <h1>Inventory Tracker</h1>
        <p class="muted">Sign in to scan, find and update stock.</p>
        <div class="notice warn"><strong>Keep your password private.</strong> Never share your Inventory Tracker password with anyone. If you think somebody may know it, use <strong>Forgot password</strong> to change it.</div>
        ${!navigator.onLine?'<div class="notice warn">No connection. Offline mode is available only if this device still has a previously signed-in session and saved inventory data.</div>':''}
        ${noticeHtml()}
        <form id="loginForm">
          <label>Email</label><input id="loginEmail" type="email" autocomplete="email" required>
          <label>Password</label><input id="loginPassword" type="password" autocomplete="current-password" required>
          <div class="actions"><button class="btn" type="submit">Sign in</button><button class="btn ghost" id="forgotBtn" type="button">Forgot password</button></div>
        </form>
      </div>`;
    document.getElementById('loginForm').onsubmit = async e => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const password = document.getElementById('loginPassword').value;
      const { error } = await sb.auth.signInWithPassword({email,password});
      if (error) { S.notice={message:parseError(error),type:'error'}; renderLogin(); }
    };
    document.getElementById('forgotBtn').onclick = async () => {
      const email = document.getElementById('loginEmail').value.trim();
      if (!email) { S.notice={message:'Enter your email address first.',type:'error'}; return renderLogin(); }
      const redirectTo = LIVE_APP_URL;
      const { error } = await sb.auth.resetPasswordForEmail(email,{redirectTo});
      S.notice = error ? {message:parseError(error),type:'error'} : {message:'Password reset email sent.',type:'success'};
      renderLogin();
    };
  }

  function renderPasswordUpdate() {
    app.innerHTML = `
      <div class="login">
        <h1>Set your password</h1>
        <p class="muted">Choose a new password for your Inventory Tracker account.</p>
        ${noticeHtml()}
        <form id="pwForm">
          <label>New password</label><input id="pw1" type="password" minlength="8" autocomplete="new-password" required>
          <label>Repeat password</label><input id="pw2" type="password" minlength="8" autocomplete="new-password" required>
          <div class="actions"><button class="btn" type="submit">Save password</button></div>
        </form>
      </div>`;
    document.getElementById('pwForm').onsubmit = async e => {
      e.preventDefault();
      const a=document.getElementById('pw1').value,b=document.getElementById('pw2').value;
      if (a!==b) { S.notice={message:'Passwords do not match.',type:'error'}; return renderPasswordUpdate(); }
      const currentMeta = S.session?.user?.user_metadata || {};
      const { error } = await sb.auth.updateUser({
        password:a,
        data:{...currentMeta,must_set_password:false,password_set_at:new Date().toISOString()}
      });
      if (error) { S.notice={message:parseError(error),type:'error'}; return renderPasswordUpdate(); }
      const { data:{ session } } = await sb.auth.getSession();
      S.session=session;
      S.passwordMode=false; history.replaceState({},'',location.pathname); setNotice('Password set. You can now use Inventory Tracker.'); render();
    };
  }

  function shellHtml(content) {
    const stock=[['items','Items']];
    if(canManage())stock.push(['locations','Locations']);
    if(canAdmin()||assignedOpenStocktake())stock.push(['stocktake','Stocktake']);
    if(canAdmin())stock.push(['binsetup','Bin setup']);
    const manage=[['reports','Reports'],['history','Audit history']];
    if(canAdmin())manage.push(['admin','Admin']);
    const groups=[['dashboard','Home'],['items','Stock',stock],['scan','Scan']];
    if(canManage())groups.push(['orders','Orders'],['reports','Management',manage]);
    const current=([page,,children])=>page===S.page||children?.some(([k])=>k===S.page)||(page==='reports'&&['users','safetybridge','legacy','backup'].includes(S.page));
    const subnav=groups.find(current)?.[2]||[];
    const tabs=(entries,primary)=>entries.map(entry=>{const [key,title]=entry,active=primary?current(entry):key===S.page||key==='admin'&&['users','safetybridge','legacy','backup'].includes(S.page);
      return `<button type="button" data-page="${key}" ${active?'class="active" aria-current="page"':''}>${title}</button>`;
    }).join('');
    const modeLabel=isAdminUserMode()?'User mode':'Admin';
    return `<div class="shell">
      <div class="topbar"><div><div class="brand">Inventory Tracker <span class="app-version-badge">v${APP_VERSION}</span></div><div class="userline">${esc(S.profile?.display_name || S.session.user.email)} · ${esc(actualCanAdmin()?modeLabel:roleLabel(effectiveRole()))}</div></div><div class="top-actions"><button class="btn secondary" data-page="alerts">Alerts</button><button class="btn secondary" data-page="help">Help</button>${actualCanAdmin()?`<button class="btn secondary" id="viewModeBtn">${isAdminUserMode()?'Return to Admin':'Switch to User'}</button>`:''}<button class="btn secondary" id="logoutBtn">Sign out</button></div></div>
      <nav class="nav daily-nav" aria-label="Main">${tabs(groups,true)}</nav>
      ${subnav.length>1?`<nav class="stock-tabs" aria-label="Section">${tabs(subnav,false)}</nav>`:''}
      <main class="content">${noticeHtml()}${offlineStatusHtml()}${content}</main>
    </div>`;
  }

  function adminHtml(){
    if(!canAdmin())return '<div class="notice error">Admin access required.</div>';
    return `<div class="card"><h2>Admin</h2><div class="grid cards">${[['users','Users','Manage accounts and permissions'],['binsetup','Bin Setup','Manage storage positions'],['safetybridge','Safety Bridge','Review training links'],['legacy','Legacy Review','Review imported usage'],['backup','Backup','Export inventory data']].map(([page,title,description])=>`<button class="btn ghost nav-card" data-go="${page}"><strong>${title}</strong><small>${description}</small></button>`).join('')}<button class="btn ghost nav-card" id="adminSecurityHealth"><strong>Security &amp; System Health</strong><small>View checks and alerts</small></button></div></div>`;
  }

  function bindShell() {
    document.getElementById('logoutBtn').onclick = () => void signOutOfInventory();
    const modeBtn=document.getElementById('viewModeBtn');if(modeBtn)modeBtn.onclick=toggleAdminUserMode;
    document.querySelectorAll('[data-page]').forEach(b => b.onclick = () => navigatePage(b.dataset.page,{keepItemFilters:b.dataset.page==='items'}));
    const health=document.getElementById('adminSecurityHealth');if(health&&canAdmin())health.onclick=()=>void import('./security-health.js').then(module=>module.openSecurityHealth(sb,'inventory')).catch(e=>setNotice(parseError(e),'error'));
    const sync=document.getElementById('syncOfflineBtn');if(sync)sync.onclick=()=>syncOfflineQueue();
    const review=document.getElementById('reviewOfflineBtn');if(review)review.onclick=()=>showOfflineQueue();
  }

  function pageHtml() {
    if(S.page==='admin')return adminHtml();
    if (S.page==='scan') return scanHtml();
    if (S.page==='items') return itemsHtml();
    if (S.page==='locations') return locationsHtml();
    if (S.page==='orders') return ordersHtml();
    if (S.page==='stocktake') return stocktakeHtml();
    if (S.page==='reports') return reportsHtml();
    if (S.page==='history') return historyHtml();
    if (S.page==='help') return helpHtml();
    if (S.page==='alerts') return pushAlertsHelpCardHtml();
    if (S.page==='users') return usersHtml();
    if (S.page==='binsetup') return binSetupHtml();
    if (S.page==='safetybridge') return safetyBridgeHtml();
    if (S.page==='legacy') return legacyReviewHtml();
    if (S.page==='backup') return backupHtml();
    return dashboardHtml();
  }


  const PHONE_ALERT_OPTIONS=[
    ['alert_low_stock','New low-stock items','Alert only when another item becomes low, with the full outstanding list.',true],
    ['alert_overdue_orders','Overdue purchase orders','Open orders beyond their expected date.',true],
    ['alert_watchdog','System and stock integrity issues','Warnings from Inventory Watchdog.',true],
    ['alert_stocktake','Overdue assigned stocktakes','Stocktake tasks assigned to you.',false],
    ['alert_sync_failure','Failed offline synchronisation','Offline stock movements that could not be saved.',false]
  ];
  function pushAlertsHelpCardHtml(){
    const manager=canManage();
    const options=PHONE_ALERT_OPTIONS.filter(option=>!option[3]||manager);
    const toggles=options.map(([key,label,description])=>
      '<label class="phone-alert-option"><input type="checkbox" data-push-pref="'+key+'" '+
      (S.pushPreferences?.[key]!==false?'checked':'')+' disabled>'+
      '<span><strong>'+esc(label)+'</strong><small>'+esc(description)+'</small></span></label>'
    ).join('');
    return '<div class="card help-card">'+
      '<h2>Phone alerts</h2>'+
      '<p class="muted">Your own settings for this phone. Notifications can arrive when the app is closed. Other users and phones are unaffected.</p>'+
      '<div id="pushAlertStatus" class="muted" role="status">Checking this device…</div>'+
      '<div class="actions"><button class="btn secondary" id="pushAlertsBtn" type="button">Phone alerts</button>'+
      '<button class="btn secondary" id="pushTestBtn" type="button">Test on this phone</button></div>'+
      '<div id="pushAlertPreferences" class="phone-alert-settings"><strong>Choose which alerts reach this phone</strong>'+
      toggles+'</div>'+
      '<p class="muted">Low-stock alerts are not repeated hourly. New alerts include the items already low. The test button checks phone display only, not scheduled server delivery.</p>'+
      '<div class="muted">Android supports Web Push. On iPhone/iPad, add the web app to the Home Screen and allow notifications.</div>'+
      '</div>';
  }

  function bindPhoneAlerts(){
    const btn=document.getElementById('pushAlertsBtn');
    const test=document.getElementById('pushTestBtn');
    const status=document.getElementById('pushAlertStatus');
    if(!btn||!status)return;
    const paint=()=>{
      if(!btn.isConnected)return;
      const s=S.pushStatus;
      if(s==='enabled'){
        status.textContent='Phone alerts are ON for this device.';
        btn.textContent='Turn all phone alerts OFF';
        btn.className='btn danger';
      }else if(s==='blocked'){
        status.textContent='Notifications are blocked by your phone/browser. Enable them in device settings.';
        btn.textContent='Phone alerts blocked';btn.className='btn secondary';
      }else if(s==='unsupported'){
        status.textContent='This browser does not support Web Push for Inventory Tracker.';
        btn.textContent='Not supported';btn.className='btn secondary';
      }else if(s==='error'){
        status.textContent='Could not verify phone alert settings. Check your connection, then retry.';
        btn.textContent='Retry connection';btn.className='btn secondary';
      }else if(s==='unknown'){
        status.textContent='Checking notification settings…';
        btn.textContent='Checking';btn.className='btn secondary';
      }else{
        status.textContent='Phone alerts are OFF for this device.';
        btn.textContent='Enable all phone alerts';btn.className='btn good';
      }
      btn.disabled=!!S.pushBusy||['blocked','unsupported','unknown'].includes(s);
      if(test)test.disabled=!!S.pushBusy||s!=='enabled';
      document.querySelectorAll('[data-push-pref]').forEach(el=>{
        el.checked=!!S.pushPreferences?.[el.dataset.pushPref];
        el.disabled=!!S.pushBusy||s!=='enabled';
      });
    };
    paint();
    refreshPushStatus().then(()=>{if(S.page==='alerts')paint();}).catch(()=>{if(S.page==='alerts')paint();});
    btn.onclick=async()=>{
      if(S.pushBusy)return;
      S.pushBusy=true;paint();
      try{
        if(S.pushStatus==='enabled'){
          await disableInventoryPush();
          setNotice('Phone alerts turned off for this device.');
        }else if(S.pushStatus==='error'){
          await refreshPushStatus();
          setNotice('Phone alert connection checked.');
        }else{
          await enableInventoryPush();
          setNotice('Phone alerts enabled. Set individual alerts below.');
        }
      }catch(e){setNotice(parseError(e),'error');}
      finally{S.pushBusy=false;if(S.page==='alerts')render();}
    };
    document.querySelectorAll('[data-push-pref]').forEach(el=>{
      el.onchange=async()=>{
        if(S.pushBusy)return;
        const key=el.dataset.pushPref;
        const desired=el.checked;
        S.pushBusy=true;paint();
        try{
          await updateInventoryPushPreferences({[key]:desired});
          setNotice('Phone alert preferences saved.');
        }catch(e){
          el.checked=!desired;
          setNotice(parseError(e),'error');
        }finally{S.pushBusy=false;if(S.page==='alerts')render();}
      };
    });
    if(test)test.onclick=async()=>{
      if(S.pushBusy)return;
      S.pushBusy=true;paint();
      try{await testInventoryPhoneDisplay();setNotice('Test notification requested on this phone.');}
      catch(e){setNotice(parseError(e),'error');}
      finally{S.pushBusy=false;if(S.page==='alerts')render();}
    };
  }

  function helpHtml() {
    const role=String(effectiveRole()||'staff');
    const roleName=esc(roleLabel(role));

    const common=`
      <div class="card help-role-banner">
        <h3>Finding and updating stock</h3>
        <p>Search Home by name, code or bin. Choose Use, Add or Move, then check the item, location and quantity before confirming. Scan next item after saving returns you to the scanner.</p>
        <p>Stock opens the item list and available storage and stocktake tools. Scan includes photo search. A fitting or location photo can help identify a part. Always check the suggested item.</p>
        ${canManage()?'<p>Orders groups requests and deliveries. Management opens reports and audit history. Administrators can select Admin there.</p>':''}
        <h2>Help</h2>
        <p><strong>Your role: ${roleName}</strong></p>
        <p class="muted">Use your own login so stock actions and audit history are recorded against the correct person.</p>
        ${actualCanAdmin()?`<div class="help-tip"><strong>Admin/User view switch:</strong> use the header switch for day-to-day work as a normal User. It changes only what the interface shows; your account and audit identity remain Admin. Switch back to Admin when you need Users, Bin Setup, Safety Bridge, Legacy or Backup.</div>`:''}
      </div>

      <h2 class="help-heading">Everyday use</h2>
      <div class="help-grid">
        <div class="card help-card">
          <h3>Find an item</h3>
          <ul>
            <li>Use <strong>Scan</strong> to scan the QR label on the bin/item.</li>
            <li>Or open <strong>Items</strong> and search by item name, item code, category, location or Bin Ref.</li>
            <li>Favourites, recent items and frequently used items make repeat jobs quicker.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Add / Use / Move / Adjust</h3>
          <ul>
            <li><strong>Add:</strong> stock has physically arrived or been added.</li>
            <li><strong>Use:</strong> stock has been consumed/used. This counts towards usage reports and Suggested Orders. If Safety Bridge is enabled for that item, your Safety Tracker training is checked before the Use form opens. Training due within 7 days gives an amber warning; due/overdue training allows one final warned use, then blocks future Use until training is completed.</li>
            <li><strong>Move:</strong> transfer stock between locations/bins. Overall stock does not change and it is not usage.</li>
            <li><strong>Adjust:</strong> correct a stock-count error. Adjustments do not count as usage.</li>
          </ul>
          <div class="help-warning"><strong>Important:</strong> if stock is missing because it was actually used but somebody forgot to record it, record it as <strong>Use</strong>, not Adjust. This keeps usage and Suggested Orders accurate.</div>
        </div>

        <div class="card help-card">
          <h3>Locations and bins</h3>
          <ul>
            <li>Select the main <strong>Location</strong>, then the Bin Ref.</li>
            <li>Admin Bin Setup offers Rename and Remove. Rename keeps stock and default assignments; Remove removes a dropdown choice and retains occupied bins. Select a location in Items to search its stock, or use Locations → View stock. Locations can use an Admin-managed <strong>controlled bin dropdown</strong> or manual Bin Ref entry.</li>
            <li>Controlled bin lists are shared with every user/device.</li>
            <li>Admins can add ranges (for example Bin 1–50), individual bins, or convert existing bins to controlled choices.</li>
            <li><strong>No bin / Unallocated</strong> is available where appropriate.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Default storage</h3>
          <ul>
            <li>An item can have a Default Location and Bin Ref.</li>
            <li>Add Stock, Move destination and Receive Delivery use that default automatically.</li>
            <li>You can override the destination for an individual transaction.</li>
            <li>Changing an item's default does not move existing stock.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Offline mode</h3>
          <ul>
            <li>After a successful online login/load, saved stock data can be used when the connection drops.</li>
            <li>Scan/search and Add, Use, Move and Adjust can be queued offline.</li>
            <li>Queued actions sync automatically when the connection returns.</li>
            <li>Check the offline banner for pending actions or sync errors.</li>
          </ul>
          <div class="help-tip">Stock shown offline may be older than the live database until the device reconnects and syncs.</div>
        </div>
        <div class="card help-card">
          <h3>Phone alerts</h3>
          <p>Tap <strong>Alerts</strong> at the top of the screen to turn alerts on for this phone and choose which ones you get.</p>
        </div>

        <div class="card help-card">
          <h3>Stocktake</h3>
          <ul>
            <li>Your stocktake status is shown on the <strong>Home</strong> screen.</li>
            <li>Count the physical stock in each listed Location/Bin.</li>
            <li>Enter the actual count, not the expected count.</li>
            <li>Completing the task creates audited stock corrections for differences.</li>
          </ul>
        </div>
      </div>

      <h2 class="help-heading">User guide</h2>
      <div class="help-grid">
        <div class="card help-card">
          <h3>What a User can do</h3>
          <ul>
            <li>Scan and search stock.</li>
            <li>View quantities and stock positions.</li>
            <li>Add, Use, Move and Adjust stock.</li>
            <li>Receive deliveries against open orders.</li>
            <li>Complete assigned stocktakes directly from the Home screen.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Simple User view</h3>
          <ul>
            <li>Users see only <strong>Home, Scan, Items and Help</strong>.</li>
            <li>Locations, Orders, Reports and History are kept out of the day-to-day User navigation. Users still receive ordered stock from the Deliveries card on Home or from the item itself.</li>
            <li>If a stocktake is assigned, the Home status card opens it directly.</li>
          </ul>
        </div>
      </div>`;

    const manager=`
      <h2 class="help-heading">Manager guide</h2>
      <div class="help-grid">
        <div class="card help-card">
          <h3>Items</h3>
          <ul>
            <li>Create and edit inventory items.</li>
            <li>Set category, reorder level, default storage and suppliers.</li>
            <li>Add/change item photos. Photos are cropped then resized/compressed before storage.</li>
            <li>Archive items rather than losing useful history.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Locations</h3>
          <ul>
            <li>Add, rename and remove stock locations where permitted.</li>
            <li>Controlled bins are managed centrally by Admin in <strong>Bin Setup</strong>.</li>
            <li>Managers can use the configured dropdowns but only Admin changes the standard bin lists.</li>
          </ul>
          <div class="help-tip">Renaming locations is preferable to creating duplicates where the physical location is the same.</div>
        </div>

        <div class="card help-card">
          <h3>Orders and suppliers</h3>
          <ul>
            <li>Suggested Orders use actual <strong>Use</strong> transactions from the previous 3 completed months.</li>
            <li>Items at or below their reorder level are also suggested, with enough to get above it.</li>
            <li>To set missing minimum quantities, open Stock and tap <strong>No minimum set</strong>. Type a number beside each item and tap Save.</li>
            <li>To give items a home, open Stock and tap <strong>No location</strong>. Choose a location and bin beside each item and tap Save. No stock is moved.</li>
            <li>For label printer apps, filter the Stock list (for example by location) and tap <strong>Labels file</strong>. It downloads name, code, location, bin and QR value for the items shown. For new items only, choose <strong>Added today</strong> first. To pick particular items, tick the box beside each one; the file then holds only the ticked items.</li>
            <li>Current stock and stock already On Order are subtracted.</li>
            <li>Managers/Admins can create, edit and close purchase orders.</li>
            <li>Use supplier details against each item so ordering is quicker and consistent.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Reports and audit history</h3>
          <ul>
            <li><strong>Reports</strong> shows usage and activity by item, user, location, bin and date range.</li>
            <li><strong>History</strong> records Add, Use, Move and Adjust actions with user/location details.</li>
            <li>Use reports to check unusual usage and help plan orders.</li>
          </ul>
        </div>
      </div>`;

    const admin=`
      <h2 class="help-heading">Admin guide</h2>
      <div class="help-grid">
        <div class="card help-card">
          <h3>Bin Setup</h3>
          <ul>
            <li>Open <strong>Bin Setup</strong> from the Admin navigation.</li>
            <li>Select a location, then add a numbered range or individual Bin Refs.</li>
            <li>Existing manual bins can be added to the controlled dropdown in one step.</li>
            <li>Remove bins or clear a controlled setup without deleting stock history.</li>
            <li>Item default bins are automatically selected and labelled <strong>(Default)</strong> on Add Stock, Move destination and Receive Delivery.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Users and roles</h3>
          <ul>
            <li>Open <strong>Users</strong> to invite people and set User, Manager or Admin roles.</li>
            <li>Change a registered email without losing the user's password, role or stock history.</li>
            <li>Disable users rather than deleting them so audit history is retained.</li>
            <li>Re-enable an account if the person needs access again later.</li>
            <li>Use <strong>Switch to User</strong> in the header for normal day-to-day stock work without the Admin-only screens. Your real role is not changed.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Category suggestions</h3>
          <ul>
            <li>Open <strong>Items → Category Review</strong> to see automatic suggestions for existing stock.</li>
            <li>Suggestions use item names plus categories you have already approved.</li>
            <li>Nothing is re-categorised automatically; approve a suggestion or edit the item yourself.</li>
            <li>New item forms show a live suggested category while you type.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Backups</h3>
          <ul>
            <li>Open <strong>Backup → Back up now</strong>.</li>
            <li>The ZIP contains inventory database records and can include item photos.</li>
            <li>It does not contain passwords or Supabase secrets.</li>
            <li>A weekly backup is a sensible default and a fresh backup should be taken before major database/app changes.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Stocktake administration</h3>
          <ul>
            <li>Admins can enable/disable automatic stocktakes.</li>
            <li>Set the interval, number of items per task and due period.</li>
            <li>Create the next stocktake immediately when needed.</li>
            <li>Reassign open stocktake tasks to another active user.</li>
          </ul>
        </div>

        <div class="card help-card">
          <h3>Legacy review</h3>
          <ul>
            <li>Use <strong>Legacy</strong> to review imported historical transactions.</li>
            <li>Classify/exclude old records where needed so historical imports do not distort real usage and Suggested Orders.</li>
            <li>Do not change legacy classifications simply to make reports look better; use the best available evidence.</li>
          </ul>
        </div>
      </div>`;

    return common + (canManage()?manager:'') + (canAdmin()?admin:'');
  }

  function stocktakeStatusCardHtml() {
    const task=assignedOpenStocktake();
    if(!task) return '';
    const overdue=task.status==='OVERDUE'||(task.due_at&&new Date(task.due_at).getTime()<Date.now());
    const cls=overdue?'danger':'warn';
    const label=overdue?'Stocktake overdue':'Stocktake due';
    return `<div class="card stocktake-status ${cls}" data-go="stocktake"><div class="muted">Stocktake</div><div class="stocktake-status-title">${overdue?'!':'•'} ${label}</div><div class="muted">${stocktakeItemsFor(task.id).length} items · due ${esc(fmtShortDate(task.due_at))}</div><div class="actions"><button class="btn ${overdue?'danger':'warn'}" type="button">Open stocktake</button></div></div>`;
  }

  function userDeliveryStatusCardHtml() {
    const outstanding=S.purchaseOrders.filter(o=>['OPEN','PART_RECEIVED'].includes(o.status));
    if(!outstanding.length)return '';
    const units=outstanding.reduce((a,o)=>a+orderRemaining(o),0);
    return `<div class="card stocktake-status warn" id="userDeliveriesCard"><div class="muted">Deliveries</div><div class="stocktake-status-title">• ${outstanding.length} order${outstanding.length===1?'':'s'} waiting</div><div class="muted">${qty(units)} unit${Math.abs(units-1)<1e-9?'':'s'} still on order</div><div class="actions"><button class="btn good" id="dashReceiveDeliveries" type="button">Receive delivery</button></div></div>`;
  }

  function openUserDeliveries() {
    const outstanding=S.purchaseOrders.filter(o=>['OPEN','PART_RECEIVED'].includes(o.status));
    showModal(`<header data-delivery-list><div><h2>Receive deliveries</h2><div class="muted">Open orders waiting to be received</div></div><button class="close" data-close>×</button></header>${orderSearch()}<div class="order-list">${outstanding.map(purchaseOrderCard).join('')||'<div class="notice good">No deliveries are waiting.</div>'}</div>`);
    bindOrderSearch(document.getElementById('modalBackdrop'));
    document.querySelectorAll('[data-receive-order]').forEach(b=>b.onclick=e=>{e.stopPropagation();openReceiveOrder(b.dataset.receiveOrder);});
    document.querySelectorAll('[data-item]').forEach(el=>el.onclick=()=>openItem(el.dataset.item));
  }

  function dashboardHtml() {
    const active = S.items.filter(i=>i.active);
    const totalUnits = active.reduce((a,i)=>a+Math.max(0,itemTotal(i.id)),0);
    const low = active.filter(i => num(i.reorder_level)>0 && itemTotal(i.id)<=num(i.reorder_level));
    const mStart = new Date(); mStart.setDate(1); mStart.setHours(0,0,0,0);
    const usedMonth = S.transactions.filter(t=>countsAsUsage(t) && new Date(t.occurred_at)>=mStart).reduce((a,t)=>a+num(t.quantity),0);
    const onOrderUnits = S.purchaseOrders.filter(o=>['OPEN','PART_RECEIVED'].includes(o.status)).reduce((a,o)=>a+orderRemaining(o),0);
    const requestedUnits = S.purchaseOrders.filter(o=>o.status==='REQUESTED').reduce((a,o)=>a+num(o.quantity_ordered),0);
    const recent = S.transactions.slice(0,8);
    const userView=effectiveRole()==='staff';
    return `
      <section class="card find-stock">
        <form id="homeFind" role="search"><label for="homeSearch">Find stock</label><div class="find-line"><input type="search" id="homeSearch" autocomplete="off" placeholder="Name, code, location or bin" value="${esc(work.home)}"><button class="btn" type="submit">View all</button></div></form>
        <div class="home-tools"><button class="btn good" data-go="scan">Scan QR</button><button class="btn secondary" data-photo-search>Find by photo</button>${canManage()?'<button class="btn ghost" id="dashAddItem">Add item</button>':''}</div>
        <div id="homeMatches" class="item-list"></div>
      </section>
      ${stocktakeStatusCardHtml()}
      ${userView?userDeliveryStatusCardHtml():''}
      ${!userView&&onOrderUnits?`<button class="card delivery-shortcut" data-go="orders" data-order-tab-go="open">Receive deliveries · ${qty(onOrderUnits)} units outstanding →</button>`:''}
      ${dashboardPersonalHtml()}
      <details class="overview" ${!userView&&(low.length||requestedUnits)?'open':''}><summary>Stock overview${!userView?' · '+low.length+' low stock':''}</summary>
      <div class="grid cards" style="margin-top:1rem">
        <div class="card" role="button" tabindex="0" data-go="items"><div class="muted">Active items</div><div class="stat">${active.length}</div></div>
        <div class="card" role="button" tabindex="0" data-go="items" data-in-stock="1"><div class="muted">Units in stock</div><div class="stat">${qty(totalUnits)}</div></div>
        ${userView?`<div class="card"><div class="muted">Used this month</div><div class="stat">${qty(usedMonth)}</div></div>`:`<div class="card" data-go="items" data-low-stock-go="true" role="button" tabindex="0" title="View low-stock items"><div class="muted">Low-stock items</div><div class="stat">${low.length}</div></div><div class="card" data-go="orders" data-order-tab-go="requested" role="button" tabindex="0" title="Open Requests"><div class="muted">Units requested</div><div class="stat">${qty(requestedUnits)}</div></div><div class="card" data-go="orders" data-order-tab-go="open" role="button" tabindex="0" title="Open On Order"><div class="muted">Units on order</div><div class="stat">${qty(onOrderUnits)}</div></div><div class="card" data-go="reports" data-month-usage="1" role="button" tabindex="0"><div class="muted">Used this month</div><div class="stat">${qty(usedMonth)}</div></div>`}
      </div>
      </details>
      ${S.offline?`<div class="notice warn"><strong>Offline stock mode:</strong> QR/manual search and stock Add, Use, Move and Adjust are available. Orders, user/admin changes, stocktake submission and other database changes need a connection. Any queued stock changes are checked against the live database when syncing.</div>`:''}
      ${!userView&&S.watchdogIssues?.length?`<div class="notice ${watchdogSeverity()==='CRITICAL'?'error':'warn'}" style="margin-top:1rem"><strong>System health: ${watchdogSeverity()==='CRITICAL'?'critical issue':'check required'}.</strong> ${S.watchdogIssues.length} open integrity issue${S.watchdogIssues.length===1?'':'s'} detected by the automatic watchdog. <button class="btn ghost small" id="watchdogDetailsBtn" type="button">Details</button></div>`:''}
      ${canAdmin()&&backupDue()?`<div class="notice warn" style="margin-top:1rem"><strong>Admin backup due.</strong> ${lastBackupAt()?`Last backup: ${esc(fmtDate(lastBackupAt()))}.`:'No app backup has been recorded on this device yet.'} <button class="btn ghost" data-go="backup">Open Backup</button></div>`:''}
      ${!userView&&low.length?`<div class="card"><h3>Low stock</h3><div class="item-list">${low.slice(0,8).map(itemRowHtml).join('')}</div></div>`:''}
      ${!userView?`<details class="card" style="margin-top:1rem"><summary>Recent activity</summary>${transactionTable(recent)}</details>`:''}`;
  }

  function scanHtml() {
    return `<div class="scan-box">
      <div class="card"><button type="button" class="btn secondary" data-photo-search>Find item by photo</button><h2>Scan Stock QR</h2><p class="muted">Point the rear camera at the QR code on the bin or item label. For small labels, use <strong>Small QR Auto</strong> and keep the code near the centre guide.</p>
        <div id="reader" class="scanner live-scanner">
          <video id="qrVideo" playsinline muted autoplay></video>
          <canvas id="qrCanvas" class="hidden"></canvas>
          <div class="qr-guide" aria-hidden="true"></div>
          <div id="scanModeBadge" class="scan-mode-badge">Normal scan</div>
        </div>
        <div id="scanStatus" class="notice">Starting rear camera…</div>
        <div id="scanCameraWrap" class="hidden"><label for="scanCameraSelect">Camera / lens</label><select id="scanCameraSelect"></select><p class="muted">If the label looks blurred, try another rear camera.</p></div><div id="scanFocusWrap" class="hidden"><label for="scanFocusSlider">Manual focus</label><input id="scanFocusSlider" type="range"><p class="muted">Move slowly until the QR edges are sharp. Refocus returns to autofocus.</p></div><div class="camera-tools">
          <button class="btn ghost" id="smallQrBtn" type="button" aria-pressed="false">Small QR Auto</button>
          <button class="btn ghost hidden" id="refocusBtn" type="button">Refocus</button>
          <button class="btn ghost hidden" id="torchBtn" type="button" aria-pressed="false">Torch</button>
        </div>
        <div id="zoomWrap" class="camera-zoom hidden">
          <label for="zoomSlider">Camera zoom <strong id="zoomValue">1.0×</strong></label>
          <input id="zoomSlider" type="range" min="1" max="4" step="0.1" value="1">
        </div>
        <div class="actions">
          <button class="btn secondary" id="stopScan">Stop camera</button>
          <button class="btn ghost" id="scanPhotoBtn">Scan QR from photo</button>
          <input id="scanPhotoInput" class="hidden" type="file" accept="image/*" capture="environment">
          <button class="btn ghost" data-go="items">Manual search instead</button>
        </div>
      </div>
      <div class="card" style="margin-top:1rem"><label>Or type/scan code</label><div class="toolbar"><input id="scanText" placeholder="Item or stock QR code"><button class="btn" id="scanFind">Find</button></div></div>
    </div>`;
  }

  function stockRow(i){
    if(!i.active)return itemRowHtml(i);
    const has=itemTotal(i.id)>0;
    return `<article class="stock-result">${itemRowHtml(i)}<div class="row-tools" aria-label="${esc(i.name)} stock actions">${[['USE','Use'],['ADD','Add'],['MOVE','Move']].map(([type,label])=>`<button type="button" class="btn ${type==='USE'?'good':'ghost'}" data-quick="${type}" data-for-item="${esc(i.id)}" ${type!=='ADD'&&!has?'disabled':''}>${label}</button>`).join('')}</div></article>`;
  }
  function bindHomeSearch(){
    const field=document.getElementById('homeSearch'),list=document.getElementById('homeMatches');
    function update(){
      if(!field.isConnected)return;
      const found=work.home.trim()?filteredItems({search:work.home}):[];
      list.innerHTML=work.home.trim()?`<small role="status">${found.length} matching items${found.length>6?' · showing first 6':''}</small>${found.slice(0,6).map(stockRow).join('')}`:'';
      list.querySelectorAll('[data-item]').forEach(el=>el.onclick=()=>openItem(el.dataset.item));
      hydrateItemThumbnails(list);
    }
    field.oninput=()=>{work.home=field.value;clearTimeout(field.timer);field.timer=setTimeout(update,125)};
    document.getElementById('homeFind').onsubmit=e=>{
      e.preventDefault();rememberPage();
      Object.assign(S,{search:field.value,categoryFilter:'',locationFilter:'',positionFilter:'',lowStockFilter:false,noMinFilter:false,noLocFilter:false,addedDays:'',inStockOnly:false,showArchived:false});
      navigatePage('items',{keepItemFilters:true});
    };
    update();
  }
  app.addEventListener('click',async e=>{
    const b=e.target.closest('[data-quick]');if(!b||b.disabled||app.dataset.quickBusy||!S.profile?.active)return;
    const item=byId(S.items,b.dataset.forItem);if(!item?.active)return;
    const source=S.page==='items'&&S.positionFilter&&itemPositions(item.id).some(p=>p.location_id===S.positionFilter)?S.positionFilter:null;
    app.dataset.quickBusy='1';b.disabled=true;
    try{rememberPage();await requestStockAction(item,b.dataset.quick,b.dataset.quick==='ADD'?null:source)}
    finally{delete app.dataset.quickBusy;if(b.isConnected)b.disabled=false}
  });
  function itemRowHtml(i) {
    const total=itemTotal(i.id);
    const low=num(i.reorder_level)>0&&total<=num(i.reorder_level);
    const pos=itemPositions(i.id).slice(0,3).map(b=>`${esc(locationLabel(byId(S.locations,b.location_id)))} (${qty(b.quantity)})`).join(' · ');
    const catReview=canManage()?categoryReviewSuggestion(i):null;
    const catBadge=catReview?`<span class="badge warn category-suggest-badge">Suggested: ${esc(catReview.suggestion.category)}</span> `:'';
    return `<div class="item-row inventory-item-row ${i.active?'':'archived-row'}" data-item="${i.id}">${i.primary_photo_path?`<img class="item-thumb" data-photo-path="${esc(i.primary_photo_path)}" alt="">`:`<div class="item-thumb placeholder">📦</div>`}<div class="item-main"><div class="item-title">${esc(i.name)}${i.active?'':' <span class="badge muted">Archived</span>'}</div><div class="muted">${esc(i.item_code)}${i.category?' · '+esc(i.category):' · Uncategorised'}</div><div class="muted">${pos||'No stock location set'}</div>${catBadge}${low&&i.active?'<span class="badge low">Low stock</span> ':''}${itemOrderSummaryHtml(i.id)}</div><div class="qty">${qty(total)}</div></div>`;
  }

  function categoryNames() {
    const configured=S.categories.filter(c=>c.active).map(c=>c.name);
    const existing=S.items.map(i=>String(i.category||'').trim()).filter(Boolean);
    return [...new Set([...configured,...existing])].sort((a,b)=>a.localeCompare(b));
  }


  // v8.3.2 Category Suggestions
  // Suggestions are calculated from the current inventory, so existing items are
  // automatically included every time data syncs. Nothing is changed until a
  // manager/admin approves the suggested category.
  const CATEGORY_STOP_WORDS=new Set([
    'the','and','for','with','from','into','pack','pk','each','white','black','red','blue','green','grey','gray','small','large','medium','standard','trade','professional','pro','new','spare','replacement','part','parts','item','items','mm','cm','ml','kg','gram','grams','litre','litres','meter','metre','meters','metres','pcs','pc','piece','pieces','set','box','roll','single','double','triple'
  ]);
  const CATEGORY_SEED_GROUPS=[
    {aliases:['bulbs','bulb','lighting','lamps','lamp'],terms:[['gu10',10],['g9',9],['e27',9],['e14',9],['b22',9],['ba22',9],['sbc',9],['pygmy',9],['led bulb',10],['led lamp',9],['light bulb',10],['fluorescent tube',9],['lamp',5],['bulb',7]]},
    {aliases:['plumbing','pipework'],terms:[['copper pipe',9],['press fit',9],['m-profile',9],['compression fitting',9],['flexible hose',8],['flexi hose',8],['cistern',8],['flush valve',9],['fill valve',9],['isolation valve',9],['ball valve',8],['tap connector',8],['waste pipe',8],['pipe',5],['elbow',6],['coupling',6],['tee',5],['valve',5]]},
    {aliases:['electrical','electrics'],terms:[['light switch',12],['switch cover plate',12],['switch plate',11],['light switch cover',12],['switched socket',11],['socket outlet',10],['socket',9],['switch',8],['faceplate',8],['back box',9],['pattress',9],['fuse',8],['mcb',9],['rcbo',9],['rcd',9],['isolator',8],['contactor',8],['relay',7],['transformer',8],['cable',7],['flex cable',8],['plug',6],['junction box',8],['connector block',7],['terminal block',7]]},
    {aliases:['batteries','battery'],terms:[['battery',10],['batteries',10],['aa battery',10],['aaa battery',10],['cr2032',10],['lead acid',9]]},
    {aliases:['paint','paints','decorating','decoration'],terms:[['dulux',10],['hammerite',10],['paint',9],['emulsion',9],['satinwood',9],['eggshell',9],['matt',6],['primer',7],['undercoat',7],['varnish',7]]},
    {aliases:['sealants','sealant','adhesives','adhesive','glues','glue'],terms:[['sealant',10],['silicone',9],['caulk',9],['adhesive',9],['wood glue',10],['gorilla glue',10],['mapesil',10],['peel stop',8]]},
    {aliases:['fixings','fixing','fasteners','fastener'],terms:[['screw',8],['screws',8],['bolt',8],['bolts',8],['rawlplug',10],['wall plug',9],['anchor bolt',9],['washer',5],['nuts and bolts',9],['fixing',7]]},
    {aliases:['tools','tooling','hand tools','power tools'],terms:[['drill',7],['screwdriver',8],['spanner',8],['wrench',8],['pliers',8],['pipe cutter',8],['cutter',5],['saw',7],['chisel',7],['socket set',11],['tool',5]]},
    {aliases:['ppe','personal protective equipment','safety wear','safety equipment'],terms:[['safety glasses',10],['goggles',10],['ear defenders',10],['hard hat',10],['safety footwear',10],['safety boots',10],['protective gloves',9],['work gloves',8]]},
    {aliases:['cleaning','cleaners','cleaning products','janitorial'],terms:[['cleaner',7],['cleaning',8],['detergent',8],['descaler',9],['bleach',9],['polish',6],['wipes',6],['mop',7],['cloth',5]]},
    {aliases:['chemicals','chemical','lubricants','lubricant'],terms:[['wd-40',10],['wd40',10],['lubricant',9],['grease',8],['penetrating oil',9],['aerosol',6],['chemical',7],['diesel',6],['gas oil',6]]},
    {aliases:['hvac','heating','ventilation','air conditioning'],terms:[['fan coil',10],['fcu',9],['ahu',10],['air handling',10],['actuator',7],['fan belt',9],['air filter',8],['hvac',10]]},
    {aliases:['fire','fire alarm','fire safety'],terms:[['smoke detector',10],['optical smoke',10],['heat detector',10],['apollo discovery',10],['fire alarm',10],['call point',9],['sounder',7]]}
  ];

  const categoryNorm=v=>String(v||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
  const categoryTokenise=v=>categoryNorm(v).split(' ').filter(t=>t.length>1&&!CATEGORY_STOP_WORDS.has(t)&&!/^\d+(?:\.\d+)?$/.test(t));
  const categoryBigrams=tokens=>tokens.slice(0,-1).map((t,i)=>`${t} ${tokens[i+1]}`);
  const phraseIn=(text,phrase)=>` ${text} `.includes(` ${categoryNorm(phrase)} `);
  const sameCategory=(a,b)=>categoryNorm(a)===categoryNorm(b);
  const CATEGORY_PLACEHOLDERS=new Set(['imported','uncategorised','uncategorized','unknown','not set','n a','na']);
  const categoryIsPlaceholder=v=>!String(v||'').trim()||CATEGORY_PLACEHOLDERS.has(categoryNorm(v));

  function resolveSeedCategory(aliases,categories) {
    const list=categories.map(name=>({name,norm:categoryNorm(name)}));
    for(const alias of aliases){
      const a=categoryNorm(alias);
      const exact=list.find(x=>x.norm===a); if(exact)return exact.name;
    }
    for(const alias of aliases){
      const a=categoryNorm(alias);
      if(a.length<3)continue;
      const partial=list.find(x=>` ${x.norm} `.includes(` ${a} `)||` ${a} `.includes(` ${x.norm} `));
      if(partial)return partial.name;
    }
    return '';
  }

  function getCategoryModel() {
    if(S.categoryModel)return S.categoryModel;
    // Legacy placeholders such as "Imported" mean "not categorised yet".
    // They must never be learned from and must never become a suggestion target.
    const categories=categoryNames().filter(c=>!categoryIsPlaceholder(c));
    const tokenStats=new Map(),bigramStats=new Map();
    const add=(map,key,category)=>{
      if(!key)return;
      if(!map.has(key))map.set(key,new Map());
      const row=map.get(key);row.set(category,(row.get(category)||0)+1);
    };
    S.items.filter(i=>i.active&&!categoryIsPlaceholder(i.category)).forEach(i=>{
      const category=String(i.category||'').trim();
      const tokens=[...new Set(categoryTokenise(`${i.name||''} ${i.item_code||''}`))];
      const bigrams=[...new Set(categoryBigrams(categoryTokenise(i.name||'')))];
      tokens.forEach(t=>add(tokenStats,t,category));
      bigrams.forEach(t=>add(bigramStats,t,category));
    });
    S.categoryModel={categories,tokenStats,bigramStats};
    return S.categoryModel;
  }

  function addCategoryScore(scores,category,points,evidence) {
    if(!category||!Number.isFinite(points)||points<=0)return;
    if(!scores.has(category))scores.set(category,{score:0,evidence:[]});
    const row=scores.get(category);row.score+=points;
    if(evidence&&!row.evidence.includes(evidence)&&row.evidence.length<3)row.evidence.push(evidence);
  }

  function suggestCategoryFromText(text,currentCategory='') {
    const clean=categoryNorm(text);
    if(clean.length<2)return null;
    const model=getCategoryModel(),scores=new Map();
    const tokens=[...new Set(categoryTokenise(clean))];
    const bigrams=[...new Set(categoryBigrams(categoryTokenise(clean)))];

    // Direct category-name mentions are useful where item names are explicit.
    model.categories.forEach(category=>{
      const cn=categoryNorm(category);
      if(cn.length>=4&&phraseIn(clean,cn))addCategoryScore(scores,category,6,`name includes “${category}”`);
    });

    // Curated maintenance vocabulary gives useful suggestions even before the
    // inventory has enough examples to learn from.
    CATEGORY_SEED_GROUPS.forEach(group=>{
      const category=resolveSeedCategory(group.aliases,model.categories);
      if(!category)return;
      group.terms.forEach(([term,weight])=>{
        if(phraseIn(clean,term))addCategoryScore(scores,category,weight,`matched “${term}”`);
      });
    });

    // Learn from categories already approved in this inventory. A token/bigram
    // only becomes strong when it mostly points to one category.
    const learned=(map,key,base,label)=>{
      const stat=map.get(key);if(!stat)return;
      const total=[...stat.values()].reduce((a,b)=>a+b,0)||1;
      stat.forEach((count,category)=>{
        const purity=count/total;
        if(purity<0.58)return;
        const strength=base*purity*Math.min(2.6,0.7+count*0.45);
        addCategoryScore(scores,category,strength,`${label} “${key}”`);
      });
    };
    tokens.forEach(t=>learned(model.tokenStats,t,1.25,'learned from'));
    bigrams.forEach(t=>learned(model.bigramStats,t,2.6,'learned phrase'));

    const ranked=[...scores.entries()].map(([category,v])=>({category,...v})).sort((a,b)=>b.score-a.score);
    if(!ranked.length)return null;
    const top=ranked[0],second=ranked[1]?.score||0,margin=top.score-second;
    if(top.score<4.4||margin<0.8)return null;
    const percent=Math.max(62,Math.min(97,Math.round(55+Math.min(top.score,12)*2.7+Math.min(margin,8)*2.2)));
    const confidence=(top.score>=7.2&&margin>=2.0)?'High':'Medium';
    return {category:top.category,score:top.score,confidence,percent,evidence:top.evidence,currentMatches:sameCategory(currentCategory,top.category)};
  }

  function categorySuggestionForItem(item) {
    if(!item?.active)return null;
    const current=categoryIsPlaceholder(item.category)?'':(item.category||'');
    return suggestCategoryFromText(`${item.name||''} ${item.item_code||''}`,current);
  }

  function categoryReviewSuggestion(item) {
    const suggestion=categorySuggestionForItem(item);
    if(!suggestion||suggestion.currentMatches)return null;
    const placeholder=categoryIsPlaceholder(item.category);
    // Legacy/import placeholders are treated as uncategorised, so useful medium/high
    // suggestions are shown instead of being hidden as a supposed category mismatch.
    if(!placeholder&&suggestion.confidence!=='High')return null;
    return {item,suggestion,kind:placeholder?'uncategorised':'mismatch'};
  }

  function categoryReviewRows() {
    return S.items.filter(i=>i.active).map(categoryReviewSuggestion).filter(Boolean)
      .sort((a,b)=>(a.kind===b.kind?b.suggestion.percent-a.suggestion.percent:(a.kind==='uncategorised'?-1:1))||a.item.name.localeCompare(b.item.name));
  }

  function filteredItems(filters=S) {
    const q=filters.search.toLowerCase().trim();
    return S.items.filter(i=>filters.showArchived?!i.active:i.active).filter(i=>{
      if(filters.inStockOnly&&itemTotal(i.id)<=0)return false;
      if(filters.lowStockFilter&&!(num(i.reorder_level)>0&&itemTotal(i.id)<=num(i.reorder_level)))return false;
      if(filters.positionFilter&&!itemPositions(i.id).some(b=>b.location_id===filters.positionFilter))return false;
      if(filters.noMinFilter&&num(i.reorder_level)>0)return false;
      if(filters.noLocFilter&&hasLocation(i))return false;
      if(!addedWithin(i,filters.addedDays))return false;
      if(filters.categoryFilter && String(i.category||'')!==filters.categoryFilter) return false;
      if(filters.locationFilter&&!itemPositions(i.id).some(b=>num(b.quantity)>0&&byId(S.locations,b.location_id)?.location_name===filters.locationFilter))return false;
      if(!q) return true;
      const positionText=itemPositions(i.id).map(b=>locationLabel(byId(S.locations,b.location_id))).join(' ');
      return [i.name,i.item_code,i.qr_value,i.category,positionText].join(' ').toLowerCase().includes(q);
    });
  }

  // '1' means since midnight today; other values count back that many days.
  function addedWithin(item,days,now=new Date()) {
    if(!days) return true;
    const from=days==='1'?new Date(now.getFullYear(),now.getMonth(),now.getDate()):new Date(now.getTime()-Number(days)*86400000);
    return new Date(item.created_at)>=from;
  }

  function itemsHtml() {
    const filtered=filteredItems();
    const reviewCount=canManage()?categoryReviewRows().length:0;
    return `${(S.search||S.categoryFilter||S.locationFilter||S.inStockOnly||S.lowStockFilter||S.noMinFilter||S.noLocFilter||S.addedDays||S.positionFilter)?'<button class="btn ghost small" id="resetStockFilters">Clear all filters</button>':''}${S.inStockOnly?'<div class="notice">In stock only</div>':''}${(S.lowStockFilter||S.positionFilter)?`<div class="notice"><strong>${S.lowStockFilter?"Low-stock items":esc(locationLabel(byId(S.locations,S.positionFilter)))}</strong> <button class="btn ghost small" id="clearItemDrilldown">Clear filter</button></div>`:""}<div class="toolbar"><button class="btn secondary" data-photo-search>Find item by photo</button><input id="itemSearch" value="${esc(S.search)}" placeholder="Search item, code, location or bin"><select id="itemLocationFilter" aria-label="Stock location"><option value="">All locations</option>${locationNames().map(name=>`<option value="${esc(name)}" ${S.locationFilter===name?'selected':''}>${esc(name)}</option>`).join('')}</select><select id="categoryFilter"><option value="">All categories</option>${categoryNames().map(c=>`<option value="${esc(c)}" ${S.categoryFilter===c?'selected':''}>${esc(c)}</option>`).join('')}</select><select id="addedFilter" aria-label="Date added"><option value="">Added any time</option>${[['1','Added today'],['7','Added in last 7 days'],['30','Added in last 30 days']].map(([v,t])=>`<option value="${v}" ${S.addedDays===v?'selected':''}>${t}</option>`).join('')}</select>${canManage()?`<button class="btn" id="addItemBtn">Add new item</button><button class="btn ${reviewCount?'warn':'ghost'}" id="categoryReviewBtn">Category Review${reviewCount?` (${reviewCount})`:' ✓'}</button>`:''}${canAdmin()?`<button class="btn ghost" id="toggleArchivedBtn">${S.showArchived?'Active items':'Archived items'}</button><button class="btn ghost" id="manageCategoriesBtn">Categories</button><button class="btn ghost" id="labelsFileBtn">${labelsButtonText()}</button><button class="btn ghost" id="clearPicksBtn" ${pickedItems().length?'':'hidden'}>Clear ticks</button><button class="btn ${S.noMinFilter?'':'ghost'}" id="noMinBtn">${S.noMinFilter?'Show all items':`No minimum set (${noMinCount()})`}</button><button class="btn ${S.noLocFilter?'':'ghost'}" id="noLocBtn">${S.noLocFilter?'Show all items':`No location (${noLocCount()})`}</button>`:''}</div>
      <div id="itemCount" class="muted" style="margin-bottom:.6rem">${filtered.length} item${filtered.length===1?'':'s'}</div>
      <div id="itemList" class="item-list">${filtered.map(itemRow()).join('') || '<div class="card">No matching items.</div>'}</div>`;
  }

  // Ticked items go in the labels file even after the search or filters change.
  function pickRow(i) {
    return `<div class="pick-row" style="display:flex;gap:6px;align-items:stretch"><label style="display:flex;align-items:center;margin:0;padding:0 6px;cursor:pointer"><input type="checkbox" data-pick="${esc(i.id)}" ${S.picked.has(i.id)?'checked':''} aria-label="Tick ${esc(i.name)} for labels" style="width:26px;height:26px;margin:0"></label><div style="flex:1;min-width:0">${stockRow(i)}</div></div>`;
  }
  const pickedItems = () => S.items.filter(i=>i.active&&S.picked.has(i.id));
  const labelsButtonText = () => pickedItems().length?`Labels file (${pickedItems().length} ticked)`:'Labels file';
  function paintPicks() {
    const file=document.getElementById('labelsFileBtn'), clear=document.getElementById('clearPicksBtn');
    if(file) file.textContent=labelsButtonText();
    if(clear) clear.hidden=!pickedItems().length;
  }
  function bindPickRows(root) {
    root.querySelectorAll('[data-pick]').forEach(box=>box.onchange=()=>{box.checked?S.picked.add(box.dataset.pick):S.picked.delete(box.dataset.pick);paintPicks();});
  }

  // One row per ticked item, or per item on screen if none is ticked.
  function labelFileRows(items=pickedItems().length?pickedItems():filteredItems()) {
    const rows=[['Name','Item code','Location','Bin','QR value']];
    items.forEach(i=>{
      const inFilter=l=>l&&(!S.locationFilter||l.location_name===S.locationFilter)&&(!S.positionFilter||l.id===S.positionFilter);
      const held=itemPositions(i.id).map(b=>byId(S.locations,b.location_id)).filter(inFilter);
      const home=itemDefaultPosition(i);
      const place=(inFilter(home)&&(!held.length||held.includes(home))?home:held[0])||null;
      rows.push([i.name,i.item_code||'',place?.location_name||'',effectiveBinCode(place),i.qr_value||i.item_code||'']);
    });
    return rows;
  }
  function downloadLabelsFile() {
    const rows=labelFileRows();
    if(rows.length<2){setNotice('No items on screen to put in the file.','error');return;}
    downloadCSV(`labels-${todayISO()}.csv`,rows);
    setNotice(`Labels file made for ${rows.length-1} item${rows.length===2?'':'s'}.`);
  }

  // A location means stock held somewhere, or a default storage place.
  const hasLocation = i => itemPositions(i.id).length>0||!!i.default_location_id;
  const noLocCount = () => S.items.filter(i=>i.active&&!hasLocation(i)).length;
  const itemRow = () => S.noMinFilter?noMinRow:S.noLocFilter?noLocRow:canManage()&&!S.showArchived?pickRow:stockRow;
  function noLocRow(i) {
    const id=esc(i.id);
    return `<form class="card" data-loc-form="${id}" style="margin-bottom:.6rem">
      <div class="item-title" data-item="${id}" role="button" tabindex="0">${esc(i.name)}</div>
      <div class="muted">${esc(i.item_code||'')}</div>
      <select id="noLocName-${id}" required aria-label="Location for ${esc(i.name)}" style="margin-top:.5rem"><option value="">Choose location…</option>${locationNameOptions()}</select>
      <div><input id="noLocBin-${id}" list="noLocList-${id}" placeholder="Bin ref (optional)" aria-label="Bin ref for ${esc(i.name)}" style="margin-top:.5rem"><datalist id="noLocList-${id}"></datalist></div>
      <button class="btn" type="submit" style="margin-top:.5rem;width:100%">Save</button>
    </form>`;
  }
  function bindNoLocRows(root) {
    root.querySelectorAll('[data-loc-form]').forEach(form=>{
      const id=form.dataset.locForm, name=document.getElementById(`noLocName-${id}`), bin=document.getElementById(`noLocBin-${id}`), button=form.querySelector('button[type=submit]');
      bindBinRefSuggestions(`noLocName-${id}`,`noLocBin-${id}`,`noLocList-${id}`);
      // Kept so a background refresh does not wipe a half-made choice.
      const draft=S.noLocDrafts.get(id);
      if(draft){name.value=draft.name;name.dispatchEvent(new Event('change'));bin.value=draft.bin;const preset=document.getElementById(`noLocBin-${id}Preset`);if(preset&&!preset.hidden){preset.value=bin.value;bin.hidden=true;}}
      const keep=()=>S.noLocDrafts.set(id,{name:name.value,bin:bin.value});
      form.addEventListener('input',keep);form.addEventListener('change',keep);
      form.onsubmit=e=>{e.preventDefault();saveLocation(id,name.value,bin.value,form,button);};
    });
  }
  async function saveLocation(id,locationName,binRef,form,button) {
    const item=byId(S.items,id);
    if(!item||!locationName)return;
    if(S.offline||!navigator.onLine){setNotice('Connect to the internet to save a location.','error');return;}
    button.disabled=true;
    try{
      const position=await ensurePosition(locationName,binRef);
      const {data,error}=await sb.from('items').update({default_location_id:position,updated_at:new Date().toISOString()}).eq('id',id).select('id').single();
      if(error||!data)throw error||new Error('Try again.');
      item.default_location_id=position;
    }catch(e){button.disabled=false;setNotice(`${item.name}: not saved. ${parseError(e)}`,'error');return;}
    S.noLocDrafts.delete(id);form.remove();
    const count=document.getElementById('itemCount'), left=filteredItems().length;
    if(count) count.textContent=`${left} item${left===1?'':'s'}`;
    setNotice(`${item.name}: location ${locationName}${normalizeBin(binRef)?` → ${normalizeBin(binRef)}`:''} saved.`);
  }

  const noMinCount = () => S.items.filter(i=>i.active&&!(num(i.reorder_level)>0)).length;
  function noMinRow(i) {
    const where=itemPositions(i.id).map(b=>locationLabel(byId(S.locations,b.location_id))).join(', ');
    return `<form class="card" data-min-form="${esc(i.id)}" style="margin-bottom:.6rem">
      <div class="item-title" data-item="${esc(i.id)}" role="button" tabindex="0">${esc(i.name)}</div>
      <div class="muted">${esc(i.item_code||'')}${where?` · ${esc(where)}`:''} · In stock ${qty(itemTotal(i.id))}</div>
      <div style="display:flex;gap:8px;margin-top:.5rem">
        <input type="number" inputmode="decimal" min="0.01" step="0.01" required placeholder="Minimum qty" aria-label="Minimum quantity for ${esc(i.name)}" value="${esc(S.noMinDrafts.get(i.id)||'')}" style="flex:1;min-width:0;margin:0">
        <button class="btn" type="submit">Save</button>
      </div>
    </form>`;
  }
  function bindNoMinRows(root) {
    root.querySelectorAll('[data-min-form]').forEach(form=>{
      const id=form.dataset.minForm, input=form.querySelector('input'), button=form.querySelector('button');
      // Kept so a background refresh does not wipe a half-typed number.
      input.oninput=()=>S.noMinDrafts.set(id,input.value);
      form.onsubmit=e=>{e.preventDefault();saveMinimum(id,input.value,form,button);};
    });
  }
  async function saveMinimum(id,value,form,button) {
    const level=num(value), item=byId(S.items,id);
    if(!item||!(level>0))return;
    if(S.offline||!navigator.onLine){setNotice('Connect to the internet to save a minimum.','error');return;}
    button.disabled=true;
    const {data,error}=await sb.from('items').update({reorder_level:level,updated_at:new Date().toISOString()}).eq('id',id).select('id').single();
    if(error||!data){button.disabled=false;setNotice(`${item.name}: not saved. ${error?parseError(error):'Try again.'}`,'error');return;}
    item.reorder_level=level;S.noMinDrafts.delete(id);form.remove();
    const count=document.getElementById('itemCount'), left=filteredItems().length;
    if(count) count.textContent=`${left} item${left===1?'':'s'}`;
    setNotice(`${item.name}: minimum ${qty(level)} saved.`);
  }

  function refreshItemSearchResults() {
    if(history.state?.inventoryTracker&&!history.state.modal)history.replaceState(navState({modal:false}),'',location.href);
    const filtered=filteredItems();
    const count=document.getElementById('itemCount'), list=document.getElementById('itemList');
    if(count) count.textContent=`${filtered.length} item${filtered.length===1?'':'s'}`;
    if(list) {
      list.innerHTML=filtered.map(itemRow()).join('') || '<div class="card">No matching items.</div>';
      bindNoMinRows(list);bindNoLocRows(list);bindPickRows(list);
      list.querySelectorAll('[data-item]').forEach(el=>el.onclick=()=>openItem(el.dataset.item));
      hydrateItemThumbnails(list);
    }
  }

  function locationsHtml() {
    const positive=S.balances.filter(b=>num(b.quantity)>0);
    const names=locationNames();
    const overall=positive.reduce((a,b)=>a+num(b.quantity),0);
    const locCards=names.map(name=>{
      const ids=new Set(positionsForLocation(name).map(l=>l.id));
      const balances=positive.filter(b=>ids.has(b.location_id));
      const units=balances.reduce((a,b)=>a+num(b.quantity),0);
      const items=new Set(balances.map(b=>b.item_id));
      const controlled=controlledBinSummary(name);
      return `<div class="card"><div class="muted">Location</div><div class="item-title" style="margin:.2rem 0 .45rem">${esc(name)}</div><div class="stat">${qty(units)}</div><div class="muted">${items.size} item${items.size===1?'':'s'} · total units</div>${controlled?`<div class="badge good" style="margin-top:.55rem">${esc(controlled)}</div>`:'<div class="badge muted" style="margin-top:.55rem">Manual Bin Ref</div>'}<div class="actions"><button type="button" class="btn secondary" data-location-stock="${esc(name)}">View stock</button></div><details><summary>Bins</summary><div class="actions">${positionsForLocation(name).map(p=>`<button class="btn ghost small" type="button" data-position-stock="${esc(p.id)}">${esc(effectiveBinCode(p)||"Unallocated")} · ${qty(positive.filter(b=>b.location_id===p.id).reduce((a,b)=>a+num(b.quantity),0))}</button>`).join("")}</div></details>${canManage()?`<div class="actions"><button class="btn ghost" data-rename-location="${esc(name)}">Rename</button><button class="btn danger" data-delete-location="${esc(name)}">Delete</button></div>`:''}</div>`;
    }).join('');
    return `<div class="toolbar">${canManage()?'<button class="btn" id="addLocationBtn">Add location</button>':''}${canAdmin()?'<button class="btn secondary" data-go="binsetup">Bin Setup</button>':''}</div>
      <div class="card"><h2>Locations</h2><p class="muted">Locations can use a controlled bin dropdown or a flexible manual Bin Ref. Admin can create and change controlled bin lists at any time from <strong>Bin Setup</strong>.</p></div>
      <div class="grid cards" style="margin-top:1rem"><div class="card"><div class="muted">Overall stock</div><div class="stat">${qty(overall)}</div></div>${locCards||'<div class="card">No active locations yet.</div>'}</div>`;
  }

  function completedMonthWindows(count=3, now=new Date()) {
    const out=[];
    for(let back=count;back>=1;back--){
      const start=new Date(now.getFullYear(),now.getMonth()-back,1);
      const end=new Date(now.getFullYear(),now.getMonth()-back+1,1);
      out.push({
        start,end,
        label:start.toLocaleDateString(undefined,{month:'short',year:'numeric'})
      });
    }
    return out;
  }

  function orderUsageWindows(now=new Date()) {
    const start=new Date(now.getFullYear(),now.getMonth(),1);
    return [...completedMonthWindows(2,now),{start,end:new Date(now.getTime()+1),label:start.toLocaleDateString(undefined,{month:'short',year:'numeric'})+' MTD'}];
  }

  function suggestedOrderRows(now=new Date()) {
    const months=completedMonthWindows(3,now);
    const visibleMonths=orderUsageWindows(now);
    return S.items.filter(i=>i.active).map(i=>{
      const usageIn=w=>S.transactions
        .filter(t=>countsAsUsage(t)&&t.item_id===i.id&&new Date(t.occurred_at)>=w.start&&new Date(t.occurred_at)<w.end)
        .reduce((a,t)=>a+num(t.quantity),0);
      const monthly=months.map(usageIn);
      const visibleUsage=[monthly[1],monthly[2],usageIn(visibleMonths[2])];
      const used3=monthly.reduce((a,v)=>a+v,0);
      const avg=used3/3;
      const current=itemTotal(i.id);
      const onOrder=itemOnOrder(i.id);
      const requested=itemRequested(i.id);
      // Requested is not stock on order; it is shown separately to avoid duplicate requests.
      const forUsage=Math.max(0,Math.ceil(Math.max(0,avg-current-onOrder)-1e-9));
      // Low stock means at or below the reorder level: suggest enough whole units to get above it.
      const level=num(i.reorder_level),held=current+onOrder;
      const forLevel=level>0&&held<=level?Math.floor(level-held+1e-9)+1:0;
      const suggested=Math.max(forUsage,forLevel);
      const coverage=avg>0?(current+onOrder)/avg:null;
      return {item:i,monthly,visibleUsage,used3,avg,current,onOrder,requested,suggested,coverage,supplier:preferredSupplier(i.id)};
    }).sort((a,b)=>b.suggested-a.suggested||b.avg-a.avg||a.item.name.localeCompare(b.item.name));
  }

  function orderStatusLabel(v) {
    return ({REQUESTED:'Requested',OPEN:'On order',PART_RECEIVED:'Part received',COMPLETED:'Completed',CANCELLED:'Cancelled'})[v] || v;
  }

  function requestedOrderCard(o) {
    return `<div class="card order-card">
      <div class="order-card-head"><div><div class="item-title">${esc(itemName(o.item_id))}</div>
        <div class="muted">${esc(o.supplier_name||'Supplier not chosen')}${o.supplier_ref?` · Ref ${esc(o.supplier_ref)}`:''}</div></div>
        <span class="badge warn">Requested</span></div>
      <div class="order-metrics"><div><span>Quantity requested</span><strong>${qty(o.quantity_ordered)}</strong></div>
        <div><span>Requested on</span><strong>${esc(fmtShortDate(o.requested_at||o.updated_at))}</strong></div></div>
      <div class="muted">Requested by: ${esc(userName(o.requested_by))}</div>
      ${o.notes?`<div class="muted" style="margin-top:.35rem">${esc(o.notes)}</div>`:''}
      <div class="actions">
        ${canManage()?`<button class="btn good" data-confirm-request="${o.id}">Confirm ordered</button><button class="btn ghost" data-edit-request="${o.id}">Edit request</button><button class="btn danger" data-cancel-request="${o.id}">Cancel request</button>`:''}
        <button class="btn ghost" data-item="${o.item_id}">Open item</button>
      </div>
    </div>`;
  }
  function purchaseOrderCard(o) {
    const item=byId(S.items,o.item_id);
    const remaining=orderRemaining(o);
    const received=num(o.quantity_received);
    const statusClass=o.status==='PART_RECEIVED'?'warn':o.status==='COMPLETED'?'good':o.status==='CANCELLED'?'muted':'order';
    const expected=o.expected_date?fmtShortDate(o.expected_date):'—';
    return `<div class="card order-card">
      <div class="order-card-head"><div><div class="item-title">${esc(item?.name||'Unknown item')}</div><div class="muted">${esc(o.supplier_name||'Supplier not set')}${o.supplier_ref?` · Ref ${esc(o.supplier_ref)}`:''}</div></div><span class="badge ${statusClass}">${esc(orderStatusLabel(o.status))}</span></div>
      <div class="order-metrics">
        <div><span>Ordered</span><strong>${qty(o.quantity_ordered)}</strong></div>
        <div><span>Received</span><strong>${qty(received)}</strong></div>
        <div><span>Still on order</span><strong>${qty(remaining)}</strong></div>
      </div>
      <div class="muted">Order ref: ${esc(o.order_reference||'—')} · Ordered ${esc(fmtShortDate(o.ordered_at))} · Expected ${esc(expected)}</div>
      <div class="muted">Ordered by: ${esc(userName(o.ordered_by))}${o.requested_at?' · Requested '+esc(fmtShortDate(o.requested_at))+' by '+esc(userName(o.requested_by)):''}</div>
      ${o.notes?`<div class="muted" style="margin-top:.35rem">${esc(o.notes)}</div>`:''}
      <div class="actions">
        ${['OPEN','PART_RECEIVED'].includes(o.status)?`<button class="btn good" data-receive-order="${o.id}">Receive delivery</button>`:''}
        ${canManage()&&['OPEN','PART_RECEIVED'].includes(o.status)?`<button class="btn ghost" data-edit-order="${o.id}">Edit order</button><button class="btn danger" data-cancel-order="${o.id}">Close / cancel</button>`:''}
        <button class="btn ghost" data-item="${o.item_id}">Open item</button>
      </div>
    </div>`;
  }

  function orderSearch(){
    return `<label class="order-search">Find an order<input type="search" placeholder="Item, supplier or reference" value="${esc(work.orders)}"></label><div class="match-count muted" role="status"></div>`;
  }
  function bindOrderSearch(root){
    const input=root?.querySelector('.order-search input');if(!input)return;
    const cards=[...root.querySelectorAll('.order-list .order-card')],count=root.querySelector('.match-count');
    const filter=()=>{
      work.orders=input.value;
      const words=input.value.trim().toLowerCase().split(/\s+/);let found=0;
      for(const card of cards){
        const text=card.textContent.toLowerCase();
        card.hidden=!words.every(word=>text.includes(word));if(!card.hidden)found++;
      }
      count.textContent=work.orders.trim()?found+' of '+cards.length+' orders shown':'';
    };
    input.oninput=filter;filter();
  }
  function ordersHtml() {
    const now=new Date();
    const months=orderUsageWindows(now);
    const all=suggestedOrderRows(now);
    const needs=all.filter(r=>r.suggested>0);
    const totalSuggested=needs.reduce((a,r)=>a+r.suggested,0);
    const outstanding=S.purchaseOrders.filter(o=>['OPEN','PART_RECEIVED'].includes(o.status));
    const outstandingUnits=outstanding.reduce((a,o)=>a+orderRemaining(o),0);
    const requested=S.purchaseOrders.filter(o=>o.status==='REQUESTED');
    const requestedUnits=requested.reduce((a,o)=>a+num(o.quantity_ordered),0);
    const history=S.purchaseOrders.filter(o=>['COMPLETED','CANCELLED'].includes(o.status));

    const tabs=`<div class="order-tabs">
      <button class="${S.orderTab==='suggested'?'active':''}" data-order-tab="suggested">Suggested</button>
      <button class="${S.orderTab==='requested'?'active':''}" data-order-tab="requested">Requested <span class="count">${requested.length}</span></button>
      <button class="${S.orderTab==='open'?'active':''}" data-order-tab="open">On Order <span class="count">${outstanding.length}</span></button>
      <button class="${S.orderTab==='history'?'active':''}" data-order-tab="history">History</button>
    </div>`;

    if(S.orderTab==='requested') {
      return `<div class="card"><h2>Requests awaiting order</h2><p class="muted">These have been requested but not yet ordered from a supplier. They do not count as On Order or deliveries.</p>${tabs}</div>
        <div class="grid cards" style="margin-top:1rem"><div class="card"><div class="muted">Requests awaiting confirmation</div><div class="stat">${requested.length}</div></div><div class="card"><div class="muted">Units requested</div><div class="stat">${qty(requestedUnits)}</div></div></div>
        ${orderSearch()}<div class="order-list" style="margin-top:1rem">${requested.map(requestedOrderCard).join('')||'<div class="card">No outstanding requests.</div>'}</div>`;
    }
    if(S.orderTab==='open') {
      return `<div class="card"><h2>Orders</h2><p class="muted">Everyone can see what has been ordered. Any active user can receive a delivery; only admins/managers can create, edit or close orders.</p>${tabs}</div>
        <div class="grid cards" style="margin-top:1rem"><div class="card"><div class="muted">Open orders</div><div class="stat">${outstanding.length}</div></div><div class="card"><div class="muted">Units still on order</div><div class="stat">${qty(outstandingUnits)}</div></div></div>
        ${orderSearch()}<div class="order-list" style="margin-top:1rem">${outstanding.map(purchaseOrderCard).join('')||'<div class="card">Nothing is currently on order.</div>'}</div>`;
    }

    if(S.orderTab==='history') {
      const rows=history.map(o=>`<tr><td>${fmtShortDate(o.ordered_at||o.requested_at)}</td><td>${esc(itemName(o.item_id))}</td><td>${esc(o.supplier_name||'—')}</td><td>${qty(o.quantity_ordered)}</td><td>${qty(o.quantity_received)}</td><td>${esc(o.status==='CANCELLED'&&!o.ordered_at?'Request cancelled':orderStatusLabel(o.status))}</td><td>${esc(o.order_reference||'—')}</td></tr>`).join('');
      return `<div class="card"><h2>Orders</h2>${tabs}</div>
        <div class="card" style="margin-top:1rem"><h3>Completed / closed orders</h3><div class="table-wrap"><table><thead><tr><th>Ordered / requested</th><th>Item</th><th>Supplier</th><th>Quantity</th><th>Received qty</th><th>Status</th><th>Order ref</th></tr></thead><tbody>${rows||'<tr><td colspan="7">No completed or cancelled orders yet.</td></tr>'}</tbody></table></div></div>`;
    }

    const shown=S.showAllOrderItems?all:all.filter(r=>r.suggested>0||r.requested>0);
    const rows=shown.map(r=>`<tr class="${r.suggested>0?'order-needed':'order-ok'}">
      <td data-item="${r.item.id}">${esc(r.item.name)}</td>
      <td><strong>${r.suggested>0?qty(r.suggested):'—'}</strong></td>
      <td>${qty(r.current)}</td><td>${num(r.item.reorder_level)>0?qty(r.item.reorder_level):'—'}</td><td>${r.onOrder>0?`<strong>${qty(r.onOrder)}</strong>`:'—'}</td><td>${r.requested>0?`<strong>${qty(r.requested)}</strong>`:'—'}</td>
      <td>${canManage()&&(r.requested>0||r.suggested>0)?`<div class="actions">${r.requested>0?`<button class="btn small secondary" data-order-tab="requested">View request</button>`:`<button class="btn small secondary" data-request-item="${r.item.id}">Requested</button>`}<button class="btn small" data-create-order="${r.item.id}">Mark ordered</button></div>`:'—'}</td>
      <td>${esc(r.supplier?.supplier_name||'—')}</td>
      <td>${qty(r.visibleUsage[0])}</td><td>${qty(r.visibleUsage[1])}</td><td>${qty(r.visibleUsage[2])}</td><td>${qty(r.avg)}</td>
    </tr>`).join('');

    return `<div class="card"><h2>Orders</h2>
      <p class="muted">Suggested quantities use actual <strong>USE</strong> transactions from the previous 3 completed months. Existing stock and anything already <strong>On Order</strong> are subtracted. Items at or below their <strong>reorder level</strong> are also suggested, with enough to get above it. <strong>Requested</strong> is shown separately and does not count as a supplier order.</p>
      ${tabs}
      <div class="actions"><button class="btn secondary" id="exportOrdersCsv">Download CSV</button><button class="btn" id="exportOrdersExcel">Download Excel</button></div>
    </div>
    <div class="grid cards" style="margin-top:1rem"><div class="card"><div class="muted">Items needing order</div><div class="stat">${needs.length}</div></div><div class="card"><div class="muted">Suggested units</div><div class="stat">${qty(totalSuggested)}</div></div><div class="card"><div class="muted">Requested (not ordered)</div><div class="stat">${qty(requestedUnits)}</div></div><div class="card"><div class="muted">Already on order</div><div class="stat">${qty(outstandingUnits)}</div></div><div class="card"><div class="muted">Usage period</div><div style="font-weight:800;margin-top:.45rem">${esc(months.map(m=>m.label).join(' · '))}</div></div></div>
    <div class="card" style="margin-top:1rem"><h3>Suggested orders</h3><button class="btn ghost small" type="button" id="toggleAllOrderItems">${S.showAllOrderItems?'Show only items to order':`Show all items (${all.length})`}</button><p class="muted">MTD means month to date. Tap an item to open it. Admins/managers can record a request first, then confirm it as ordered. Requested quantities are not included in On Order.</p><div class="table-wrap"><table><thead><tr><th>Item</th><th>To order</th><th>In stock</th><th>Reorder at</th><th>On order</th><th>Requested</th><th></th><th>Supplier</th><th>${esc(months[0].label)}</th><th>${esc(months[1].label)}</th><th>${esc(months[2].label)}</th><th>Avg / completed month</th></tr></thead><tbody>${rows||'<tr><td colspan="12">Nothing needs ordering.</td></tr>'}</tbody></table></div></div>`;
  }

  function reportTransactions() {
    const r=S.report;
    let list=(S.fullTransactions||S.transactions).filter(countsAsUsage);
    if(r.period==='month') { const from=new Date(monthStartISO()+'T00:00:00'); list=list.filter(t=>new Date(t.occurred_at)>=from); }
    if(r.period==='custom') {
      if(r.from) { const from=new Date(r.from+'T00:00:00'); list=list.filter(t=>new Date(t.occurred_at)>=from); }
      if(r.to) { const to=new Date(r.to+'T23:59:59'); list=list.filter(t=>new Date(t.occurred_at)<=to); }
    }
    if(r.item) list=list.filter(t=>t.item_id===r.item);
    if(r.user) list=list.filter(t=>(t.user_id||'legacy')===r.user);
    if(r.location) list=list.filter(t=>locationNameForId(t.from_location_id)===r.location);
    if(r.bin) list=list.filter(t=>binRefForId(t.from_location_id).toLowerCase()===r.bin.trim().toLowerCase());
    return list;
  }

  function activityTransactions() {
    const r=S.report;
    let list=[...(S.fullTransactions||S.transactions)];
    if(r.period==='month') { const from=new Date(monthStartISO()+'T00:00:00'); list=list.filter(t=>new Date(t.occurred_at)>=from); }
    if(r.period==='custom') {
      if(r.from) { const from=new Date(r.from+'T00:00:00'); list=list.filter(t=>new Date(t.occurred_at)>=from); }
      if(r.to) { const to=new Date(r.to+'T23:59:59'); list=list.filter(t=>new Date(t.occurred_at)<=to); }
    }
    if(r.item) list=list.filter(t=>t.item_id===r.item);
    if(r.user) list=list.filter(t=>(t.user_id||'legacy')===r.user);
    if(r.location||r.bin)list=list.filter(t=>[t.from_location_id,t.to_location_id].some(id=>id&&(!r.location||locationNameForId(id)===r.location)&&(!r.bin||binRefForId(id).toLowerCase()===r.bin.trim().toLowerCase())));
    return list;
  }

  function reportsHtml() {
    if(!S.fullTransactions)return historyLoadingHtml('Usage & activity reports');
    const list=reportTransactions();
    const activity=activityTransactions();
    const totals=new Map();
    list.forEach(t=>totals.set(t.item_id,(totals.get(t.item_id)||0)+num(t.quantity)));
    const summary=[...totals.entries()].map(([id,q])=>({id,q,name:itemName(id)})).sort((a,b)=>b.q-a.q);
    const totalUsage=list.reduce((a,t)=>a+num(t.quantity),0);
    const reportName=S.report.period==='month'?'This month':S.report.period==='all'?'All time':'Custom dates';
    const activeItems=S.items.filter(i=>i.active||i.id===(S.report.graphItem||S.report.item)||list.some(t=>t.item_id===i.id)).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    const graphSelected=S.report.graphItem || S.report.item || summary[0]?.id || '';

    const userActivity=new Map();
    for(const t of activity){
      const key=t.user_id||'legacy';
      if(!userActivity.has(key))userActivity.set(key,{ADD:0,USE:0,MOVE:0,ADJUST:0,count:0});
      const g=userActivity.get(key);g[t.transaction_type]=(g[t.transaction_type]||0)+num(t.quantity);g.count++;
    }
    const activityRows=[...userActivity.entries()].map(([id,g])=>`<tr><td>${esc(id==='legacy'?'Legacy import':userName(id))}</td><td>${qty(g.ADD)}</td><td>${qty(g.USE)}</td><td>${qty(g.MOVE)}</td><td>${qty(g.ADJUST)}</td><td>${g.count}</td></tr>`).join('');

    return `<div class="card"><div class="row-between"><h2>Usage & activity reports</h2><button class="btn ghost" data-go="history">Audit history</button></div>
      <div class="form-grid">
        <div><label>Period</label><select id="reportPeriod"><option value="month" ${S.report.period==='month'?'selected':''}>This month</option><option value="all" ${S.report.period==='all'?'selected':''}>All time</option><option value="custom" ${S.report.period==='custom'?'selected':''}>Custom dates</option></select></div>
        <div><label>Item</label><select id="reportItem"><option value="">All items</option>${S.items.filter(i=>i.active).map(i=>`<option value="${i.id}" ${S.report.item===i.id?'selected':''}>${esc(i.name)}</option>`).join('')}</select></div>
        <div class="customDates ${S.report.period==='custom'?'':'hidden'}"><label>From</label><input type="date" id="reportFrom" value="${esc(S.report.from)}"></div>
        <div class="customDates ${S.report.period==='custom'?'':'hidden'}"><label>To</label><input type="date" id="reportTo" value="${esc(S.report.to)}"></div>
      </div>
      <details id="reportAdvanced" ${work.advanced?'open':''}><summary>More filters${S.report.user||S.report.location||S.report.bin?' · active':''}</summary><div class="form-grid">
        <div><label>User</label><select id="reportUser"><option value="">All users</option><option value="legacy" ${S.report.user==='legacy'?'selected':''}>Legacy import</option>${S.profiles.map(p=>`<option value="${p.id}" ${S.report.user===p.id?'selected':''}>${esc(p.display_name)}</option>`).join('')}</select></div>
        <div><label>Location</label><select id="reportLocation"><option value="">All locations</option>${locationNames().map(name=>`<option value="${esc(name)}" ${S.report.location===name?'selected':''}>${esc(name)}</option>`).join('')}</select></div>
        <div><label>Bin Ref (optional)</label><input id="reportBin" value="${esc(S.report.bin)}" placeholder="e.g. B12"></div>
      </div></details>
      <div class="actions"><button class="btn secondary" id="exportReport">Usage CSV</button><button class="btn" id="exportReportExcel">Usage Excel</button><button class="btn ghost" id="exportActivity">Activity CSV</button><button class="btn ghost" id="exportActivityExcel">Activity Excel</button></div>
    </div>
    <div class="grid cards" style="margin-top:1rem"><div class="card"><div class="muted">${esc(reportName)} usage</div><div class="stat">${qty(totalUsage)}</div></div><div class="card"><div class="muted">Usage transactions</div><div class="stat">${list.length}</div></div><div class="card"><div class="muted">Different items used</div><div class="stat">${summary.length}</div></div><div class="card"><div class="muted">All stock actions</div><div class="stat">${activity.length}</div></div></div>
    <div class="split" style="margin-top:1rem"><div class="card"><h3>Usage by item</h3><p class="muted">Tap an item below to show it on the 12-month graph.</p><div class="table-wrap usage-item-table"><table><thead><tr><th>Item</th><th>Used</th></tr></thead><tbody>${summary.map(x=>`<tr class="graph-item-row ${graphSelected===x.id?'selected':''}" data-graph-item="${x.id}" tabindex="0" role="button" aria-label="Show ${esc(x.name)} on 12-month usage graph"><td>${esc(x.name)}</td><td>${qty(x.q)}</td></tr>`).join('')||'<tr><td colspan="2">No usage in this period.</td></tr>'}</tbody></table></div></div><div class="card"><h3>12-month usage trend</h3><div class="graph-item-picker"><label for="graphItem">Graph item</label><select id="graphItem"><option value="">Select an item…</option>${activeItems.map(i=>`<option value="${i.id}" ${graphSelected===i.id?'selected':''}>${esc(i.name)}</option>`).join('')}</select></div><p class="muted graph-help">Choose an item here, or tap an item in the usage table.</p><canvas data-item="${esc(graphSelected)}" id="trendChart" height="250"></canvas></div></div>
    <div class="card" style="margin-top:1rem"><h3>Who added, used, moved or adjusted stock</h3><div class="table-wrap"><table><thead><tr><th>User</th><th>Added</th><th>Used</th><th>Moved</th><th>Adjusted</th><th>Actions</th></tr></thead><tbody>${activityRows||'<tr><td colspan="6">No activity in this period.</td></tr>'}</tbody></table></div></div>
    <div class="card" style="margin-top:1rem"><h3>Detailed usage</h3>${transactionTable(list)}</div>`;
  }

  function stocktakeHistoryHtml(){
    const rows=S.stocktakeItems
      .filter(x=>x.completed_at)
      .map(x=>({row:x,task:S.stocktakeTasks.find(t=>t.id===x.task_id)}))
      .sort((a,b)=>new Date(b.row.completed_at||b.task?.completed_at||0)-new Date(a.row.completed_at||a.task?.completed_at||0));
    if(!rows.length)return '<div class="card"><h3>Stocktake history</h3><p class="muted">No completed stocktake counts yet.</p></div>';

    const differences=rows.filter(x=>Math.abs(num(x.row.discrepancy))>1e-9);
    const body=rows.slice(0,250).map(({row,task})=>{
      const pos=byId(S.locations,row.location_id);
      const location=pos?.location_name||'Unknown location';
      const bin=effectiveBinCode(pos)||'No bin ref';
      const diff=num(row.discrepancy);
      const diffText=Math.abs(diff)<1e-9?'0':`${diff>0?'+':''}${qty(diff)}`;
      const diffClass=Math.abs(diff)<1e-9?'good':diff<0?'danger':'warn';
      return `<tr>
        <td>${fmtDate(row.completed_at||task?.completed_at)}</td>
        <td>${esc(itemName(row.item_id))}</td>
        <td><strong>${esc(location)}</strong><div class="muted">Bin Ref: ${esc(bin)}</div></td>
        <td>${qty(row.expected_quantity)}</td>
        <td>${qty(row.counted_quantity)}</td>
        <td><span class="badge ${diffClass}">${esc(diffText)}</span></td>
        <td>${esc(userName(task?.completed_by||task?.assigned_user_id))}</td>
      </tr>`;
    }).join('');

    return `<div class="card stocktake-history-card">
      <div class="row-between"><div><h3>Stocktake history</h3><p class="muted">Counts are retained here. Any difference updates the actual stock at that exact Location / Bin Ref and creates an audited stock adjustment.</p></div></div>
      <div class="grid cards stocktake-history-summary">
        <div class="card"><div class="muted">Counts checked</div><div class="stat">${rows.length}</div></div>
        <div class="card"><div class="muted">Matched stock</div><div class="stat">${rows.length-differences.length}</div></div>
        <div class="card"><div class="muted">Differences</div><div class="stat">${differences.length}</div></div>
      </div>
      <div class="table-wrap stocktake-history-table-wrap"><table class="stocktake-history-table"><thead><tr><th>Date/time</th><th>Item</th><th>Exact location / bin</th><th>Expected</th><th>Counted</th><th>Difference</th><th>Counted by</th></tr></thead><tbody>${body}</tbody></table></div>
      ${rows.length>250?'<p class="muted">Showing the newest 250 stocktake lines.</p>':''}
    </div>`;
  }

  function historyHtml() {
    if(!S.fullTransactions)return historyLoadingHtml('Full audit history');
    return `${stocktakeHistoryHtml()}<div class="card" style="margin-top:1rem"><h2>Full audit history</h2><p class="muted">Adds, uses, moves and adjustments are all recorded with the user and location. Stocktake corrections below also show the expected, counted and difference values.</p>${transactionTable(S.fullTransactions)}</div>`;
  }

  function transactionTable(list) {
    const rows=list.slice(0,500).map(t=>{
      const stocktakeRow=(t.reason==='Stocktake correction'||t.notes==='Random scheduled stocktake')
        ? S.stocktakeItems.find(x=>x.adjusted_transaction_id===t.id)
        : null;
      const action=stocktakeRow?'STOCKTAKE':t.transaction_type;
      const amount=stocktakeRow?qty(stocktakeRow.counted_quantity):qty(t.quantity);
      const note=stocktakeRow
        ? `Expected ${qty(stocktakeRow.expected_quantity)} → counted ${qty(stocktakeRow.counted_quantity)} · difference ${num(stocktakeRow.discrepancy)>0?'+':''}${qty(stocktakeRow.discrepancy)}`
        : (t.reason||t.notes||'—');
      return `<tr><td>${fmtDate(t.occurred_at)}</td><td>${esc(itemName(t.item_id))}</td><td><span class="badge">${esc(action)}</span></td><td>${amount}</td><td>${esc(userName(t.user_id))}</td><td>${esc(locName(t.from_location_id))}</td><td>${esc(locName(t.to_location_id))}</td><td>${esc(note)}</td></tr>`;
    }).join('');
    return `<div class="table-wrap"><table><thead><tr><th>Date/time</th><th>Item</th><th>Action</th><th>Qty / counted</th><th>User</th><th>From</th><th>To</th><th>Reason / note</th></tr></thead><tbody>${rows||'<tr><td colspan="8">No transactions yet.</td></tr>'}</tbody></table></div>${list.length>500?'<p class="muted">Showing the newest 500 rows.</p>':''}`;
  }


  function anyPosition(locationName, binRef) {
    const ref=normalizeBin(binRef).toLowerCase();
    return S.locations.find(l=>l.location_name===locationName && effectiveBinCode(l).trim().toLowerCase()===ref) || null;
  }

  function binPresetUsed(row) {
    const stock=S.balances.filter(b=>b.location_id===row.id).reduce((a,b)=>a+num(b.quantity),0);
    const defaultItems=S.items.filter(i=>i.default_location_id===row.id);
    return {stock,defaultItems};
  }

  async function ensurePresetBin(locationName, binRef) {
    const ref=normalizeBin(binRef);
    if(!locationName||!ref) throw new Error('Choose a location and enter a bin reference.');
    const existing=anyPosition(locationName,ref);
    if(existing){
      const notes=addPresetMarker(existing.notes);
      const {error}=await sb.from('stock_locations').update({active:true,notes}).eq('id',existing.id);
      if(error)throw error;
      return existing.id;
    }
    const {data,error}=await sb.from('stock_locations')
      .insert({location_name:locationName,area_name:'',bin_code:ref,active:true,notes:BIN_PRESET_MARKER})
      .select('id').single();
    if(error)throw error;
    return data.id;
  }

  async function removePresetBin(row) {
    const {stock,defaultItems}=binPresetUsed(row);
    const notes=stripPresetMarker(row.notes)||null;
    // Preserve a live/default position. It leaves the controlled preset list,
    // but remains available as an existing bin until the stock/default is moved.
    const keepActive=stock>0||defaultItems.length>0;
    const {data,error}=await sb.from('stock_locations').update({active:keepActive,notes}).eq('id',row.id).select('id,active,notes').single();
    if(error)throw error;
    if(!data||isBinPresetRow({...row,...data}))throw new Error('Bin removal was not saved. Check your admin access and retry.');
    Object.assign(row,data);
    return {kept:keepActive,stock,defaults:defaultItems.length};
  }

  function selectedBinSetupLocation() {
    const names=locationNames();
    if(!names.length)return '';
    if(S.binSetupLocation&&names.includes(S.binSetupLocation))return S.binSetupLocation;
    S.binSetupLocation=names[0];
    return S.binSetupLocation;
  }

  function binSetupHtml() {
    if(!canAdmin()) return '<div class="notice error">Admin access required.</div>';
    const names=locationNames();
    if(!names.length)return `<div class="card"><h2>Bin Setup</h2><p>Add a stock location first.</p><div class="actions"><button class="btn" data-go="locations">Open Locations</button></div></div>`;

    const location=selectedBinSetupLocation();
    const presets=presetRowsForLocation(location);
    const actual=positionsForLocation(location).filter(l=>effectiveBinCode(l));
    const actualRefs=[...new Set(actual.map(effectiveBinCode))].sort(naturalBinSort);
    const controlled=presets.length>0;
    const options=names.map(n=>`<option value="${esc(n)}" ${n===location?'selected':''}>${esc(n)}</option>`).join('');

    const presetCards=presets.map(row=>{
      const ref=effectiveBinCode(row),use=binPresetUsed(row);
      const detail=[
        use.stock>0?`${qty(use.stock)} in stock`:'',
        use.defaultItems.length?`default for ${use.defaultItems.length} item${use.defaultItems.length===1?'':'s'}`:''
      ].filter(Boolean).join(' · ');
      return `<div class="bin-chip"><span><strong>${esc(ref)}</strong>${detail?`<small>${esc(detail)}</small>`:''}</span><span class="actions"><button type="button" class="btn ghost small" data-rename-bin="${row.id}">Rename</button><button type="button" class="btn ghost small" data-remove-preset="${row.id}">Remove</button></span></div>`;
    }).join('');

    return `
      <div class="card">
        <div class="row-between"><div><h2>Admin Bin Setup</h2><p class="muted">Create and manage controlled bin dropdowns yourself. Changes are shared with every user/device.</p></div><button class="btn ghost" data-go="locations">Locations</button></div>
        ${S.offline||!navigator.onLine?'<div class="notice warn"><strong>Online connection required.</strong> Bin Setup cannot be changed while offline.</div>':''}
        <label>Location</label><select id="binSetupLocation">${options}</select>
        <div class="grid cards" style="margin-top:1rem">
          <div class="card"><div class="muted">Mode</div><div class="stat-text">${controlled?'Controlled dropdown':'Manual Bin Ref'}</div></div>
          <div class="card"><div class="muted">Configured bins</div><div class="stat">${presets.length}</div></div>
          <div class="card"><div class="muted">Existing bin positions</div><div class="stat">${actualRefs.length}</div></div>
        </div>
      </div>

      <div class="split" style="margin-top:1rem">
        <div class="card">
          <h3>Generate a bin range</h3>
          <p class="muted">Example: prefix <strong>Bin </strong>, start 1, end 50 creates Bin 1 to Bin 50. Prefix <strong>C</strong>, start 1, end 15 creates C1 to C15.</p>
          <form id="binRangeForm" class="form-grid">
            <div><label>Prefix</label><input id="binPrefix" value="Bin " placeholder="Bin "></div>
            <div><label>Start number</label><input id="binStart" type="number" min="0" max="9999" value="1" required></div>
            <div><label>End number</label><input id="binEnd" type="number" min="0" max="9999" value="50" required></div>
            <div class="full"><div id="binRangePreview" class="notice compact">Preview: Bin 1 … Bin 50 (50 bins)</div></div>
            <div class="full actions"><button class="btn" type="submit">Add range</button></div>
          </form>
        </div>

        <div class="card">
          <h3>Add individual bin</h3>
          <form id="singleBinForm">
            <label>Bin Ref</label><input id="singleBinRef" placeholder="e.g. Shelf A or C16" required>
            <div class="actions"><button class="btn" type="submit">Add bin</button></div>
          </form>
          ${actualRefs.length?`<hr><h3>Use existing bins</h3><p class="muted">If this location already has manually-created bin positions, add them to the controlled dropdown in one step.</p><button class="btn secondary" id="presetExistingBins">Add all existing bins</button>`:''}
        </div>
      </div>

      <div class="card" style="margin-top:1rem">
        <div class="row-between"><div><h3>Controlled bins for ${esc(location)}</h3><p class="muted">${controlled?'These are the standard choices users see in the bin dropdown.':'No controlled bins yet. Users currently get manual Bin Ref entry.'}</p></div>${presets.length?'<button class="btn danger" id="clearBinSetup">Clear controlled setup</button>':''}</div>
        <div class="bin-chip-list">${presetCards||'<div class="empty">No controlled bins configured.</div>'}</div>
        <div class="notice compact" style="margin-top:1rem"><strong>Safe removal:</strong> removing a configured bin never deletes transaction history. If a bin still contains stock or is an item's default, it remains available as an existing bin until that stock/default is changed.</div>
      </div>`;
  }

  function bindBinSetup() {
    if(!canAdmin())return;
    const disabled=S.offline||!navigator.onLine;
    const loc=document.getElementById('binSetupLocation');
    if(loc)loc.onchange=()=>{S.binSetupLocation=loc.value;render();};

    const preview=()=>{
      const prefix=document.getElementById('binPrefix')?.value??'';
      const start=Number(document.getElementById('binStart')?.value);
      const end=Number(document.getElementById('binEnd')?.value);
      const out=document.getElementById('binRangePreview');
      if(!out)return;
      if(!Number.isInteger(start)||!Number.isInteger(end)||end<start||end-start>499){
        out.textContent='Choose a valid range of up to 500 bins.';
        return;
      }
      out.textContent=`Preview: ${prefix}${start} … ${prefix}${end} (${end-start+1} bins)`;
    };
    ['binPrefix','binStart','binEnd'].forEach(id=>document.getElementById(id)?.addEventListener('input',preview));
    preview();

    const rangeForm=document.getElementById('binRangeForm');
    if(rangeForm)rangeForm.onsubmit=async e=>{
      e.preventDefault();
      if(disabled){setNotice('Reconnect to the internet before changing Bin Setup.','error');render();return;}
      const location=selectedBinSetupLocation();
      const prefix=document.getElementById('binPrefix').value;
      const start=Number(document.getElementById('binStart').value);
      const end=Number(document.getElementById('binEnd').value);
      if(!Number.isInteger(start)||!Number.isInteger(end)||end<start||end-start>499){
        setNotice('Choose a valid bin range of up to 500 bins.','error');render();return;
      }
      try{
        for(let n=start;n<=end;n++)await ensurePresetBin(location,`${prefix}${n}`);
        await loadData({transactions:false});
        S.binSetupLocation=location;
        setNotice(`${end-start+1} bin${end-start===0?'':'s'} added to ${location}.`);
        render();
      }catch(err){setNotice(parseError(err),'error');render();}
    };

    const singleForm=document.getElementById('singleBinForm');
    if(singleForm)singleForm.onsubmit=async e=>{
      e.preventDefault();
      if(disabled){setNotice('Reconnect to the internet before changing Bin Setup.','error');render();return;}
      const location=selectedBinSetupLocation();
      const ref=normalizeBin(document.getElementById('singleBinRef').value);
      if(!ref){setNotice('Enter a Bin Ref.','error');render();return;}
      try{
        await ensurePresetBin(location,ref);
        await loadData({transactions:false});
        S.binSetupLocation=location;
        setNotice(`${ref} added to the controlled bin list.`);
        render();
      }catch(err){setNotice(parseError(err),'error');render();}
    };

    const existing=document.getElementById('presetExistingBins');
    if(existing)existing.onclick=async()=>{
      if(disabled){setNotice('Reconnect to the internet before changing Bin Setup.','error');render();return;}
      const location=selectedBinSetupLocation();
      const refs=[...new Set(positionsForLocation(location).map(effectiveBinCode).filter(Boolean))].sort(naturalBinSort);
      try{
        for(const ref of refs)await ensurePresetBin(location,ref);
        await loadData({transactions:false});
        S.binSetupLocation=location;
        setNotice(`${refs.length} existing bin${refs.length===1?'':'s'} added to the controlled list.`);
        render();
      }catch(err){setNotice(parseError(err),'error');render();}
    };

    document.querySelectorAll('[data-rename-bin]').forEach(btn=>btn.onclick=async()=>{
      if(disabled){setNotice('Reconnect before renaming bins.','error');render();return;}
      const row=byId(S.locations,btn.dataset.renameBin),owner=S.session?.user?.id;
      if(!row)return;
      const value=prompt('New bin name',effectiveBinCode(row));
      if(value===null)return;
      const name=normalizeBin(value);
      if(!name){setNotice('Enter a bin name.','error');render();return;}
      if(name===effectiveBinCode(row))return;
      if(S.locations.some(x=>x.id!==row.id&&x.location_name===row.location_name&&effectiveBinCode(x).toLowerCase()===name.toLowerCase())){setNotice('That bin name already exists at this location.','error');render();return;}
      btn.disabled=true;
      try{
        const result=await sb.from('stock_locations').update({bin_code:name,area_name:''}).eq('id',row.id).select('id,bin_code').single();
        if(result.error)throw result.error;
        if(owner!==S.session?.user?.id)return;
        await loadData({transactions:false});
        if(owner!==S.session?.user?.id)return;
        setNotice('Bin renamed. Stock, item defaults and transaction references preserved.');render();
      }catch(err){if(owner===S.session?.user?.id){setNotice(parseError(err),'error');render();}}
    });

    document.querySelectorAll('[data-remove-preset]').forEach(btn=>btn.onclick=async()=>{
      if(disabled){setNotice('Reconnect to the internet before changing Bin Setup.','error');render();return;}
      const location=selectedBinSetupLocation();
      const row=byId(S.locations,btn.dataset.removePreset);
      if(!row)return;
      try{
        const result=await removePresetBin(row);
        await loadData({transactions:false});
        S.binSetupLocation=location;
        setNotice(result.kept?`${effectiveBinCode(row)} removed from the controlled list. It remains available because it still has stock or is used as a default.`:`${effectiveBinCode(row)} removed from the controlled list.`);
        render();
      }catch(err){setNotice(parseError(err),'error');render();}
    });

    const clear=document.getElementById('clearBinSetup');
    if(clear)clear.onclick=async()=>{
      if(disabled){setNotice('Reconnect to the internet before changing Bin Setup.','error');render();return;}
      const location=selectedBinSetupLocation();
      if(!confirm(`Clear the controlled bin setup for ${location}? Stock and history will be preserved.`))return;
      try{
        const rows=presetRowsForLocation(location);
        let kept=0;
        for(const row of rows){const result=await removePresetBin(row);if(result.kept)kept++;}
        await loadData({transactions:false});
        S.binSetupLocation=location;
        setNotice(kept?`Controlled setup cleared. ${kept} bin${kept===1?'':'s'} remain available because they contain stock or are item defaults.`:'Controlled setup cleared. This location now uses manual Bin Ref entry.');
        render();
      }catch(err){setNotice(parseError(err),'error');render();}
    };
  }


  function usersHtml() {
    if(!canAdmin()) return '<div class="notice error">Admin access required.</div>';
    const rows=S.profiles.map(p=>{
      const access=p.id===S.profile.id
        ? ''
        : p.active===false
          ? `<button class="btn good small" data-user-enable="${p.id}">Re-enable</button>`
          : `<button class="btn danger small" data-user-disable="${p.id}">Disable</button>`;
      return `<tr><td class="user-identity">${esc(p.display_name)}<div class="muted">${esc(p.email||'')}</div></td><td data-label="Role">${esc(roleLabel(p.role))}</td><td data-label="Status">${p.active===false?'<span class="badge muted">Disabled</span>':'<span class="badge good">Active</span>'}</td><td data-label="Change role"><select data-role-user="${p.id}" ${p.id===S.profile.id?'disabled':''}><option value="staff" ${p.role==='staff'?'selected':''}>User</option><option value="manager" ${p.role==='manager'?'selected':''}>Manager</option><option value="admin" ${p.role==='admin'?'selected':''}>Admin</option></select></td><td data-label="Account"><div class="actions user-actions">${access}<button class="btn ghost small" data-user-email="${p.id}">Change email</button></div></td></tr>`;
    }).join('');
    return `<div class="split"><div class="card"><h2>Users</h2><button id="securityHealthOpen" type="button" class="btn ghost">Security &amp; System Health</button><p class="muted">Correct a registered email without deleting the account. Password, role and stock history are preserved. Disable users instead of deleting them when they leave.</p><div class="table-wrap users-table-wrap"><table class="users-table"><thead><tr><th>Name / email</th><th>Role</th><th>Status</th><th>Change role</th><th>Account</th></tr></thead><tbody>${rows}</tbody></table></div></div>
      <div class="card"><h2>Invite user</h2><p class="muted">The invited person receives an email and must set their own password before entering the tracker. The v7.4.1 invite-user Edge Function must be deployed in Supabase.</p><form id="inviteForm"><label>Name</label><input id="inviteName" required><label>Email</label><input id="inviteEmail" type="email" required><label>Role</label><select id="inviteRole"><option value="staff">User</option><option value="manager">Manager</option><option value="admin">Admin</option></select><div class="actions"><button class="btn" type="submit">Send invite</button></div></form></div></div>`;
  }


  async function hydrateItemThumbnails(root=document) {
    if(S.offline||!navigator.onLine)return;
    const imgs=[...root.querySelectorAll?.('img.item-thumb[data-photo-path]')||[]].filter(x=>!x.getAttribute('src'));
    if(!imgs.length) return;
    const paths=[...new Set(imgs.map(x=>x.dataset.photoPath).filter(Boolean))];
    try{
      const {data,error}=await sb.storage.from('item-photos').createSignedUrls(paths,900);
      if(error) return;
      const map=new Map((data||[]).map(x=>[x.path,x.signedUrl]));
      imgs.forEach(img=>{const u=map.get(img.dataset.photoPath);if(u)img.src=u;});
    }catch(_){}
  }

  async function touchRecentItem(itemId) {
    if(!S.profile?.id) return;
    const now=new Date().toISOString();
    const current=itemPref(itemId);
    let error;
    if(current){
      ({error}=await sb.from('user_item_preferences').update({last_viewed_at:now,view_count:num(current.view_count)+1}).eq('user_id',S.profile.id).eq('item_id',itemId));
      current.last_viewed_at=now; current.view_count=num(current.view_count)+1;
    }else{
      const row={user_id:S.profile.id,item_id:itemId,favourite:false,last_viewed_at:now,view_count:1};
      ({error}=await sb.from('user_item_preferences').insert(row));
      if(!error)S.userPrefs.push(row);
    }
    if(error) console.warn('Recent item update failed',error);
  }

  async function toggleFavourite(itemId) {
    const current=itemPref(itemId);
    const value=!current?.favourite;
    const now=new Date().toISOString();
    let error;
    if(current){({error}=await sb.from('user_item_preferences').update({favourite:value,last_viewed_at:now}).eq('user_id',S.profile.id).eq('item_id',itemId));}
    else {({error}=await sb.from('user_item_preferences').insert({user_id:S.profile.id,item_id:itemId,favourite:value,last_viewed_at:now,view_count:1}));}
    if(error){setNotice(parseError(error),'error');render();return;}
    await loadData({transactions:false});
    openItem(itemId);
  }

  function companyPopularItems(limit=6) {
    const totals=new Map();
    S.transactions.filter(countsAsUsage).forEach(t=>totals.set(t.item_id,(totals.get(t.item_id)||0)+num(t.quantity)));
    return [...totals.entries()].map(([id,q])=>({item:byId(S.items,id),q})).filter(x=>x.item?.active).sort((a,b)=>b.q-a.q).slice(0,limit);
  }

  function dashboardPersonalHtml() {
    if(!S.profile) return '';
    const fav=S.userPrefs.filter(x=>x.user_id===S.profile.id&&x.favourite).map(x=>byId(S.items,x.item_id)).filter(i=>i?.active).slice(0,6);
    const recent=S.userPrefs.filter(x=>x.user_id===S.profile.id&&x.last_viewed_at).sort((a,b)=>new Date(b.last_viewed_at)-new Date(a.last_viewed_at)).map(x=>byId(S.items,x.item_id)).filter(i=>i?.active&&!fav.some(f=>f.id===i.id)).slice(0,6);
    const popular=companyPopularItems(6);
    const cards=(items,metric='')=>items.length?`<div class="quick-grid">${items.map(x=>{const i=x.item||x;return `<button class="quick-item" data-item="${i.id}">${i.primary_photo_path?`<img class="item-thumb" data-photo-path="${esc(i.primary_photo_path)}" alt="">`:''}<span><strong>${esc(i.name)}</strong><small>${metric&&x.q!=null?`${qty(x.q)} used overall · `:''}${qty(itemTotal(i.id))} in stock</small></span></button>`;}).join('')}</div>`:'<p class="muted">Nothing here yet.</p>';
    return `<div class="personal-grid" style="margin-top:1rem"><div class="card"><h3>My Favourites</h3>${cards(fav)}</div><div class="card"><h3>My Recent Items</h3>${cards(recent)}</div><details class="card"><summary>Company popular</summary>${cards(popular,'used')}</details></div>`;
  }

  async function archiveItem(item) {
    if(!canAdmin())return;
    const stock=itemTotal(item.id);
    const reason=prompt(`Archive ${item.name}?${stock>0?` WARNING: ${qty(stock)} units are still in stock.`:''}\n\nOptional reason:`, 'No longer stocked');
    if(reason===null)return;
    const {error}=await sb.from('items').update({active:false,archived_at:new Date().toISOString(),archived_by:S.profile.id,archive_reason:reason||null,updated_at:new Date().toISOString()}).eq('id',item.id);
    if(error){setNotice(parseError(error),'error');render();return;}
    await loadData();closeModal();setNotice('Item archived. History has been kept.');render();
  }

  async function restoreItem(item) {
    if(!canAdmin())return;
    const {error}=await sb.from('items').update({active:true,archived_at:null,archived_by:null,archive_reason:null,updated_at:new Date().toISOString()}).eq('id',item.id);
    if(error){setNotice(parseError(error),'error');render();return;}
    await loadData();closeModal();setNotice('Item restored.');render();
  }

  function assignedOpenStocktake() {
    return S.stocktakeTasks.find(t=>t.assigned_user_id===S.profile?.id&&['OPEN','OVERDUE'].includes(t.status)) || null;
  }
  function stocktakeItemsFor(taskId){return S.stocktakeItems.filter(x=>x.task_id===taskId);}

  function stocktakeDraftKey(row){return JSON.stringify([S.profile?.id,row.task_id,row.id,row.item_id,row.location_id,num(row.expected_quantity)]);}
  function stocktakeDraftValue(row){return S.stocktakeDrafts.get(stocktakeDraftKey(row))??row.counted_quantity??'';}
  function stocktakeHtml() {
    const task=assignedOpenStocktake();
    const myHistory=S.stocktakeTasks.filter(t=>t.assigned_user_id===S.profile?.id&&t.status==='COMPLETED').slice(0,10);
    const taskRows=task?stocktakeItemsFor(task.id).map(x=>{
      const item=byId(S.items,x.item_id);
      const pos=byId(S.locations,x.location_id);
      const location=pos?.location_name||'Location not recorded';
      const bin=effectiveBinCode(pos)||'No bin ref recorded';
      return `<tr>
        <td class="stocktake-item-cell">
          <button type="button" class="btn ghost small" data-item="${esc(x.item_id)}">${esc(itemName(x.item_id))}</button>
          ${item?.item_code?`<div class="muted stocktake-item-code">${esc(item.item_code)}</div>`:''}
        </td>
        <td class="stocktake-position-cell">
          <div class="stocktake-position-line"><span>Location</span><strong>${esc(location)}</strong></div>
          <div class="stocktake-position-line"><span>Bin Ref</span><strong>${esc(bin)}</strong></div>
        </td>
        <td data-label="Expected" class="stocktake-expected">${qty(x.expected_quantity)}</td>
        <td data-label="Counted"><input class="stocktake-count" data-stocktake-item="${x.id}" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(stocktakeDraftValue(x))}" placeholder="Count"></td>
      </tr>`;
    }).join(''):'';

    const taskBlock=task?`<div class="card"><h2>${task.status==='OVERDUE'?'Overdue':'Assigned'} stocktake</h2>
      <p class="muted">Due ${fmtDate(task.due_at)}. Each line now shows the exact stock location and Bin Ref. Count the physical quantity at that exact position. Differences create audited stock adjustments when you complete the task.</p>
      <div class="table-wrap stocktake-table-wrap"><table class="stocktake-table"><thead><tr><th>Item</th><th>Exact location / bin</th><th>Expected</th><th>Counted</th></tr></thead><tbody>${taskRows}</tbody></table></div>
      <div class="actions"><button class="btn good" id="completeStocktake">Complete stocktake</button></div></div>`:`<div class="card"><h2>Stocktake</h2><p>No stocktake is currently assigned to you.</p><p class="muted">The tracker creates the next random task automatically when the configured interval is due.</p></div>`;

    const admin=canAdmin()?`<div class="card" style="margin-top:1rem"><h3>Admin stocktake settings</h3><form id="stocktakeSettingsForm" class="form-grid"><div><label>Enabled</label><select id="stocktakeEnabled"><option value="true" ${S.stocktakeSettings?.enabled!==false?'selected':''}>Yes</option><option value="false" ${S.stocktakeSettings?.enabled===false?'selected':''}>No</option></select></div><div><label>Interval (days)</label><input id="stocktakeInterval" type="number" min="1" max="365" value="${S.stocktakeSettings?.interval_days||14}"></div><div><label>Items per task</label><input id="stocktakeCount" type="number" min="1" max="100" value="${S.stocktakeSettings?.item_count||12}"></div><div><label>Due within (days)</label><input id="stocktakeDueDays" type="number" min="1" max="60" value="${S.stocktakeSettings?.due_days||7}"></div><div class="full"><div class="muted">Next automatic task: ${fmtDate(S.stocktakeSettings?.next_task_at)}</div><div class="actions"><button class="btn" type="submit">Save stocktake settings</button><button class="btn ghost" type="button" id="generateStocktakeNow">Create next stocktake now</button></div></div></form><h3>Open / overdue tasks</h3>${S.stocktakeTasks.filter(t=>['OPEN','OVERDUE'].includes(t.status)).map(t=>`<div class="item-row"><div><strong>${esc(userName(t.assigned_user_id))}</strong><div class="muted">${stocktakeItemsFor(t.id).length} items · due ${fmtShortDate(t.due_at)} · ${esc(t.status)}</div></div><div><select data-reassign-task="${t.id}">${S.profiles.filter(p=>p.active!==false).map(p=>`<option value="${p.id}" ${p.id===t.assigned_user_id?'selected':''}>${esc(p.display_name)}</option>`).join('')}</select></div></div>`).join('')||'<p class="muted">No open tasks.</p>'}</div>`:'';
    return `${taskBlock}<div class="card" style="margin-top:1rem"><h3>My completed stocktakes</h3>${myHistory.length?myHistory.map(t=>`<div class="muted">${fmtDate(t.completed_at)} · ${stocktakeItemsFor(t.id).length} items</div>`).join(''):'<p class="muted">No completed stocktakes yet.</p>'}</div>${admin}`;
  }

  function bindStocktake() {
    const liveTask=assignedOpenStocktake();
    if(liveTask){
      const rows=stocktakeItemsFor(liveTask.id);
      document.querySelectorAll('[data-stocktake-item]').forEach(input=>input.addEventListener('input',()=>{const row=rows.find(r=>r.id===input.dataset.stocktakeItem);if(row)S.stocktakeDrafts.set(stocktakeDraftKey(row),input.value);}));
    }
    if(liveTask&&!S.stocktakeRefreshBusy){
      S.stocktakeRefreshBusy=true;const checkOwner=uidNow();
      sb.rpc('refresh_stocktake_task_positions_v868',{p_task_id:liveTask.id}).then(async({data,error})=>{
        if(checkOwner!==uidNow())return;if(error){console.warn('Stocktake live-position refresh failed',error);return}
        if(Number(data||0)>0){
          await loadData({transactions:false,tables:STOCKTAKE_READS});
          setNotice('Stocktake positions refreshed to the current exact location/bin.');
          render();
        }
      }).finally(()=>{S.stocktakeRefreshBusy=false});
    }
    const complete=document.getElementById('completeStocktake');
    if(complete) complete.onclick=async()=>{
      const task=assignedOpenStocktake(); if(!task)return;
      const rows=stocktakeItemsFor(task.id);
      const values=new Map([...document.querySelectorAll('[data-stocktake-item]')].map(x=>[x.dataset.stocktakeItem,x.value]));
      if(rows.some(r=>!values.has(r.id)||values.get(r.id).trim()==='')){setNotice('Enter a counted quantity for every stocktake item.','error');return;}
      const counts=rows.map(r=>({id:r.id,counted:Number(values.get(r.id))}));
      if(counts.some(x=>!Number.isFinite(x.counted)||x.counted<0)){setNotice('Every count must be zero or more.','error');return;}
      if(complete.disabled)return;complete.disabled=true;
      try{
        const {data,error}=await sb.rpc('complete_stocktake_task_v870',{p_task_id:task.id,p_counts:counts});
        if(error)throw error;
        rows.forEach(r=>S.stocktakeDrafts.delete(stocktakeDraftKey(r)));
        try{await loadData();}catch(err){setNotice('Stocktake saved. Refresh before completing another count.','error');return;}
        const adjustments=Number(data?.adjustments||0);
        setNotice(`Stocktake completed · ${adjustments} audited adjustment${adjustments===1?'':'s'} recorded.`);
        if(effectiveRole()==='staff')S.page='dashboard';
        render();
      }catch(e){
        const msg=parseError(e);
        if(msg.includes('STOCKTAKE_CHANGED:')){
          try{await sb.rpc('refresh_stocktake_task_positions_v868',{p_task_id:task.id});await loadData({transactions:false});}catch(_){}
          setNotice(msg.replace(/^.*STOCKTAKE_CHANGED:\s*/,'')+' No stocktake changes were saved; recount against the refreshed quantity.','error');
          render();
          return;
        }
        setNotice(msg,'error');
        if(complete.isConnected)complete.disabled=false;
      }
    };
    document.querySelectorAll('[data-reassign-task]').forEach(sel=>sel.onchange=async()=>{
      const {error}=await sb.from('stocktake_tasks').update({assigned_user_id:sel.value}).eq('id',sel.dataset.reassignTask);
      if(error){setNotice(parseError(error),'error');render();return;}await loadData({transactions:false,tables:STOCKTAKE_READS});setNotice('Stocktake reassigned.');render();
    });
    const settings=document.getElementById('stocktakeSettingsForm'); if(settings)settings.onsubmit=async e=>{
      e.preventDefault();const row={enabled:document.getElementById('stocktakeEnabled').value==='true',interval_days:Math.round(num(document.getElementById('stocktakeInterval').value)),item_count:Math.round(num(document.getElementById('stocktakeCount').value)),due_days:Math.round(num(document.getElementById('stocktakeDueDays').value)),updated_at:new Date().toISOString()};
      const {error}=await sb.from('stocktake_settings').update(row).eq('singleton',true);if(error){setNotice(parseError(error),'error');render();return;}await loadData({transactions:false,tables:STOCKTAKE_READS});setNotice('Stocktake settings saved.');render();
    };
    const generate=document.getElementById('generateStocktakeNow'); if(generate)generate.onclick=async()=>{
      try{let {error}=await sb.from('stocktake_settings').update({next_task_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('singleton',true);if(error)throw error;({error}=await sb.rpc('ensure_stocktake_task',{p_force:true}));if(error)throw error;await loadData({transactions:false});setNotice('Stocktake task created if no other task is open.');render();}catch(e){setNotice(parseError(e),'error');render();}
    };
  }

  function legacyFilteredRows() {
    let rows=(S.fullTransactions||S.transactions).filter(t=>t.legacy_import);
    if(S.legacyItemFilter)rows=rows.filter(t=>t.item_id===S.legacyItemFilter);
    if(S.legacyFrom)rows=rows.filter(t=>new Date(t.occurred_at)>=new Date(S.legacyFrom+'T00:00:00'));
    if(S.legacyTo)rows=rows.filter(t=>new Date(t.occurred_at)<=new Date(S.legacyTo+'T23:59:59'));
    return rows;
  }


  function safetyWordTokens(v){
    const stop=new Set(['the','and','for','with','from','using','use','general','replacement','of','to','in','a','an','guest','room','rooms','item','items']);
    return [...new Set(String(v||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(/\s+/).filter(x=>x.length>2&&!stop.has(x)))];
  }
  function safetySuggestionScore(item,entry){
    const name=String(item?.name||'').toLowerCase(),cat=String(item?.category||'').toLowerCase();
    const hay=`${String(entry?.reference||'')} ${String(entry?.title||'')} ${String(entry?.type||'')}`.toLowerCase();
    const itemTokens=safetyWordTokens(`${item?.name||''} ${item?.category||''}`),docTokens=new Set(safetyWordTokens(hay));
    let score=0,reasons=[];const overlap=itemTokens.filter(t=>docTokens.has(t));
    if(overlap.length){score+=overlap.length*18;reasons.push(`matching terms: ${overlap.slice(0,4).join(', ')}`);}
    const rules=[[/electrical|socket|switch|transformer|driver|light fitting|fuse|contactor|relay/,/electrical|isolation|lockout|tagout/,42,'electrical item'],[/bulb|lamp|gu10|mr16|led/,/electrical|light fittings|isolation/,28,'lighting/electrical item'],[/fan coil|fcu|valve actuator|thermostat|air filter|motor/,/fan coil|safe isolation|lockout|tagout/,45,'fan-coil item'],[/plumb|tap|hose|shower rail|waste|trap|valve/,/plumbing|shower|water/,36,'plumbing item'],[/paint|hammerite/,/paint|hazardous paint/,44,'paint item'],[/wd.?40/,/wd.?40|lubricating hinges/,65,'WD-40 product'],[/grout|mapei|ultracolor/,/grout|mapei|tiling/,65,'grout/tiling product'],[/spray adhesive|stick2|adhesive/,/adhesive|stick2|flooring/,60,'adhesive product'],[/diesel/,/diesel|sprinkler engine/,60,'diesel item'],[/solder/,/solder/,60,'soldering item'],[/shower head|descaler/,/shower head|descaler|sanitiser/,60,'shower-head/descaling item'],[/whirlpool|spa|hot tub/,/whirlpool|spa|hot tub|pro-kleen/,60,'whirlpool cleaner'],[/ahu.*belt|drive belt/,/ahu|drive belt/,60,'AHU belt item'],[/glass.*screen|shower screen/,/glass|shower.*screen/,55,'glass screen item'],[/tool|cutter|drill|saw|grinder/,/hand tools|powered hand tools|equipment/,30,'tool/equipment item']];
    for(const [a,b,pts,label] of rules){if((a.test(name)||a.test(cat))&&b.test(hay)){score+=pts;reasons.push(label);}}
    for(const f of (S.safetyBridgeFeedback||[])){if(f.target_kind!==entry.target_kind||f.safety_target_id!==entry.target_id)continue;const sameCat=String(f.item_category_snapshot||'').toLowerCase()===cat&&cat;const fTokens=safetyWordTokens(f.item_name_snapshot||'');const common=fTokens.filter(t=>itemTokens.includes(t)).length;if(f.decision==='APPROVED'){if(sameCat){score+=35;reasons.push('learned from approved item in same category');}if(common){score+=Math.min(35,common*15);reasons.push('learned from similar approved item');}}else if(f.decision==='REJECTED'){if(sameCat)score-=45;if(common)score-=Math.min(55,common*20);}}
    return {score,reasons:[...new Set(reasons)]};
  }
  function generateSafetySuggestions(){
    const linked=new Set((S.safetyBridgeLinks||[]).filter(x=>x.active!==false).map(x=>`${x.item_id}|${x.target_kind}|${x.safety_target_id}`));
    const rejected=new Set((S.safetyBridgeFeedback||[]).filter(x=>x.decision==='REJECTED').map(x=>`${x.item_id}|${x.target_kind}|${x.safety_target_id}`));
    const out=[];for(const item of S.items.filter(x=>x.active)){for(const entry of (S.safetyCatalogue||[])){const key=`${item.id}|${entry.target_kind}|${entry.target_id}`;if(linked.has(key)||rejected.has(key))continue;const r=safetySuggestionScore(item,entry);if(r.score>=45)out.push({item_id:item.id,item_name:item.name,item_category:item.category||'',entry,score:r.score,reasons:r.reasons});}}
    out.sort((a,b)=>b.score-a.score||a.item_name.localeCompare(b.item_name));const per=new Map(),trim=[];for(const x of out){const n=per.get(x.item_id)||0;if(n>=4)continue;per.set(x.item_id,n+1);trim.push(x);}S.safetySuggestions=trim;S.safetySuggestionsGenerated=true;return trim;
  }
  async function saveSafetyFeedback(s,decision){const e=s.entry;const {error}=await sb.rpc('save_safety_bridge_feedback_v843',{p_item_id:s.item_id,p_target_kind:e.target_kind,p_safety_target_id:e.target_id,p_safety_reference:e.reference||null,p_safety_title:e.title,p_safety_type:e.type||null,p_decision:decision});if(error)throw error;}

  function safetyBridgeHtml(){
    if(!canAdmin())return '<div class="notice error">Admin access required.</div>';
    const settings=S.safetyBridgeSettings||{enabled:false},activeItems=S.items.filter(i=>i.active).sort((a,b)=>a.name.localeCompare(b.name));
    const selected=S.selectedItemId&&activeItems.some(i=>i.id===S.selectedItemId)?S.selectedItemId:(activeItems[0]?.id||'');if(selected&&!S.selectedItemId)S.selectedItemId=selected;
    const links=selected?safetyLinksForItem(selected):[],catalogue=S.safetyCatalogue||[],linkedIds=new Set(links.map(x=>`${x.target_kind}:${x.safety_target_id}`));
    const options=catalogue.filter(x=>!linkedIds.has(`${x.target_kind}:${x.target_id}`)).map(x=>`<option value="${esc(x.target_kind)}|${esc(x.target_id)}">${esc((x.reference?x.reference+' - ':'')+x.title)} · ${esc(x.type||x.target_kind)}</option>`).join('');
    const linkRows=links.map(x=>`<div class="item-row"><div><strong>${esc((x.safety_reference?x.safety_reference+' - ':'')+x.safety_title)}</strong><div class="muted">${esc(x.safety_type||x.target_kind)}</div></div><button class="btn danger small" data-remove-safety-link="${x.id}">Remove</button></div>`).join('')||'<p class="muted">No approved Safety Tracker links for this item yet.</p>';
    const suggestions=S.safetySuggestionsGenerated?S.safetySuggestions:[];
    const suggestionRows=suggestions.slice(0,120).map((x,idx)=>`<div class="item-row safety-suggestion"><div><strong>${esc(x.item_name)}</strong><div>${esc((x.entry.reference?x.entry.reference+' - ':'')+x.entry.title)}</div><div class="muted">${esc(x.entry.type||x.entry.target_kind)} · confidence ${Math.min(99,Math.max(1,Math.round(x.score)))}${x.reasons.length?` · ${esc(x.reasons.slice(0,2).join('; '))}`:''}</div></div><div class="actions compact"><button class="btn small" data-approve-safety-suggestion="${idx}">Approve</button><button class="btn ghost small" data-reject-safety-suggestion="${idx}">Not relevant</button></div></div>`).join('')||'<p class="muted">No unreviewed suggestions at the moment.</p>';
    const eventRows=(S.safetyBridgeEvents||[]).map(e=>`<tr><td>${fmtDate(e.created_at)}</td><td>${esc(e.user_name||'Unknown')}</td><td>${esc(e.item_name||'Unknown')}</td><td>${esc(e.event_type.replaceAll('_',' '))}</td><td>${e.attempted_quantity==null?'—':qty(e.attempted_quantity)}</td><td>${esc((e.safety_snapshot?.lacking||[]).map(x=>x.reference||x.title).filter(Boolean).join(', ')||e.safety_snapshot?.message||'—')}</td></tr>`).join('');
    return `<div class="card"><h2>Safety Bridge <span class="badge ${settings.enabled?'good':''}">${settings.enabled?'ENABLED':'DISABLED'}</span></h2><p class="muted">Link between Inventory Tracker and Safety Tracker. Checks happen only when a user taps <strong>Use stock</strong>. Add, Move and Adjust are never checked. Training due within 7 days warns amber; due/overdue training gets one final warned Use, then blocks until completed.</p><div class="notice ${settings.enabled?'warn':''}">${settings.enabled?'<strong>Bridge is ON.</strong> Approved links warn 7 days before training is due. Due/overdue training allows one final warned Use, then blocks further Use until completed.':'<strong>Bridge is OFF.</strong> Inventory works exactly as before while you review suggested links.'}</div><label class="ack-check"><input id="safetyBridgeEnabled" type="checkbox" ${settings.enabled?'checked':''}> Enable Safety Bridge</label><p class="muted">This switch saves immediately. Turning it off only disables Safety checks/navigation; it does not delete approved links, reports, or the stored Safety Tracker URL. Turning it back on reuses the existing links automatically.</p></div>
    <div class="card" style="margin-top:1rem"><h3>Suggested links — review first</h3><p class="muted">Inventory compares item names and categories with approved Safety Tracker records. Nothing becomes active until you approve it. Approvals and “Not relevant” decisions are remembered and improve later suggestions.</p><div class="actions"><button class="btn" id="generateSafetySuggestions" type="button">${S.safetySuggestionsGenerated?'Refresh suggestions':'Find suggested links'}</button><button class="btn secondary" id="refreshSafetyCatalogue" type="button">Refresh Safety documents</button></div><div style="margin-top:1rem">${S.safetySuggestionsGenerated?suggestionRows:'<p class="muted">Press Find suggested links to create a review list.</p>'}</div></div>
    <div class="card" style="margin-top:1rem"><h3>Review / manually link an item</h3><label>Inventory item<select id="safetyBridgeItem">${activeItems.map(i=>`<option value="${i.id}" ${i.id===selected?'selected':''}>${esc(i.name)}</option>`).join('')}</select></label><div id="safetyBridgeLinks" style="margin-top:.8rem">${linkRows}</div><div class="form-grid" style="margin-top:1rem"><label>Safety requirement<select id="safetyCatalogueSelect"><option value="">${S.safetyCatalogueLoading?'Loading Safety Tracker…':'Select approved safety record'}</option>${options}</select></label><div class="actions align-end"><button class="btn" id="addSafetyLink" type="button" ${!options?'disabled':''}>Approve link</button></div></div></div>
    <div class="card" style="margin-top:1rem"><div class="row-between"><h3>Stopped / cancelled Use attempts</h3><button class="btn ghost small" id="refreshSafetyEvents" type="button">Refresh events</button></div><p class="muted">Records blocked, cancelled, successful rechecks and connection failures. It does not alter stock.</p><div class="table-wrap"><table><thead><tr><th>When</th><th>User</th><th>Item</th><th>Event</th><th>Qty</th><th>Safety requirement</th></tr></thead><tbody>${eventRows||'<tr><td colspan="6">No Safety Bridge events yet.</td></tr>'}</tbody></table></div></div>`;
  }

  async function loadSafetyCatalogue(force=false){
    if(S.safetyCatalogueLoading)return;
    if(!force&&(S.safetyCatalogue.length||S.safetyCatalogueAttempted))return;
    if(force)S.safetyCatalogue=[];
    S.safetyCatalogueAttempted=true;
    S.safetyCatalogueLoading=true;if(S.page==='safetybridge')render();
    try{const out=await callSafetyBridge({action:'catalogue'});S.safetyCatalogue=out.catalogue||[];if(out.safety_app_url&&!S.safetyBridgeSettings?.safety_tracker_url)S.safetyBridgeSettings={...(S.safetyBridgeSettings||{}),safety_tracker_url:out.safety_app_url};if(canAdmin())generateSafetySuggestions();}
    catch(e){setNotice(`Could not load Safety Tracker catalogue: ${parseError(e)}`,'error');}
    finally{S.safetyCatalogueLoading=false;if(S.page==='safetybridge')render();}
  }
  async function loadSafetyBridgeEvents(){
    if(S.safetyEventsState==='loading')return;
    S.safetyEventsState='loading';
    try{const {data,error}=await sb.rpc('safety_bridge_event_report_v836',{p_limit:150});if(error)throw error;S.safetyBridgeEvents=data||[];S.safetyEventsState='loaded';}catch(e){console.warn('Safety Bridge report unavailable',e);S.safetyEventsState='error';setNotice('Could not load Safety Bridge events. Use Refresh events to retry.','error');}
  }
  function bindSafetyBridge(){
    if(!canAdmin())return;
    const toggle=document.getElementById('safetyBridgeEnabled');if(toggle)toggle.onchange=async()=>{const wanted=toggle.checked;toggle.disabled=true;try{const {data,error}=await sb.rpc('set_safety_bridge_enabled_v843',{p_enabled:wanted});if(error)throw error;S.safetyBridgeSettings={...(S.safetyBridgeSettings||{}),enabled:data===true};setNotice(`Safety Bridge ${data===true?'enabled':'disabled'}.`);render();}catch(err){setNotice(`Could not change Safety Bridge: ${parseError(err)}`,'error');await loadData({transactions:false});render();}};
    const item=document.getElementById('safetyBridgeItem');if(item)item.onchange=()=>{S.selectedItemId=item.value;render();};
    document.querySelectorAll('[data-remove-safety-link]').forEach(b=>b.onclick=async()=>{try{const {error}=await sb.rpc('set_safety_bridge_item_link_active_v836',{p_link_id:b.dataset.removeSafetyLink,p_active:false});if(error)throw error;await loadData({transactions:false});S.safetySuggestionsGenerated=false;setNotice('Safety link removed.');render();}catch(e){setNotice(parseError(e),'error');render();}});
    const refresh=document.getElementById('refreshSafetyCatalogue');if(refresh)refresh.onclick=async()=>{S.safetyCatalogueAttempted=false;S.safetySuggestionsGenerated=false;await loadSafetyCatalogue(true);if(S.page==='safetybridge')render();};
    const gen=document.getElementById('generateSafetySuggestions');if(gen)gen.onclick=async()=>{if(!S.safetyCatalogue.length)await loadSafetyCatalogue(true);generateSafetySuggestions();render();};
    document.querySelectorAll('[data-approve-safety-suggestion]').forEach(b=>b.onclick=async()=>{const x=S.safetySuggestions[Number(b.dataset.approveSafetySuggestion)];if(!x)return;try{const e=x.entry;const {error}=await sb.rpc('save_safety_bridge_item_link_v836',{p_item_id:x.item_id,p_target_kind:e.target_kind,p_safety_target_id:e.target_id,p_safety_reference:e.reference||null,p_safety_title:e.title,p_safety_type:e.type||null});if(error)throw error;await saveSafetyFeedback(x,'APPROVED');await loadData({transactions:false});generateSafetySuggestions();setNotice(`Approved safety link for ${x.item_name}.`);render();}catch(e){setNotice(parseError(e),'error');render();}});
    document.querySelectorAll('[data-reject-safety-suggestion]').forEach(b=>b.onclick=async()=>{const x=S.safetySuggestions[Number(b.dataset.rejectSafetySuggestion)];if(!x)return;try{await saveSafetyFeedback(x,'REJECTED');await loadData({transactions:false});generateSafetySuggestions();setNotice('Marked not relevant. Future suggestions will learn from this.');render();}catch(e){setNotice(parseError(e),'error');render();}});
    const add=document.getElementById('addSafetyLink');if(add)add.onclick=async()=>{const sel=document.getElementById('safetyCatalogueSelect');if(!sel?.value||!S.selectedItemId)return;const [kind,id]=sel.value.split('|');const entry=S.safetyCatalogue.find(x=>x.target_kind===kind&&x.target_id===id);if(!entry)return;const x={item_id:S.selectedItemId,entry};try{const {error}=await sb.rpc('save_safety_bridge_item_link_v836',{p_item_id:S.selectedItemId,p_target_kind:entry.target_kind,p_safety_target_id:entry.target_id,p_safety_reference:entry.reference||null,p_safety_title:entry.title,p_safety_type:entry.type||null});if(error)throw error;await saveSafetyFeedback(x,'APPROVED');await loadData({transactions:false});S.safetySuggestionsGenerated=false;setNotice('Safety requirement approved and linked to inventory item.');render();}catch(e){setNotice(parseError(e),'error');render();}};
    if(!S.safetyCatalogue.length&&!S.safetyCatalogueLoading&&!S.safetyCatalogueAttempted)setTimeout(()=>loadSafetyCatalogue(),0);
    const refreshEvents=async()=>{await loadSafetyBridgeEvents();if(S.page==='safetybridge')render();};
    const eventButton=document.getElementById('refreshSafetyEvents');if(eventButton)eventButton.onclick=refreshEvents;
    if(S.safetyEventsState==='idle')void refreshEvents();
  }

  function legacyReviewHtml() {
    if(!canAdmin())return '<div class="notice error">Admin access required.</div>';
    if(!S.fullTransactions)return historyLoadingHtml('Legacy Review');
    const rows=legacyFilteredRows();
    const included=rows.filter(countsAsUsage).reduce((a,t)=>a+num(t.quantity),0);
    return `<div class="card"><h2>Legacy Review</h2><p class="muted">Reclassify old InStock decreases without changing the historic stock balances. Only records classified as <strong>Use</strong> count toward usage trends and Suggested Orders.</p><div class="form-grid"><div><label>Item</label><select id="legacyItem"><option value="">All legacy items</option>${S.items.map(i=>`<option value="${i.id}" ${S.legacyItemFilter===i.id?'selected':''}>${esc(i.name)}</option>`).join('')}</select></div><div><label>From</label><input id="legacyFrom" type="date" value="${esc(S.legacyFrom)}"></div><div><label>To</label><input id="legacyTo" type="date" value="${esc(S.legacyTo)}"></div></div><div class="notice">Filtered records: ${rows.length} · Currently counted as usage: ${qty(included)}</div><div class="toolbar"><select id="legacyClassification"><option value="USE">Use / consumption</option><option value="ADJUSTMENT">Stock adjustment</option><option value="DAMAGE_LOSS">Damage / loss</option><option value="TRANSFER">Transfer / move</option><option value="EXCLUDE">Exclude from usage</option></select><button class="btn" id="applyLegacyReview">Apply to selected</button></div></div><div class="card" style="margin-top:1rem"><div class="table-wrap"><table><thead><tr><th><input id="legacySelectAll" type="checkbox"></th><th>Date</th><th>Item</th><th>Qty</th><th>Current treatment</th><th>Reviewed by</th></tr></thead><tbody>${rows.slice(0,300).map(t=>`<tr><td><input type="checkbox" data-legacy-row="${t.id}"></td><td>${fmtDate(t.occurred_at)}</td><td>${esc(itemName(t.item_id))}</td><td>${qty(t.quantity)}</td><td>${esc(t.legacy_classification||'Use (unreviewed)')}${t.exclude_from_usage?' · Excluded':''}</td><td>${t.legacy_reviewed_by?esc(userName(t.legacy_reviewed_by)):'—'}</td></tr>`).join('')||'<tr><td colspan="6">No matching legacy records.</td></tr>'}</tbody></table></div>${rows.length>300?'<p class="muted">Showing newest 300 filtered records. Narrow the filters to review older records.</p>':''}</div>`;
  }

  function bindLegacyReview() {
    const item=document.getElementById('legacyItem'); if(item)item.onchange=()=>{S.legacyItemFilter=item.value;render();};
    const from=document.getElementById('legacyFrom'); if(from)from.onchange=()=>{S.legacyFrom=from.value;render();};
    const to=document.getElementById('legacyTo'); if(to)to.onchange=()=>{S.legacyTo=to.value;render();};
    const all=document.getElementById('legacySelectAll'); if(all)all.onchange=()=>document.querySelectorAll('[data-legacy-row]').forEach(x=>x.checked=all.checked);
    const apply=document.getElementById('applyLegacyReview'); if(apply)apply.onclick=async()=>{
      const ids=[...document.querySelectorAll('[data-legacy-row]:checked')].map(x=>x.dataset.legacyRow);if(!ids.length){setNotice('Select at least one legacy record.','error');render();return;}
      const classification=document.getElementById('legacyClassification').value;
      const {data,error}=await sb.rpc('review_legacy_transactions',{p_ids:ids,p_classification:classification});
      if(error){setNotice(parseError(error),'error');render();return;}await loadData();setNotice(`${data||ids.length} legacy record(s) reviewed.`);render();
    };
  }








  function backupHtml() {
    if(!canAdmin()) return '<div class="notice error">Admin access required.</div>';
    const last=lastBackupAt();
    const status=S.backupStatus
      ? `<div class="notice ${S.backupRunning?'':'success'}">${esc(S.backupStatus)}</div>`
      : '';
    return `<div class="card">
      <h2>Admin backup</h2>
      <p class="muted">Creates a dated ZIP backup on this device. It includes the inventory database records and, by default, uploaded item photos.</p>
      <div class="notice"><strong>Not included:</strong> user passwords, Supabase database password, publishable/secret keys, or authentication secrets.</div>
      <div class="grid cards" style="margin-top:1rem">
        <div class="card"><div class="muted">Last backup on this device</div><div>${last?esc(fmtDate(last)):'Never'}</div></div>
        <div class="card"><div class="muted">Reminder</div><div>${backupDue()?'Backup due':'Up to date'}</div></div>
      </div>
      <label class="ack-check" style="margin-top:1rem"><input id="backupFiles" type="checkbox" checked> Include item photos</label>
      <div class="actions">
        <button class="btn good" id="backupNow" ${S.backupRunning?'disabled':''}>${S.backupRunning?'Creating backup…':'Back up now'}</button>
      </div>
      ${status}
      <p class="muted">Weekly is a sensible default for this tracker. The reminder is stored on the device that creates the backup.</p>
    </div>`;
  }

  const backupTables = [
    'items',
    'stock_locations',
    'stock_balances',
    'transactions',
    'profiles',
    'inventory_categories',
    'item_suppliers',
    'purchase_orders',
    'user_item_preferences',
    'stocktake_settings',
    'stocktake_tasks',
    'stocktake_task_items'
  ];

  function csvFromObjects(rows) {
    if(!rows?.length) return '\ufeff';
    const keys=[...new Set(rows.flatMap(r=>Object.keys(r||{})))];
    const quote=v=>{
      if(v===null||v===undefined) return '""';
      const x=typeof v==='object' ? JSON.stringify(v) : String(v);
      return `"${x.replace(/"/g,'""')}"`;
    };
    return '\ufeff'+[
      keys.map(quote).join(','),
      ...rows.map(r=>keys.map(k=>quote(r?.[k])).join(','))
    ].join('\n');
  }

  async function downloadStorageFile(bucket,path) {
    if(!path) return null;
    const {data,error}=await sb.storage.from(bucket).download(path);
    if(error) throw error;
    return data;
  }

  async function createAdminBackup(includeFiles=true) {
    if(!canAdmin()) throw new Error('Admin access required');
    if(!window.JSZip) throw new Error('Backup ZIP library did not load. Refresh while online and try again.');

    const zip=new JSZip();
    const dbFolder=zip.folder('database');
    const fileFolder=zip.folder('files');
    const manifest={
      backup_format:'inventory-tracker-backup-v1',
      created_at:new Date().toISOString(),
      created_by:{id:S.profile?.id||null,name:S.profile?.display_name||null,role:S.profile?.role||null},
      app_version:APP_VERSION,
      project_url:cfg.supabaseUrl,
      tables:{},
      uploaded_files:{requested:!!includeFiles,downloaded:0,extra_references_found:0,extra_references_downloaded:0,failed:[]}
    };

    for(let i=0;i<backupTables.length;i++){
      const table=backupTables[i];
      S.backupStatus=`Backing up database ${i+1}/${backupTables.length}: ${table}`;
      render();
      const rows=await fetchAll(table,'*');
      manifest.tables[table]=rows.length;
      dbFolder.file(`${table}.json`,JSON.stringify(rows,null,2));
      dbFolder.file(`${table}.csv`,csvFromObjects(rows));
    }

    if(includeFiles){
      const items=JSON.parse(await dbFolder.file('items.json').async('string'));
      const targets=[];
      const seen=new Set();

      for(const item of items){
        const path=String(item.primary_photo_path||'').trim();
        const key=`item-photos:${path}`;
        if(path && !seen.has(key)){
          seen.add(key);
          targets.push({bucket:'item-photos',path,folder:'item-photos'});
        }
      }

      // Extra identification photos live in item-scoped Storage folders rather
      // than columns on items, so include them explicitly in a full ZIP backup.
      S.backupStatus='Finding additional item identification photos…';
      render();
      let nextRefIndex=0;
      const listNext=async()=>{
        while(nextRefIndex<items.length){
          const item=items[nextRefIndex++];
          const folder=`${item.id}/references`;
          try{
            const {data,error}=await sb.storage.from('item-photos').list(folder,{limit:100,sortBy:{column:'name',order:'asc'}});
            if(error)throw error;
            for(const entry of data||[]){
              if(!entry.id||!/\\.jpg$/i.test(entry.name))continue;
              const path=`${folder}/${entry.name}`;
              const key=`item-photos:${path}`;
              if(seen.has(key))continue;
              seen.add(key);
              targets.push({bucket:'item-photos',path,folder:'item-photos',extra:true});
              manifest.uploaded_files.extra_references_found++;
            }
          }catch(e){
            manifest.uploaded_files.failed.push({
              bucket:'item-photos',path:folder,
              error:'Could not list additional identification photos: '+parseError(e)
            });
          }
        }
      };
      await Promise.all(Array.from({length:Math.min(6,items.length)},()=>listNext()));
      for(let i=0;i<targets.length;i++){
        const t=targets[i];
        S.backupStatus=`Downloading uploaded files ${i+1}/${targets.length}`;
        render();
        try{
          const blob=await downloadStorageFile(t.bucket,t.path);
          fileFolder.folder(t.folder).file(t.path,blob);
          manifest.uploaded_files.downloaded++;
          if(t.extra)manifest.uploaded_files.extra_references_downloaded++;
        }catch(e){
          manifest.uploaded_files.failed.push({
            bucket:t.bucket,
            path:t.path,
            error:parseError(e)
          });
        }
      }
    }

    zip.file('manifest.json',JSON.stringify(manifest,null,2));
    zip.file('README.txt',
`Inventory Tracker backup

Created: ${manifest.created_at}
Created by: ${manifest.created_by.name||'Unknown admin'}

This ZIP contains database exports in both JSON and CSV format.
Uploaded main item photos and additional identification photos are included when requested and accessible.
Extra identification photos are stored under files/item-photos/[item-id]/references/.
Check manifest.json uploaded_files.failed for any images or folders that could not be downloaded.

This backup does NOT contain passwords, Supabase secret keys, or database credentials.

Keep this file somewhere secure.
`);

    S.backupStatus='Creating ZIP file…';
    render();
    const blob=await zip.generateAsync({
      type:'blob',
      compression:'DEFLATE',
      compressionOptions:{level:6}
    });

    const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    const filename=`Inventory-Backup-${stamp}.zip`;
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);

    localStorage.setItem(backupStorageKey,new Date().toISOString());
    return {filename,manifest};
  }

  function bindBackup() {
    const btn=document.getElementById('backupNow');
    if(!btn) return;
    btn.onclick=async()=>{
      if(S.backupRunning) return;
      const includeFiles=document.getElementById('backupFiles')?.checked !== false;
      S.backupRunning=true;
      S.backupStatus='Starting backup…';
      render();
      try{
        const result=await createAdminBackup(includeFiles);
        S.backupStatus=`Backup downloaded: ${result.filename}${result.manifest.uploaded_files.failed.length?` · ${result.manifest.uploaded_files.failed.length} uploaded file(s) could not be downloaded and are listed in the manifest.`:''}`;
      }catch(e){
        S.backupStatus='';
        setNotice(`Backup failed: ${parseError(e)}`,'error');
      }finally{
        S.backupRunning=false;
        render();
      }
    };
  }

  function bindPage() {
    document.querySelectorAll('[data-photo-search]').forEach(b=>b.onclick=async()=>{if(S.page==='scan')await stopScanner();openPhotoSearch()});
    document.querySelectorAll('[data-go]').forEach(b=>{
      const go=()=>{
        rememberPage();
        if(b.dataset.orderTabGo){S.orderTab=b.dataset.orderTabGo;work.orders='';}
        if(b.dataset.monthUsage){Object.assign(S.report,{period:'month',item:'',location:'',bin:'',user:'',graphItem:''})}
        if(b.dataset.inStock){Object.assign(S,{search:'',categoryFilter:'',locationFilter:'',positionFilter:'',lowStockFilter:false,noMinFilter:false,noLocFilter:false,addedDays:'',inStockOnly:true,showArchived:false});return navigatePage('items',{keepItemFilters:true})}
        if(b.dataset.lowStockGo){Object.assign(S,{search:'',categoryFilter:'',locationFilter:'',positionFilter:'',lowStockFilter:true,inStockOnly:false,showArchived:false});navigatePage('items',{keepItemFilters:true});}
        else navigatePage(b.dataset.go);
      };
      b.onclick=go;if(b.getAttribute('role')==='button')b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go();}};
    });
    document.querySelectorAll('[data-item]').forEach(el=>el.onclick=()=>openItem(el.dataset.item));
    if(['reports','history','legacy'].includes(S.page)&&!S.fullTransactions){
      const retry=document.getElementById('retryFullHistory');
      if(retry)retry.onclick=()=>{S.fullTransactionsError='';ensureFullTransactions();};
      if(!S.fullTransactionsLoading&&!S.fullTransactionsError&&!S.offline)void ensureFullTransactions();
      hydrateItemThumbnails(document);
      return;
    }
    if(S.page==='dashboard') {
      bindHomeSearch();
      const b=document.getElementById('dashAddItem'); if(b) b.onclick=openAddItem;
      const d=document.getElementById('dashReceiveDeliveries'); if(d) d.onclick=openUserDeliveries;
      const w=document.getElementById('watchdogDetailsBtn'); if(w) w.onclick=showWatchdogDetails;
    }
    if(S.page==='scan') bindScan();
    if(S.page==='items') bindItems();
    if(S.page==='locations') bindLocations();
    if(S.page==='orders') bindOrders();
    if(S.page==='stocktake') bindStocktake();
    if(S.page==='reports') bindReports();
    if(S.page==='alerts') bindPhoneAlerts();
    if(S.page==='users') bindUsers();
    if(S.page==='binsetup') bindBinSetup();
    if(S.page==='safetybridge') bindSafetyBridge();
    if(S.page==='legacy') bindLegacyReview();
    if(S.page==='backup') bindBackup();
    hydrateItemThumbnails(document);
  }

  function bindScan() {
    const find=()=>findScanned(document.getElementById('scanText').value.trim());
    document.getElementById('scanFind').onclick=find;
    document.getElementById('scanText').onkeydown=e=>{if(e.key==='Enter') find();};
    document.getElementById('stopScan').onclick=stopScanner;

    const cameraSelect=document.getElementById('scanCameraSelect');
    if(cameraSelect)cameraSelect.onchange=async()=>{
      const id=cameraSelect.value;cameraSelect.disabled=true;
      try{localStorage.setItem('inventory-qr-camera',id);}catch(_){}
      await stopScanner();if(S.page==='scan')await startQrScanner();
      cameraSelect.disabled=false;
    };
    const focusSlider=document.getElementById('scanFocusSlider');
    if(focusSlider)focusSlider.onchange=async()=>{
      const track=S.cameraTrack,caps=S.cameraCaps?.focusDistance;
      if(!track||!caps)return;
      try{await track.applyConstraints({advanced:[{focusMode:'manual',focusDistance:clamp(Number(focusSlider.value),caps.min,caps.max)}]});}catch(_){}
    };
    const smallBtn=document.getElementById('smallQrBtn');
    if(smallBtn) smallBtn.onclick=toggleSmallQrMode;
    const torchBtn=document.getElementById('torchBtn');
    if(torchBtn) torchBtn.onclick=toggleTorch;
    const refocusBtn=document.getElementById('refocusBtn');
    if(refocusBtn) refocusBtn.onclick=refocusCamera;
    const zoomSlider=document.getElementById('zoomSlider');
    if(zoomSlider) zoomSlider.oninput=()=>setCameraZoom(Number(zoomSlider.value));

    const photoBtn=document.getElementById('scanPhotoBtn');
    const photoInput=document.getElementById('scanPhotoInput');
    if(photoBtn && photoInput) {
      photoBtn.onclick=()=>photoInput.click();
      photoInput.onchange=async()=>{
        const file=photoInput.files && photoInput.files[0];
        if(!file || !window.Html5Qrcode) return;
        const status=document.getElementById('scanStatus');
        try {
          if(status) status.textContent='Reading QR from photo…';
          await stopScanner();
          let decoded=await decodeQrFromPhoto(file);
          if(!decoded && window.Html5Qrcode) {
            let decoder=document.getElementById('photoQrDecoder');
            if(!decoder) {
              decoder=document.createElement('div');
              decoder.id='photoQrDecoder';
              decoder.className='hidden';
              document.body.appendChild(decoder);
            }
            S.scanner=new Html5Qrcode('photoQrDecoder', qrScannerOptions());
            decoded=await S.scanner.scanFile(file,true);
          }
          if(!decoded) throw new Error('No QR found');
          if(status) { status.className='notice success'; status.textContent='QR found.'; }
          signalScanSuccess();
          findScanned(decoded);
        } catch(e) {
          if(status) {
            status.className='notice error';
            status.textContent='No QR code found in that photo. Try moving closer and keeping the code sharp.';
          }
        } finally {
          photoInput.value='';
        }
      };
    }

    startQrScanner();
  }

  function qrScannerOptions() {
    const opts={verbose:false};
    if(window.Html5QrcodeSupportedFormats) opts.formatsToSupport=[Html5QrcodeSupportedFormats.QR_CODE];
    return opts;
  }

  function clamp(v,min,max) {
    return Math.min(max,Math.max(min,v));
  }

  function updateCameraControls() {
    const smallBtn=document.getElementById('smallQrBtn');
    const torchBtn=document.getElementById('torchBtn');
    const refocusBtn=document.getElementById('refocusBtn');
    const reader=document.getElementById('reader');
    const badge=document.getElementById('scanModeBadge');
    const zoomWrap=document.getElementById('zoomWrap');
    const zoomSlider=document.getElementById('zoomSlider');
    const zoomValue=document.getElementById('zoomValue');
    if(smallBtn) {
      smallBtn.setAttribute('aria-pressed',S.smallQrMode?'true':'false');
      smallBtn.textContent=S.smallQrMode?'Small QR Auto: ON':'Small QR Auto';
      smallBtn.classList.toggle('active-tool',S.smallQrMode);
    }
    if(reader) reader.classList.toggle('small-qr-mode',S.smallQrMode);
    if(badge) badge.textContent=S.smallQrMode?'Small QR enhanced scan':'Normal scan';
    const hasTorch=!!S.cameraCaps?.torch;
    if(torchBtn) {
      torchBtn.classList.toggle('hidden',!hasTorch);
      torchBtn.setAttribute('aria-pressed',S.torchOn?'true':'false');
      torchBtn.textContent=S.torchOn?'Torch: ON':'Torch';
      torchBtn.classList.toggle('active-tool',S.torchOn);
    }
    const focusModes=S.cameraCaps?.focusMode;
    const canRefocus=Array.isArray(focusModes)&&focusModes.some(x=>['continuous','single-shot','manual'].includes(x));
    if(refocusBtn) refocusBtn.classList.toggle('hidden',!canRefocus);
    const z=S.cameraCaps?.zoom;
    const hasZoom=z&&typeof z.min==='number'&&typeof z.max==='number'&&z.max>z.min;
    if(zoomWrap) zoomWrap.classList.toggle('hidden',!hasZoom);
    if(hasZoom&&zoomSlider) {
      zoomSlider.min=String(z.min);zoomSlider.max=String(z.max);zoomSlider.step=String(z.step||0.1);
      const current=Number(S.cameraZoom??S.cameraBaseZoom??z.min);
      zoomSlider.value=String(clamp(current,z.min,z.max));
      if(zoomValue) zoomValue.textContent=`${Number(zoomSlider.value).toFixed(1)}×`;
    }
  }

  async function updateScannerCameraChoices(track,generation) {
    try{
      const devices=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='videoinput');
      if(generation!==S.scanGeneration)return;
      const select=document.getElementById('scanCameraSelect'),wrap=document.getElementById('scanCameraWrap');
      if(!select)return;
      select.innerHTML=devices.map((d,i)=>`<option value="${esc(d.deviceId)}">${esc(d.label||`Camera ${i+1}`)}</option>`).join('');
      select.value=track?.getSettings?.().deviceId||'';
      wrap?.classList.toggle('hidden',devices.length<2);
    }catch(_){}
  }

  async function configureCameraTrack(track) {
    S.cameraTrack=track;
    S.cameraCaps=track?.getCapabilities ? track.getCapabilities() : {};
    const settings=track?.getSettings ? track.getSettings() : {};
    S.cameraBaseZoom=typeof settings.zoom==='number' ? settings.zoom : (typeof S.cameraCaps?.zoom?.min==='number' ? S.cameraCaps.zoom.min : null);
    S.cameraZoom=S.cameraBaseZoom;
    try {
      const focusModes=S.cameraCaps?.focusMode;
      if(Array.isArray(focusModes) && focusModes.includes('continuous')) {
        await track.applyConstraints({advanced:[{focusMode:'continuous'}]});
      }
    } catch(_) {}
    const distance=S.cameraCaps?.focusDistance,modes=S.cameraCaps?.focusMode;
    const manual=Array.isArray(modes)&&modes.includes('manual')&&distance&&distance.max>distance.min;
    document.getElementById('scanFocusWrap')?.classList.toggle('hidden',!manual);
    const slider=document.getElementById('scanFocusSlider');
    if(manual&&slider){slider.min=distance.min;slider.max=distance.max;slider.step=distance.step||((distance.max-distance.min)/100);slider.value=settings.focusDistance??distance.min;}
    updateCameraControls();
  }

  async function setCameraZoom(value) {
    const track=S.cameraTrack, caps=S.cameraCaps?.zoom;
    if(!track||!caps||typeof caps.min!=='number'||typeof caps.max!=='number')return;
    const target=clamp(Number(value),caps.min,caps.max);
    try{
      await track.applyConstraints({advanced:[{zoom:target}]});
      S.cameraZoom=target;
      const zoomValue=document.getElementById('zoomValue');if(zoomValue)zoomValue.textContent=`${target.toFixed(1)}×`;
      const slider=document.getElementById('zoomSlider');if(slider&&Math.abs(Number(slider.value)-target)>.01)slider.value=String(target);
    }catch(_){}
  }

  async function toggleSmallQrMode() {
    S.smallQrMode=!S.smallQrMode;
    const caps=S.cameraCaps?.zoom;
    if(caps&&typeof caps.min==='number'&&typeof caps.max==='number') {
      const target=S.smallQrMode
        ? clamp(Math.max(S.cameraBaseZoom??caps.min,Math.min(2.5,(S.cameraBaseZoom??caps.min)*2)),caps.min,caps.max)
        : clamp(S.cameraBaseZoom??caps.min,caps.min,caps.max);
      await setCameraZoom(target);
    }
    updateCameraControls();
    const status=document.getElementById('scanStatus');
    if(status&&S.cameraStream){
      status.className='notice';
      status.textContent=S.smallQrMode
        ? 'Small QR enhanced scan — centre the label, hold about 15–25 cm away and tap Refocus if needed.'
        : 'Normal scan mode — hold the QR steady inside the guide.';
    }
  }

  async function refocusCamera() {
    const track=S.cameraTrack,modes=S.cameraCaps?.focusMode;
    if(!track||!Array.isArray(modes))return;
    const status=document.getElementById('scanStatus');
    try{
      if(modes.includes('continuous')) {
        await track.applyConstraints({advanced:[{focusMode:'continuous'}]});
      } else if(modes.includes('single-shot')) {
        await track.applyConstraints({advanced:[{focusMode:'single-shot'}]});
        setTimeout(()=>{try{if(S.cameraTrack&&modes.includes('continuous'))S.cameraTrack.applyConstraints({advanced:[{focusMode:'continuous'}]});}catch(_){}},700);
      }
      if(status){status.className='notice';status.textContent='Refocusing camera — hold the QR still for a moment.';}
    }catch(_){if(status){status.className='notice warn';status.textContent='Manual refocus is not available on this camera.';}}
  }

  async function toggleTorch() {
    if(!S.cameraTrack || !S.cameraCaps?.torch) return;
    const next=!S.torchOn;
    try {
      await S.cameraTrack.applyConstraints({advanced:[{torch:next}]});
      S.torchOn=next;
      updateCameraControls();
    } catch(_) {
      const status=document.getElementById('scanStatus');
      if(status) {
        status.className='notice warn';
        status.textContent='Torch control is not available on this camera.';
      }
    }
  }

  function signalScanSuccess() {
    try { if(navigator.vibrate) navigator.vibrate(100); } catch(_) {}
    try {
      const AC=window.AudioContext||window.webkitAudioContext;
      if(!AC) return;
      const ac=new AC();
      const osc=ac.createOscillator();
      const gain=ac.createGain();
      osc.frequency.value=880;
      gain.gain.setValueAtTime(0.045,ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+0.08);
      osc.connect(gain); gain.connect(ac.destination);
      osc.start(); osc.stop(ac.currentTime+0.08);
      setTimeout(()=>{try{ac.close();}catch(_){}},180);
    } catch(_) {}
  }

  function drawScanRegion(ctx,canvas,video,region) {
    const vw=video.videoWidth,vh=video.videoHeight;
    ctx.imageSmoothingEnabled=false;
    if(region==='full') {
      const maxDim=IOS_SCANNER?1280:2560,ratio=Math.min(1,maxDim/Math.max(vw,vh));
      const outW=Math.max(1,Math.round(vw*ratio)),outH=Math.max(1,Math.round(vh*ratio));
      canvas.width=outW;canvas.height=outH;ctx.imageSmoothingEnabled=false;
      ctx.drawImage(video,0,0,vw,vh,0,0,outW,outH);return;
    }
    const scale=Number(region)||0.7;
    const crop=Math.max(160,Math.floor(Math.min(vw,vh)*scale));
    const sx=Math.floor((vw-crop)/2),sy=Math.floor((vh-crop)/2);
    const outCap=IOS_SCANNER?1280:2560;
    const minOut=IOS_SCANNER?(S.smallQrMode?700:520):(S.smallQrMode?900:crop);
    const out=Math.min(outCap,Math.max(crop,minOut));
    canvas.width=out;canvas.height=out;ctx.imageSmoothingEnabled=false;
    ctx.drawImage(video,sx,sy,crop,crop,0,0,out,out);
  }

  async function nativeDetectQr(detector,video,smallMode,cycle) {
    if(!detector)return '';
    try{
      const found=await detector.detect(video);if(found?.length)return String(found[0].rawValue||'').trim();
      if(!smallMode||cycle%2)return '';
      const vw=video.videoWidth,vh=video.videoHeight,crop=Math.floor(Math.min(vw,vh)*0.48);
      const sx=Math.floor((vw-crop)/2),sy=Math.floor((vh-crop)/2);
      const bitmap=await createImageBitmap(video,sx,sy,crop,crop);
      try{const close=await detector.detect(bitmap);if(close?.length)return String(close[0].rawValue||'').trim();}finally{bitmap.close?.();}
    }catch(_){}
    return '';
  }

  async function decodeQrFromPhoto(file) {
    let bitmap;
    try{bitmap=await createImageBitmap(file);}catch(_){return '';}
    try{
      if('BarcodeDetector' in window){
        try{const formats=await BarcodeDetector.getSupportedFormats();if(formats.includes('qr_code')){const detector=new BarcodeDetector({formats:['qr_code']});const found=await detector.detect(bitmap);if(found?.length)return String(found[0].rawValue||'').trim();}}catch(_){}
      }
      if(!window.jsQR)return '';
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
      const regions=['full',0.86,0.68,0.50,0.36];
      for(const region of regions){
        const w=bitmap.width,h=bitmap.height;
        let sx=0,sy=0,sw=w,sh=h;
        if(region!=='full'){const crop=Math.floor(Math.min(w,h)*Number(region));sx=Math.floor((w-crop)/2);sy=Math.floor((h-crop)/2);sw=sh=crop;}
        const max=1800,ratio=Math.min(1,max/Math.max(sw,sh));
        const ow=Math.max(1,Math.round(sw*ratio)),oh=Math.max(1,Math.round(sh*ratio));
        canvas.width=ow;canvas.height=oh;ctx.imageSmoothingEnabled=false;ctx.drawImage(bitmap,sx,sy,sw,sh,0,0,ow,oh);
        const image=ctx.getImageData(0,0,ow,oh),code=jsQR(image.data,ow,oh,{inversionAttempts:'attemptBoth'});
        if(code?.data)return String(code.data).trim();
      }
    }catch(_){}finally{bitmap?.close?.();}
    return '';
  }

  async function startQrScanner() {
    const status=document.getElementById('scanStatus');
    const video=document.getElementById('qrVideo');
    const canvas=document.getElementById('qrCanvas');

    if(!video || !canvas || !navigator.mediaDevices?.getUserMedia) {
      if(status) {
        status.className='notice error';
        status.textContent='Live camera scanning is not supported here. Use Scan QR from photo instead.';
      }
      return;
    }

    const generation=++S.scanGeneration;
    S.scanBusy=false;

    try {
      if(status) {
        status.className='notice';
        status.textContent=IOS_SCANNER?'Starting iPhone-optimised rear camera…':'Starting rear camera…';
      }

      S.smallQrMode=false;
      S.torchOn=false;
      S.cameraCaps=null;
      let preferredCamera='';try{preferredCamera=localStorage.getItem('inventory-qr-camera')||'';}catch(_){}
      const cameraRequest={
        audio:false,
        video:{
          ...(preferredCamera?{deviceId:{exact:preferredCamera}}:{facingMode:{ideal:'environment'}}),
          width:{ideal:IOS_SCANNER?1280:2560},
          height:{ideal:IOS_SCANNER?720:1440},
          frameRate:{ideal:IOS_SCANNER?24:30,max:IOS_SCANNER?30:60}
        }
      };
      let stream;
      try{stream=await navigator.mediaDevices.getUserMedia(cameraRequest);}catch(e){
        if(!preferredCamera||!['OverconstrainedError','NotFoundError'].includes(e.name))throw e;
        delete cameraRequest.video.deviceId;cameraRequest.video.facingMode={ideal:'environment'};
        try{localStorage.removeItem('inventory-qr-camera');}catch(_){}
        stream=await navigator.mediaDevices.getUserMedia(cameraRequest);
      }

      if(generation!==S.scanGeneration || S.page!=='scan' || document.hidden){
        try{stream.getTracks().forEach(t=>t.stop())}catch(_){}
        return;
      }

      S.cameraStream=stream;
      const track=stream.getVideoTracks()[0] || null;
      await configureCameraTrack(track);
      await updateScannerCameraChoices(track,generation);
      if(generation!==S.scanGeneration){try{stream.getTracks().forEach(t=>t.stop())}catch(_){};return}
      video.srcObject=stream;
      await video.play();

      const actual=track?.getSettings ? track.getSettings() : {};
      if(status) {
        status.className='notice';
        status.textContent=`Camera ready${actual.width&&actual.height?` · ${actual.width}×${actual.height}`:''} — centre the QR and hold steady.`;
      }

      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      let lastScan=0;
      let detector=null;
      let regionIndex=0;
      let scanCycle=0;
      const scanDelay=IOS_SCANNER?220:130;

      if('BarcodeDetector' in window) {
        try {
          const formats=await BarcodeDetector.getSupportedFormats();
          if(formats.includes('qr_code')) detector=new BarcodeDetector({formats:['qr_code']});
        } catch(_) {}
      }

      const scanFrame=async(ts)=>{
        if(generation!==S.scanGeneration || S.page!=='scan' || document.hidden)return;

        if(!S.cameraStream || !video.videoWidth || !video.videoHeight || S.scanBusy) {
          S.scanFrame=requestAnimationFrame(scanFrame);
          return;
        }

        if(ts-lastScan < scanDelay) {
          S.scanFrame=requestAnimationFrame(scanFrame);
          return;
        }
        lastScan=ts;
        S.scanBusy=true;

        try {
          let decoded='';

          scanCycle++;
          if(detector) decoded=await nativeDetectQr(detector,video,S.smallQrMode,scanCycle);

          if(!decoded && window.jsQR && generation===S.scanGeneration) {
            const regions=S.smallQrMode
              ? (IOS_SCANNER?[0.48,0.36,0.62,'full']:[0.58,0.44,0.32,0.72,'full'])
              : (IOS_SCANNER?[0.72,0.56,0.42,'full']:['full',0.66,0.42,0.28]);
            const attempts=IOS_SCANNER?1:(S.smallQrMode?2:1);
            for(let n=0;n<attempts&&!decoded;n++){
              const region=regions[regionIndex%regions.length];regionIndex++;
              drawScanRegion(ctx,canvas,video,region);
              const image=ctx.getImageData(0,0,canvas.width,canvas.height);
              const code=jsQR(image.data,image.width,image.height,{inversionAttempts:'attemptBoth'});
              if(code?.data)decoded=String(code.data).trim();
            }
          }

          if(decoded && generation===S.scanGeneration) {
            if(status) {
              status.className='notice success';
              status.textContent='QR found.';
            }
            signalScanSuccess();
            await stopScanner();
            findScanned(decoded);
            return;
          }
        } catch(_) {
          // Keep scanning after a single decode/frame failure.
        } finally {
          S.scanBusy=false;
        }

        if(generation===S.scanGeneration && S.cameraStream && S.page==='scan' && !document.hidden) {
          S.scanFrame=requestAnimationFrame(scanFrame);
        }
      };

      S.scanFrame=requestAnimationFrame(scanFrame);

    } catch(e) {
      if(generation!==S.scanGeneration)return;
      if(status) {
        status.className='notice error';
        status.textContent='Camera could not start. Use Scan QR from photo or manual search.';
      }
    }
  }

  async function stopScanner() {
    S.scanGeneration++;
    S.scanBusy=false;
    if(S.scanFrame) {
      cancelAnimationFrame(S.scanFrame);
      S.scanFrame=null;
    }

    if(S.cameraStream) {
      try { S.cameraStream.getTracks().forEach(t=>t.stop()); } catch(_) {}
      S.cameraStream=null;
    }
    S.cameraTrack=null;
    S.cameraCaps=null;
    S.cameraBaseZoom=null;
    S.cameraZoom=null;
    S.torchOn=false;

    const video=document.getElementById('qrVideo');
    if(video) {
      try { video.pause(); video.srcObject=null; } catch(_) {}
    }

    if(S.scanner) {
      try {
        if(S.scanner.isScanning) await S.scanner.stop();
        await S.scanner.clear();
      } catch(_) {}
      S.scanner=null;
    }
  }

  // Safari/iOS can suspend camera and animation work abruptly when the PWA is
  // backgrounded. Release the camera immediately, then restart only if Scan is
  // still the active page when the app returns.
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      if(S.cameraStream) void stopScanner();
      return;
    }
    flushLiveRefreshSoon();
    if(S.page==='scan' && !S.cameraStream && document.getElementById('qrVideo')){
      setTimeout(()=>{if(S.page==='scan'&&!document.hidden&&!S.cameraStream)void startQrScanner()},180);
    }
  },{passive:true});
  window.addEventListener('pagehide',()=>{if(S.cameraStream)void stopScanner()},{passive:true});

  function findScanned(value) {
    if(!value) return;
    const v=value.trim().toLowerCase();
    const active=S.items.filter(i=>i.active);
    const matches=field=>active.filter(i=>String(i[field]||'').trim().toLowerCase()===v);
    const exact=matches('qr_value');const codes=exact.length?exact:matches('item_code');const candidates=codes.length?codes:matches('name');
    if(candidates.length===1)return openItem(candidates[0].id);
    S.search=value; S.categoryFilter='';S.locationFilter='';S.positionFilter='';S.lowStockFilter=false;S.noMinFilter=false;S.noLocFilter=false;S.addedDays='';S.showArchived=false;S.inStockOnly=false;
    setNotice(candidates.length>1?'Multiple exact matches. Select the correct item.':'No exact QR match. Showing manual search results.','error');navigatePage('items',{keepItemFilters:true});
  }

  function bindItems() {
    const reset=document.getElementById('resetStockFilters');if(reset)reset.onclick=()=>navigatePage('items');
    const inp=document.getElementById('itemSearch');
    inp.oninput=()=>{S.search=inp.value; clearTimeout(inp._t); inp._t=setTimeout(()=>{if(inp.isConnected)refreshItemSearchResults()},120);};
    const clear=document.getElementById('clearItemDrilldown');if(clear)clear.onclick=()=>{S.positionFilter='';S.lowStockFilter=false;S.noMinFilter=false;S.noLocFilter=false;S.addedDays='';S.inStockOnly=false;render();};
    const loc=document.getElementById('itemLocationFilter');if(loc)loc.onchange=()=>{S.locationFilter=loc.value;S.positionFilter='';rememberPage();render();};
    const added=document.getElementById('addedFilter'); if(added) added.onchange=()=>{S.addedDays=added.value;rememberPage();render();};
    const cat=document.getElementById('categoryFilter'); if(cat) cat.onchange=()=>{S.categoryFilter=cat.value;refreshItemSearchResults();};
    const add=document.getElementById('addItemBtn'); if(add) add.onclick=openAddItem;
    const archived=document.getElementById('toggleArchivedBtn'); if(archived) archived.onclick=()=>{S.showArchived=!S.showArchived;S.search='';S.inStockOnly=false;render();};
    const noMin=document.getElementById('noMinBtn'); if(noMin) noMin.onclick=()=>{S.noMinFilter=!S.noMinFilter;S.noLocFilter=false;S.showArchived=false;render();};
    const noLoc=document.getElementById('noLocBtn'); if(noLoc) noLoc.onclick=()=>{S.noLocFilter=!S.noLocFilter;S.noMinFilter=false;S.showArchived=false;render();};
    bindNoMinRows(document);bindNoLocRows(document);bindPickRows(document);
    const clearPicks=document.getElementById('clearPicksBtn'); if(clearPicks) clearPicks.onclick=()=>{S.picked.clear();render();};
    const labels=document.getElementById('labelsFileBtn'); if(labels) labels.onclick=downloadLabelsFile;
    const review=document.getElementById('categoryReviewBtn'); if(review) review.onclick=openCategoryReview;
    const manage=document.getElementById('manageCategoriesBtn'); if(manage) manage.onclick=openCategoryManager;
    hydrateItemThumbnails(document);
  }

  function bindLocations() {
    document.querySelectorAll('[data-location-stock]').forEach(b=>b.onclick=()=>{S.locationFilter=b.dataset.locationStock;S.search='';S.categoryFilter='';S.positionFilter='';S.lowStockFilter=false;S.noMinFilter=false;S.noLocFilter=false;S.addedDays='';S.showArchived=false;S.inStockOnly=false;navigatePage('items',{keepItemFilters:true});});
    document.querySelectorAll('[data-position-stock]').forEach(b=>b.onclick=()=>{const p=byId(S.locations,b.dataset.positionStock);if(!p)return;Object.assign(S,{positionFilter:p.id,locationFilter:p.location_name,search:'',categoryFilter:'',lowStockFilter:false,noMinFilter:false,noLocFilter:false,addedDays:'',inStockOnly:false,showArchived:false});navigatePage('items',{keepItemFilters:true});});
    const b=document.getElementById('addLocationBtn'); if(b) b.onclick=openAddLocation;
    document.querySelectorAll('[data-rename-location]').forEach(btn=>btn.onclick=()=>openRenameLocation(btn.dataset.renameLocation));
    document.querySelectorAll('[data-delete-location]').forEach(btn=>btn.onclick=()=>openDeleteLocation(btn.dataset.deleteLocation));
  }

  function bindOrders() {
    bindOrderSearch(app);
    const csv=document.getElementById('exportOrdersCsv'); if(csv) csv.onclick=exportOrdersCSV;
    const xls=document.getElementById('exportOrdersExcel'); if(xls) xls.onclick=exportOrdersExcel;
    const allItems=document.getElementById('toggleAllOrderItems'); if(allItems) allItems.onclick=()=>{S.showAllOrderItems=!S.showAllOrderItems;render();};
    document.querySelectorAll('[data-order-tab]').forEach(b=>b.onclick=()=>{S.orderTab=b.dataset.orderTab;work.orders='';rememberPage();render();});
    document.querySelectorAll('[data-create-order]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCreateOrder(b.dataset.createOrder,'OPEN');});
    document.querySelectorAll('[data-request-item]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCreateOrder(b.dataset.requestItem,'REQUESTED');});
    document.querySelectorAll('[data-confirm-request]').forEach(b=>b.onclick=e=>{e.stopPropagation();openConfirmRequest(b.dataset.confirmRequest);});
    document.querySelectorAll('[data-edit-request]').forEach(b=>b.onclick=e=>{e.stopPropagation();openEditRequest(b.dataset.editRequest);});
    document.querySelectorAll('[data-cancel-request]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCancelRequest(b.dataset.cancelRequest);});
    document.querySelectorAll('[data-item]').forEach(el=>el.onclick=()=>openItem(el.dataset.item));
    document.querySelectorAll('[data-receive-order]').forEach(b=>b.onclick=e=>{e.stopPropagation();openReceiveOrder(b.dataset.receiveOrder);});
    document.querySelectorAll('[data-edit-order]').forEach(b=>b.onclick=e=>{e.stopPropagation();openEditOrder(b.dataset.editOrder);});
    document.querySelectorAll('[data-cancel-order]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCancelOrder(b.dataset.cancelOrder);});
  }


  function bindExpectedDelivery(select,date,expected,suppliers){
    if(!date||!expected)return;
    let manual=!!expected.value;
    const refresh=()=>{if(manual)return;const supplier=byId(suppliers,select.value);const d=new Date(date.value+'T12:00:00');if(!supplier||supplier.lead_time_days==null||!Number.isFinite(d.getTime())){expected.value='';return;}d.setDate(d.getDate()+num(supplier.lead_time_days));expected.value=orderLocalDate(d);};
    expected.addEventListener('input',()=>{manual=!!expected.value;});
    select.addEventListener('change',refresh);date.addEventListener('change',refresh);refresh();
  }

  function openCreateOrder(itemId, mode='OPEN') {
    if(!canManage()){setNotice('Admin or manager access required to manage ordering.','error');render();return;}
    const item=byId(S.items,itemId); if(!item)return;
    const isRequest=mode==='REQUESTED';
    // Requests and direct supplier orders are independent choices.
    if(isRequest&&requestsForItem(itemId).length){
      S.orderTab='requested';navigatePage('orders');
      setNotice('This item already has a request; edit or confirm it instead of duplicating it.');
      return;
    }
    const forecast=suggestedOrderRows().find(r=>r.item.id===itemId);
    const suppliers=suppliersForItem(itemId);
    const preferred=preferredSupplier(itemId);
    const suggested=Math.max(1,forecast?.suggested||1);
    showModal(`<header><div><h2>${isRequest?'Confirm requested':'Mark item as ordered'}</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header>
      <form id="createOrderForm">
        <div class="form-grid">
          <div><label>${isRequest?'Quantity requested':'Quantity ordered'}</label><input id="orderQty" type="number" inputmode="decimal" min="0.01" step="0.01" value="${esc(suggested)}" required></div>
          <div><label>${isRequest?'Requested date (can be backdated)':'Ordered date (can be backdated)'}</label><input id="newOrderDate" type="date" value="${orderLocalDate()}" required></div>
          <div><label>Supplier ${isRequest?'(optional)':''}</label><select id="orderSupplier"><option value="">${isRequest?'Supplier not chosen':'Manual supplier'}</option>${suppliers.map(s=>`<option value="${s.id}" ${preferred?.id===s.id?'selected':''}>Supplier ${s.supplier_slot}: ${esc(s.supplier_name)}</option>`).join('')}</select></div>
          <div><label>Supplier name ${isRequest?'(optional)':''}</label><input id="orderSupplierName" list="globalSupplierNames" value="${esc(preferred?.supplier_name||'')}" ${isRequest?'':'required'}><datalist id="globalSupplierNames">${globalSupplierNames().map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist></div>
          <div><label>Supplier part ref</label><input id="orderSupplierRef" value="${esc(preferred?.supplier_ref||'')}"></div>
          ${!isRequest?`<div><label>Order / PO reference</label><input id="orderRef" placeholder="e.g. PO-1024"></div>
          <div><label>Expected delivery date</label><input id="orderExpected" type="date"></div>`:''}
          <div class="full"><label>Notes (optional)</label><textarea id="orderNotes" rows="2" placeholder="${isRequest?'Purchase request / PO raised: reason or reference':'Supplier or delivery notes'}"></textarea></div>
        </div>
        <div class="notice">In stock: <strong>${qty(itemTotal(itemId))}</strong> · On order: <strong>${qty(itemOnOrder(itemId))}</strong> · Suggested: <strong>${qty(forecast?.suggested||0)}</strong>. ${isRequest?'This records that an admin/manager has raised a purchase request or PO. It stays Requested until the supplier order is confirmed; it does not count as stock on order.':'This confirms that the order has been placed with the supplier.'}</div>
        ${!isRequest&&requestsForItem(itemId).length?'<div class="notice warn"><strong>There is already a request for this item.</strong> If your supplier order fulfils that request, use Confirm ordered on the existing request instead. Continuing here creates a separate direct order and leaves the request outstanding.</div>':''}
        <div class="actions"><button class="btn" type="submit">${isRequest?'Confirm requested':'Mark as ordered'}</button></div>
      </form>`);
    const sel=document.getElementById('orderSupplier');
    const name=document.getElementById('orderSupplierName');
    const ref=document.getElementById('orderSupplierRef');
    sel.onchange=()=>{
      const supplier=byId(S.itemSuppliers,sel.value);
      name.value=supplier?.supplier_name||'';
      ref.value=supplier?.supplier_ref||'';
    };
    if(!isRequest)bindExpectedDelivery(sel,document.getElementById('newOrderDate'),document.getElementById('orderExpected'),suppliers);
    document.getElementById('createOrderForm').onsubmit=async e=>{
      e.preventDefault();
      const quantity=num(document.getElementById('orderQty').value);
      if(!(quantity>0)){setNotice('Enter a quantity greater than zero.','error');return;}
      const supplier=byId(S.itemSuppliers,sel.value);
      const supplierName=name.value.trim();
      if(!isRequest&&!supplierName){setNotice('Select or enter the supplier before confirming an order.','error');return;}
      const btn=e.currentTarget.querySelector('button[type=submit]');btn.disabled=true;
      const now=new Date().toISOString();
      let recordDate;
      try{recordDate=orderTimestampForDay(document.getElementById('newOrderDate').value);}
      catch(error){setNotice(parseError(error),'error');btn.disabled=false;return;}
      const row={
        item_id:itemId, supplier_id:supplier?.id||null,
        supplier_name:supplierName||null,
        supplier_ref:ref.value.trim()||null,
        quantity_ordered:quantity,
        quantity_received:0,
        order_reference:isRequest?null:document.getElementById('orderRef').value.trim()||null,
        expected_date:isRequest?null:document.getElementById('orderExpected').value||null,
        requested_at:isRequest?recordDate:null,
        requested_by:isRequest?S.profile.id:null,
        ordered_at:isRequest?null:recordDate,
        ordered_by:isRequest?null:S.profile.id,
        notes:document.getElementById('orderNotes').value.trim()||null,
        status:isRequest?'REQUESTED':'OPEN'
      };
      try{
        const {error}=await sb.from('purchase_orders').insert(row);
        if(error)throw error;
        await loadData();closeModal();S.orderTab=isRequest?'requested':'open';
        setNotice(`${item.name}: ${isRequest?'request saved. Not yet ordered.':'marked as on order.'}`);render();
      }catch(error){setNotice(parseError(error),'error');btn.disabled=false;}
    };
  }

  function openConfirmRequest(orderId) {
    if(!canManage())return;
    const o=byId(S.purchaseOrders,orderId);if(!o||o.status!=='REQUESTED')return;
    const suppliers=suppliersForItem(o.item_id);
    const existing=suppliers.find(s=>s.id===o.supplier_id);
    showModal(`<header><div><h2>Confirm supplier order</h2><div class="muted">${esc(itemName(o.item_id))} · requested ${fmtShortDate(o.requested_at)}</div></div><button class="close" data-close>×</button></header>
      <form id="confirmRequestForm"><div class="form-grid">
        <div><label>Quantity ordered</label><input id="confirmOrderQty" type="number" min="0.01" step="0.01" value="${esc(o.quantity_ordered)}" required></div>
        <div><label>Supplier</label><select id="confirmSupplier"><option value="">Manual supplier</option>${suppliers.map(x=>`<option value="${x.id}" ${x.id===o.supplier_id?'selected':''}>${esc(x.supplier_name)}</option>`).join('')}</select></div>
        <div><label>Supplier name</label><input id="confirmSupplierName" value="${esc(o.supplier_name||'')}" required></div>
        <div><label>Supplier part ref</label><input id="confirmSupplierRef" value="${esc(o.supplier_ref||'')}"></div>
        <div><label>Ordered date (can be backdated)</label><input id="confirmOrderedOn" type="date" value="${orderLocalDate()}" required></div>
        <div><label>Order / PO reference</label><input id="confirmOrderRef" placeholder="e.g. PO-1024"></div>
        <div><label>Expected delivery</label><input id="confirmOrderExpected" type="date"></div>
        <div class="full"><label>Notes</label><textarea id="confirmOrderNotes" rows="2">${esc(o.notes||'')}</textarea></div>
      </div><div class="notice">This moves the request to <strong>On Order</strong>. Only then will it count as incoming stock and be available for receipt.</div>
      <div class="actions"><button class="btn good" type="submit">Confirm ordered</button></div></form>`);
    const select=document.getElementById('confirmSupplier');
    select.onchange=()=>{const row=byId(suppliers,select.value);if(row){document.getElementById('confirmSupplierName').value=row.supplier_name;document.getElementById('confirmSupplierRef').value=row.supplier_ref||'';}};
    bindExpectedDelivery(select,document.getElementById('confirmOrderedOn'),document.getElementById('confirmOrderExpected'),suppliers);
    document.getElementById('confirmRequestForm').onsubmit=async e=>{
      e.preventDefault();
      const amount=num(document.getElementById('confirmOrderQty').value);
      const supplierName=document.getElementById('confirmSupplierName').value.trim();
      if(!(amount>0)||!supplierName){setNotice('Enter a positive quantity and supplier.','error');return;}
      const btn=e.currentTarget.querySelector('button[type=submit]');btn.disabled=true;
      const selection=byId(suppliers,select.value);
      const now=new Date().toISOString();
      let placedAt;
      try{placedAt=orderTimestampForDay(document.getElementById('confirmOrderedOn').value);}
      catch(error){setNotice(parseError(error),'error');btn.disabled=false;return;}
      try{
        const {data,error}=await sb.from('purchase_orders').update({
          status:'OPEN',quantity_ordered:amount,ordered_at:placedAt,ordered_by:S.profile.id,
          supplier_id:selection?.id||null,
          supplier_name:supplierName,
          supplier_ref:document.getElementById('confirmSupplierRef').value.trim()||null,
          order_reference:document.getElementById('confirmOrderRef').value.trim()||null,
          expected_date:document.getElementById('confirmOrderExpected').value||null,
          notes:document.getElementById('confirmOrderNotes').value.trim()||null,
          updated_at:now
        }).eq('id',orderId).eq('status','REQUESTED').select('id').maybeSingle();
        if(error)throw error;
        if(!data)throw new Error('This request has already changed. Refresh the list.');
        await loadData();closeModal();S.orderTab='open';setNotice('Request confirmed and moved to On Order.');render();
      }catch(error){setNotice(parseError(error),'error');btn.disabled=false;}
    };
  }

  function openEditRequest(orderId) {
    if(!canManage())return;
    const o=byId(S.purchaseOrders,orderId);
    if(!o||o.status!=='REQUESTED')return;
    showModal(`<header><h2>Edit request · ${esc(itemName(o.item_id))}</h2><button class="close" data-close>×</button></header>
      <form id="editRequestForm" novalidate>
        <label>Quantity requested</label><input id="requestEditQty" type="number" inputmode="decimal" step="0.01" min="0.01" value="${esc(o.quantity_ordered)}" required>
        <label>Requested date (can be backdated)</label><input id="requestEditDate" type="date" value="${esc(orderLocalDate(o.requested_at))}" required>
        <label>Preferred supplier (optional)</label><input id="requestEditSupplier" value="${esc(o.supplier_name||'')}">
        <label>Supplier part reference</label><input id="requestEditPart" value="${esc(o.supplier_ref||'')}">
        <label>Notes</label><textarea id="requestEditNotes" rows="3">${esc(o.notes||'')}</textarea>
        <div id="editRequestFeedback" class="notice" role="status" aria-live="polite" hidden></div>
        <div class="actions"><button class="btn" id="saveRequestBtn" type="submit">Save request</button></div>
      </form>`);
    const form=document.getElementById('editRequestForm');
    const btn=document.getElementById('saveRequestBtn');
    const feedback=document.getElementById('editRequestFeedback');
    const showFeedback=(message,error=true)=>{
      feedback.hidden=false;
      feedback.className=`notice ${error?'error':'good'}`;
      feedback.textContent=message;
      feedback.scrollIntoView?.({block:'nearest',behavior:'smooth'});
    };
    let saving=false;
    form.onsubmit=async e=>{
      e.preventDefault();
      if(saving)return;
      const amount=num(document.getElementById('requestEditQty').value);
      if(!Number.isFinite(amount)||amount<=0){showFeedback('Enter a quantity greater than zero.');return;}
      const requestedOn=document.getElementById('requestEditDate').value;
      if(!requestedOn){showFeedback('Choose the date the request was raised.');return;}
      let requestDate;
      try{
        requestDate=requestedOn===orderLocalDate(o.requested_at)?o.requested_at:orderTimestampForDay(requestedOn);
        if(!requestDate)throw new Error('Choose a valid request date.');
      }catch(err){showFeedback(parseError(err));return;}
      const supplierName=document.getElementById('requestEditSupplier').value.trim()||null;
      const supplierRef=document.getElementById('requestEditPart').value.trim()||null;
      const notes=document.getElementById('requestEditNotes').value.trim()||null;
      const supplierId=o.supplier_name===supplierName?o.supplier_id:null;
      saving=true;
      btn.disabled=true;
      btn.textContent='Saving…';
      showFeedback('Saving request…',false);
      let savedRow=null;
      try{
        if(!navigator.onLine)throw new Error('No internet connection. Reconnect before saving a request.');
        const {data,error}=await sb.from('purchase_orders').update({
          requested_at:requestDate, quantity_ordered:amount,
          supplier_name:supplierName, supplier_id:supplierId,
          supplier_ref:supplierRef, notes,
          updated_at:new Date().toISOString()
        }).eq('id',orderId).eq('status','REQUESTED')
          .select('id,status,quantity_ordered,requested_at,supplier_name,supplier_ref,notes,updated_at').maybeSingle();
        if(error)throw error;
        if(!data)throw new Error('The request was not updated. It may have changed elsewhere or your account may not have editing permission. Refresh and try again.');
        if(data.status!=='REQUESTED'||num(data.quantity_ordered)!==amount||
          (data.notes||null)!==notes||(data.supplier_name||null)!==supplierName||
          (data.supplier_ref||null)!==supplierRef){
          throw new Error('The database did not confirm the new request details. Please refresh and check.');
        }
        savedRow=data;
      }catch(err){
        showFeedback('Could not save request: '+parseError(err));
        saving=false;btn.disabled=false;btn.textContent='Save request';
        return;
      }
      // A successful database write must never be reported as failed just because
      // refreshing another Inventory table subsequently has a connection error.
      const idx=S.purchaseOrders.findIndex(row=>row.id===orderId);
      if(idx!==-1)S.purchaseOrders[idx]={...S.purchaseOrders[idx],...savedRow};
      closeModal();
      try{await loadData({transactions:false});}
      catch(err){setNotice('Request saved, but the list could not refresh. Reopen it or refresh the app.','error');render();return;}
      S.orderTab='requested';
      setNotice('Request saved successfully.');
      render();
    };
  }

  function openCancelRequest(orderId) {
    if(!canManage())return;
    const o=byId(S.purchaseOrders,orderId);if(!o||o.status!=='REQUESTED')return;
    showModal(`<header><h2>Cancel request</h2><button class="close" data-close>×</button></header>
      <p>Cancel the request for <strong>${qty(o.quantity_ordered)} × ${esc(itemName(o.item_id))}</strong>? No supplier order or stock movement will be affected.</p>
      <label>Reason (optional)</label><textarea id="cancelRequestNotes" rows="2"></textarea>
      <div class="actions"><button class="btn danger" id="cancelRequestConfirm">Cancel request</button><button class="btn ghost" data-close>Keep request</button></div>`);
    document.getElementById('cancelRequestConfirm').onclick=async()=>{
      const btn=document.getElementById('cancelRequestConfirm');btn.disabled=true;
      const reason=document.getElementById('cancelRequestNotes').value.trim();
      const notes=[o.notes,reason?`Request cancelled: ${reason}`:'Request cancelled'].filter(Boolean).join(' · ');
      try{
        const {data,error}=await sb.from('purchase_orders').update({
          status:'CANCELLED',cancelled_at:new Date().toISOString(),
          cancelled_by:S.profile.id,notes,updated_at:new Date().toISOString()
        }).eq('id',orderId).eq('status','REQUESTED').select('id').maybeSingle();
        if(error)throw error;
        if(!data)throw new Error('Request already changed. Refresh the list.');
        await loadData();closeModal();S.orderTab='requested';setNotice('Request cancelled.');render();
      }catch(error){setNotice(parseError(error),'error');btn.disabled=false;}
    };
  }

  function openReceiveOrder(orderId) {
    const order=byId(S.purchaseOrders,orderId); if(!order)return;
    const item=byId(S.items,order.item_id); const remaining=orderRemaining(order);
    if(!['OPEN','PART_RECEIVED'].includes(order.status)||remaining<=0){setNotice('This order is no longer awaiting receipt.','error');render();return;}
    if(!locationNames().length){setNotice('Add a location before receiving stock.','error');render();return;}
    showModal(`<header><div><h2>Receive delivery</h2><div class="muted">${esc(item?.name||'Item')}</div></div><button class="close" data-close>×</button></header>
      <form id="receiveOrderForm">
        <div class="order-metrics">
          <div><span>Ordered</span><strong>${qty(order.quantity_ordered)}</strong></div>
          <div><span>Already received</span><strong>${qty(order.quantity_received)}</strong></div>
          <div><span>Still on order</span><strong>${qty(remaining)}</strong></div>
        </div>
        <label>Received now</label><input id="receiveQty" type="number" inputmode="decimal" min="0.01" max="${esc(remaining)}" step="0.01" value="${esc(remaining)}" required>
        <div id="receiptPreview" class="muted" role="status"></div>
        <label>Put into location</label><select id="receiveLocation" required>${locationNameOptions(activeLocations())}</select>
        <label>Bin Ref (optional)</label><input id="receiveBin" list="receiveBinList" placeholder="e.g. B12"><datalist id="receiveBinList"></datalist>
        ${item?.default_location_id?`<div class="muted">Default storage: <strong>${esc(itemDefaultLabel(item))}</strong> · change it above if this delivery belongs somewhere else.</div>`:''}
        <label>Notes (optional)</label><textarea id="receiveNotes" rows="2" placeholder="Short delivery, damaged box, etc."></textarea>
        <div class="notice">If fewer than ${qty(remaining)} arrive, type the amount actually received. The balance will stay visible as <strong>Back order / Still on order</strong>.</div>
        <div class="actions"><button class="btn good" type="submit">Confirm receipt</button></div>
      </form>`);
    bindBinRefSuggestions('receiveLocation','receiveBin','receiveBinList',activeLocations(),null,false,item?itemDefaultPosition(item):null);
    if(item&&!applyItemDefaultDestination(item,'receiveLocation','receiveBin'))applyItemDefaultDestination(preferredStorage(item),'receiveLocation','receiveBin');
    const received=document.getElementById('receiveQty');
    const preview=()=>{
      const n=num(received.value);
      document.getElementById('receiptPreview').textContent=n<=0||n>remaining?'Enter a quantity within the outstanding balance.':n===remaining?'This will complete the order.':qty(remaining-n)+' will remain on order.';
    };
    received.oninput=preview;preview();
    const form=document.getElementById('receiveOrderForm'),button=form.querySelector('button[type=submit]');
    let saving=false,saved=false;
    form.onsubmit=async e=>{
      e.preventDefault();if(saving||saved)return;
      const amount=num(document.getElementById('receiveQty').value),notes=document.getElementById('receiveNotes').value.trim()||null;
      const location=document.getElementById('receiveLocation').value,bin=document.getElementById('receiveBin').value;
      if(amount<=0||amount>remaining||!location){setNotice('Enter a valid quantity and storage location.','error');return;}
      saving=true;form.dataset.saving='1';button.disabled=true;button.textContent='Saving…';
      try{
        const locationId=await ensurePosition(location,bin);
        const {error}=await sb.rpc('receive_purchase_order',{p_order_id:orderId,p_quantity:amount,p_to_location_id:locationId,p_notes:notes});
        if(error)throw error;
        saved=true;
        try{await loadData();}catch(err){closeModal();setNotice('Receipt saved, but the list could not refresh. Refresh before receiving again.','error');render();return;}
        rememberStorage(item,location,bin);
        const returnToDeliveries=effectiveRole()==='staff'&&S.page==='dashboard';
        if(!returnToDeliveries)closeModal();
        const updated=byId(S.purchaseOrders,orderId);
        setNotice(updated&&orderRemaining(updated)>0?`${itemName(order.item_id)}: ${qty(amount)} received. ${qty(orderRemaining(updated))} still on order.`:`${itemName(order.item_id)}: delivery completed.`);
        if(S.page==='orders')S.orderTab='open';
        render();if(returnToDeliveries)openUserDeliveries();
      }catch(err){setNotice(isNetworkError(err)?'Receipt could not be confirmed. Refresh the order before attempting another receipt.':parseError(err),'error');if(isNetworkError(err))saved=true;}
      finally{delete form.dataset.saving;saving=false;if(!saved&&form.isConnected){button.disabled=false;button.textContent='Confirm receipt';}}
    };
  }

  function openEditOrder(orderId) {
    if(!canManage())return;
    const o=byId(S.purchaseOrders,orderId); if(!o)return;
    showModal(`<header><div><h2>Edit order</h2><div class="muted">${esc(itemName(o.item_id))}</div></div><button class="close" data-close>×</button></header>
      <form id="editOrderForm">
        <label>Total ordered quantity</label><input id="editOrderQty" type="number" inputmode="decimal" min="${esc(o.quantity_received)}" step="0.01" value="${esc(o.quantity_ordered)}" required>
        <label>Ordered date (can be backdated)</label><input id="editOrderDate" type="date" value="${esc(orderLocalDate(o.ordered_at))}" required>
        <label>Order / PO reference</label><input id="editOrderRef" value="${esc(o.order_reference||'')}">
        <label>Expected delivery date</label><input id="editOrderExpected" type="date" value="${esc(o.expected_date||'')}">
        <label>Notes</label><textarea id="editOrderNotes" rows="2">${esc(o.notes||'')}</textarea>
        <div class="notice">Already received: <strong>${qty(o.quantity_received)}</strong>. Ordered quantity cannot be reduced below what has already arrived.</div>
        <div class="actions"><button class="btn" type="submit">Save order</button></div>
      </form>`);
    document.getElementById('editOrderForm').onsubmit=async e=>{
      e.preventDefault();
      const ordered=num(document.getElementById('editOrderQty').value);
      const received=num(o.quantity_received);
      if(ordered<received){setNotice('Ordered quantity cannot be lower than the amount already received.','error');return;}
      const status=ordered===received?'COMPLETED':received>0?'PART_RECEIVED':'OPEN';
      let orderedAt;
      try{
        const selected=document.getElementById('editOrderDate').value;
        orderedAt=selected===orderLocalDate(o.ordered_at)?o.ordered_at:orderTimestampForDay(selected);
      }catch(error){setNotice(parseError(error),'error');return;}
      const {error}=await sb.from('purchase_orders').update({
        quantity_ordered:ordered,ordered_at:orderedAt,
        order_reference:document.getElementById('editOrderRef').value.trim()||null,
        expected_date:document.getElementById('editOrderExpected').value||null,
        notes:document.getElementById('editOrderNotes').value.trim()||null,
        status,
        updated_at:new Date().toISOString()
      }).eq('id',orderId);
      if(error){setNotice(parseError(error),'error');return;}
      await loadData();closeModal();setNotice('Order updated.');render();
    };
  }

  function openCancelOrder(orderId) {
    if(!canManage())return;
    const o=byId(S.purchaseOrders,orderId); if(!o)return;
    showModal(`<header><h2>Close / cancel order</h2><button class="close" data-close>×</button></header>
      <p>Close the remaining <strong>${qty(orderRemaining(o))}</strong> for <strong>${esc(itemName(o.item_id))}</strong>?</p>
      <p class="muted">Any quantity already received stays in stock. The outstanding balance will no longer count as On Order.</p>
      <label>Reason (optional)</label><textarea id="cancelOrderReason" rows="2"></textarea>
      <div class="actions"><button class="btn danger" id="confirmCancelOrder">Close order</button><button class="btn ghost" data-close>Keep open</button></div>`);
    document.getElementById('confirmCancelOrder').onclick=async()=>{
      const reason=document.getElementById('cancelOrderReason').value.trim();
      const notes=[o.notes,reason?`Closed: ${reason}`:'Closed by admin'].filter(Boolean).join(' · ');
      const {error}=await sb.from('purchase_orders').update({status:'CANCELLED',cancelled_at:new Date().toISOString(),cancelled_by:S.profile.id,notes,updated_at:new Date().toISOString()}).eq('id',orderId);
      if(error){setNotice(parseError(error),'error');return;}
      await loadData();closeModal();setNotice('Order closed.');render();
    };
  }

  function bindReports() {
    const panel=document.getElementById('reportAdvanced');if(panel)panel.ontoggle=()=>{if(panel.isConnected)work.advanced=panel.open};
    const ids=[['reportPeriod','period'],['reportUser','user'],['reportFrom','from'],['reportTo','to']];
    ids.forEach(([id,key])=>{const el=document.getElementById(id); if(el) el.onchange=()=>{S.report[key]=el.value; render();};});
    const reportItem=document.getElementById('reportItem');
    if(reportItem) reportItem.onchange=()=>{
      S.report.item=reportItem.value;
      if(reportItem.value) S.report.graphItem=reportItem.value;
      render();
    };
    const graphItem=document.getElementById('graphItem');
    if(graphItem) graphItem.onchange=()=>{S.report.graphItem=graphItem.value;render();};
    document.querySelectorAll('[data-graph-item]').forEach(row=>{
      const selectRow=()=>{S.report.graphItem=row.dataset.graphItem||'';render();};
      row.onclick=selectRow;
      row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectRow();}};
    });
    const rl=document.getElementById('reportLocation'); if(rl) rl.onchange=()=>{S.report.location=rl.value;S.report.bin='';render();};
    const rb=document.getElementById('reportBin'); if(rb){rb.onchange=()=>{S.report.bin=rb.value.trim();render();};rb.onkeydown=e=>{if(e.key==='Enter'){S.report.bin=rb.value.trim();render();}};}
    document.getElementById('exportReport').onclick=exportUsageCSV;
    const ux=document.getElementById('exportReportExcel'); if(ux) ux.onclick=exportUsageExcel;
    const ea=document.getElementById('exportActivity'); if(ea) ea.onclick=exportActivityCSV;
    const ax=document.getElementById('exportActivityExcel'); if(ax) ax.onclick=exportActivityExcel;
    drawTrendChart();
  }

  function drawTrendChart() {
    const canvas=document.getElementById('trendChart'); if(!canvas || !window.Chart) return;
    const selected=canvas.dataset.item;
    if(!selected) return;
    const now=new Date(); const labels=[], vals=[];
    for(let k=11;k>=0;k--) {
      const d=new Date(now.getFullYear(),now.getMonth()-k,1); const y=d.getFullYear(),m=d.getMonth();
      labels.push(d.toLocaleDateString(undefined,{month:'short',year:'2-digit'}));
      vals.push(S.transactions.filter(t=>countsAsUsage(t)&&t.item_id===selected&&new Date(t.occurred_at).getFullYear()===y&&new Date(t.occurred_at).getMonth()===m).reduce((a,t)=>a+num(t.quantity),0));
    }
    if(S.chart) { try{S.chart.destroy();}catch(_){} }
    S.chart=new Chart(canvas,{type:'line',data:{labels,datasets:[{label:`Monthly usage · ${itemName(selected)}`,data:vals,tension:.25}]},options:{responsive:true,plugins:{legend:{display:true}},scales:{y:{beginAtZero:true}}}});
  }

  function downloadCSV(filename, rows) {
    const csv='\ufeff'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a'); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function exportWorkbook(filename, sheets) {
    if(!window.XLSX){setNotice('Excel export library did not load. Use CSV or refresh while online.','error');render();return;}
    const wb=XLSX.utils.book_new();
    for(const [name,rows] of sheets){
      const ws=XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb,ws,name.slice(0,31));
    }
    XLSX.writeFile(wb,filename);
  }

  function usageExportRows() {
    const list=reportTransactions();
    const rows=[['Date/time','Item','Quantity','User','Location','Reason','Legacy','Legacy classification','Excluded from usage']];
    list.forEach(t=>rows.push([t.occurred_at,itemName(t.item_id),num(t.quantity),userName(t.user_id),locName(t.from_location_id),t.reason||t.notes||'',t.legacy_import?'Yes':'No',t.legacy_classification||'',t.exclude_from_usage?'Yes':'No']));
    return rows;
  }

  function activityExportRows() {
    const list=activityTransactions();
    const rows=[['Date/time','Item','Action','Quantity','User','From','To','Reason','Legacy','Legacy classification','Excluded from usage']];
    list.forEach(t=>rows.push([t.occurred_at,itemName(t.item_id),t.transaction_type,num(t.quantity),userName(t.user_id),locName(t.from_location_id),locName(t.to_location_id),t.reason||t.notes||'',t.legacy_import?'Yes':'No',t.legacy_classification||'',t.exclude_from_usage?'Yes':'No']));
    return rows;
  }

  function exportUsageCSV() { downloadCSV(`inventory-usage-${todayISO()}.csv`,usageExportRows()); }
  function exportActivityCSV() { downloadCSV(`inventory-activity-${todayISO()}.csv`,activityExportRows()); }
  function exportUsageExcel() { exportWorkbook(`inventory-usage-${todayISO()}.xlsx`,[['Usage',usageExportRows()]]); }
  function exportActivityExcel() { exportWorkbook(`inventory-activity-${todayISO()}.xlsx`,[['Activity',activityExportRows()]]); }




  function orderExportRows(includeZero=false) {
    const now=new Date();
    const months=orderUsageWindows(now);
    const list=suggestedOrderRows(now).filter(r=>includeZero||r.suggested>0);
    const rows=[['Item','Item code',months[0].label,months[1].label,months[2].label,'Usage in 3 completed months','Average per completed month','Current overall stock','Requested (not ordered)','On order','Suggested order','Preferred supplier','Supplier ref']];
    list.forEach(r=>rows.push([r.item.name,r.item.item_code,r.visibleUsage[0],r.visibleUsage[1],r.visibleUsage[2],r.used3,Number(r.avg.toFixed(3)),r.current,r.requested,r.onOrder,r.suggested,r.supplier?.supplier_name||'',r.supplier?.supplier_ref||'']));
    return rows;
  }

  function exportOrdersCSV() {
    downloadCSV(`suggested-orders-${todayISO()}.csv`,orderExportRows(false));
  }

  function exportOrdersExcel() {
    const orderRows=orderExportRows(false);
    const allRows=orderExportRows(true);
    exportWorkbook(`suggested-orders-${todayISO()}.xlsx`,[['Suggested Orders',orderRows],['All Items Forecast',allRows]]);
  }

  function bindUsers() {
    const health=document.getElementById('securityHealthOpen');
    if(health&&canAdmin())health.onclick=()=>void import('./security-health.js').then(module=>module.openSecurityHealth(sb,'inventory'));
    const invoke=async body=>{
      const {data,error}=await sb.functions.invoke('invite-user',{body});
      if(error||data?.error) throw new Error(parseError(error||data?.error));
      return data;
    };
    document.querySelectorAll('[data-role-user]').forEach(sel=>sel.onchange=async()=>{
      try{ await invoke({action:'set_role',user_id:sel.dataset.roleUser,role:sel.value}); await loadData({transactions:false});setNotice('User role updated.');render(); }
      catch(e){setNotice(parseError(e),'error');await loadData({transactions:false});render();}
    });
    document.querySelectorAll('[data-user-disable]').forEach(b=>b.onclick=async()=>{
      if(!confirm('Disable this user? They will no longer be able to sign in, but all history will be kept.'))return;
      try{await invoke({action:'disable',user_id:b.dataset.userDisable});await loadData({transactions:false});setNotice('User disabled.');render();}catch(e){setNotice(parseError(e),'error');render();}
    });
    document.querySelectorAll('[data-user-enable]').forEach(b=>b.onclick=async()=>{
      try{await invoke({action:'enable',user_id:b.dataset.userEnable});await loadData({transactions:false});setNotice('User re-enabled.');render();}catch(e){setNotice(parseError(e),'error');render();}
    });
    document.querySelectorAll('[data-user-email]').forEach(b=>b.onclick=async()=>{
      const p=byId(S.profiles,b.dataset.userEmail); if(!p)return;
      const entered=prompt(`Enter the corrected email address for ${p.display_name}:`,p.email||'');
      if(entered===null)return;
      const email=String(entered).trim().toLowerCase();
      if(!email){setNotice('Email address cannot be blank.','error');render();return;}
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setNotice('Enter a valid email address.','error');render();return;}
      if(email===String(p.email||'').trim().toLowerCase()){setNotice('That is already the registered email address.');render();return;}
      if(!confirm(`Change ${p.display_name}'s registered email from\n${p.email||'—'}\nto\n${email}?\n\nTheir password, role and stock history will stay the same.`))return;
      try{
        await invoke({action:'change_email',user_id:p.id,email});
        await loadData({transactions:false});
        setNotice(`Email changed to ${email}. The user should use this address the next time they sign in.`);
        render();
      }catch(e){setNotice(`Email change failed: ${parseError(e)}`,'error');render();}
    });
    const f=document.getElementById('inviteForm'); if(f) f.onsubmit=async e=>{
      e.preventDefault();
      const body={action:'invite',display_name:document.getElementById('inviteName').value.trim(),email:document.getElementById('inviteEmail').value.trim(),role:document.getElementById('inviteRole').value,redirect_to:LIVE_APP_URL};
      try{await invoke(body);setNotice('Invitation sent. The user must set their password before entering the tracker.');await loadData({transactions:false});render();}
      catch(e){setNotice(`Invite failed: ${parseError(e)}. If this is the first invite, deploy the included invite-user Edge Function from your laptop.`, 'error');render();}
    };
  }









  const SAFETY_BRIDGE_FUNCTION_URL='https://qvgcralroduuoptbnctt.supabase.co/functions/v1/inventory-safety-bridge';
  const safetyBridgeEnabled=()=>S.safetyBridgeSettings?.enabled===true;
  const safetyLinksForItem=itemId=>S.safetyBridgeLinks.filter(x=>x.item_id===itemId&&x.active!==false);
  const safetySnapshot=result=>({training_state:result?.training_state||null,code:result?.code||null,message:result?.message||null,state_key:result?.state_key||null,warnings:(result?.warnings||[]).map(x=>({reference:x.reference||'',title:x.title||'',status:x.status||'',due_date:x.due_date||null})),overdue:(result?.overdue||[]).map(x=>({reference:x.reference||'',title:x.title||'',status:x.status||'',due_date:x.due_date||null})),hard_blocking:(result?.hard_blocking||[]).map(x=>({reference:x.reference||'',title:x.title||'',status:x.status||'',due_date:x.due_date||null})),lacking:(result?.lacking||[]).map(x=>({reference:x.reference||'',title:x.title||'',status:x.status||'',due_date:x.due_date||null}))});

  async function callSafetyBridge(body){
    const {data:{session}}=await sb.auth.getSession();
    if(!session?.access_token)throw new Error('Session expired. Sign out and sign back in.');
    const res=await fetch(SAFETY_BRIDGE_FUNCTION_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${session.access_token}`},body:JSON.stringify(body)});
    const raw=await res.text();let out={};try{out=raw?JSON.parse(raw):{}}catch{out={error:raw}}
    if(!res.ok)throw new Error(out.error||out.message||`Safety check failed (HTTP ${res.status})`);
    return out;
  }
  async function recordSafetyBridgeEvent(itemId,eventType,snapshot={},attemptedQuantity=null){
    if(S.offline||!navigator.onLine)return;
    try{await sb.rpc('record_safety_bridge_event_v836',{p_item_id:itemId,p_event_type:eventType,p_attempted_quantity:attemptedQuantity,p_safety_snapshot:snapshot||{}});}catch(e){console.warn('Could not record safety bridge event',e)}
  }
  function safetyTargetsForItem(itemId){return safetyLinksForItem(itemId).map(x=>({target_kind:x.target_kind,target_id:x.safety_target_id,reference:x.safety_reference||'',title:x.safety_title||'',type:x.safety_type||''}));}
  async function checkSafetyBeforeUse(item){
    const targets=safetyTargetsForItem(item.id);
    if(!safetyBridgeEnabled()||!targets.length)return {ok:true,required:false,lacking:[]};
    if(S.offline||!navigator.onLine)throw new Error('Safety training cannot be checked while offline. No stock has been removed.');
    return callSafetyBridge({action:'check',item_id:item.id,targets});
  }
  function safetyAttentionRows(rows=[]){
    return rows.map(x=>`<div class="safety-gap-row"><div><strong>${esc(x.reference?x.reference+' - '+x.title:x.title||'Required safety training')}</strong><div class="muted">${esc(x.status||'Training action required')}${x.due_date?` · due ${esc(fmtShortDate(x.due_date))}`:''}</div></div>${x.document_url?`<a class="btn ghost small" href="${esc(x.document_url)}" target="_blank" rel="noopener">Open document</a>`:''}</div>`).join('');
  }
  async function safetyGraceState(item,result){
    if(!result?.state_key)return 'BLOCKED';
    const {data,error}=await sb.rpc('get_safety_bridge_overdue_gate_v852',{p_item_id:item.id,p_state_key:result.state_key});
    if(error)throw error;
    return data||'BLOCKED';
  }
  async function consumeSafetyFinalWarning(itemId,stateKey,snapshot,attemptedQuantity){
    if(!stateKey)return false;
    const {data,error}=await sb.rpc('consume_safety_bridge_final_warning_v852',{p_item_id:itemId,p_state_key:stateKey,p_attempted_quantity:attemptedQuantity||null,p_safety_snapshot:snapshot||{}});
    if(error)throw error;
    return data===true;
  }
  function showSafetyBlockedGate(item,result,positionId=null){
    const rows=[...(result?.hard_blocking||[]),...(result?.overdue||[])];
    const list=safetyAttentionRows(rows);
    const appUrl=result?.safety_app_url||S.safetyBridgeSettings?.safety_tracker_url||'https://grich295.github.io/Safety-tracker/';
    S.safetyGate={itemId:item.id,snapshot:safetySnapshot(result)};
    showModal(`<header><div><h2>Safety training blocked</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header><div class="notice error"><strong>Stock cannot be used.</strong> The final warning has already been used, or required training is missing. Complete/sign off the training in Safety Tracker before using this item again.</div><div class="safety-gap-list">${list||'<div class="muted">Safety training needs attention.</div>'}</div><div class="actions"><a class="btn" href="${esc(appUrl)}" target="_blank" rel="noopener">Open Safety Tracker</a><button class="btn secondary" id="safetyRecheckBtn" type="button">Check again</button><button class="btn ghost" data-close type="button">Cancel use</button></div>`);
    const b=document.getElementById('safetyRecheckBtn');
    if(b)b.onclick=async()=>{
      b.disabled=true;b.textContent='Checking…';
      try{S.safetyGate=null;await requestStockAction(item,'USE',positionId);}catch(e){setNotice(parseError(e),'error');render();}
    };
  }
  function showSafetyDueSoonWarning(item,result,positionId=null){
    const rows=result?.warnings||[];
    const list=safetyAttentionRows(rows);
    const appUrl=result?.safety_app_url||S.safetyBridgeSettings?.safety_tracker_url||'https://grich295.github.io/Safety-tracker/';
    showModal(`<header><div><h2>Training due soon</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header><div class="notice warn"><strong>Amber warning.</strong> Required training is due within 7 days. You can use this stock now, but please complete the training before it becomes due.</div><div class="safety-gap-list">${list}</div><div class="actions"><button class="btn warn" id="safetyContinueSoon" type="button">Continue to Use stock</button><a class="btn ghost" href="${esc(appUrl)}" target="_blank" rel="noopener">Open Safety Tracker</a><button class="btn ghost" data-close type="button">Cancel</button></div>`);
    document.getElementById('safetyContinueSoon').onclick=async()=>{await recordSafetyBridgeEvent(item.id,'DUE_SOON_WARNING',safetySnapshot(result));openStockAction(item,'USE',positionId);};
  }
  function showSafetyFinalWarning(item,result,positionId=null){
    const rows=result?.overdue||[];
    const list=safetyAttentionRows(rows);
    const appUrl=result?.safety_app_url||S.safetyBridgeSettings?.safety_tracker_url||'https://grich295.github.io/Safety-tracker/';
    showModal(`<header><div><h2>Final training warning</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header><div class="notice error"><strong>Training is due or overdue.</strong> You may take this stock <strong>this time only</strong>. After this Use is recorded, the next attempt will be blocked until the training is completed.</div><div class="safety-gap-list">${list}</div><div class="actions"><button class="btn danger" id="safetyContinueFinal" type="button">I understand — continue this time</button><a class="btn ghost" href="${esc(appUrl)}" target="_blank" rel="noopener">Open Safety Tracker</a><button class="btn ghost" data-close type="button">Cancel</button></div>`);
    document.getElementById('safetyContinueFinal').onclick=async()=>{await recordSafetyBridgeEvent(item.id,'FINAL_WARNING_SHOWN',safetySnapshot(result));S.pendingSafetyGrace={itemId:item.id,stateKey:result.state_key,snapshot:safetySnapshot(result)};openStockAction(item,'USE',positionId);};
  }
  // Adding stock for an item that is on order usually means a delivery arrived.
  // Receiving it closes the order; adding it as well would count the stock twice.
  function showOnOrderBeforeAdd(item,positionId=null){
    const orders=openOrdersForItem(item.id);
    const total=orders.reduce((a,o)=>a+orderRemaining(o),0);
    const cards=orders.map(o=>`<div class="card" style="margin-top:.6rem">
        <div><strong>${qty(orderRemaining(o))}</strong> from ${esc(o.supplier_name||'Supplier not set')}</div>
        <div class="muted">Ordered ${esc(fmtShortDate(o.ordered_at||o.requested_at))}${o.expected_date?` · expected ${esc(fmtShortDate(o.expected_date))}`:''}</div>
        <button class="btn good" type="button" data-onorder-receive="${esc(o.id)}" style="margin-top:.5rem;width:100%">Receive this delivery</button>
      </div>`).join('');
    showModal(`<header><div><h2>This item is on order</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header>
      <div class="notice warn"><strong>${qty(total)} on order.</strong> If this stock came from an order, tap <strong>Receive this delivery</strong>. Do not use Add as well, or the stock is counted twice.</div>
      ${cards}
      <div class="actions"><button class="btn secondary" type="button" id="onOrderAddAnyway">Not from an order: add stock</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
    document.querySelectorAll('[data-onorder-receive]').forEach(b=>b.onclick=()=>openReceiveOrder(b.dataset.onorderReceive));
    document.getElementById('onOrderAddAnyway').onclick=()=>openStockAction(item,'ADD',positionId);
  }
  async function requestStockAction(item,type,positionId=null){
    if(type==='ADD'&&openOrdersForItem(item.id).length)return showOnOrderBeforeAdd(item,positionId);
    if(type!=='USE'||!safetyBridgeEnabled()||!safetyLinksForItem(item.id).length)return openStockAction(item,type,positionId);
    try{
      const result=await checkSafetyBeforeUse(item);
      const state=result?.training_state||((result?.ok)?'CURRENT':'BLOCKED');
      if(state==='CURRENT'){
        try{await sb.rpc('reset_safety_bridge_final_warning_v852',{p_item_id:item.id});}catch(_){ }
        return openStockAction(item,type,positionId);
      }
      if(state==='DUE_SOON'){
        try{await sb.rpc('reset_safety_bridge_final_warning_v852',{p_item_id:item.id});}catch(_){ }
        return showSafetyDueSoonWarning(item,result,positionId);
      }
      if(state==='DUE_OR_OVERDUE'){
        const gate=await safetyGraceState(item,result);
        if(gate==='FINAL_WARNING')return showSafetyFinalWarning(item,result,positionId);
        await recordSafetyBridgeEvent(item.id,'TRAINING_BLOCKED',safetySnapshot(result));
        return showSafetyBlockedGate(item,result,positionId);
      }
      await recordSafetyBridgeEvent(item.id,'TRAINING_BLOCKED',safetySnapshot(result));
      return showSafetyBlockedGate(item,result,positionId);
    }catch(e){
      await recordSafetyBridgeEvent(item.id,'CHECK_ERROR',{message:parseError(e)});
      showModal(`<header><h2>Safety check unavailable</h2><button class="close" data-close>×</button></header><div class="notice error"><strong>No stock has been removed.</strong> ${esc(parseError(e))}</div><p class="muted">Try again when the Safety Tracker connection is available. An Admin can disable Safety Bridge from Admin → Safety Bridge if necessary.</p><div class="actions"><button class="btn ghost" data-close>Close</button></div>`);
    }
  }



  function photoMatchConfidence(score,margin=0) {
    // These labels indicate relative photo similarity only, not probability.
    // A high absolute score with a close runner-up is still ambiguous.
    const value=Number.isFinite(score)?Math.max(0,Math.min(1,score)):0;
    const gap=Number.isFinite(margin)?Math.max(0,margin):0;
    return value>=0.89&&gap>=0.12?{label:'High similarity',level:'high',colour:'#166534',background:'#dcfce7'}:
      value>=0.76&&gap>=0.055?{label:'Good possibility',level:'medium',colour:'#92400e',background:'#fef3c7'}:
      value>=0.60?{label:'Possible match',level:'possible',colour:'#475569',background:'#f1f5f9'}:
      {label:'Weak similarity',level:'weak',colour:'#475569',background:'#f1f5f9'};
  }

  const photoReferenceCache=new Map();
  let photoDescriptorDbPromise=null;
  function photoDescriptorDb(){
    if(!window.indexedDB)return Promise.resolve(null);
    if(!photoDescriptorDbPromise)photoDescriptorDbPromise=new Promise(resolve=>{
      let finished=false;
      const finish=db=>{if(finished){db?.close?.();return;}finished=true;resolve(db);};
      const timer=setTimeout(()=>finish(null),1200);
      try{
        const request=window.indexedDB.open('inventory-photo-descriptors-v1',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('descriptors');
        request.onsuccess=()=>{clearTimeout(timer);finish(request.result);};
        request.onerror=request.onblocked=()=>{clearTimeout(timer);finish(null);};
      }catch(_){clearTimeout(timer);finish(null);}
    });
    return photoDescriptorDbPromise;
  }
  async function photoDescriptorStored(key,value){
    const db=await photoDescriptorDb();if(!db)return null;
    return new Promise(resolve=>{
      try{
        const tx=db.transaction('descriptors',value?'readwrite':'readonly'),store=tx.objectStore('descriptors');
        const request=value?store.put(value,key):store.get(key);
        request.onsuccess=()=>resolve(value||request.result||null);
        request.onerror=tx.onabort=()=>resolve(null);
      }catch(_){resolve(null);}
    });
  }

  async function photoReferencePaths(item) {
    const folder=`${item.id}/references`;
    const {data,error}=await sb.storage.from('item-photos').list(folder,{limit:100,sortBy:{column:'name',order:'asc'}});
    if(error)throw error;
    return [item.primary_photo_path,...(data||[]).filter(x=>x.id&&/\.jpg$/i.test(x.name)).map(x=>`${folder}/${x.name}`)].filter(Boolean);
  }

  async function savePhotoReference(item,file,owner,score=0) {
    if(!canManage()||S.session?.user?.id!==owner||S.offline)throw Error('Photo saving requires a manager account and an online connection.');
    // This cap applies to automatic photo-search additions. An admin/manager
    // can still explicitly inspect existing references and delete them.
    if(Number.isFinite(score)&&score>=0.85)return {status:'high-confidence'};
    const upload=await compressImage(file);
    if(!upload?.type?.startsWith('image/')||upload.size>360000)throw Error('Photo could not be compressed to the 360 KB limit. Please try another photo.');
    const bytes=await upload.arrayBuffer();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
    const path=`${item.id}/references/${hash}.jpg`;
    const paths=await photoReferencePaths(item);
    const existing=paths.filter(p=>p!==item.primary_photo_path);
    if(existing.includes(path))return {status:'already-saved',count:existing.length};
    if(existing.length>=2)throw Error('Two additional identification photos are already saved for this item. Delete one before adding another.');
    if(!canManage()||S.session?.user?.id!==owner)throw Error('Account changed. Search again.');
    const {data,error}=await sb.storage.from('item-photos').upload(path,upload,{upsert:false,contentType:upload.type});
    if(error)throw error;
    if(data?.path && data.path!==path)throw Error('Upload returned a different storage path. Reopen extra photos to verify the result.');
    // Do not claim an image was saved based on a successful upload response
    // alone. Confirm it can be listed under the selected inventory item.
    const confirmed=await photoReferencePaths(item);
    if(!confirmed.includes(path)){
      throw Error('Photo uploaded, but the saved file could not be verified. Reopen Extra reference photos before trying again.');
    }
    photoSearchCache.clear();photoReferenceCache.clear();
    return {status:'saved',count:confirmed.filter(p=>p!==item.primary_photo_path).length};
  }

  let photoSearchCache=new Map(),photoSearchOwner='';
  // Keep reference discovery separate from the descriptors: a temporary folder
  // listing failure must not hide an item's known primary photo.
  async function searchPhotoPaths(item,owner){
    const key=owner+':'+item.id+':'+(item.primary_photo_path||'');
    const cached=photoReferenceCache.get(key);
    if(cached&&Date.now()-cached.at<300000)return cached;
    try{
      const paths=[...new Set(await photoReferencePaths(item))];
      const entry={paths,at:Date.now(),partial:false};photoReferenceCache.set(key,entry);return entry;
    }catch(_){return {paths:item.primary_photo_path?[item.primary_photo_path]:[],partial:true};}
  }
  function photoSearchResultLabel(matches,index){
    const hit=matches[index];
    if(hit.exact)return {label:'Inventory QR matched',level:'exact',colour:'#166534',background:'#dcfce7'};
    // A runner-up cannot itself be labelled high confidence; compare with the
    // strongest *other* item and mark a close result as ambiguous.
    const margin=index===0&&matches.length>1?hit.score-matches[1].score:0;
    return photoMatchConfidence(hit.score,margin);
  }
  function exactPhotoQrItem(items,value){
    const code=String(value||'').trim().toLowerCase();
    if(!code)return null;
    const matches=items.filter(i=>i.active&&String(i.qr_value||'').trim().toLowerCase()===code);
    return matches.length===1?matches[0]:null;
  }
  async function openPhotoSearch(){
    if(!S.session||S.offline){setNotice('Connect to search inventory photos.','warn');return;}
    await stopScanner();
    const owner=S.session.user.id;
    if(photoSearchOwner!==owner){photoSearchCache.clear();photoReferenceCache.clear();photoSearchOwner=owner;}
    showModal(`<header><h2>Find item by photo</h2><button class="close" data-close>×</button></header>
      <p>Photograph the item, its installed fitting or equipment, or a recognisable location. Saved reference photos can identify the stock item linked to that fitting.</p>
      <div class="actions photo-search-actions"><label class="btn" for="findItemPhoto">Take photo</label><input id="findItemPhoto" type="file" accept="image/*" capture="environment" hidden>
      <label class="btn secondary" for="findItemGallery">Choose photo</label><input id="findItemGallery" type="file" accept="image/*" hidden></div>
      <div class="photo-search-query" id="photoSearchQuery" hidden><img id="photoQueryPreview" alt="Your cropped search photo"><div><strong>Search photo</strong><p class="muted">Keep the fitting or recognisable location in view. Compare against saved references below.</p></div></div>
      <p id="photoSearchStatus" role="status" aria-live="polite">Take or select a photo to start.</p>
      <progress id="photoSearchProgress" hidden max="1" value="0" aria-label="Photo comparison progress"></progress>
      <button class="btn ghost small" id="photoStopComparison" type="button" hidden>Stop comparison</button>
      ${canManage()?'<label class="photo-save-choice"><input id="saveMatchReference" type="checkbox"> Link this photo to the stock item I select</label><p class="muted">Use this to link an installed fitting, equipment or location to the correct stock item. Up to two extra references per item; the original is kept.</p>':''}
      <div id="photoSearchResults" class="item-list"></div>
      <p class="muted">A matching reference may show a fitting or location rather than the stock item. Check the item and its stock storage details. Your search photo is not uploaded unless you choose to link it.</p>
      <div id="photoManualFallback" class="photo-manual-fallback">
      <button class="btn secondary" id="photoManualOpen" type="button">Not shown? Find the correct item</button>
      <div id="photoManualPanel" class="photo-manual-panel" hidden>
        <label for="photoManualSearch">Find the correct item from the full inventory</label>
        <input id="photoManualSearch" type="search" autocomplete="off" placeholder="Search name, code, category, QR, stock location or bin">
        <div id="photoManualList" class="item-list" role="group" aria-label="Inventory items"></div>
      </div></div>`);
    const input=document.getElementById('findItemPhoto'),gallery=document.getElementById('findItemGallery'),status=document.getElementById('photoSearchStatus'),results=document.getElementById('photoSearchResults');
    const progress=document.getElementById('photoSearchProgress'),stop=document.getElementById('photoStopComparison'),preview=document.getElementById('photoQueryPreview'),queryPanel=document.getElementById('photoSearchQuery');
    const manualOpen=document.getElementById('photoManualOpen'),manualPanel=document.getElementById('photoManualPanel'),manualSearch=document.getElementById('photoManualSearch'),manualList=document.getElementById('photoManualList');
    const items=S.items.filter(i=>i.active),allItems=items.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    let seq=0,cropped=null,matches=[],selecting=false;
    const current=n=>n===seq&&S.session?.user?.id===owner&&status.isConnected;
    const finishProgress=()=>{progress.hidden=true;stop.hidden=true;input.disabled=gallery.disabled=false;};
    const chooseItem=async(item,manual=false)=>{
      if(selecting||!item||!current(seq))return;
      selecting=true;const n=++seq;finishProgress();input.disabled=gallery.disabled=true;
      let info='',style='good';
      try{
        const saveRequested=cropped&&canManage()&&!!document.getElementById('saveMatchReference')?.checked;
        if(saveRequested){
          status.textContent='Saving and verifying the selected item reference…';
          try{
            // A deliberate link may be a different view or installed fitting, even if the item already matches strongly.
            const outcome=await savePhotoReference(item,cropped,owner,0);
            if(outcome.status==='saved')info=`Identification photo saved to ${item.name} (${outcome.count}/2).`;
            else if(outcome.status==='already-saved')info=`Identification photo already saved for ${item.name} (${outcome.count}/2).`;
            else if(outcome.status==='high-confidence')info='Photo not added: this item already has a strong, clear similarity match.';
          }catch(error){style='error';info=`Selected ${item.name}, but the reference was not saved: ${parseError(error)}`;}
        }
        if(!current(n))return;
        await openItem(item.id);
        const modal=document.querySelector('#modalBackdrop .modal');
        if(modal&&info){const message=document.createElement('div');message.className=`notice ${style}`;message.setAttribute('role','status');message.textContent=info;modal.querySelector('header')?.insertAdjacentElement('afterend',message);}
      }catch(error){if(current(n))status.textContent=`Could not open the selected item: ${parseError(error)}`;}
      finally{selecting=false;if(current(n))finishProgress();}
    };
    const showManualOptions=()=>{
      if(!current(seq)||manualPanel.hidden)return;
      const words=manualSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if(!words.length){manualList.innerHTML='<p class="muted">Type a name, item code, category, stock location or bin.</p>';return;}
      const found=allItems.filter(item=>words.every(word=>[item.name,item.item_code,item.category,item.qr_value,itemDefaultLabel(item),...itemPositions(item.id).map(b=>locationLabel(byId(S.locations,b.location_id)))].map(x=>String(x||'').toLowerCase()).join(' ').includes(word)));
      manualList.innerHTML=found.length?`<p class="muted">${found.length} matching item${found.length===1?'':'s'}${found.length>30?' (first 30 shown)':''}.</p>${found.slice(0,30).map(item=>`<button class="photo-manual-item" type="button" data-manual-item="${esc(item.id)}"><strong>${esc(item.name)}</strong><span class="muted">${esc(item.item_code||'No item code')}${item.category?' · '+esc(item.category):''}</span></button>`).join('')}`:'<p class="notice warn">No matching inventory item.</p>';
      manualList.querySelectorAll('[data-manual-item]').forEach(btn=>btn.onclick=()=>void chooseItem(allItems.find(i=>String(i.id)===String(btn.dataset.manualItem)),true));
    };
    manualOpen.onclick=()=>{manualPanel.hidden=!manualPanel.hidden;manualOpen.textContent=manualPanel.hidden?'Not shown? Find the correct item':'Hide full inventory search';if(!manualPanel.hidden){showManualOptions();manualSearch.focus();}};
    manualSearch.oninput=showManualOptions;
    const showMatches=async()=>{
      const display=matches.filter(m=>m.exact||m.score>=.52).slice(0,8);
      results.innerHTML=display.map(hit=>{
        const {item,path}=hit,c=photoSearchResultLabel(matches,matches.indexOf(hit));
        // Show the actual best reference, not a different main item photograph.
        return `<div class="photo-match-option"><div class="photo-match-label" style="color:${c.colour};background:${c.background}">${esc(c.label)}</div>
          ${itemRowHtml(path?{...item,primary_photo_path:path}:item)}
          ${path&&path!==item.primary_photo_path?'<small class="muted">Matched a linked reference photo (may show a fitting or location)</small>':''}</div>`;
      }).join('')||'<div class="notice warn">No sufficiently similar photo found. Search the full inventory below.</div>';
      results.querySelectorAll('[data-item]').forEach(b=>{b.setAttribute('role','button');b.tabIndex=0;const select=()=>void chooseItem(items.find(i=>String(i.id)===String(b.dataset.item)));b.onclick=select;b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};});
      await hydrateItemThumbnails(results);
    };
    stop.onclick=()=>{++seq;finishProgress();status.textContent='Comparison stopped. Choose another photo or find the item manually.';};
    const find=async file=>{
      if(!file||selecting)return;
      const n=++seq;input.disabled=gallery.disabled=true;matches=[];cropped=null;results.innerHTML='';queryPanel.hidden=true;preview.removeAttribute('src');status.textContent='Crop around the item…';
      try{
        const photo=await editItemPhoto(file,{search:true});if(!current(n))return;
        if(!photo){status.textContent='Photo cancelled. Choose another photo.';return;}
        cropped=photo;
        const url=URL.createObjectURL(photo);preview.onload=preview.onerror=()=>URL.revokeObjectURL(url);preview.src=url;queryPanel.hidden=false;
        input.disabled=gallery.disabled=false;stop.hidden=false;
        status.textContent='Checking for an inventory QR code…';
        const label=exactPhotoQrItem(items,await decodeQrFromPhoto(photo));if(!current(n))return;
        if(label){matches=[{item:label,score:1,exact:true}];status.textContent='An exact inventory QR code was found. Confirm the item below.';await showMatches();return;}
        const engine=window.InventoryPhotoMatch;if(engine?.version!==3)throw Error('Photo matcher is not up to date. Refresh the app.');
        const query=await engine.fromBlob(photo);if(!current(n))return;
        let done=0,failed=0,withoutPhotos=0,partial=0,nextItem=0;
        progress.max=Math.max(1,items.length);progress.value=0;progress.hidden=false;
        status.textContent='Preparing saved photos… The first search may take longer.';
        const compareNext=async()=>{
          while(current(n)&&nextItem<items.length){
            const item=items[nextItem++];
            try{
              const refs=await searchPhotoPaths(item,owner);if(!current(n))return;
              if(refs.partial)partial++;
              if(!refs.paths.length){if(!refs.partial)withoutPhotos++;else failed++;continue;}
              let best=-1,bestPath=null,unavailable=false;
              for(const path of refs.paths){
                if(!current(n))return;
                try{
                  // Uploaded photo paths are immutable; changing stock or item
                  // metadata no longer causes a redundant download/rebuild.
                  const key='v'+engine.version+':'+owner+':'+path;
                  let descriptor=photoSearchCache.get(key)||await photoDescriptorStored(key);
                  if(!current(n))return;
                  if(!descriptor||descriptor.version!==engine.version){
                    const r=await sb.storage.from('item-photos').download(path);if(r.error||!r.data){unavailable=true;continue;}
                    if(!current(n))return;
                    descriptor=await engine.fromBlob(r.data);if(!current(n))return;
                    await photoDescriptorStored(key,descriptor);
                  }
                  if(!current(n))return;
                  photoSearchCache.set(key,descriptor);
                  const score=engine.similarity(query,descriptor);
                  if(score>best){best=score;bestPath=path;}
                }catch(_){unavailable=true;}
              }
              if(best>=0){matches.push({item,score:best,path:bestPath});if(unavailable)partial++;}else failed++;
            }catch(_){failed++;}
            finally{if(current(n)){progress.value=++done;status.textContent=`Comparing photos: ${done} of ${items.length} items…`;}}
            await new Promise(resolve=>setTimeout(resolve,0));
          }
        };
        await Promise.all(Array.from({length:Math.min(4,items.length)},()=>compareNext()));
        if(!current(n))return;
        matches.sort((a,b)=>b.score-a.score||String(a.item.name).localeCompare(String(b.item.name)));
        const detail=query.detail<.035?' Photo has little detail; try a sharper close-up.':'';
        status.textContent=`Compared ${matches.length} photo-equipped items${withoutPhotos?' · '+withoutPhotos+' without photos':''}${failed?' · '+failed+' unavailable':''}${partial?' · '+partial+' with incomplete references':''}.${detail} Check suggestions before selecting.`;
        await showMatches();
      }catch(e){if(current(n))status.textContent=`Could not compare photos: ${parseError(e)}. Try another photo or use manual search.`;}
      finally{if(current(n)){finishProgress();input.value=gallery.value='';}}
    };
    input.onchange=()=>find(input.files?.[0]);gallery.onchange=()=>find(gallery.files?.[0]);
  }

  async function openExtraPhotoManager(item,feedback=''){
    const owner=S.session?.user?.id;
    if(!owner||!canManage()||S.offline)return;
    showModal(`<header><h2>Extra identification photos · ${esc(item.name)}</h2><button class="close" data-close>×</button></header>
      <p>The main photo is kept separately. Link up to two extra photos of the item, installed fitting, equipment or location to help identify the correct stock item.</p>
      ${feedback?`<div class="notice good" role="status">${esc(feedback)}</div>`:''}
      <div id="extraPhotoList">Loading saved photos…</div>
      <div id="extraPhotoFeedback" class="notice" role="status" aria-live="polite" hidden></div>
      <div class="actions">
        <button class="btn" id="extraPhotosAdd" type="button">Add extra photo</button>
        <input id="extraPhotoInput" type="file" accept="image/*" capture="environment" hidden>
        <button class="btn ghost" id="extraPhotosBack" type="button">Back to item</button>
      </div>`);
    const list=document.getElementById('extraPhotoList');
    const status=document.getElementById('extraPhotoFeedback');
    const addBtn=document.getElementById('extraPhotosAdd');
    const input=document.getElementById('extraPhotoInput');
    const current=()=>list.isConnected&&S.session?.user?.id===owner&&canManage();
    const say=(message,error=false)=>{
      if(!current())return;
      status.hidden=false;
      status.className=`notice ${error?'error':'good'}`;
      status.textContent=message;
    };
    document.getElementById('extraPhotosBack').onclick=()=>{if(current())openItem(item.id)};
    let adding=false;
    addBtn.onclick=()=>{if(!adding&&current())input.click()};
    input.onchange=async()=>{
      const selected=input.files?.[0];
      if(!selected||adding||!current())return;
      adding=true;addBtn.disabled=true;
      try{
        say('Preparing extra photo…');
        const cropped=await editItemPhoto(selected);
        if(!current())return;
        if(!cropped){say('Photo cancelled. Nothing was saved.',true);return;}
        say('Uploading and verifying photo…');
        const result=await savePhotoReference(item,cropped,owner,0);
        if(!current())return;
        const feedback=result.status==='saved'?`Extra identification photo saved and verified (${result.count}/2).`:
          result.status==='already-saved'?`That photo was already saved (${result.count}/2). No duplicate was added.`:
          'No additional photo was saved.';
        await openExtraPhotoManager(item,feedback);
      }catch(error){if(current())say('Photo was not confirmed as saved: '+parseError(error),true);}
      finally{
        adding=false;
        if(current()){input.value='';addBtn.disabled=false;}
      }
    };
    try{
      const paths=(await photoReferencePaths(item)).filter(p=>p!==item.primary_photo_path);
      if(!current())return;
      addBtn.disabled=paths.length>=2;
      if(paths.length>=2)addBtn.title='Two extra photos already saved. Delete one to add another.';
      const response=paths.length?await sb.storage.from('item-photos').createSignedUrls(paths,300):{data:[],error:null};
      if(!current())return;
      list.innerHTML=paths.length?`<p><strong>${paths.length} of 2</strong> extra identification photos saved${paths.length>2?' (remove extras to return to the two-photo limit)':''}.</p>
        <div class="item-list">${paths.map((path,index)=>`<div class="card"><strong>Extra photo ${index+1}</strong>
        ${response.data?.[index]?.signedUrl?`<img src="${esc(response.data[index].signedUrl)}" alt="Saved extra reference photo ${index+1}" style="display:block;max-width:180px;max-height:180px;margin:.5rem 0">`:'<div class="muted">Photo stored; preview currently unavailable.</div>'}
        <button class="btn danger" type="button" data-delete-extra-photo="${index}">Delete this extra photo</button></div>`).join('')}</div>
        <button class="btn danger" id="clearExtraPhotos" type="button">Clear all extra photos</button>`:'<p>No additional identification photos saved for this item.</p>';
      let deleting=false;
      const remove=async selected=>{
        if(deleting||!current())return;
        if(!confirm(`Delete ${selected.length===1?'this extra identification photo':'all '+selected.length+' extra identification photos'}? The main item picture will be kept.`))return;
        deleting=true;
        try{
          const result=await sb.storage.from('item-photos').remove(selected);if(result.error)throw result.error;
          photoSearchCache.clear();photoReferenceCache.clear();
          if(current())await openExtraPhotoManager(item,'Selected extra photos deleted.');
        }catch(e){if(current())say('Could not delete: '+parseError(e),true);}
        finally{deleting=false;}
      };
      list.querySelectorAll('[data-delete-extra-photo]').forEach(b=>b.onclick=()=>remove([paths[Number(b.dataset.deleteExtraPhoto)]]));
      const clear=document.getElementById('clearExtraPhotos');if(clear)clear.onclick=()=>remove(paths);
    }catch(error){if(current())say('Could not load extra photos: '+parseError(error),true);}
  }

  async function openItem(id) {
    const i=byId(S.items,id); if(!i) return;
    if(history.state?.inventoryTracker&&!history.state.modal)history.replaceState(navState({modal:false}),'',location.href);
    S.selectedItemId=id;
    touchRecentItem(id).catch(()=>{});
    const photoUrl=await signedUrl('item-photos',i.primary_photo_path,3600);
    if(S.selectedItemId!==id||!S.session)return;
    const pos=itemPositions(id), total=itemTotal(id), onOrder=itemOnOrder(id), requestedQty=itemRequested(id);
    const suppliers=suppliersForItem(id), itemOrders=openOrdersForItem(id), itemRequests=requestsForItem(id), pref=itemPref(id);
    const locationTotals=new Map();
    for(const b of pos){const l=byId(S.locations,b.location_id);if(!l)continue;const key=l.location_name;locationTotals.set(key,(locationTotals.get(key)||0)+num(b.quantity));}
    const recent=S.transactions.filter(t=>t.item_id===id).slice(0,25);
    const itemCategoryReview=canManage()?categoryReviewSuggestion(i):null;
    showModal(`<header data-item-detail-id="${esc(i.id)}"><div><h2>${esc(i.name)}</h2><div class="muted">${esc(i.item_code)} ${i.active?'':'· Archived'}</div></div><button class="close" data-close>×</button></header>
      <div class="split"><div>
        ${photoUrl?`<img class="photo zoomable" id="itemPhoto" src="${esc(photoUrl)}" alt="${esc(i.name)}" title="Tap to enlarge">`:''}
        <div id="itemAdditionalIdPhotos" class="item-additional-photos"><div class="muted">Checking saved identification photos…</div></div>
        <div class="grid cards" style="margin-top:1rem"><div class="card"><div class="muted">Overall stock</div><div class="stat">${qty(total)}</div></div><div class="card"><div class="muted">Requested</div><div class="stat">${qty(requestedQty)}</div></div><div class="card"><div class="muted">On order</div><div class="stat">${qty(onOrder)}</div></div><div class="card"><div class="muted">Reorder level</div><div class="stat">${qty(i.reorder_level)}</div></div></div>
        <h3>Totals by location</h3>${locationTotals.size?[...locationTotals.entries()].map(([name,q])=>`<div class="location-chip"><strong>${esc(name)}</strong> · ${qty(q)}</div>`).join(''):'<span class="muted">No stock assigned.</span>'}
        <h3>Exact stock positions</h3>${pos.length?pos.map(b=>{const l=byId(S.locations,b.location_id);return `<div class="location-chip"><strong>${esc(l?.location_name||'Unknown')}</strong> → ${esc(effectiveBinCode(l)?`Bin Ref ${effectiveBinCode(l)}`:'No bin ref')} · ${qty(b.quantity)}${i.active&&l?.active?`<div class="actions position-actions">${['USE','MOVE','ADJUST'].map(type=>`<button class="btn ghost small" data-stock-action="${type}" data-position-id="${esc(l.id)}">${{USE:'Use here',MOVE:'Move from here',ADJUST:'Adjust here'}[type]}</button>`).join('')}</div>`:''}</div>`;}).join(''):'<div class="notice">No stock location currently has a positive quantity.</div>'}
      </div><div>
        <div class="card"><div><strong>QR value</strong><br>${esc(i.qr_value)}</div><div><strong>Category</strong><br>${esc(i.category||'—')}</div>${itemCategoryReview?`<div class="category-suggestion item-detail-suggestion"><div><strong>Suggested category: ${esc(itemCategoryReview.suggestion.category)}</strong><span>${esc(itemCategoryReview.suggestion.confidence)} confidence · ${itemCategoryReview.suggestion.percent}%${itemCategoryReview.suggestion.evidence.length?` · ${esc(itemCategoryReview.suggestion.evidence[0])}`:''}</span></div><button class="btn small" id="approveItemCategorySuggestion" type="button">Approve suggestion</button></div>`:''}<div><strong>Default storage</strong><br>${esc(itemDefaultLabel(i))}</div><div><strong>Unit cost</strong><br>${money(i.unit_cost)}</div>${requestedQty>0?`<div style="margin-top:.7rem"><span class="badge warn">REQUESTED ${qty(requestedQty)}</span></div>`:''}${onOrder>0?`<div style="margin-top:.7rem"><span class="badge order">ON ORDER ${qty(onOrder)}</span></div>`:''}</div>
        ${i.active?`<div class="actions quick-actions"><button class="btn good" data-stock-action="ADD">+ Add stock</button><button class="btn warn" data-stock-action="USE">− Use stock</button><button class="btn secondary" data-stock-action="ADJUST">Adjust count</button><button class="btn ghost" data-stock-action="MOVE">Move stock</button></div>`:'<div class="notice">This item is archived. Restore it before recording new stock actions.</div>'}
        <div class="actions"><button class="btn ${pref?.favourite?'warn':'ghost'}" id="favouriteBtn">${pref?.favourite?'★ Favourite':'☆ Add favourite'}</button><button class="btn ghost" id="printQrBtn">Print QR</button>${canManage()&&i.active?'<button class="btn ghost" id="editItemBtn">Edit item</button><button class="btn ghost" id="suppliersBtn">Suppliers 1–3</button><button class="btn" id="orderItemBtn">'+('Mark ordered')+'</button><button class="btn secondary" id="requestItemBtn" '+(itemRequests.length?'disabled title="Already requested"':'')+'>Requested</button>':''}${canManage()?'<button class="btn ghost" id="extraItemPhotosBtn" type="button">Extra reference photos</button>':''}${canAdmin()?i.active?'<button class="btn danger" id="archiveItemBtn">Archive item</button>':'<button class="btn good" id="restoreItemBtn">Restore item</button>':''}</div>
      </div></div>
      <div class="card" style="margin-top:1rem"><h3>Item requests and orders</h3><p class="muted">Read-only status and dates are visible to all authorised Inventory users.</p>${itemOrderDetailHtml(id)}<h3>Saved suppliers</h3>
        ${suppliers.length?suppliers.map(s=>`<div class="supplier-line"><strong>Supplier ${s.supplier_slot}: ${esc(s.supplier_name)}</strong>${s.preferred?' <span class="badge">Preferred</span>':''}<div class="muted">Ref ${esc(s.supplier_ref||'—')} · Pack ${qty(s.pack_size||1)} · Lead ${s.lead_time_days==null?'—':esc(s.lead_time_days)+' days'} · ${s.unit_price==null?'Price —':money(s.unit_price)}</div></div>`).join(''):'<p class="muted">No suppliers saved yet.</p>'}
        ${itemOrders.length?`<div style="margin-top:.7rem"><strong>Deliveries awaiting receipt</strong>${itemOrders.map(o=>`<div class="order-inline"><div class="muted">${qty(orderRemaining(o))} from ${esc(o.supplier_name||'Supplier not set')}${o.expected_date?` · expected ${esc(fmtShortDate(o.expected_date))}`:''}</div><button class="btn good small" data-item-receive-order="${o.id}" type="button">Receive delivery</button></div>`).join('')}</div>`:''}
      </div>
      <div class="card" style="margin-top:1rem"><h3>Recent item history</h3>${transactionTable(recent)}</div>`);
    document.querySelectorAll('[data-stock-action]').forEach(b=>b.onclick=()=>requestStockAction(i,b.dataset.stockAction,b.dataset.positionId||null));
    document.getElementById('printQrBtn').onclick=()=>printQr(i);
    document.getElementById('favouriteBtn').onclick=()=>toggleFavourite(i.id);
    const approveItemCategorySuggestion=document.getElementById('approveItemCategorySuggestion');
    if(approveItemCategorySuggestion&&itemCategoryReview)approveItemCategorySuggestion.onclick=async()=>{
      try{await applyCategorySuggestion(i.id,itemCategoryReview.suggestion.category);await loadData({transactions:false});setNotice(`Category updated to ${itemCategoryReview.suggestion.category}.`);openItem(i.id);}
      catch(err){setNotice(parseError(err),'error');}
    };
    const photo=document.getElementById('itemPhoto'); if(photo) photo.onclick=()=>photo.classList.toggle('photo-large');
    const extraPanel=document.getElementById('itemAdditionalIdPhotos');
    // Asynchronous read avoids making the item modal wait on storage.
    // A saved count/thumbnail is shown to every authorised Inventory user.
    void (async()=>{
      if(!extraPanel||S.offline){if(extraPanel)extraPanel.innerHTML='<div class="muted">Additional photo status unavailable offline.</div>';return;}
      try{
        const paths=(await photoReferencePaths(i)).filter(p=>p!==i.primary_photo_path);
        if(!extraPanel.isConnected)return;
        const count=paths.length;
        const manage=document.getElementById('extraItemPhotosBtn');
        if(manage)manage.textContent=`Manage extra photos (${count}/2)`;
        if(!count){
          extraPanel.innerHTML='<div class="muted">Additional identification photos: none saved</div>';
          return;
        }
        const {data,error}=await sb.storage.from('item-photos').createSignedUrls(paths,300);
        if(!extraPanel.isConnected)return;
        extraPanel.innerHTML=`<div><strong>Additional identification photos saved: ${count}/2</strong></div>
          <div class="extra-id-photo-grid">${paths.map((path,index)=>data?.[index]?.signedUrl?
          `<img src="${esc(data[index].signedUrl)}" alt="Additional identification photo ${index+1} of ${count}" title="Saved identification photo ${index+1}" loading="lazy">`:
          `<span class="muted">Photo ${index+1} saved (preview unavailable)</span>`).join('')}</div>`;
      }catch(e){if(extraPanel.isConnected)extraPanel.innerHTML=`<div class="notice warn">Could not check saved extra photos: ${esc(parseError(e))}</div>`;}
    })();
    const extraPhotos=document.getElementById('extraItemPhotosBtn');if(extraPhotos)extraPhotos.onclick=()=>openExtraPhotoManager(i);
    const edit=document.getElementById('editItemBtn'); if(edit) edit.onclick=()=>openEditItem(i);
    const suppliersBtn=document.getElementById('suppliersBtn'); if(suppliersBtn) suppliersBtn.onclick=()=>openSupplierEditor(i);
    const orderItemBtn=document.getElementById('orderItemBtn'); if(orderItemBtn) orderItemBtn.onclick=()=>openCreateOrder(i.id,'OPEN');
    const requestItemBtn=document.getElementById('requestItemBtn'); if(requestItemBtn) requestItemBtn.onclick=()=>openCreateOrder(i.id,'REQUESTED');
    document.querySelectorAll('[data-item-confirm-request]').forEach(b=>b.onclick=()=>openConfirmRequest(b.dataset.itemConfirmRequest));
    document.querySelectorAll('[data-item-edit-request]').forEach(b=>b.onclick=()=>openEditRequest(b.dataset.itemEditRequest));
    document.querySelectorAll('[data-item-receive-order]').forEach(b=>b.onclick=()=>openReceiveOrder(b.dataset.itemReceiveOrder));
    const archive=document.getElementById('archiveItemBtn'); if(archive) archive.onclick=()=>archiveItem(i);
    const restore=document.getElementById('restoreItemBtn'); if(restore) restore.onclick=()=>restoreItem(i);
  }


  document.addEventListener('inventory:open-item',event=>{
    const item=byId(S.items,event.detail?.id);
    if(S.session&&!S.passwordMode&&item?.active) void openItem(item.id);
  });

  function locationNameOptions(rows=activeLocations(), includeNone=false) {
    const opts=locationNames(rows).map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('');
    return `${includeNone?'<option value="">None</option>':''}${opts}`;
  }

  function binSuggestionsForLocation(name, rows=activeLocations()) {
    return [...new Set(positionsForLocation(name,rows).map(effectiveBinCode).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  }

  function bindBinRefSuggestions(locationSelectId, inputId, datalistId, rows=activeLocations(), itemId=null, positiveOnly=false, defaultPosition=null) {
    const locSel=document.getElementById(locationSelectId), input=document.getElementById(inputId), list=document.getElementById(datalistId);
    if(!locSel||!input||!list)return;

    let preset=document.getElementById(`${inputId}Preset`);
    if(!preset){
      preset=document.createElement('select');
      preset.id=`${inputId}Preset`;
      preset.className='controlled-bin-select';
      preset.hidden=true;
      input.parentNode.insertBefore(preset,input);
    }

    const defaultAtCurrent=()=>!!(defaultPosition?.active && defaultPosition.location_name===locSel.value);
    const defaultRefForCurrent=()=>defaultAtCurrent()?normalizeBin(effectiveBinCode(defaultPosition)):'';


    const syncPresetFromInput=()=>{
      if(preset.hidden)return;
      const v=normalizeBin(input.value);
      const has=[...preset.options].some(o=>o.value===v);
      if(has && !(v===''&&preset.value==='__OTHER__'&&!input.hidden)){
        preset.value=v;
        input.hidden=true;
      } else if(v || preset.value==='__OTHER__'){
        const other=[...preset.options].some(o=>o.value==='__OTHER__');
        if(other){
          preset.value='__OTHER__';
          input.hidden=false;
        }
      }
    };

    const refresh=()=>{
      let candidates=positionsForLocation(locSel.value,rows);
      if(itemId && positiveOnly){
        const positiveIds=new Set(itemPositions(itemId).map(b=>b.location_id));
        candidates=candidates.filter(l=>positiveIds.has(l.id));
      }

      const actualRefs=[...new Set(candidates.map(effectiveBinCode).filter(Boolean))].sort(naturalBinSort);
      const controlled=controlledBinPresetRefs(locSel.value);
      const defaultRef=defaultRefForCurrent();
      const hasDefault=defaultAtCurrent()&&(!positiveOnly||candidates.some(l=>l.id===defaultPosition.id));
      const exactRefs=[...new Set(candidates.map(effectiveBinCode))];
      const automatic=hasDefault?defaultRef:positiveOnly&&exactRefs.length===1?exactRefs[0]:'';


      if(controlled){
        let refs;
        if(positiveOnly){
          // For Use / Move source, only show bins that actually contain stock.
          refs=actualRefs;
        } else {
          // Destination/default selection shows configured bins plus any older
          // non-standard bin already in use, and always includes the item's default.
          refs=[...new Set([...controlled,...actualRefs,...(defaultRef?[defaultRef]:[])])].sort(naturalBinSort);
        }

        const current=normalizeBin(input.value);
        preset.innerHTML=
          `<option value="">No bin / Unallocated${hasDefault&&!defaultRef?' (Default)':''}</option>`+
          refs.map(r=>`<option value="${esc(r)}">${esc(r)}${hasDefault&&r===defaultRef?' (Default)':''}</option>`).join('')+
          (!positiveOnly?'<option value="__OTHER__">Other / manual entry</option>':'');

        preset.hidden=false;
        list.innerHTML='';

        if(current && refs.includes(current)){
          preset.value=current;
          input.hidden=true;
        } else if(current && !positiveOnly){
          preset.value='__OTHER__';
          input.hidden=false;
        } else if(automatic && refs.includes(automatic)){
          preset.value=automatic;
          input.value=automatic;
          input.hidden=true;
        } else {
          preset.value='';
          input.value='';
          input.hidden=true;
        }

        preset.onchange=()=>{
          if(preset.value==='__OTHER__'){
            input.value='';
            input.hidden=false;
            input.focus();
            input.dispatchEvent(new Event('input',{bubbles:true}));
            return;
          }
          input.hidden=true;
          input.value=preset.value;
          input.dispatchEvent(new Event('input',{bubbles:true}));
          input.dispatchEvent(new Event('change',{bubbles:true}));
        };
      } else {
        preset.hidden=true;
        input.hidden=false;
        const refs=[...new Set([...actualRefs,...(defaultRef?[defaultRef]:[])])].sort(naturalBinSort);
        list.innerHTML=refs.map(r=>`<option value="${esc(r)}"${hasDefault&&r===defaultRef?' label="Default"':''}></option>`).join('');
        if(!input.value.trim()){
          if(hasDefault) input.value=defaultRef;
          else if(positiveOnly) input.value=automatic;
          else if(refs.length===1) input.value=refs[0];
        }
      }
    };

    locSel.onchange=()=>{
      input.value='';
      refresh();
      input.dispatchEvent(new Event('input',{bubbles:true}));
    };
    input.addEventListener('change',syncPresetFromInput);
    refresh();
  }

  function findPosition(locationName, binRef, rows=S.locations) {
    const ref=normalizeBin(binRef).toLowerCase();
    const candidates=rows.filter(l=>l.active && l.location_name===locationName);
    return candidates.find(l=>effectiveBinCode(l).trim().toLowerCase()===ref) || null;
  }

  async function ensurePosition(locationName, binRef) {
    const existing=findPosition(locationName,binRef);
    if(existing) return existing.id;
    const {data,error}=await sb.rpc('get_or_create_stock_position',{p_location_name:locationName,p_bin_ref:normalizeBin(binRef)});
    if(error) throw error;
    return data;
  }

  function sourcePosition(itemId, locationName, binRef) {
    const p=findPosition(locationName,binRef);
    if(!p) return null;
    const b=S.balances.find(x=>x.item_id===itemId&&x.location_id===p.id);
    return b&&num(b.quantity)>0?p:null;
  }

  function sourceAvailable(itemId, locationName, binRef) {
    const p=sourcePosition(itemId,locationName,binRef);
    if(!p) return 0;
    return num(S.balances.find(x=>x.item_id===itemId&&x.location_id===p.id)?.quantity);
  }

  function sourceAvailableAtLocation(itemId, locationName) {
    return itemPositions(itemId).reduce((total,b)=>{
      const loc=byId(S.locations,b.location_id);
      return total + (loc?.location_name===locationName ? num(b.quantity) : 0);
    },0);
  }

  function localUseAllocations(itemId, locationName, requested) {
    let remaining=num(requested);
    const item=byId(S.items,itemId);
    const rows=itemPositions(itemId)
      .map(b=>({balance:b,location:byId(S.locations,b.location_id)}))
      .filter(x=>x.location?.location_name===locationName && num(x.balance.quantity)>0)
      .sort((a,b)=>{
        const ad=a.location.id===item?.default_location_id?0:1;
        const bd=b.location.id===item?.default_location_id?0:1;
        if(ad!==bd)return ad-bd;
        return effectiveBinCode(a.location).localeCompare(effectiveBinCode(b.location),undefined,{numeric:true,sensitivity:'base'});
      });
    const allocations=[];
    for(const row of rows){
      if(remaining<=0)break;
      const take=Math.min(remaining,num(row.balance.quantity));
      if(take>0){allocations.push({location:row.location,balance:row.balance,quantity:take});remaining-=take;}
    }
    return {allocations,remaining};
  }

  function stockActionForm(item,type,positionId=null) {
    const pos=itemPositions(item.id);
    const positiveIds=new Set(pos.map(b=>b.location_id));
    const sourceRows=activeLocations().filter(l=>positiveIds.has(l.id));
    const allRows=activeLocations();
    const title={ADD:'Add stock',USE:'Use / remove stock',MOVE:'Move stock',ADJUST:'Adjust stock'}[type];
    const sourcePair=`<label>Location</label><select id="fromLocationName" required>${locationNameOptions(sourceRows)}</select><label>Bin Ref</label><input id="fromBinRef" list="fromBinList" placeholder="Type bin ref, e.g. B12"><datalist id="fromBinList"></datalist><div id="sourceAvailability" class="notice compact">Select the source bin to see available stock.</div>`;
    const useSourcePair=`<label>Location</label><select id="fromLocationName" required>${locationNameOptions(sourceRows)}</select><div id="sourceAvailability" class="notice compact">Stock will be removed automatically from the stored bin(s) in this location.</div>`;
    const destinationPair=`<label>Location</label><select id="toLocationName" required>${locationNameOptions(allRows)}</select><label>Bin Ref (optional)</label><input id="toBinRef" list="toBinList" placeholder="Type bin ref, e.g. B12"><datalist id="toBinList"></datalist>${item.default_location_id?`<div class="muted">Default storage: <strong>${esc(itemDefaultLabel(item))}</strong> · change it here if this stock is going elsewhere.</div>`:''}`;
    const adjustPair=`<label>Location</label><select id="fromLocationName" required>${locationNameOptions(allRows)}</select><label>Bin Ref (optional)</label><input id="fromBinRef" list="fromBinList" placeholder="Type bin ref, e.g. B12"><datalist id="fromBinList"></datalist>`;
    return `<header><div><h2>${title}</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header><form id="stockActionForm" data-type="${type}" data-item-id="${esc(item.id)}">
      ${type==='ADD'?`${destinationPair}<label>Quantity added</label><input id="actionQty" type="number" inputmode="decimal" min="0.01" step="0.01" required>`:''}
      ${type==='USE'?`${positionId?sourcePair:useSourcePair}<label>Quantity used / removed</label><input id="actionQty" type="number" inputmode="decimal" min="0.01" step="0.01" required>`:''}
      ${type==='MOVE'?`<h3>Move from</h3>${sourcePair}<h3>Move to</h3>${destinationPair}<label class="ack-check"><input id="moveAllCheck" type="checkbox"> Move all stock from this bin</label><label>Quantity moved</label><input id="actionQty" type="number" inputmode="decimal" min="0.01" step="0.01" required><div id="movePreview" class="muted"></div>`:''}
      ${type==='ADJUST'?`${adjustPair}<label>Correct quantity at this location / bin ref</label><input id="newQty" type="number" inputmode="decimal" min="0" step="0.01" required><label>Reason</label><select id="reason" required><option value="Stock count correction">Stock count correction</option><option value="Damaged">Damaged</option><option value="Lost">Lost</option><option value="Found">Found</option><option value="Data correction">Data correction</option><option value="Other">Other</option></select>`:''}
      ${type!=='ADJUST'?`<label>Reason / reference (optional)</label><input id="reason" placeholder="Delivery, job, damaged, etc.">`:''}
      <label>Notes (optional)</label><textarea id="notes" rows="2"></textarea>
      <div id="stockActionMessage" class="notice compact" hidden></div>
      <label class="ack-check"><input type="checkbox" id="scanNext" ${work.repeat||S.page==='scan'?'checked':''}> Scan next item after saving</label>
      <div class="actions"><button class="btn" id="confirmStockActionBtn"  type="submit">Confirm ${title.toLowerCase()}</button></div></form>`;
  }

  function rememberStorage(item,location,bin){
    const exact=findPosition(location,bin,activeLocations());
    if(exact&&item)work.positions.set(item.id,exact.id);
  }
  function preferredStorage(item){
    if(itemDefaultPosition(item)?.active)return item;
    const id=work.positions.get(item.id);
    return id&&activeLocations().some(l=>l.id===id)?{...item,default_location_id:id}:item;
  }
  function openStockAction(item,type,positionId=null) {
    if((type==='USE'||type==='MOVE')&&!itemPositions(item.id).length){setNotice('There is no positive stock to remove or move.','error');closeModal();render();return;}
    if(!locationNames().length){setNotice('Add a location before recording stock.','error');closeModal();render();return;}
    showModal(stockActionForm(item,type,positionId));
    const pos=itemPositions(item.id);
    const positiveIds=new Set(pos.map(b=>b.location_id));
    const sourceRows=activeLocations().filter(l=>positiveIds.has(l.id));
    if(type==='MOVE'){
      const defaultSource=sourceRows.find(l=>l.id===(positionId||item.default_location_id));
      const sourceSelect=document.getElementById('fromLocationName');
      if(defaultSource) sourceSelect.value=defaultSource.location_name;
      bindBinRefSuggestions('fromLocationName','fromBinRef','fromBinList',sourceRows,item.id,true,defaultSource);
    }
    if(type==='ADD'||type==='MOVE') {
      bindBinRefSuggestions('toLocationName','toBinRef','toBinList',activeLocations(),null,false,itemDefaultPosition(item));
      applyItemDefaultDestination(preferredStorage(item),'toLocationName','toBinRef');
    }
    if(type==='MOVE'){
      const from=document.getElementById('fromLocationName'),fromBin=document.getElementById('fromBinRef'),to=document.getElementById('toLocationName'),toBin=document.getElementById('toBinRef');
      if(from.value===to.value&&normalizeBin(fromBin.value).toLowerCase()===normalizeBin(toBin.value).toLowerCase()){
        const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Choose a different destination';to.prepend(placeholder);to.value='';to.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
    if(type==='ADJUST'){
      bindBinRefSuggestions('fromLocationName','fromBinRef','fromBinList',activeLocations(),item.id,false,itemDefaultPosition(item));
      applyItemDefaultDestination(item,'fromLocationName','fromBinRef');
      if(positionId)applyItemDefaultDestination({default_location_id:positionId},'fromLocationName','fromBinRef');
    }
    if(type==='USE'){
      const loc=document.getElementById('fromLocationName'), amount=document.getElementById('actionQty'), availableEl=document.getElementById('sourceAvailability');
      const defaultSource=sourceRows.find(l=>l.id===(positionId||item.default_location_id));
      if(defaultSource) loc.value=defaultSource.location_name;
      const bin=document.getElementById('fromBinRef');
      if(positionId)bindBinRefSuggestions('fromLocationName','fromBinRef','fromBinList',sourceRows,item.id,true,defaultSource);
      const update=()=>{
        const available=positionId?sourceAvailable(item.id,loc.value,bin.value):sourceAvailableAtLocation(item.id,loc.value);
        if(availableEl) availableEl.innerHTML=`<strong>Available here: ${qty(available)}</strong><div class="muted" style="margin-top:.25rem">${positionId?'Stock will be removed from this exact bin.':'Bin selection is automatic when stock is used.'}</div>`;
        if(amount) amount.max=available>0?String(available):'';
      };
      loc.addEventListener('change',update); bin?.addEventListener('input',update); amount?.addEventListener('input',update); setTimeout(update,0);
    }
    if(type==='MOVE'){
      const loc=document.getElementById('fromLocationName'), bin=document.getElementById('fromBinRef'), amount=document.getElementById('actionQty');
      const all=document.getElementById('moveAllCheck'), preview=document.getElementById('movePreview'), availableEl=document.getElementById('sourceAvailability');
      const update=()=>{
        const available=sourceAvailable(item.id,loc.value,bin.value);
        if(availableEl) availableEl.innerHTML=`<strong>Available here: ${qty(available)}</strong>`;
        if(amount){ amount.max=available>0?String(available):''; if(all?.checked) amount.value=available||''; }
        if(preview){ const moving=num(amount?.value); preview.textContent=available>0&&moving>0?`${qty(available)} available → move ${qty(moving)} → ${qty(Math.max(0,available-moving))} remaining`:''; }
      };
      loc.addEventListener('change',()=>setTimeout(update,0)); bin.addEventListener('input',update); amount?.addEventListener('input',update);
      if(all) all.onchange=()=>{amount.disabled=all.checked;update();};
      setTimeout(update,0);
    }
    const form=document.getElementById('stockActionForm');
    const submitBtn=document.getElementById('confirmStockActionBtn');
    const formMessage=document.getElementById('stockActionMessage');
    const showFormMessage=(message,type='error')=>{
      if(!formMessage)return;
      formMessage.hidden=false;
      formMessage.className=`notice compact ${type==='error'?'error':'success'}`;
      formMessage.textContent=message;
    };
    const scanNext=document.getElementById('scanNext');
    const finishStock=()=>{
      if(!form.isConnected||S.profile?.id!==opOwner)return;
      work.repeat=scanNext.checked;
      if((type==='ADD'||type==='MOVE')&&!S.offline)rememberStorage(item,document.getElementById('toLocationName').value,document.getElementById('toBinRef').value);
      const target=work.repeat?'scan':S.page==='scan'?'dashboard':S.page;
      if(target!==S.page)navigatePage(target,{replace:true,keepItemFilters:true,confirmed:true});
      else {closeModal();render()}
    };
    const opOwner=S.profile?.id;
    const actionTitle={ADD:'add stock',USE:'use / remove stock',MOVE:'move stock',ADJUST:'adjust stock'}[type]||'stock action';
    const setBusy=busy=>{
      if(!submitBtn)return;
      submitBtn.disabled=busy;
      submitBtn.textContent=busy?'Saving…':`Confirm ${actionTitle}`;
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(submitBtn.disabled)return;
      if(formMessage){formMessage.hidden=true;formMessage.textContent='';}
      setBusy(true);
      let op=null;
      try{
        let fromName=null,fromRef='',toName=null,toRef='';
        if(type==='USE'){
          fromName=document.getElementById('fromLocationName').value;
          if(positionId)fromRef=document.getElementById('fromBinRef').value;
          const available=positionId?sourceAvailable(item.id,fromName,fromRef):sourceAvailableAtLocation(item.id,fromName);
          const requested=num(document.getElementById('actionQty')?.value);
          if(requested<=0){showFormMessage('Enter a quantity greater than zero.');return;}
          if(requested>available){showFormMessage(`Only ${qty(available)} is available at that location.`);return;}
        }
        if(type==='MOVE'){
          fromName=document.getElementById('fromLocationName').value;
          fromRef=document.getElementById('fromBinRef').value;
          const p=sourcePosition(item.id,fromName,fromRef);
          if(!p){showFormMessage('No stock was found at that Location / Bin Ref. Check the bin reference and try again.');return;}
          const available=sourceAvailable(item.id,fromName,fromRef);
          const qEl=document.getElementById('actionQty');
          if(document.getElementById('moveAllCheck')?.checked) qEl.value=String(available);
          const requested=num(qEl?.value);
          if(requested<=0){showFormMessage('Enter a quantity greater than zero.');return;}
          if(requested>available){showFormMessage(`Only ${qty(available)} is available at that source.`);return;}
        }
        if(type==='ADD'||type==='MOVE'){
          toName=document.getElementById('toLocationName').value;
          toRef=document.getElementById('toBinRef').value;
        }
        if(type==='ADJUST'){
          fromName=document.getElementById('fromLocationName').value;
          fromRef=document.getElementById('fromBinRef').value;
        }
        if((type==='MOVE'||type==='ADD')&&!toName){showFormMessage('Choose a destination location.');return;}
        if(type==='MOVE'&&fromName===toName&&normalizeBin(fromRef).toLowerCase()===normalizeBin(toRef).toLowerCase()){
          showFormMessage('Choose a different destination Location / Bin Ref.');return;
        }

        const quantity=num(document.getElementById('actionQty')?.value);
        const newQuantity=document.getElementById('newQty')?num(document.getElementById('newQty').value):null;
        if(type==='ADD'&&quantity<=0){showFormMessage('Enter a quantity greater than zero.');return;}
        if(type==='ADJUST'&&(newQuantity===null||newQuantity<0)){showFormMessage('Enter the correct stock quantity.');return;}

        const reason=document.getElementById('reason')?.value||null;
        const notes=document.getElementById('notes')?.value||null;
        op={id:makeClientId(),user_id:S.profile.id,item_id:item.id,type,quantity,from_location_name:fromName,from_bin_ref:normalizeBin(fromRef),to_location_name:toName,to_bin_ref:normalizeBin(toRef),new_quantity:newQuantity,reason,notes,created_at:new Date().toISOString(),auto_source_location:type==='USE'&&!positionId};

        if(S.offline||!navigator.onLine){
          queueStockOperation(op);
          setNotice(`${item.name}: ${type.toLowerCase()} saved offline and will sync automatically.`);
          finishStock();
          return;
        }

        try{
          await sendClientStockOperation(op);
        }catch(err){
          if(isNetworkError(err)){
            queueStockOperation(op);
            setNotice(`${item.name}: connection lost — action saved offline for automatic sync.`);
            finishStock();
            return;
          }
          throw err;
        }
        // Only a failed submission can enter the offline queue.
        if(type==='USE'&&S.pendingSafetyGrace?.itemId===item.id){
          const grace=S.pendingSafetyGrace;S.pendingSafetyGrace=null;
          try{await consumeSafetyFinalWarning(item.id,grace.stateKey,grace.snapshot,quantity);}catch(e){console.warn('Could not record final Safety Bridge warning use',e);}
        }
        try{await loadData({tables:[...STOCK_READS,...STOCKTAKE_READS],transactions:true});}catch(err){setNotice('Stock action recorded. Refresh the inventory before making another change.','error');closeModal();render();return;}
        setNotice(`${item.name}: ${type.toLowerCase()} recorded.`);
        finishStock();
      }catch(err){
        showFormMessage(parseError(err));
      }finally{
        if(document.body.contains(form))setBusy(false);
      }
    };
  }

  function openAddLocation() {
    showModal(`<header><h2>Add location</h2><button class="close" data-close>×</button></header><form id="locForm"><p class="muted">Add the main place where stock is kept. New locations start with manual Bin Ref entry. An Admin can create a controlled bin list afterwards in Bin Setup.</p><label>Location name</label><input id="locName" placeholder="Workshop Store" required><label>Notes (optional)</label><textarea id="locNotes"></textarea><div class="actions"><button class="btn" type="submit">Save location</button></div></form>`);
    document.getElementById('locForm').onsubmit=async e=>{
      e.preventDefault();
      const name=document.getElementById('locName').value.trim();
      if(!name)return;
      if(locationNames().some(x=>x.toLowerCase()===name.toLowerCase())){setNotice('That location already exists.','error');return;}
      const inactiveRoot=S.locations.find(l=>!l.active&&!effectiveBinCode(l)&&l.location_name.toLowerCase()===name.toLowerCase());
      let error;
      if(inactiveRoot) ({error}=await sb.from('stock_locations').update({active:true,notes:document.getElementById('locNotes').value.trim()||inactiveRoot.notes||null}).eq('id',inactiveRoot.id));
      else ({error}=await sb.from('stock_locations').insert({location_name:name,area_name:'',bin_code:'',notes:document.getElementById('locNotes').value.trim()||null}));
      if(error){setNotice(parseError(error),'error');return;}
      await loadData({transactions:false});closeModal();setNotice('Location added.');render();
    };
  }

  function openRenameLocation(oldName) {
    showModal(`<header><h2>Rename location</h2><button class="close" data-close>×</button></header><form id="renameLocationForm"><p class="muted">All stock positions at this location will use the new name. Quantities and transaction links are preserved.</p><label>Location name</label><input id="renameLocationName" value="${esc(oldName)}" required><div class="actions"><button class="btn" type="submit">Save new name</button></div></form>`);
    document.getElementById('renameLocationForm').onsubmit=async e=>{
      e.preventDefault();
      const name=document.getElementById('renameLocationName').value.trim();
      if(!name)return;
      if(name.toLowerCase()!==oldName.toLowerCase()&&locationNames().some(x=>x.toLowerCase()===name.toLowerCase())){setNotice('Another location already uses that name.','error');return;}
      const {error}=await sb.from('stock_locations').update({location_name:name}).eq('location_name',oldName);
      if(error){setNotice(parseError(error),'error');return;}
      await loadData();closeModal();setNotice('Location renamed.');render();
    };
  }

  function openDeleteLocation(name) {
    const ids=new Set(S.locations.filter(l=>l.active&&l.location_name===name).map(l=>l.id));
    const stock=S.balances.filter(b=>ids.has(b.location_id)).reduce((a,b)=>a+num(b.quantity),0);
    if(stock>0){setNotice(`Cannot delete ${name}: ${qty(stock)} units are still held there. Move or use the stock first.`,'error');render();return;}
    showModal(`<header><h2>Delete location</h2><button class="close" data-close>×</button></header><p>Delete <strong>${esc(name)}</strong> from the active location list?</p><p class="muted">Old transaction history is kept. This only removes the location from future stock selection.</p><div class="actions"><button class="btn danger" id="confirmDeleteLocation">Delete location</button><button class="btn ghost" data-close>Cancel</button></div>`);
    document.getElementById('confirmDeleteLocation').onclick=async()=>{
      const {error}=await sb.from('stock_locations').update({active:false}).eq('location_name',name);
      if(error){setNotice(parseError(error),'error');return;}
      await loadData({transactions:false});closeModal();setNotice('Location deleted from the active list. History was preserved.');render();
    };
  }


  function openSupplierEditor(item) {
    if(!canManage())return;
    const existing=suppliersForItem(item.id);
    const preferred=existing.find(s=>s.preferred)?.supplier_slot || existing[0]?.supplier_slot || 1;
    const section=slot=>{
      const s=existing.find(x=>num(x.supplier_slot)===slot);
      return `<div class="supplier-editor card">
        <div class="supplier-editor-title"><h3>Supplier ${slot}</h3><label class="preferred-radio"><input type="radio" name="preferredSupplier" value="${slot}" ${preferred===slot?'checked':''}> Preferred</label></div>
        <div class="form-grid">
          <div><label>Supplier name</label><input id="supplierName${slot}" list="supplierNamesList" value="${esc(s?.supplier_name||'')}" placeholder="Start typing or add a new supplier"></div>
          <div><label>Supplier part/reference</label><input id="supplierRef${slot}" value="${esc(s?.supplier_ref||'')}"></div>
          <div><label>Price (£, optional)</label><input id="supplierPrice${slot}" type="number" min="0" step="0.01" value="${esc(s?.unit_price??'')}"></div>
          <div><label>Pack size</label><input id="supplierPack${slot}" type="number" inputmode="decimal" min="0.01" step="0.01" value="${esc(s?.pack_size??1)}"></div>
          <div><label>Lead time (days)</label><input id="supplierLead${slot}" type="number" min="0" step="1" value="${esc(s?.lead_time_days??'')}"></div>
          <div><label>Notes</label><input id="supplierNotes${slot}" value="${esc(s?.notes||'')}"></div>
        </div>
      </div>`;
    };
    showModal(`<header><div><h2>Suppliers 1–3</h2><div class="muted">${esc(item.name)}</div></div><button class="close" data-close>×</button></header>
      <form id="supplierForm"><p class="muted">Save up to three suppliers for this item. Start typing to reuse a supplier already saved elsewhere; new names automatically become suggestions next time.</p>
      <datalist id="supplierNamesList">${globalSupplierNames().map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist>
      ${section(1)}${section(2)}${section(3)}
      <div class="actions"><button class="btn" type="submit">Save suppliers</button></div></form>`);
    document.getElementById('supplierForm').onsubmit=async e=>{
      e.preventDefault();
      const pref=num(document.querySelector('input[name="preferredSupplier"]:checked')?.value||1);
      try{
        for(let slot=1;slot<=3;slot++){
          const name=document.getElementById(`supplierName${slot}`).value.trim();
          const old=existing.find(x=>num(x.supplier_slot)===slot);
          if(!name){
            if(old){const {error}=await sb.from('item_suppliers').delete().eq('id',old.id);if(error)throw error;}
            continue;
          }
          const row={
            item_id:item.id,
            supplier_slot:slot,
            supplier_name:name,
            supplier_ref:document.getElementById(`supplierRef${slot}`).value.trim()||null,
            unit_price:document.getElementById(`supplierPrice${slot}`).value===''?null:num(document.getElementById(`supplierPrice${slot}`).value),
            pack_size:num(document.getElementById(`supplierPack${slot}`).value)||1,
            lead_time_days:document.getElementById(`supplierLead${slot}`).value===''?null:Math.round(num(document.getElementById(`supplierLead${slot}`).value)),
            notes:document.getElementById(`supplierNotes${slot}`).value.trim()||null,
            preferred:slot===pref,
            updated_at:new Date().toISOString()
          };
          const {error}=await sb.from('item_suppliers').upsert(row,{onConflict:'item_id,supplier_slot'});
          if(error)throw error;
        }
        await loadData({transactions:false,tables:['items','item_suppliers','purchase_orders']});closeModal();setNotice('Suppliers updated.');render();
      }catch(err){setNotice(parseError(err),'error');}
    };
  }

  function itemFormHtml(i=null) {
    const categories=categoryNames();
    const currentCategory=String(i?.category||'');
    if(currentCategory && !categories.includes(currentCategory)) categories.push(currentCategory);
    categories.sort((a,b)=>a.localeCompare(b));
    return `<header><h2>${i?'Edit item':'Add new item'}</h2><button class="close" data-close>×</button></header><form id="itemForm"><div class="form-grid">
      <div><label>Item name</label><input id="newName" value="${esc(i?.name||'')}" required></div>
      <div><label>Item code</label><input id="newCode" value="${esc(i?.item_code||'')}" required></div>
      <div><label>QR value</label><input id="newQr" value="${esc(i?.qr_value||'')}" placeholder="Defaults to item code"><button class="btn ghost" id="generateQr" type="button" style="margin-top:.35rem">Generate code</button></div>
      <div><label>Category</label><select id="newCategory"><option value="">Uncategorised</option>${categories.map(c=>`<option value="${esc(c)}" ${currentCategory===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="full" id="categorySuggestionBox"></div>
      <div><label>Reorder level</label><input id="newReorder" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(i?.reorder_level??0)}"></div>
      <div><label>Unit cost (£, optional)</label><input id="newCost" type="number" step="0.01" min="0" value="${esc(i?.unit_cost??'')}"></div>
      <div><label>Default stock location</label><select id="defaultLocationName"><option value="">Not set</option>${locationNames().map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select></div>
      <div><label>Default Bin Ref</label><input id="defaultBinRef" list="defaultBinList" placeholder="e.g. B12"><datalist id="defaultBinList"></datalist><div class="muted">Used automatically for Add Stock, Move destination and Receive Delivery. Controlled locations use the preset bin dropdown; you can still change it each time.</div></div>
      <div class="full"><label>Item photo (optional)</label><input id="newPhoto" type="file" accept="image/*" capture="environment"><div id="photoEditStatus" class="muted photo-edit-status">Take/select a photo, then crop/rotate it before saving. The saved copy is automatically resized and compressed to reduce storage and mobile data.</div></div>
      ${i?'':`<div><label>Opening stock (optional)</label><input id="openingQty" type="number" inputmode="decimal" min="0" step="0.01" value="0"></div><div><label>Opening location</label><select id="openingLocationName"><option value="">None</option>${locationNames().map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select></div><div><label>Opening Bin Ref (optional)</label><input id="openingBinRef" list="openingBinList" placeholder="e.g. B12"><datalist id="openingBinList"></datalist></div>`}
      </div><div class="actions"><button class="btn" type="submit">${i?'Save changes':'Create item'}</button></div></form>`;
  }


  function openAddItem() { showModal(itemFormHtml()); bindItemForm(null); }
  function openEditItem(i) { showModal(itemFormHtml(i)); bindItemForm(i); }

  function bindItemForm(existing) {
    const name=document.getElementById('newName'),code=document.getElementById('newCode'),qr=document.getElementById('newQr'),category=document.getElementById('newCategory');
    const defaultLocation=document.getElementById('defaultLocationName'),defaultBin=document.getElementById('defaultBinRef');
    let editedPhoto=null;
    const photoInput=document.getElementById('newPhoto'),photoStatus=document.getElementById('photoEditStatus');
    if(photoInput) photoInput.onchange=async()=>{
      const file=photoInput.files?.[0];editedPhoto=null;if(!file)return;
      if(photoStatus)photoStatus.textContent='Opening photo editor…';
      try{
        const edited=await editItemPhoto(file);
        if(edited){editedPhoto=edited;if(photoStatus)photoStatus.textContent=`Photo ready · ${Math.round(edited.size/1024)} KB · resized/compressed before upload.`;}
        else {photoInput.value='';if(photoStatus)photoStatus.textContent='Photo cancelled — no new photo will be uploaded.';}
      }catch(err){photoInput.value='';if(photoStatus)photoStatus.textContent='Photo could not be edited. Choose or take another photo.';}
    };
    const gen=document.getElementById('generateQr'); if(gen) gen.onclick=()=>{const v=`ITM-${Date.now().toString(36).toUpperCase().slice(-7)}`;qr.value=v;if(!code.value.trim())code.value=v;};
    bindBinRefSuggestions('defaultLocationName','defaultBinRef','defaultBinList',activeLocations(),null,false,existing?itemDefaultPosition(existing):null);
    if(existing){
      const p=itemDefaultPosition(existing);
      if(p?.active) applyItemDefaultDestination(existing,'defaultLocationName','defaultBinRef');
      else if(existing.default_location_id){
        const unavailable=document.createElement('option');
        unavailable.value='__KEEP_UNAVAILABLE_DEFAULT__';
        unavailable.textContent=p?locationLabel(p)+' (inactive — keep existing)':'Existing default unavailable — keep existing';
        defaultLocation.appendChild(unavailable);
        defaultLocation.value=unavailable.value;
        defaultLocation.dispatchEvent(new Event('change',{bubbles:true}));
        defaultBin.disabled=true;
        defaultLocation.addEventListener('change',()=>{defaultBin.disabled=defaultLocation.value===unavailable.value;});
      }
    }
    if(!existing) {
      let codeTouched=false,qrTouched=false;
      code.oninput=()=>{codeTouched=true;if(!qrTouched)qr.value=code.value};qr.oninput=()=>qrTouched=true;name.oninput=()=>{if(!codeTouched){code.value=name.value;if(!qrTouched)qr.value=name.value;}};
      const openingLocation=document.getElementById('openingLocationName');
      if(openingLocation){
        bindBinRefSuggestions('openingLocationName','openingBinRef','openingBinList',activeLocations());
        const openingBin=document.getElementById('openingBinRef');let manualOpening=false,syncing=false;
        const override=()=>{if(!syncing)manualOpening=true;};
        openingLocation.addEventListener('change',override);openingBin.addEventListener('input',override);
        const syncOpening=()=>{if(manualOpening)return;syncing=true;openingLocation.value=defaultLocation.value;openingLocation.dispatchEvent(new Event('change',{bubbles:true}));openingBin.value=defaultBin.value;const preset=document.getElementById('openingBinRefPreset');if(preset&&!preset.hidden){preset.value=openingBin.value;openingBin.hidden=true;}openingBin.dispatchEvent(new Event('change',{bubbles:true}));syncing=false;};
        defaultLocation.addEventListener('change',syncOpening);defaultBin.addEventListener('input',syncOpening);defaultBin.addEventListener('change',syncOpening);
      }
    }
    const refreshCategorySuggestion=()=>{
      const box=document.getElementById('categorySuggestionBox');if(!box)return;
      const suggestion=suggestCategoryFromText(`${name.value||''} ${code.value||''}`,category.value||'');
      if(!String(name.value||'').trim()) { box.innerHTML=''; return; }
      if(!suggestion){
        box.innerHTML='<div class="category-suggestion neutral"><strong>No strong category suggestion yet.</strong><span>The item can still be saved normally.</span></div>';
        return;
      }
      if(suggestion.currentMatches){
        box.innerHTML=`<div class="category-suggestion matched"><strong>✓ Category suggestion matches: ${esc(suggestion.category)}</strong><span>${esc(suggestion.confidence)} confidence · ${suggestion.percent}%</span></div>`;
        return;
      }
      box.innerHTML=`<div class="category-suggestion"><div><strong>Suggested category: ${esc(suggestion.category)}</strong><span>${esc(suggestion.confidence)} confidence · ${suggestion.percent}%${suggestion.evidence.length?` · ${esc(suggestion.evidence[0])}`:''}</span></div><button class="btn small" id="useCategorySuggestion" type="button">Use suggestion</button></div>`;
      const use=document.getElementById('useCategorySuggestion');if(use)use.onclick=()=>{category.value=suggestion.category;refreshCategorySuggestion();};
    };
    name.addEventListener('input',refreshCategorySuggestion);
    code.addEventListener('input',refreshCategorySuggestion);
    category.addEventListener('change',refreshCategorySuggestion);
    setTimeout(refreshCategorySuggestion,0);
    const itemForm=document.getElementById('itemForm'),itemSubmit=itemForm.querySelector('button[type=submit]');
    let itemSaving=false,itemSaved=false;
    itemForm.onsubmit=async e=>{
      e.preventDefault();
      if(itemSaving||itemSaved)return;
      const opening=existing?0:num(document.getElementById('openingQty').value),locationName=existing?'':document.getElementById('openingLocationName').value,binRef=existing?'':document.getElementById('openingBinRef').value;
      if(opening>0&&!locationName){setNotice('Choose a location for opening stock.','error');return;}
      itemSaving=true;if(itemSubmit)itemSubmit.disabled=true;
      try{
      let defaultLocationId=null;
      try{
        const defaultName=defaultLocation?.value||'';
        const defaultRef=defaultBin?.value||'';
        if(defaultName==='__KEEP_UNAVAILABLE_DEFAULT__') defaultLocationId=existing.default_location_id;
        else if(defaultName) defaultLocationId=await ensurePosition(defaultName,defaultRef);
      }catch(err){
        setNotice(`Could not save the default stock location: ${parseError(err)}`,'error');
        return;
      }
      const row={name:name.value.trim(),item_code:code.value.trim(),qr_value:(qr.value.trim()||code.value.trim()),category:category.value||null,reorder_level:num(document.getElementById('newReorder').value),unit_cost:document.getElementById('newCost').value===''?null:num(document.getElementById('newCost').value),default_location_id:defaultLocationId};
      let itemId=existing?.id;
      if(existing){const {error}=await sb.from('items').update(row).eq('id',existing.id);if(error){setNotice(parseError(error),'error');return;}}
      else {row.created_by=S.profile.id;const {data,error}=await sb.from('items').insert(row).select('id').single();if(error){setNotice(parseError(error),'error');return;}itemId=data.id;}
      itemSaved=true;
      const photo=editedPhoto;
      if(photo){try{await uploadItemPhoto(itemId,photo);}catch(err){setNotice(`Item saved, but photo upload failed: ${parseError(err)}`,'error');}}
      if(!existing){
        if(opening>0&&!locationName){setNotice('Item created, but opening stock was not added because no location was selected.','error');}
        else if(opening>0){try{const loc=await ensurePosition(locationName,binRef);const {error}=await sb.rpc('apply_stock_transaction',{p_item_id:itemId,p_type:'ADD',p_quantity:opening,p_from_location_id:null,p_to_location_id:loc,p_new_quantity:null,p_reason:'Opening stock',p_reference:null,p_notes:null});if(error)throw error;}catch(err){setNotice(`Item created, but opening stock failed: ${parseError(err)}`,'error');}}
      }
      await loadData();closeModal();if(!S.notice||S.notice.type!=='error')setNotice(existing?'Item updated.':'New item created.');render();
      }catch(err){setNotice(itemSaved?'Item saved, but refresh failed. Refresh before editing again.':parseError(err),'error');}
      finally{itemSaving=false;if(!itemSaved&&itemSubmit)itemSubmit.disabled=false;}
    };
  }


  async function applyCategorySuggestion(itemId,category) {
    if(!canManage())throw new Error('Manager or Admin access required');
    const {error}=await sb.from('items').update({category}).eq('id',itemId);
    if(error)throw error;
  }

  function openCategoryReview() {
    if(!canManage())return;
    const rows=categoryReviewRows();
    const activeItems=S.items.filter(i=>i.active);
    const legacyItems=activeItems.filter(i=>categoryIsPlaceholder(i.category));
    const uncategorised=rows.filter(r=>r.kind==='uncategorised');
    const mismatches=rows.filter(r=>r.kind==='mismatch');
    const highUncat=uncategorised.filter(r=>r.suggestion.confidence==='High');
    const body=rows.map(r=>`<div class="category-review-row">
      <div class="category-review-main">
        <div class="item-title">${esc(r.item.name)}</div>
        <div class="muted">${esc(r.item.item_code||'')}</div>
        <div class="category-review-path"><span class="category-current">${r.item.category?esc(r.item.category):'Uncategorised'}</span><span aria-hidden="true">→</span><strong>${esc(r.suggestion.category)}</strong><span class="badge ${r.suggestion.confidence==='High'?'good':'warn'}">${esc(r.suggestion.confidence)} ${r.suggestion.percent}%</span></div>
        <div class="muted category-evidence">${r.kind==='mismatch'?'Possible category mismatch · ':'Suggested from item name · '}${esc(r.suggestion.evidence.join(' · ')||'inventory learning')}</div>
      </div>
      <div class="category-review-actions"><button class="btn small" data-approve-category="${r.item.id}" data-category="${esc(r.suggestion.category)}">${r.kind==='mismatch'?'Approve change':'Approve'}</button><button class="btn ghost small" data-edit-category-item="${r.item.id}">Edit</button></div>
    </div>`).join('');
    showModal(`<header><div><h2>Category Review</h2><div class="muted">Automatic suggestions for stock already in Inventory.</div></div><button class="close" data-close>×</button></header>
      <div class="notice compact"><strong>Live auto-sync:</strong> ${activeItems.length} active items scanned · ${legacyItems.length} legacy/uncategorised. Legacy category <strong>Imported</strong> is ignored as learning data and can never be suggested. Existing genuine categories are never overwritten automatically.</div>
      <div class="grid cards category-review-stats"><div class="card"><div class="muted">Needs review</div><div class="stat">${rows.length}</div></div><div class="card"><div class="muted">Uncategorised</div><div class="stat">${uncategorised.length}</div></div><div class="card"><div class="muted">Possible mismatch</div><div class="stat">${mismatches.length}</div></div></div>
      <div class="actions category-review-tools">${highUncat.length?`<button class="btn good" id="approveHighCategories">Approve ${highUncat.length} high-confidence uncategorised</button>`:''}<button class="btn ghost" id="refreshCategoryReview">Refresh scan</button></div>
      <div class="category-review-list">${body||'<div class="notice success"><strong>All clear.</strong> No category suggestions currently need approval.</div>'}</div>`);

    document.querySelectorAll('[data-approve-category]').forEach(b=>b.onclick=async()=>{
      b.disabled=true;b.textContent='Saving…';
      try{await applyCategorySuggestion(b.dataset.approveCategory,b.dataset.category);await loadData({transactions:false});setNotice('Category approved.');openCategoryReview();}
      catch(err){setNotice(parseError(err),'error');closeModal();render();}
    });
    document.querySelectorAll('[data-edit-category-item]').forEach(b=>b.onclick=()=>{
      const item=byId(S.items,b.dataset.editCategoryItem);if(item)openEditItem(item);
    });
    const refresh=document.getElementById('refreshCategoryReview');if(refresh)refresh.onclick=async()=>{
      refresh.disabled=true;refresh.textContent='Refreshing…';
      try{await loadData({transactions:false});openCategoryReview();}catch(err){setNotice(parseError(err),'error');closeModal();render();}
    };
    const approveAll=document.getElementById('approveHighCategories');if(approveAll)approveAll.onclick=async()=>{
      if(!confirm(`Approve ${highUncat.length} high-confidence category suggestions? Existing categorised items will not be changed.`))return;
      approveAll.disabled=true;approveAll.textContent='Approving…';
      try{
        for(const r of highUncat)await applyCategorySuggestion(r.item.id,r.suggestion.category);
        await loadData({transactions:false});setNotice(`${highUncat.length} category suggestion${highUncat.length===1?'':'s'} approved.`);openCategoryReview();
      }catch(err){setNotice(parseError(err),'error');closeModal();render();}
    };
  }

  function openCategoryManager() {
    if(!canAdmin())return;
    const active=S.categories.filter(c=>c.active);
    showModal(`<header><h2>Categories</h2><button class="close" data-close>×</button></header><p class="muted">Categories appear in the item form and as a filter on manual search.</p><div class="item-list">${active.map(c=>`<div class="item-row"><div><strong>${esc(c.name)}</strong></div><button class="btn danger" data-hide-category="${c.id}">Hide</button></div>`).join('')||'<div class="notice">No categories configured.</div>'}</div><form id="addCategoryForm" style="margin-top:1rem"><label>Add category</label><div class="toolbar"><input id="newCategoryName" placeholder="e.g. PPE" required><button class="btn" type="submit">Add</button></div></form>`);
    document.querySelectorAll('[data-hide-category]').forEach(b=>b.onclick=async()=>{
      const {error}=await sb.from('inventory_categories').update({active:false}).eq('id',b.dataset.hideCategory);
      if(error){setNotice(parseError(error),'error');render();return;}
      await loadData({transactions:false});openCategoryManager();
    });
    document.getElementById('addCategoryForm').onsubmit=async e=>{
      e.preventDefault();const name=document.getElementById('newCategoryName').value.trim();if(!name)return;
      const existing=S.categories.find(c=>c.name.toLowerCase()===name.toLowerCase());
      let error;
      if(existing)({error}=await sb.from('inventory_categories').update({active:true}).eq('id',existing.id));
      else ({error}=await sb.from('inventory_categories').insert({name,sort_order:100}));
      if(error){setNotice(parseError(error),'error');render();return;}
      await loadData({transactions:false});openCategoryManager();
    };
  }

  async function canvasJpegFile(canvas,name,targetBytes=360000) {
    let quality=0.82,blob=null;
    for(let n=0;n<5;n++){
      blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if(!blob||blob.size<=targetBytes||quality<=0.58)break;
      quality-=0.07;
    }
    if(!blob)throw new Error('Could not process photo');
    return new File([blob],`${String(name||'item-photo').replace(/\.[^.]+$/,'')}.jpg`,{type:'image/jpeg',lastModified:Date.now()});
  }

  async function editItemPhoto(file,{search=false}={}) {
    if(!file?.type?.startsWith('image/'))throw new Error('Choose an image file');
    let bitmap;
    if(typeof createImageBitmap==='function')try{bitmap=await createImageBitmap(file);}catch(_){}
    if(!bitmap){const url=URL.createObjectURL(file);try{bitmap=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('This photo format could not be opened. Try a JPEG or PNG.'));img.src=url;});}finally{URL.revokeObjectURL(url);}}
    return await new Promise(resolve=>{
      const back=document.createElement('div');back.className='photo-editor-backdrop';
      back.innerHTML=`<div class="photo-editor"><header><div><h2>${search?'Prepare search photo':'Crop item photo'}</h2><p class="muted">${search?'Keep the whole fitting or location if it is recognisable. Zoom or crop only if it helps.':'Drag to position · use zoom to crop · rotate if needed.'}</p></div><button class="close" id="photoCancelTop" type="button">×</button></header><div class="photo-editor-stage"><canvas id="photoEditCanvas"></canvas><div class="photo-crop-guide"></div></div><div class="photo-editor-controls"><label>Crop shape<select id="photoRatio"><option value="original">Original shape</option><option value="1">Square</option><option value="1.333333">Landscape 4:3</option><option value="0.75">Portrait 3:4</option></select></label><label>Zoom <strong id="photoZoomValue">1.0×</strong><input id="photoZoom" type="range" min="1" max="3" step="0.05" value="1"></label></div><div class="actions"><button class="btn ghost" id="photoRotate" type="button">Rotate 90°</button><button class="btn ghost" id="photoReset" type="button">Reset</button><button class="btn secondary" id="photoRetake" type="button">Cancel / retake</button><button class="btn" id="photoUse" type="button">${search?'Compare photo':'Use cropped photo'}</button></div><p class="muted photo-size-note">Saved photo will be limited to 1280 px on the longest edge and compressed for low data/storage use.</p></div>`;
      document.body.appendChild(back);
      const canvas=back.querySelector('#photoEditCanvas'),ctx=canvas.getContext('2d');
      const ratioSel=back.querySelector('#photoRatio'),zoomEl=back.querySelector('#photoZoom'),zoomValue=back.querySelector('#photoZoomValue');
      let rotation=0,zoom=1,offX=0,offY=0,drag=false,lastX=0,lastY=0;
      const sourceRatio=bitmap.width/bitmap.height;
      function rotatedSize(){return rotation%180===0?[bitmap.width,bitmap.height]:[bitmap.height,bitmap.width]}
      function cropRatio(){return ratioSel.value==='original'?(rotation%180===0?sourceRatio:1/sourceRatio):Number(ratioSel.value)}
      function setCanvasSize(){const r=cropRatio(),maxW=Math.min(720,Math.max(320,window.innerWidth-44)),maxH=Math.min(520,Math.max(280,window.innerHeight*0.52));let w=maxW,h=w/r;if(h>maxH){h=maxH;w=h*r}canvas.width=Math.max(1,Math.round(w));canvas.height=Math.max(1,Math.round(h));draw()}
      function clampOffsets(){const [rw,rh]=rotatedSize(),base=Math.max(canvas.width/rw,canvas.height/rh),sc=base*zoom;const dw=rw*sc,dh=rh*sc;offX=clamp(offX,-Math.max(0,(dw-canvas.width)/2),Math.max(0,(dw-canvas.width)/2));offY=clamp(offY,-Math.max(0,(dh-canvas.height)/2),Math.max(0,(dh-canvas.height)/2))}
      function draw(){clampOffsets();const [rw,rh]=rotatedSize(),base=Math.max(canvas.width/rw,canvas.height/rh),sc=base*zoom;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();ctx.translate(canvas.width/2+offX,canvas.height/2+offY);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(bitmap,-bitmap.width*sc/2,-bitmap.height*sc/2,bitmap.width*sc,bitmap.height*sc);ctx.restore()}
      function finish(value){bitmap.close?.();back.remove();resolve(value)}
      canvas.addEventListener('pointerdown',e=>{drag=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture?.(e.pointerId)});
      canvas.addEventListener('pointermove',e=>{if(!drag)return;const rect=canvas.getBoundingClientRect();offX+=(e.clientX-lastX)*canvas.width/rect.width;offY+=(e.clientY-lastY)*canvas.height/rect.height;lastX=e.clientX;lastY=e.clientY;draw()});
      canvas.addEventListener('pointerup',()=>drag=false);canvas.addEventListener('pointercancel',()=>drag=false);
      zoomEl.oninput=()=>{zoom=Number(zoomEl.value);zoomValue.textContent=`${zoom.toFixed(1)}×`;draw()};
      ratioSel.onchange=()=>{offX=offY=0;setCanvasSize()};
      back.querySelector('#photoRotate').onclick=()=>{rotation=(rotation+90)%360;offX=offY=0;setCanvasSize()};
      back.querySelector('#photoReset').onclick=()=>{rotation=0;zoom=1;offX=offY=0;zoomEl.value='1';zoomValue.textContent='1.0×';ratioSel.value='original';setCanvasSize()};
      back.querySelector('#photoCancelTop').onclick=()=>finish(null);back.querySelector('#photoRetake').onclick=()=>finish(null);
      back.querySelector('#photoUse').onclick=async()=>{
        const ratio=canvas.width/canvas.height,max=1280;let ow,oh;if(ratio>=1){ow=max;oh=Math.round(max/ratio)}else{oh=max;ow=Math.round(max*ratio)}
        const out=document.createElement('canvas');out.width=ow;out.height=oh;const ox=out.getContext('2d');
        const [rw,rh]=rotatedSize(),base=Math.max(canvas.width/rw,canvas.height/rh),displayScale=base*zoom,outputScale=ow/canvas.width;
        ox.save();ox.translate(ow/2+offX*outputScale,oh/2+offY*outputScale);ox.rotate(rotation*Math.PI/180);const sc=displayScale*outputScale;ox.drawImage(bitmap,-bitmap.width*sc/2,-bitmap.height*sc/2,bitmap.width*sc,bitmap.height*sc);ox.restore();
        try{const f=await canvasJpegFile(out,file.name,360000);finish(f)}catch(_){finish(null)}
      };
      setCanvasSize();
    });
  }

  async function compressImage(file) {
    if(!file?.type?.startsWith('image/'))return file;
    try{
      const img=await createImageBitmap(file),max=1280,scale=Math.min(1,max/Math.max(img.width,img.height));
      if(scale===1&&file.type==='image/jpeg'&&file.size<=360000){img.close?.();return file}
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close?.();
      return await canvasJpegFile(canvas,file.name,360000);
    }catch(_){return file}
  }

  async function uploadItemPhoto(itemId,file) {
    const upload=await compressImage(file);
    const path=`${itemId}/${Date.now()}-${slug(upload.name)}`;
    const {error}=await sb.storage.from('item-photos').upload(path,upload,{upsert:false,contentType:upload.type}); if(error)throw error;
    const {error:e2}=await sb.from('items').update({primary_photo_path:path,updated_at:new Date().toISOString()}).eq('id',itemId); if(e2)throw e2;
  }







  async function signedUrl(bucket,path,seconds=900){if(!path||S.offline||!navigator.onLine)return null;const {data,error}=await sb.storage.from(bucket).createSignedUrl(path,seconds);return error?null:data?.signedUrl||null;}

  function printQr(item) {
    showModal(`<header><h2>QR label</h2><button class="close" data-close>×</button></header><div class="print-target" style="text-align:center"><h3>${esc(item.name)}</h3><div id="qrBox" class="qrprint"></div><div>${esc(item.qr_value)}</div><div class="no-print actions"><button class="btn" id="doPrint">Print</button></div></div>`);
    const box=document.getElementById('qrBox');if(window.QRCode)new QRCode(box,{text:item.qr_value,width:220,height:220,correctLevel:QRCode.CorrectLevel.M});document.getElementById('doPrint').onclick=()=>window.print();
  }

  let modalParent=null;
  function allowExit(modal){
    if(modal.querySelector?.('#confirmStockActionBtn:disabled,form[data-saving]'))return false;
    return !modal.dataset.edited||window.confirm('Discard the changes in this form?');
  }
  window.addEventListener('beforeunload',e=>{if(document.querySelector('#modalBackdrop[data-edited]')){e.preventDefault();e.returnValue=''}});
  window.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat)return;
    const modal=document.getElementById('modalBackdrop');
    if(modal?.querySelector('[data-close]')&&allowExit(modal))closeModal();
  });
  function showModal(html) {
    const old=document.getElementById('modalBackdrop');
    const replacing=!!old;
    const parentItem=old?.querySelector('[data-item-detail-id]')?.dataset.itemDetailId;
    const nextIsItem=html.includes('data-item-detail-id=');
    if(parentItem&&!nextIsItem&&!modalParent)modalParent=()=>openItem(parentItem);
    else if(old?.querySelector('[data-delivery-list]')&&!html.includes('data-delivery-list'))modalParent=()=>openUserDeliveries();
    if(nextIsItem&&!old?.querySelector('[data-delivery-list]'))modalParent=null;
    if(old) old.remove();
    const div=document.createElement('div');div.id='modalBackdrop';div.className='modal-backdrop';div.innerHTML=`<div class="modal">${html}</div>`;document.body.appendChild(div);div.onclick=e=>{
      if((e.target===div||e.target.closest('[data-modal-parent],[data-close]'))&&!allowExit(div))return;
      if(e.target.closest('[data-modal-parent]')){
        const back=modalParent;modalParent=null;
        if(S.safetyGate){const gate=S.safetyGate;S.safetyGate=null;recordSafetyBridgeEvent(gate.itemId,'USE_CANCELLED',gate.snapshot).catch(()=>{});}
        S.pendingSafetyGrace=null;
        if(back)back();else closeModal();
      }else if(e.target===div||e.target.closest('[data-close]'))closeModal();
    };
    if(modalParent){const header=div.querySelector('.modal > header');if(header){const back=document.createElement('button');back.type='button';back.className='btn ghost small';back.dataset.modalParent='true';back.textContent='← Back';header.prepend(back);}}
    const mark=e=>{if(e.isTrusted&&e.target.closest('form'))div.dataset.edited='1'};
    div.addEventListener('input',mark);div.addEventListener('change',mark);
    if(!replacing) pushModalHistory();
  }
  function closeModal(fromPopstate=false){
    const modal=document.getElementById('modalBackdrop');
    if(!modal) return;
    if(S.safetyGate){const gate=S.safetyGate;S.safetyGate=null;recordSafetyBridgeEvent(gate.itemId,'USE_CANCELLED',gate.snapshot).catch(()=>{});}
    if(S.pendingSafetyGrace && modal.querySelector?.('#stockActionForm[data-type="USE"]')) S.pendingSafetyGrace=null;
    modal.remove();
    modalParent=null;
    S.selectedItemId=null;
    if(!fromPopstate && history.state?.inventoryTracker && history.state.modal){
      suppressNextPopstate=true;
      history.back();
    }
    flushLiveRefreshSoon();
  }

  window.addEventListener('popstate',e=>{
    if(suppressNextPopstate){
      suppressNextPopstate=false;
      return;
    }
    if(!S.session || S.passwordMode) return;

    // If a modal is open, Back closes it first and reveals the page beneath.
    if(document.getElementById('modalBackdrop')){
      if(!allowExit(document.getElementById('modalBackdrop'))){pushModalHistory();return;}
      closeModal(true);
    }

    const state=e.state;
    if(state?.inventoryTracker){
      // The protected root prevents an installed Android PWA from closing on
      // the first Back press. At root, stay on Dashboard and re-arm the guard.
      if(state.guard||(state.owner&&state.owner!==work.owner)){
        S.page='dashboard';
        S.selectedItemId=null;
        render();
        history.pushState(navState({modal:false,guard:false,page:'dashboard'}),'',location.href);
        return;
      }
      S.page=state.page||'dashboard';
      if(state.itemFilters)Object.assign(S,state.itemFilters);
      if(state.orderTab)S.orderTab=state.orderTab;
      work.home=state.home||'';work.orders=state.orderQuery||'';
      S.selectedItemId=null;
      render();restoreY(state.y);
      return;
    }
    // Unexpected external/no-state history: keep the installed app open and
    // return to Dashboard rather than allowing Android to close it.
    S.page='dashboard';
    S.selectedItemId=null;
    render();
    history.pushState(navState({modal:false,guard:false,page:'dashboard'}),'',location.href);
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
  }

  window.addEventListener('offline',()=>{
    if(!S.session)return;
    S.offline=true;stopRealtime();saveOfflineSnapshot();setNotice('Connection lost. Offline stock mode is active.');render();
  });
  window.addEventListener('online',()=>{
    if(!S.session)return;
    S.offline=false;setNotice('Connection restored. Checking pending offline stock actions…');render();setTimeout(syncOfflineQueue,200);
  });

  bootstrap();
})();


