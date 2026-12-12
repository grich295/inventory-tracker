// Staged server-only adapter for the existing notification providers.
// It must be called after the existing sender's scheduler/webhook authentication.
// A client with no service role must not be able to execute these RPCs.
import {deliverSecurityBatch} from './security-alert-delivery-candidate.mjs';
export function securityAlertStore(client){
 if(typeof client?.rpc!=='function')throw new Error('Notification database unavailable');
 async function rpc(name,args){
  const response=await client.rpc(name,args);
  if(!response||response.error)throw new Error('Security notification database operation failed');
  return response.data;
 }
 return {
  async claim(limit){
   return rpc('tracker_security_sender_claim_v1',{p_limit:limit});
  },
  async authorize(c){
   return rpc('tracker_security_sender_authorize_v1',{p_id:c.id,p_token:c.claimToken});
  },
  async finish(id,token,result){
   const saved=await rpc('tracker_security_sender_finish_v1',{p_id:id,p_token:token,p_state:result.state,p_reason:result.reason});
   if(saved!==true)throw new Error('Security notification outcome not recorded');
  }
 };
}
export async function sendSecurityAlerts({client,send,limit=20}){
 if(typeof send!=='function')throw new Error('Notification provider unavailable');
 return deliverSecurityBatch({store:securityAlertStore(client),send,limit});
}
