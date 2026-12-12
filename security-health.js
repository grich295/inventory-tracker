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
 dialog.append(heading,status,body,recheck,' ',close);
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 dialog.showModal();

 function render(history){
  const latest=history[0];
  body.replaceChildren();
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
  recheck.disabled=true;body.replaceChildren();status.textContent=run?'Running core database checks…':'Loading saved checks…';
  try{
   const {data,error}=await client.rpc('tracker_security_health_v1',{p_app:app,p_recheck:run});
   if(!dialog.open)return;
   if(error){body.replaceChildren();status.textContent=error.code==='42501'?'Administrator access is required.':'Checks could not be loaded. Try again.';recheck.disabled=error.code==='42501';return;}
   const history=Array.isArray(data?.history)?data.history:[];
   render(history);
   status.textContent=history.length?'':'No checks recorded yet. Select Recheck issues.';
   recheck.disabled=false;
  }catch{
   if(dialog.open){body.replaceChildren();status.textContent='Checks could not be loaded. Current status unverified. Try again.';recheck.disabled=false;}
  }
 }
 recheck.addEventListener('click',()=>void load(true));
 void load(false);
}
