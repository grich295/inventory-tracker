const names={energy:'Energy Tracker',safety:'Safety Tracker',inventory:'Inventory Tracker'};
const labels={green:'Pass',amber:'Needs review',red:'Failed',grey:'Unverified'};
const colors={green:'#34d399',amber:'#fbbf24',red:'#f87171',grey:'#94a3b8'};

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
  const stale=Date.now()-new Date(latest.checked_at).getTime()>7*86400000;
  const when=new Date(latest.checked_at).toLocaleString('en-GB',{timeZone:'Europe/London'});
  body.append(node('p',(stale?'Check overdue · ':'Last checked · ')+when+' UK'));
  const list=node('ul');
  for(const check of latest.checks){
   const item=node('li');
   const state=stale?'grey':check.status;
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
  body.append(list,node('p','Unverified here: sign-in policy, device firmware, backup recovery, notification delivery and API access. Core checks run daily and on request. Background notifications are pending.'));
  const recent=node('details');
  recent.append(node('summary','Check history'));
  const historyList=node('ul');
  for(const entry of history){
   const time=new Date(entry.checked_at).toLocaleString('en-GB',{timeZone:'Europe/London'});
   historyList.append(node('li',time+' UK · '+entry.checks.map(check=>check.title+' — '+(labels[check.status]||labels.grey)).join(' · ')));
  }
  recent.append(historyList);body.append(recent);
 }

 async function load(run){
  recheck.disabled=true;status.textContent=run?'Running core database checks…':'Loading saved checks…';
  try{
   const {data,error}=await client.rpc('tracker_security_health_v1',{p_app:app,p_recheck:run});
   if(!dialog.open)return;
   if(error){status.textContent=error.code==='42501'?'Administrator access is required.':'Checks could not be loaded. Try again.';recheck.disabled=error.code==='42501';return;}
   const history=Array.isArray(data?.history)?data.history:[];
   render(history);
   status.textContent=history.length?'':'No checks recorded yet. Select Recheck issues.';
   recheck.disabled=false;
  }catch{
   if(dialog.open){status.textContent='Checks could not be loaded. Try again.';recheck.disabled=false;}
  }
 }
 recheck.addEventListener('click',()=>void load(true));
 void load(false);
}
