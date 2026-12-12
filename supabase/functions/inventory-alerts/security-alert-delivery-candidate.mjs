// Staged transport: no public endpoint, no new scheduler, no direct database access.
// The durable store must claim one row per subscription, reauthorize and record outcomes.
const apps={energy:'Energy Tracker',inventory:'Inventory Tracker',safety:'Safety Tracker'};
const keys=new Set(['row-security','anonymous-grants']);
const kinds=new Set(['opened','escalated','recovered']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function trustedEndpoint(raw){
 if(typeof raw!=='string'||raw.length>2048||/[\s\\#]/.test(raw))return false;
 // Deliberately accept only canonical HTTPS DNS host plus absolute path.
 // No userinfo, explicit port, encoded authority, Unicode hostname or fragment.
 const m=/^https:\/\/([a-z0-9]+(?:[.-][a-z0-9]+)*)(\/[^\x00-\x20\x7f]*)$/.exec(raw);
 if(!m)return false;
 const h=m[1];return h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com');
}
export function validClaim(c){
 return !!c&&Object.hasOwn(apps,c.app)&&uuid.test(c.site??'')&&uuid.test(c.subscriptionId??'')&&uuid.test(c.userId??'')&&
  uuid.test(c.claimToken??'')&&typeof c.id==='string'&&/^[1-9][0-9]{0,18}$/.test(c.id)&&
  keys.has(c.checkKey)&&kinds.has(c.kind)&&Number.isSafeInteger(c.attempt)&&c.attempt>=1&&c.attempt<=3&&
  (c.kind==='recovered'?c.severity==='green':c.kind==='escalated'?c.severity==='red':['red','amber'].includes(c.severity));
}
export function authorized(c,r){
 return !!r&&r.active===true&&r.disabled===false&&r.reportOnly===false&&r.admin===true&&r.siteAuthorized===true&&
  r.securityOptIn===true&&r.subscriptionEnabled===true&&r.app===c.app&&r.site===c.site&&r.userId===c.userId&&r.subscriptionId===c.subscriptionId&&
  trustedEndpoint(r.endpoint)&&typeof r.p256dh==='string'&&r.p256dh.length>0&&r.p256dh.length<=256&&
  typeof r.auth==='string'&&r.auth.length>0&&r.auth.length<=256;
}
export function payload(c){
 if(!validClaim(c))throw new Error('Invalid security claim');
 return {kind:'security',category:c.kind==='recovered'?'recovered':c.severity==='red'?'red':'orange',
  title:apps[c.app]+' — Security '+(c.kind==='recovered'?'check recovered':'check needs attention'),
  body:'Open the authorised application and review Security & System Health.',
  tag:'security-'+c.app+'-'+c.id,url:'./'};
}
export function classifyFailure(error,attempt){
 const status=error?.statusCode;
 // Only a definitive rate-limit response is automatically retried; ambiguous
 // provider responses might have accepted the message and must not be resent.
 if(status===429&&attempt<3)return {state:'retry',retryAfterSeconds:attempt===1?300:900,reason:'rate_limited'};
 if(status===404||status===410)return {state:'failed',reason:'subscription_expired'};
 if(status===429)return {state:'failed',reason:'retry_limit'};
 if(Number.isInteger(status)&&status>=400&&status<500)return {state:'failed',reason:'provider_rejected'};
 return {state:'unknown',reason:'delivery_unconfirmed'};
}
export async function deliverSecurityBatch({store,send,limit=20}){
 if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error('Invalid batch limit');
 const claims=await store.claim(limit);
 if(!Array.isArray(claims)||claims.length>limit||claims.some(c=>!validClaim(c))||new Set(claims.map(c=>c.id)).size!==claims.length)throw new Error('Invalid durable claims');
 const counts={provider_accepted:0,failed:0,suppressed:0,unknown:0,retry:0};
 for(const c of claims){
  let result;
  try{
   const r=await store.authorize(c);
   if(!authorized(c,r))result={state:'suppressed',reason:'recipient_not_authorized'};
   else{
    try{
     await send({endpoint:r.endpoint,keys:{p256dh:r.p256dh,auth:r.auth}},JSON.stringify(payload(c)),{TTL:300});
     result={state:'provider_accepted',reason:'provider_accepted'};
    }catch(e){result=classifyFailure(e,c.attempt);}
   }
  }catch{result={state:'unknown',reason:'authorization_unavailable'};}
  // Lost acknowledgement must not cause re-sending. The persistent store must
  // expire abandoned claims into unknown rather than reclaim them.
  await store.finish(c.id,c.claimToken,result);
  counts[result.state]++;
 }
 return counts;
}
