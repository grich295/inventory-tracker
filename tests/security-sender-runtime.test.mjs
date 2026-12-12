import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {isSecurityDispatch,runIndependentSecurityCycle} from '../supabase/functions/inventory-alerts/security-dispatch.mjs';
const source=readFileSync(new URL('../supabase/functions/inventory-alerts/index.ts',import.meta.url),'utf8');
const imports=source.match(/^import .*;\s*$/gm)||[];
assert.equal(imports.length,4,'Only the four known server imports are injected in the isolated runtime');
const js=stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,''),{mode:'strip'});
const calls=[];
let handler,mode='normal';
const push={setVapidDetails(){},async sendNotification(){throw Error('Unexpected real push in isolated runtime');},generateVAPIDKeys(){throw Error('Must not generate replacement keys');}};
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-key'};
const Deno={env:{get:k=>env[k]},serve(fn){handler=fn;}};

const sb={async rpc(name,args){calls.push(name);
 if(name==='inventory_push_runtime_v872')return {data:{enabled:mode!=='disabled',scheduler_secret:'fixture-secret',vapid_public_key:'fixture-public',vapid_private_key:'fixture-private'}};
 if(name==='inventory_push_candidates_v872')return mode==='stock-error'?{error:{message:'fixture stock error'}}:{data:[]};
 if(name==='tracker_security_sender_claim_v1'){assert.equal(args.p_limit,5);if(mode==='queue-error')throw Error('fixture queue error');return {data:[]};}
 throw Error('Unexpected RPC '+name);
}};
vm.runInNewContext(js,{Deno,createClient:()=>sb,webpush:push,runIndependentSecurityCycle,Response,URL,console});
assert.equal(typeof handler,'function');
async function request(key,expected,expectedCalls){calls.length=0;const response=await handler(new Request('https://fixture.invalid/?key='+key));assert.equal(response.status,expected);assert.deepEqual(calls,expectedCalls);return response.json();}
const runtime='inventory_push_runtime_v872',stock='inventory_push_candidates_v872',security='tracker_security_sender_claim_v1';
await request('wrong',401,[runtime]);
mode='disabled';await request('fixture-secret',200,[runtime]);
mode='normal';assert.deepEqual(await request('fixture-secret',200,[runtime,stock,security]),{ok:true,candidates:0,sent:0,skipped:0,failed:0});
mode='queue-error';assert.deepEqual(await request('fixture-secret',200,[runtime,stock,security]),{ok:true,candidates:0,sent:0,skipped:0,failed:0});
mode='stock-error';assert.deepEqual(await request('fixture-secret',500,[runtime,stock,security]),{error:'fixture stock error'});
console.log('Actual Inventory sender entrypoint: auth, disabled state, independent queue and unchanged stock responses passed');
