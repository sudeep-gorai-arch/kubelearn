// Scoped Deployment/ReplicaSet control loop. Each call commits at most one mutation.
import {EngineError,snapshotChecksum} from './index.js';
import type {Cluster,StoredResource} from './index.js';
import type {Metadata,RolloutRevision} from '../contracts/index.js';
const HASH='pod-template-hash',REV='deployment.kubernetes.io/revision';
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const stable=(v:unknown):unknown=>Array.isArray(v)?v.map(stable):record(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const equal=(a:unknown,b:unknown)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const invalid=(m:string):never=>{throw new EngineError('Invalid',m)};
const integer=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const fence=(v:unknown)=>integer(v)||typeof v==='string'&&/^(0|[1-9]\d?|100)%$/.test(v);
const desired=(r:StoredResource)=>Number(r.spec!.replicas);
const ns=(r:StoredResource)=>r.metadata.namespace!;
const owner=(r:StoredResource)=>r.metadata.ownerReferences?.find(o=>o.controller===true);
const owns=(parent:StoredResource,child:StoredResource)=>ns(parent)===ns(child)&&owner(child)?.uid===parent.metadata.uid&&owner(child)?.kind===parent.kind&&owner(child)?.name===parent.metadata.name&&owner(child)?.apiVersion===parent.apiVersion;
const ownerRef=(o:StoredResource):NonNullable<Metadata['ownerReferences']>[number]=>({apiVersion:o.apiVersion,kind:o.kind,name:o.metadata.name,uid:o.metadata.uid,controller:true,blockOwnerDeletion:true});
const active=(p:StoredResource)=>p.status?.phase!=='Succeeded'&&p.status?.phase!=='Failed';
const ready=(p:StoredResource)=>active(p)&&Array.isArray(p.status?.conditions)&&p.status.conditions.some(c=>record(c)&&c.type==='Ready'&&c.status==='True');
const template=(r:StoredResource)=>r.spec!.template as {metadata:Record<string,unknown>;spec:Record<string,unknown>};
const rev=(r:StoredResource)=>{const n=Number(r.metadata.annotations?.[REV]??0);return Number.isSafeInteger(n)&&n>0?n:0};
const sorted=(rows:StoredResource[])=>rows.sort((a,b)=>a.metadata.name<b.metadata.name?-1:a.metadata.name>b.metadata.name?1:0);
const setStatus=(c:Cluster,r:StoredResource,status:Record<string,unknown>,consume:()=>void)=>{
 if(equal(r.status,status))return false;
 consume();c.updateStatus(r.kind,r.metadata.name,status,r.metadata.resourceVersion,ns(r));return true
};
export function validateReplicaOptions(kind:string,spec:Record<string,unknown>){
 if(spec.minReadySeconds!==undefined&&!integer(spec.minReadySeconds))invalid('minReadySeconds');
 if(kind!=='Deployment')return;
 for(const k of ['revisionHistoryLimit','progressDeadlineSeconds'])if(spec[k]!==undefined&&!integer(spec[k]))invalid(k);
 if(spec.paused!==undefined&&typeof spec.paused!=='boolean')invalid('paused');
 const s=spec.strategy;
 if(s===undefined)return;
 if(!record(s))return invalid('strategy');
 if(s.type!==undefined&&s.type!=='RollingUpdate'&&s.type!=='Recreate')return invalid('strategy type');
 if(s.rollingUpdate===undefined)return;
 if(s.type==='Recreate'||!record(s.rollingUpdate))return invalid('rollingUpdate strategy');
 const u=s.rollingUpdate;
 for(const k of ['maxSurge','maxUnavailable'])if(u[k]!==undefined&&!fence(u[k]))invalid(k);
 if([0,'0%'].includes((u.maxSurge??'25%') as string|number)&&[0,'0%'].includes((u.maxUnavailable??'25%') as string|number))invalid('maxSurge and maxUnavailable cannot both be zero')
}
function unsupported(r:StoredResource){
 const spec=r.spec!,t=template(r);
 const allowed=new Set(r.kind==='Deployment'?['replicas','selector','template','strategy','paused','revisionHistoryLimit','minReadySeconds','progressDeadlineSeconds']:['replicas','selector','template','minReadySeconds']);
 if(Object.keys(spec).some(k=>!allowed.has(k))||Number(spec.minReadySeconds??0)!==0)return true;
 if(Object.keys(t).some(k=>k!=='metadata'&&k!=='spec')||Object.keys(t.metadata).some(k=>k!=='labels'&&k!=='annotations'))return true;
 if(r.kind==='Deployment'&&Object.hasOwn((t.metadata.labels??{}) as object,HASH))return true;
 if(t.metadata.annotations!==undefined&&(!record(t.metadata.annotations)||Object.values(t.metadata.annotations).some(v=>typeof v!=='string')))return true;
 if(record(spec.strategy)&&(Object.keys(spec.strategy).some(k=>k!=='type'&&k!=='rollingUpdate')||record(spec.strategy.rollingUpdate)&&Object.keys(spec.strategy.rollingUpdate).some(k=>k!=='maxSurge'&&k!=='maxUnavailable')))return true;
 return false
}
function uniqueName(prefix:string,existing:StoredResource[],suffix:string){
 const base=prefix.replace(/\./g,'-').slice(0,45).replace(/-+$/,'');
 const used=new Set(existing.map(o=>o.metadata.name));
 for(let i=0;i<=256;i++){const name=base+'-'+suffix+(i?'-'+i:'');if(!used.has(name))return name}
 throw new EngineError('LimitExceeded','generated name collisions')
}
function originalTemplate(r:StoredResource){
 const t=clone(template(r)),labels={...(t.metadata.labels as Record<string,string>??{})};delete labels[HASH];t.metadata.labels=labels;return t
}
function sameTemplate(d:StoredResource,r:StoredResource){return equal(template(d),originalTemplate(r))}
function createRS(c:Cluster,d:StoredResource,sets:StoredResource[],consume:()=>void){
 const next=Math.max(0,...sets.map(rev))+1;if(!Number.isSafeInteger(next))throw new EngineError('LimitExceeded','rollout revision exhausted');
 const hash=snapshotChecksum(stable([d.metadata.uid,template(d)]));
 const t=clone(template(d)),labels={...(t.metadata.labels as Record<string,string>),[HASH]:hash};t.metadata.labels=labels;
 const selector=clone(d.spec!.selector as Record<string,unknown>);selector.matchLabels={...(selector.matchLabels as Record<string,string>),[HASH]:hash};
 const name=uniqueName(d.metadata.name,c.list('ReplicaSet',ns(d)),hash);
 consume();c.create({apiVersion:'apps/v1',kind:'ReplicaSet',metadata:{name,namespace:ns(d),labels,annotations:{[REV]:String(next),...(d.metadata.annotations?.['kubernetes.io/change-cause']===undefined?{}:{'kubernetes.io/change-cause':d.metadata.annotations['kubernetes.io/change-cause']})},ownerReferences:[ownerRef(d)]},spec:{replicas:0,selector,template:t}})
}
function resize(c:Cluster,r:StoredResource,n:number,consume:()=>void){consume();c.replace({...r,spec:{...r.spec,replicas:n}})}
function counts(pods:StoredResource[]){return {replicas:pods.filter(active).length,readyReplicas:pods.filter(ready).length}}
function rsStep(c:Cluster,r:StoredResource,pods:StoredResource[],consume:()=>void):boolean{
 const children=pods.filter(p=>owns(r,p)),live=children.filter(active),n=desired(r);
 if(unsupported(r))return setStatus(c,r,{observedGeneration:r.metadata.generation,replicas:live.length,readyReplicas:live.filter(ready).length,availableReplicas:0,conditions:[{type:'ReplicaFailure',status:'True',reason:'UnsupportedSimulation'}]},consume);
 const ended=children.find(p=>!active(p));
 if(ended){consume();c.delete('Pod',ended.metadata.name,ns(ended));return true}
 if(live.length>n){
  const victim=sorted(live).sort((a,b)=>Number(ready(a))-Number(ready(b)))[0];
  consume();c.delete('Pod',victim.metadata.name,ns(victim));return true
 }
 if(live.length<n){
  const t=template(r),name=uniqueName(r.metadata.name,pods.filter(p=>ns(p)===ns(r)),Number(c.revision).toString(36).padStart(5,'0'));
  const metadata:Metadata={name,namespace:ns(r),labels:clone(t.metadata.labels as Record<string,string>),ownerReferences:[ownerRef(r)]};
  if(t.metadata.annotations!==undefined)metadata.annotations=clone(t.metadata.annotations as Record<string,string>);
  consume();c.create({apiVersion:'v1',kind:'Pod',metadata,spec:clone(t.spec)});return true
 }
 const nReady=live.filter(ready).length;
 return setStatus(c,r,{observedGeneration:r.metadata.generation,replicas:live.length,fullyLabeledReplicas:live.length,readyReplicas:nReady,availableReplicas:nReady},consume)
}
function rolloutBounds(d:StoredResource){
 const n=desired(d),strategy=d.spec!.strategy as {type?:string;rollingUpdate?:{maxSurge?:number|string;maxUnavailable?:number|string}}|undefined;
 const val=(v:number|string,up:boolean)=>typeof v==='number'?v:(up?Math.ceil:Math.floor)(n*Number(v.slice(0,-1))/100);
 let surge=val(strategy?.rollingUpdate?.maxSurge??'25%',true),unavailable=Math.min(n,val(strategy?.rollingUpdate?.maxUnavailable??'25%',false));
 if(n>0&&surge===0&&unavailable===0)unavailable=1;
 return {recreate:strategy?.type==='Recreate',surge,unavailable}
}
function deployStep(c:Cluster,d:StoredResource,sets:StoredResource[],pods:StoredResource[],consume:()=>void):boolean{
 const n=desired(d),owned=sets.filter(r=>owns(d,r)),current=owned.find(r=>sameTemplate(d,r)),old=owned.filter(r=>r!==current);
 const children=pods.filter(p=>owned.some(r=>owns(r,p))),live=children.filter(active);
 const updated=current?live.filter(p=>owns(current,p)):[],nReady=live.filter(ready).length;
 const minimum=Math.max(0,n-rolloutBounds(d).unavailable);
 const summary=(reason:string,complete=false)=>({observedGeneration:d.metadata.generation,replicas:live.length,updatedReplicas:updated.length,readyReplicas:nReady,availableReplicas:nReady,unavailableReplicas:Math.max(0,n-nReady),conditions:[{type:'Available',status:nReady>=minimum?'True':'False',reason:nReady>=minimum?'MinimumReplicasAvailable':'MinimumReplicasUnavailable'},{type:'Progressing',status:reason==='UnsupportedSimulation'?'False':complete?'True':reason==='DeploymentPaused'?'Unknown':'True',reason}]});
 if(unsupported(d))return setStatus(c,d,summary('UnsupportedSimulation'),consume);
 if(d.spec!.paused===true)return setStatus(c,d,summary('DeploymentPaused'),consume);
 if(!current){createRS(c,d,owned,consume);return true}
 const newest=Math.max(0,...owned.map(rev));
 if(rev(current)<newest||rev(current)===0){
  const next=newest+1;if(!Number.isSafeInteger(next))throw new EngineError('LimitExceeded','rollout revision exhausted');
  consume();c.replace({...current,metadata:{...current.metadata,annotations:{...current.metadata.annotations,[REV]:String(next)}}});return true
 }
 const bounds=rolloutBounds(d);
 if(desired(current)>n){resize(c,current,n,consume);return true}
 if(bounds.recreate){
  const down=old.find(r=>desired(r)>0);
  if(down){resize(c,down,0,consume);return true}
  if(desired(current)<n){resize(c,current,n,consume);return true}
 }else{
  const total=owned.reduce((sum,r)=>sum+desired(r),0),room=Math.max(0,n+bounds.surge-total);
  if(desired(current)<n&&room>0){resize(c,current,Math.min(n,desired(current)+room),consume);return true}
  // Prefer deleting unavailable old replicas, then ready replicas only within the availability budget.
  for(const r of sorted(old.filter(r=>desired(r)>0))){
   const rPods=live.filter(p=>owns(r,p)),unready=Math.max(0,desired(r)-rPods.filter(ready).length);
   const allowance=Math.max(0,nReady-Math.max(0,n-bounds.unavailable));
   const removable=Math.min(desired(r),unready+allowance);
   if(removable>0){resize(c,r,desired(r)-removable,consume);return true}
  }
 }
 const complete=desired(current)===n&&updated.length===n&&updated.filter(ready).length===n&&old.every(r=>desired(r)===0)&&live.length===n;
 if(complete){
  const keep=Number(d.spec!.revisionHistoryLimit??10);
  const history=old.filter(r=>desired(r)===0).sort((a,b)=>rev(a)-rev(b));
  if(history.length>keep){consume();c.delete('ReplicaSet',history[0].metadata.name,ns(d));return true}
 }
 return setStatus(c,d,summary(complete?'NewReplicaSetAvailable':'ReplicaSetUpdated',complete),consume)
}
export function reconcileReplicaStep(c:Cluster,consume:()=>void):boolean{
 const sets=sorted(c.list('ReplicaSet')),deployments=sorted(c.list('Deployment')),pods=sorted(c.list('Pod'));
 // Scoped background garbage collection: only controlling Deployment->RS and RS->Pod links.
 for(const [children,parents,kind] of [[sets,deployments,'Deployment'],[pods,sets,'ReplicaSet']] as const){
  for(const child of children){const ref=owner(child);if(ref?.kind===kind&&ref.apiVersion==='apps/v1'&&!parents.some(p=>owns(p,child))){consume();c.delete(child.kind,child.metadata.name,ns(child));return true}}
 }
 // Honor current-revision scale-down before attempting more Pod creates. This
 // permits recovery when the previous desired count exhausted cluster quota.
 for(const d of deployments){
  if(unsupported(d)||d.spec!.paused===true)continue;
  const current=sets.find(r=>owns(d,r)&&sameTemplate(d,r));
  if(current&&desired(current)>desired(d)){resize(c,current,desired(d),consume);return true}
 }
 for(const r of sets)if(rsStep(c,r,pods,consume))return true;
 for(const d of deployments)if(deployStep(c,d,sets,pods,consume))return true;
 return false
}
export function rolloutHistory(c:Cluster,name:string,namespace='default'):RolloutRevision[]{
 const d=c.get('Deployment',name,namespace);
 return c.list('ReplicaSet',namespace).filter(r=>owns(d,r)&&rev(r)>0).map(r=>({revision:rev(r),replicaSet:r.metadata.name,current:sameTemplate(d,r)})).sort((a,b)=>a.revision-b.revision)
}
export function rollbackDeployment(c:Cluster,name:string,revision?:number,namespace='default'):StoredResource{
 const d=c.get('Deployment',name,namespace);
 if(d.spec!.paused===true)throw new EngineError('Conflict','cannot rollback paused deployment');
 if(revision!==undefined&&(!Number.isSafeInteger(revision)||revision<1))invalid('rollback revision');
 const sets=c.list('ReplicaSet',namespace).filter(r=>owns(d,r)&&rev(r)>0);
 const target=revision===undefined?sets.filter(r=>!sameTemplate(d,r)).sort((a,b)=>rev(b)-rev(a))[0]:sets.find(r=>rev(r)===revision);
 if(!target)throw new EngineError('NotFound','rollout revision not found');
 if(sameTemplate(d,target))return d;
 return c.replace({...d,spec:{...d.spec,template:originalTemplate(target)}})
}
