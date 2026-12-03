// Deterministic scheduling subset. Allocation is derived from bound, nonterminal Pods.
import {EngineError} from './index.js';
import type {Cluster,StoredResource} from './index.js';
import {quantity} from './lifecycle.js';
import type {Taint,Toleration} from '../contracts/index.js';
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fail=(message:string):never=>{throw new EngineError('Invalid',message)};
const effects=['NoSchedule','PreferNoSchedule','NoExecute'];
type Amount={cpu:bigint;memory:bigint;pods:bigint};
const zero=():Amount=>({cpu:0n,memory:0n,pods:0n});
const add=(a:Amount,b:Amount):Amount=>({cpu:a.cpu+b.cpu,memory:a.memory+b.memory,pods:a.pods+b.pods});
const terminal=(p:StoredResource)=>p.status?.phase==='Succeeded'||p.status?.phase==='Failed';
const fields=new Set(['containers','restartPolicy','nodeName','nodeSelector','tolerations','schedulerName','volumes','serviceAccountName','automountServiceAccountToken']);
const relevant=['cpu','memory'] as const;
export function validateTaints(v:unknown){
 if(!Array.isArray(v))return fail('taints must be an array');
 const seen=new Set<string>();
 for(const t of v){
  if(!record(t)||typeof t.key!=='string'||!t.key||typeof t.effect!=='string'||!effects.includes(t.effect)||(t.value!==undefined&&typeof t.value!=='string'))return fail('invalid taint');
  const k=JSON.stringify([t.key,t.effect]);if(seen.has(k))return fail('duplicate taint');seen.add(k)
 }
}
export function validateTolerations(v:unknown){
 if(!Array.isArray(v))return fail('tolerations must be an array');
 for(const t of v){
  if(!record(t)||(t.key!==undefined&&typeof t.key!=='string')||(t.effect!==undefined&&(typeof t.effect!=='string'||t.effect!==''&&!effects.includes(t.effect)))||(t.value!==undefined&&typeof t.value!=='string'))return fail('invalid toleration');
  const op=t.operator??'Equal';
  if(op!=='Equal'&&op!=='Exists')return fail('unsupported toleration operator');
  if(op==='Equal'&&!t.key||op==='Exists'&&t.value!==undefined&&t.value!=='')return fail('invalid toleration key or value');
  if(t.tolerationSeconds!==undefined&&(t.effect!=='NoExecute'||typeof t.tolerationSeconds!=='number'||!Number.isSafeInteger(t.tolerationSeconds)||t.tolerationSeconds<0))return fail('invalid tolerationSeconds')
 }
}
export function tolerates(taint:Taint,tolerations:Toleration[]):boolean{
 return tolerations.some(t=>(!t.effect||t.effect===taint.effect)&&((t.operator??'Equal')==='Exists'?(!t.key||t.key===taint.key):t.key===taint.key&&(t.value??'')===(taint.value??'')))
}
// Validate quantities at scheduling time; unsupported resource dimensions must never be treated as zero.
function demand(p:StoredResource):Amount|undefined{
 const spec=p.spec;if(!spec||Object.keys(spec).some(k=>!fields.has(k))||spec.schedulerName!==undefined&&spec.schedulerName!=='default-scheduler'||!Array.isArray(spec.containers))return undefined;
 let sum=zero();sum.pods=1n;
 for(const c of spec.containers){
  if(!record(c))return undefined;
  const r=c.resources;if(r===undefined)continue;
  if(!record(r)||Object.keys(r).some(k=>k!=='requests'&&k!=='limits'))return undefined;
  const req=r.requests??{},lim=r.limits??{};
  if(!record(req)||!record(lim)||[...Object.keys(req),...Object.keys(lim)].some(k=>k!=='cpu'&&k!=='memory'))return undefined;
  try{
   for(const k of relevant){
    const requested=BigInt(quantity(req[k]??lim[k]??'0',k));
    if(lim[k]!==undefined&&requested>BigInt(quantity(lim[k],k)))return undefined;
    sum[k]+=requested
   }
  }catch{return undefined}
 }
 return sum
}
function capacity(n:StoredResource):Amount|undefined{
 const a=n.status?.allocatable;if(!record(a))return undefined;
 try{return {cpu:BigInt(quantity(a.cpu,'cpu')),memory:BigInt(quantity(a.memory,'memory')),pods:BigInt(quantity(a.pods,'pods'))}}catch{return undefined}
}
const ready=(n:StoredResource)=>Array.isArray(n.status?.conditions)&&n.status.conditions.some(c=>record(c)&&c.type==='Ready'&&c.status==='True');
const lex=(a:string,b:string)=>a<b?-1:a>b?1:0;
function utilization(a:bigint,b:bigint){return b===0n?0:Number(a*100n/b)}
function failure(c:Cluster,p:StoredResource,reason:string,message:string,consume:()=>void){
 const condition={type:'PodScheduled',status:'False',reason,message};
 const status={...p.status,phase:'Pending',conditions:[condition]};
 if(JSON.stringify(p.status)!==JSON.stringify(status)){consume();c.updateStatus('Pod',p.metadata.name,status,p.metadata.resourceVersion,p.metadata.namespace)}
}
export function reconcileScheduling(cluster:Cluster,consume:()=>void=()=>{}){
 const nodes=cluster.list('Node').sort((a,b)=>lex(a.metadata.name,b.metadata.name));
 const pods=cluster.list('Pod').sort((a,b)=>Number(a.metadata.resourceVersion)-Number(b.metadata.resourceVersion));
 const allocations=new Map<string,Amount>(),unknown=new Set<string>();
 for(const p of pods){
  const node=p.spec?.nodeName;if(typeof node!=='string'||terminal(p))continue;
  const req=demand(p);if(!req){unknown.add(node);continue}
  allocations.set(node,add(allocations.get(node)??zero(),req))
 }
 for(const p of pods){
  if(p.spec?.nodeName!==undefined||p.status?.phase!=='Pending')continue;
  const account=cluster.serviceAccountProblem(p);if(account){failure(cluster,p,'Unschedulable',account,consume);continue}
  const storage=cluster.storageProblem(p);if(storage){failure(cluster,p,'Unschedulable',storage,consume);continue}
  const req=demand(p);
  if(!req){failure(cluster,p,'UnsupportedSimulation','unsupported scheduling constraints or resource quantities',consume);continue}
  const selector=p.spec?.nodeSelector as Record<string,string>|undefined;
  const tolerations=(p.spec?.tolerations??[]) as Toleration[];
  const candidates:{name:string;penalty:number;score:number;after:Amount}[]=[];
  const reasons=new Map<string,number>();
  const reject=(r:string)=>reasons.set(r,(reasons.get(r)??0)+1);
  for(const n of nodes){
   const name=n.metadata.name;
   const storage=cluster.storageProblem(p,name);if(storage){reject(storage);continue}
   if(!ready(n)){reject('node not Ready');continue}
   if(n.spec?.unschedulable===true&&!tolerates({key:'node.kubernetes.io/unschedulable',effect:'NoSchedule'},tolerations)){reject('node unschedulable');continue}
   if(selector&&!Object.entries(selector).every(([k,v])=>n.metadata.labels!==undefined&&Object.hasOwn(n.metadata.labels,k)&&n.metadata.labels[k]===v)){reject('node selector mismatch');continue}
   const taints=(n.spec?.taints??[]) as Taint[];
   const unhandled=taints.filter(t=>!tolerates(t,tolerations));
   if(unhandled.some(t=>t.effect==='NoSchedule'||t.effect==='NoExecute')){reject('untolerated taint');continue}
   const cap=capacity(n);if(!cap||unknown.has(name)){reject('unknown allocatable or bound resource requests');continue}
   const after=add(allocations.get(name)??zero(),req);
   if(after.cpu>cap.cpu){reject('Insufficient cpu');continue}
   if(after.memory>cap.memory){reject('Insufficient memory');continue}
   if(after.pods>cap.pods){reject('Too many pods');continue}
   candidates.push({name,penalty:unhandled.filter(t=>t.effect==='PreferNoSchedule').length,score:utilization(after.cpu,cap.cpu)+utilization(after.memory,cap.memory)+utilization(after.pods,cap.pods),after})
  }
  candidates.sort((a,b)=>a.penalty-b.penalty||a.score-b.score||lex(a.name,b.name));
  const chosen=candidates[0];
  if(!chosen){failure(cluster,p,'Unschedulable',nodes.length?'0/'+nodes.length+' nodes available: '+[...reasons].map(([r,count])=>count+' '+r).join(', '):'0 nodes available',consume);continue}
  consume();cluster.bindPod(p.metadata.name,chosen.name,p.metadata.resourceVersion,p.metadata.namespace);
  allocations.set(chosen.name,chosen.after)
 }
}
