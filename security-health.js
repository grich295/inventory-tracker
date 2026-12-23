const names={energy:'Energy Tracker',safety:'Safety Tracker',inventory:'Inventory Tracker'};
const labels={green:'Pass',amber:'Needs review',red:'Failed',grey:'Unverified'};
const colors={green:'#34d399',amber:'#fbbf24',red:'#f87171',grey:'#94a3b8'};

// Derive only from the authorized, server-returned history. No new network requests.
// Daily schedule + 12-hour allowance; future clock skew beyond 5 minutes is unverified.
export function securityHealthEvidence(history,now=Date.now()){
 const latest=Array.isArray(history)?history[0]:null;
 const checkedAt=Date.parse(latest?.checked_at);
 const fresh=Number.isFinite(now)&&Number.isFinite(checkedAt)&&checkedAt<=now+300000&&now-checkedAt<=36*3600000;
 const checks=Array.isArray(latest?.checks)?latest.checks.filter(c=>c&&typeof c.key==='string'&&typeof c.title==='string'&&typeof c.detail==='string'):[];
 const counts={green:0,amber:0,red:0,grey:0};
 const seen=new Set();let malformed=checks.length!==latest?.checks?.length;
 for(const c of checks){
  if(seen.has(c.key)||!Object.hasOwn(counts,c.status)){malformed=true;continue;}
  seen.add(c.key);counts[c.status]++;
 }
 const complete=['row-security','anonymous-grants'].every(k=>seen.has(k))&&!malformed;
 const previous=Array.isArray(history)?history[1]:null;
 const previousTime=Date.parse(previous?.checked_at);
 const previousChecks=Array.isArray(previous?.checks)?previous.checks:[];
 const recovered=fresh&&complete&&Number.isFinite(previousTime)&&previousTime<checkedAt?checks.filter(c=>c.status==='green'&&previousChecks.filter(p=>p?.key===c.key).length===1&&previousChecks.some(p=>p?.key===c.key&&['red','amber'].includes(p.status))).map(c=>c.title):[];
 const level=!fresh||!complete?'grey':counts.red?'red':counts.amber?'amber':counts.grey?'grey':'green';
 return {fresh,complete,counts,level,recovered};
}

// Provider acknowledgement is distinct from phone receipt. No new RPC or polling.
export function securityDeliveryEvidence(value){
 if(!Array.isArray(value)||value.length>20)return {available:false,rows:[]};
 const counts=['waiting','provider_accepted','failed','unknown','suppressed'];
 const rows=[];
 for(const item of value){
  if(!item||!['row-security','anonymous-grants'].includes(item.check_key)||
    !['opened','escalated','recovered'].includes(item.event_kind)||
    typeof item.source_checked_at!=='string'||!Number.isFinite(Date.parse(item.source_checked_at))||
    !counts.every(k=>Number.isSafeInteger(item[k])&&item[k]>=0))return {available:false,rows:[]};
  const total=counts.reduce((sum,k)=>sum+item[k],0);
  if(!Number.isSafeInteger(total))return {available:false,rows:[]};
  if(item.routed_at===null){
   if(item.recipient_count!==null||total!==0)return {available:false,rows:[]};
  }else if(typeof item.routed_at!=='string'||!Number.isFinite(Date.parse(item.routed_at))||
    !Number.isSafeInteger(item.recipient_count)||item.recipient_count<0||item.recipient_count!==total)return {available:false,rows:[]};
  rows.push({check:item.check_key==='row-security'?'Row-level security':'Anonymous table grants',event:item.event_kind,at:item.source_checked_at,
   summary:item.routed_at===null?'Waiting for recipient selection':total===0?'No recipients or event expired':
    item.waiting+' waiting · '+item.provider_accepted+' provider accepted · '+item.failed+' failed · '+item.unknown+' unconfirmed · '+item.suppressed+' suppressed',
   attention:item.routed_at===null||total===0||item.failed>0||item.unknown>0||item.suppressed>0});
 }
 return {available:true,rows};
}

export function securityPreference(value,app){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!value||!['energy','inventory','safety'].includes(app)||value.app!==app||
  typeof value.site!=='string'||!uuid.test(value.site)||typeof value.user!=='string'||!uuid.test(value.user)||
  !Number.isSafeInteger(value.eligible)||!Number.isSafeInteger(value.enabled)||
  value.eligible<0||value.enabled<0||value.enabled>value.eligible)return null;
 return {app,site:value.site,user:value.user,eligible:value.eligible,enabled:value.enabled};
}
export function securityPreferenceMutation(preference,app,enabled){
 const p=securityPreference(preference,app);
 if(!p||typeof enabled!=='boolean'||(enabled&&p.eligible===0))return null;
 return {p_app:app,p_expected_site:p.site,p_expected_user:p.user,p_enabled:enabled};
}

function node(tag,text){
 const element=document.createElement(tag);
 if(text!==undefined)element.textContent=text;
 return element;
}

export function openSecurityHealth(client,app){
 if(!client||!names[app])return;
 const existing=document.querySelector('dialog[data-security-health]');
 if(existing){existing.focus();return;}
 const dialog=node('dialog');
 dialog.dataset.securityHealth=app;
 dialog.style.cssText='width:min(42rem,calc(100% - 2rem));max-height:85vh;overflow:auto;padding:1.25rem;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:.75rem';
 const heading=node('h2','Security & System Health');
 dialog.setAttribute('aria-label',heading.textContent);
 const status=node('p');status.setAttribute('role','status');
 const close=node('button','Close');close.type='button';
 const recheck=node('button','Recheck issues');recheck.type='button';recheck.disabled=true;
 const body=node('div');
 let unsubscribeUsage=null;
 dialog.addEventListener('close',()=>unsubscribeUsage?.(),{once:true});
 dialog.append(heading,status,body,recheck,' ',close);
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 dialog.showModal();

 function renderPreference(value){
  const section=node('section');
  section.append(node('h3','Security phone alerts'));
  body.append(section);
  const pref=securityPreference(value,app);
  if(!pref){section.append(node('p','Security notification settings unavailable. No settings changed.'));return;}
  section.append(node('p',pref.enabled+' of '+pref.eligible+' eligible registered subscriptions enabled. New subscriptions are not automatically enrolled.'));
  section.append(node('p',app==='energy'?'Uses your existing Inventory phone subscription. Security alerts are enabled separately.':'Uses your existing phone subscriptions. Security alerts are enabled separately.'));
  const enable=node('button','Enable on my registered phones');enable.type='button';
  const disable=node('button','Turn off my security alerts');disable.type='button';
  enable.disabled=pref.eligible===0||pref.enabled===pref.eligible;
  const message=node('p');message.setAttribute('role','status');
  section.append(enable,' ',disable,message);
  let saving=false;
  async function save(enabled){
   if(saving||recheck.disabled||!dialog.open)return;
   const args=securityPreferenceMutation(pref,app,enabled);
   if(!args)return;
   saving=true;enable.disabled=true;disable.disabled=true;recheck.disabled=true;
   message.textContent='Saving security alert preference…';
   try{
    const {data,error}=await client.rpc('tracker_security_alert_opt_in_v1',args);
    if(!dialog.open||!section.isConnected)return;
    const next=securityPreference(data,app);
    if(error||!next||next.site!==pref.site||next.user!==pref.user)throw Error('Unverified response');
    section.replaceChildren(node('h3','Security phone alerts'),node('p','Saved: '+next.enabled+' of '+next.eligible+' eligible registered subscriptions enabled. Reopen this page to change settings again.'));
   }catch{
    if(dialog.open&&section.isConnected)message.textContent='Save not verified. Reopen Security & System Health to check the saved preference.';
   }finally{if(dialog.open&&section.isConnected)recheck.disabled=false;}
  }
  enable.addEventListener('click',()=>void save(true));
  disable.addEventListener('click',()=>void save(false));
 }

 function render(history,delivery,preference){
  const latest=history[0];
  body.replaceChildren();
  const efficiency=globalThis.TrackerSupabaseEfficiency;
  const usage=node('section');usage.append(node('h3','Supabase usage & efficiency'));
  const pressure=node('p');pressure.setAttribute('role','status');
  const localStats=node('p');
  const monthlyStats=node('p');monthlyStats.setAttribute('role','status');
  const refreshStats=node('button','Refresh local counters');refreshStats.type='button';
  const renderUsage=()=>{
   const x=efficiency?.snapshot();
   pressure.textContent=x?'Request pressure: '+x.level+' · automatic optional-work optimisation active':'Request pressure unavailable';
   const m=x?.monthly;
   monthlyStats.textContent=m?('Edge Function attempts · '+m.month+' UTC · '+m.count.toLocaleString('en-GB')+' · local '+m.band.toUpperCase()+' ('+m.scope+').'):'Monthly local count unavailable';
   monthlyStats.style.color=m?({green:'#34d399',amber:'#fbbf24',red:'#f87171',limit:'#f87171'}[m.band]||''):' ';
   localStats.textContent=x?x.recent.requests+' API attempts · '+x.recent.failures+' service/network failures · '+x.recent.deferred+' optional operations deferred in the last five minute buckets. '+x.total.requests+' attempts since this tab opened.':'No request counter loaded.';
  };
  renderUsage();refreshStats.addEventListener('click',renderUsage);
  unsubscribeUsage?.();
  unsubscribeUsage=efficiency?.subscribe(()=>{if(usage.isConnected)renderUsage();});
  usage.append(pressure,localStats,monthlyStats,refreshStats,node('p','Shared organisation target: below 300,000; amber 300,000; red 400,000; limit 500,000 monthly Edge invocations. This browser count excludes other origins, devices and backend jobs; it is not billing or proof of overall green status. Optional work adapts to the higher of local request pressure and the local Edge band. Writes, alerts and access checks are not throttled.'));
  body.append(usage);
  renderPreference(preference);
  if(!latest)return;
  const evidence=securityHealthEvidence(history);
  const stale=!evidence.fresh;
  const when=new Date(latest.checked_at).toLocaleString('en-GB',{timeZone:'Europe/London'});
  body.append(node('p',(stale?'Check overdue or time unverified · ':'Last checked · ')+when+' UK'));
  const overview=node('p');overview.setAttribute('role','status');
  overview.textContent=evidence.level==='green'?'Recorded core checks passed (not a full security audit).':evidence.level==='grey'?'Current security status unverified. Check freshness and completeness.':evidence.counts.red+' failed · '+evidence.counts.amber+' need review · '+evidence.counts.grey+' unverified';
  overview.style.color=colors[evidence.level];body.append(overview);
  if(evidence.recovered.length)body.append(node('p','Improved since preceding check: '+evidence.recovered.join(', ')+'. Recorded checks only; not proof of wider remediation.'));
  const list=node('ul');
  for(const check of (Array.isArray(latest.checks)?latest.checks:[]).filter(c=>c&&typeof c.title==='string'&&typeof c.detail==='string')){
   const item=node('li');
   const state=stale||!evidence.complete?'grey':check.status;
   const badge=node('strong',labels[state]||labels.grey);badge.style.color=colors[state]||colors.grey;
   item.append(badge,' · ',check.title,node('p',check.detail));
   if(check.status==='red'||check.status==='amber'){
    const copy=node('button','Copy Repair Request');copy.type='button';
    copy.addEventListener('click',async()=>{
     const request=names[app]+' security finding: '+check.title+'. '+check.detail+
      ' Last checked '+when+' UK. Review affected permissions, preserve legitimate roles, test and verify after repair.';
     try{await navigator.clipboard.writeText(request);status.textContent='Repair request copied.';}
     catch{
      const field=node('textarea');field.value=request;field.readOnly=true;
      field.setAttribute('aria-label','Repair request');item.append(field);field.select();
     }
    });
    item.append(copy);
   }
   list.append(item);
  }
  body.append(list,node('p','Unverified here: sign-in policy, device firmware, backup recovery, notification delivery and API access. Core checks are scheduled daily and available on request. Phone/background notification delivery has not been verified.'));
  const deliveryEvidence=securityDeliveryEvidence(delivery);
  const deliverySection=node('details');deliverySection.append(node('summary','Security notification status'));
  deliverySection.append(node('p','Provider acceptance is not proof of receipt on a phone. Background delivery has not been verified.'));
  if(!deliveryEvidence.available)deliverySection.append(node('p','Delivery records unavailable or unverified.'));
  else if(!deliveryEvidence.rows.length)deliverySection.append(node('p','No security notification events recorded.'));
  else{
   const entries=node('ul');
   for(const row of deliveryEvidence.rows){
    const item=node('li',new Date(row.at).toLocaleString('en-GB',{timeZone:'Europe/London'})+' UK · '+row.check+' · '+row.event+' · '+row.summary);
    if(row.attention)item.style.color=colors.amber;
    entries.append(item);
   }
   deliverySection.append(entries);
  }
  body.append(deliverySection);
  const recent=node('details');
  recent.append(node('summary','Check history'));
  const historyList=node('ul');
  for(const entry of history.filter(e=>e&&Array.isArray(e.checks))){
   const time=new Date(entry.checked_at).toLocaleString('en-GB',{timeZone:'Europe/London'});
   historyList.append(node('li',time+' UK · '+entry.checks.filter(c=>c&&typeof c.title==='string').map(check=>check.title+' — '+(labels[check.status]||labels.grey)).join(' · ')));
  }
  recent.append(historyList);body.append(recent);
 }

 async function load(run){
  if(recheck.disabled&&run)return;
  unsubscribeUsage?.();unsubscribeUsage=null;
  recheck.disabled=true;body.replaceChildren();status.textContent=run?'Running core database checks…':'Loading saved checks…';
  try{
   const {data,error}=await client.rpc('tracker_security_health_v1',{p_app:app,p_recheck:run});
   if(!dialog.open)return;
   if(error){body.replaceChildren();status.textContent=error.code==='42501'?'Administrator access is required.':'Checks could not be loaded. Try again.';recheck.disabled=error.code==='42501';return;}
   const history=Array.isArray(data?.history)?data.history:[];
   render(history,data?.delivery,data?.notification_preference);
   status.textContent=history.length?'':'No checks recorded yet. Select Recheck issues.';
   recheck.disabled=false;
  }catch{
   if(dialog.open){body.replaceChildren();status.textContent='Checks could not be loaded. Current status unverified. Try again.';recheck.disabled=false;}
  }
 }
 recheck.addEventListener('click',()=>void load(true));
 void load(false);
}
