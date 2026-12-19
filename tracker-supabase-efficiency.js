/* Shared, tab-local request-pressure monitor. No network, persistence or credentials.
 * Only explicit optional background work may consult the policy. Fetch never blocks,
 * retries, caches, changes or logs a request/response. Metrics are not billing totals. */
(function(root){
  'use strict';
  if(root.TrackerSupabaseEfficiency)return;
  function create({now=()=>Date.now()}={}){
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
      if(listeners.size){const current=snapshot();if(current.level!==lastLevel){lastLevel=current.level;for(const fn of listeners)try{fn(current);}catch{}}}
    }
    function subscribe(fn){lastLevel=snapshot().level;listeners.add(fn);return()=>listeners.delete(fn);}
    function snapshot(){
      bucket();
      const recent={requests:0,failures:0,limited:0,deferred:0};
      for(const b of buckets.values())for(const key of Object.keys(recent))recent[key]+=b[key];
      // Local load thresholds, not Supabase plan allowances. Rate limiting is
      // a strong pressure signal; ordinary 4xx errors are not service pressure.
      const level=recent.limited||recent.failures>=20||recent.requests>=400?'critical':
        recent.failures>=10||recent.requests>=240?'high':
        recent.failures>=5||recent.requests>=120?'warning':'normal';
      return {level,recent,total:{...totals}};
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
      const {level}=snapshot();
      const multiplier={normal:1,warning:2,high:3,critical:4}[level];
      return Math.min(cap,base*multiplier);
    }
    function noteDeferred(){add('deferred');}
    return {wrap,snapshot,optionalInterval,noteDeferred,subscribe};
  }
  root.TrackerSupabaseEfficiency=Object.assign(create(),{create});
})(globalThis);
