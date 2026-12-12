// Server-only. The caller must authenticate the existing scheduler or webhook first.
// Fixed small batch, bounded provider timeout; never change legacy alert state.
import {deliverSecurityBatch} from './security-alert-delivery-candidate.mjs';
import {securityAlertStore} from './security-alert-sender-adapter.mjs';
export function isSecurityDispatch(value){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===1&&value.kind==='tracker-security-dispatch-v1';
}
export async function dispatchSecurityCycle({client,send,apps}){
 if(!Array.isArray(apps)||apps.length<1||apps.some(a=>!['energy','inventory','safety'].includes(a)))throw Error('Invalid sender scope');
 const base=securityAlertStore(client);
 const store={...base,authorize:c=>apps.includes(c.app)?base.authorize(c):null};
 return deliverSecurityBatch({store,limit:5,send:async(subscription,body,options)=>{
   const p=JSON.parse(body);
   // Energy uses the existing Inventory phone subscription. Never embed the
   // private Energy URL in the public Inventory repository or push payload.
   if(p.tag.startsWith('security-energy-')){
     p.body='Open Energy Tracker using your usual shortcut, then Security & System Health.';
   }
   await send(subscription,JSON.stringify(p),{...options,timeout:5000});
 }});
}
export async function runIndependentSecurityCycle(args){
 try{return {ok:true,counts:await dispatchSecurityCycle(args)};}
 catch{return {ok:false};}
}
