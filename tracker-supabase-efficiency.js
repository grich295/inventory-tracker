/* Shared, tab-local request-pressure monitor. No additional network requests or credentials. Local aggregate Edge attempt count only.
 * Only explicit optional background work may consult the policy. Fetch never blocks,
 * retries, caches, changes or logs a request/response. Metrics are not billing totals. */
(function(root){
  'use strict';
  if(root.TrackerSupabaseEfficiency)return;
  const trackedHosts=new Set(['qvgcralroduuoptbnctt.supabase.co','zgmcxgumdsssngfgtmth.supabase.co']);
  const sharedBudget=Object.freeze({target:300000,red:400000,limit:500000});
  function monthKey(ms){return new Date(ms).toISOString().slice(0,7);}
  function budgetBand(n){return n>=500000?'limit':n>=400000?'red':n>=300000?'amber':'green';}
  function isEdgeAttempt(input,init){
    try{
      const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
      return url.protocol==='https:'&&trackedHosts.has(url.hostname)&&url.pathname.startsWith('/functions/v1/')&&
        url.pathname.length>'/functions/v1/'.length&&String(init?.method||input?.method||'GET').toUpperCase()!=='OPTIONS';
    }catch{return false;}
  }
  // One counter for this browser origin, shared atomically across its tabs. No project
  // secrets, identifiers, request paths, bodies, or user activity details are stored.
  function makePersistence(idb){
    if(!idb)return null;
    let opening;
    const open=()=>opening??=new Promise((resolve,reject)=>{
      const req=idb.open('tracker-edge-attempt-budget-v1',1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('counts'))req.result.createObjectStore('counts');};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Counter unavailable'));
    });
    return async(month,increment)=>{
      const db=await open();
      return new Promise((resolve,reject)=>{
        const tx=db.transaction('counts',increment?'readwrite':'readonly');
        const store=tx.objectStore('counts'),req=store.get('current');let result;
        req.onsuccess=()=>{
          const before=req.result;
          if(before?.month>month){result=before;return;}
          result=before?.month===month&&Number.isSafeInteger(before.count)&&before.count>=0?before:{month,count:0};
          if(increment){result={month,count:Math.min(Number.MAX_SAFE_INTEGER,result.count+1)};store.put(result,'current');}
        };
        tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Counter aborted'));
      });
    };
  }
  function create({now=()=>Date.now(),persist=null,onSaved=()=>{}}={}){
    let localMonth=monthKey(now()),tabCount=0,observedCount=0,storageReady=false;
    let storageFailed=false;
    const rollover=()=>{const m=monthKey(now());if(m!==localMonth){localMonth=m;tabCount=0;observedCount=0;storageReady=false;void refreshMonthly();}};
    const monthlySnapshot=()=>{rollover();const count=Math.max(tabCount,observedCount);return {month:localMonth,count,band:budgetBand(count),scope:storageReady&&!storageFailed?'browser origin':observedCount?'last known origin / this tab':'current tab',budget:sharedBudget,organisationVerified:false};};
    function notify(){if(listeners.size){const current=snapshot();const band=current.level+':'+current.monthly.band+':'+current.monthly.scope;if(band!==lastLevel){lastLevel=band;for(const fn of listeners)try{fn(current);}catch{}}}}
    function accept(saved){if(saved&&saved.month===localMonth&&Number.isSafeInteger(saved.count)&&saved.count>=0){observedCount=Math.max(observedCount,saved.count);storageReady=true;notify();}}
    async function refreshMonthly(){if(!persist||storageFailed)return;const m=localMonth;try{accept(await persist(m,false));}catch{storageFailed=true;storageReady=false;notify();}}
    function recordEdgeAttempt(input,init){
      try{
        if(!isEdgeAttempt(input,init))return;
        rollover();tabCount++;notify();const m=localMonth;
        if(persist&&!storageFailed)Promise.resolve().then(()=>persist(m,true)).then(saved=>{accept(saved);onSaved(saved);}).catch(()=>{storageFailed=true;storageReady=false;notify();});
      }catch{/* Monitoring cannot block a request. */}
    }
    const buckets=new Map();
    const totals={requests:0,failures:0,limited:0,deferred:0};
    function bucket(){
      const minute=Math.floor(now()/60000);
      for(const key of buckets.keys())if(key<minute-4||key>minute)buckets.delete(key);
      if(!buckets.has(minute))buckets.set(minute,{requests:0,failures:0,limited:0,deferred:0});
      return buckets.get(minute);
    }
    const listeners=new Set();let lastLevel='normal';
    function add(key){
      bucket()[key]++;totals[key]++;
      notify();
    }
    function subscribe(fn){const current=snapshot();lastLevel=current.level+':'+current.monthly.band+':'+current.monthly.scope;listeners.add(fn);return()=>listeners.delete(fn);}
    function snapshot(){
      bucket();
      const recent={requests:0,failures:0,limited:0,deferred:0};
      for(const b of buckets.values())for(const key of Object.keys(recent))recent[key]+=b[key];
      // Local load thresholds, not Supabase plan allowances. Rate limiting is
      // a strong pressure signal; ordinary 4xx errors are not service pressure.
      const level=recent.limited||recent.failures>=20||recent.requests>=400?'critical':
        recent.failures>=10||recent.requests>=240?'high':
        recent.failures>=5||recent.requests>=120?'warning':'normal';
      const monthly=monthlySnapshot();const effective=Math.max(['normal','warning','high','critical'].indexOf(level),['green','amber','red','limit'].indexOf(monthly.band));
      return {level,optionalLevel:['normal','warning','high','critical'][effective],recent,total:{...totals},monthly};
    }
    function wrap(fetchFn){
      return async function(input,init){
        add('requests');
        try{
          const response=await fetchFn(input,init);
          if(response.status===429){add('limited');add('failures');}
          else if(response.status>=500)add('failures');
          return response;
        }catch(error){if(error?.name!=='AbortError')add('failures');throw error;}
      };
    }
    // Call only for explicitly nonessential work. Hard caps preserve bounded refresh.
    function optionalInterval(base,cap){
      const {optionalLevel}=snapshot();
      const multiplier={normal:1,warning:2,high:3,critical:4}[optionalLevel];
      return Math.min(cap,base*multiplier);
    }
    function noteDeferred(){add('deferred');}
    void refreshMonthly();
    return {wrap,snapshot,optionalInterval,noteDeferred,subscribe,recordEdgeAttempt,accept,refreshMonthly};
  }
  let channel=null,persist=null;
  try{if(root.document){persist=makePersistence(root.indexedDB);if(root.BroadcastChannel)channel=new root.BroadcastChannel('tracker-edge-attempt-budget-v1');}}catch{}
  const monitor=create({persist,onSaved:saved=>{try{channel?.postMessage(saved);}catch{}}});
  if(channel)channel.onmessage=e=>{try{monitor.accept(e.data);}catch{}};
  root.TrackerSupabaseEfficiency=Object.assign(monitor,{create,budgetBand,isEdgeAttempt});
  // Capture direct Edge fetches and SDK calls exactly once, without changing the
  // native fetch result, arguments, retry behaviour or any Realtime/alert traffic.
  if(root.document&&typeof root.fetch==='function'){
    const original=root.fetch;
    root.fetch=function(input,init){monitor.recordEdgeAttempt(input,init);return original.apply(this,arguments);};
  }
})(globalThis);
