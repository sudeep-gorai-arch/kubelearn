// Bounded Job reconciliation. Non-indexed fixed-completion subset; terminal Pods retained.
import {EngineError} from './index.js';
import type {Cluster,StoredResource} from './index.js';
import type {Metadata} from '../contracts/index.js';
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const epoch=Date.UTC(2025,0,1);
const maxTime=253402300799999-epoch;
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
const allowed=new Set(['parallelism','completions','backoffLimit','template']);
const terminal=(p:StoredResource)=>p.status?.phase==='Succeeded'||p.status?.phase==='Failed';
const owns=(job:StoredResource,p:StoredResource)=>p.metadata.namespace===job.metadata.namespace&&p.metadata.ownerReferences?.some(o=>o.controller===true&&o.apiVersion==='batch/v1'&&o.kind==='Job'&&o.uid===job.metadata.uid&&o.name===job.metadata.name);
const retryDelay=(failed:number)=>Math.min(360000,10000*2**Math.min(Math.max(0,failed-1),6));
type Counted={uid:string;phase:'Succeeded'|'Failed'};
export const JOB_RETRY_TASK='kubesim/job-retry-v1';
export function isJobRetryPayload(v:unknown):v is {uid:string}{return record(v)&&Object.keys(v).length===1&&typeof v.uid==='string'&&/^[0-9a-f]{32}$/.test(v.uid)}
export function validateJobStatus(status:Record<string,unknown>){
 const ledger=status.kubesimCounted;
 if(ledger!==undefined){
  if(!Array.isArray(ledger)||ledger.length>256||ledger.some(e=>!record(e)||typeof e.uid!=='string'||!/^[0-9a-f]{32}$/.test(e.uid)||(e.phase!=='Succeeded'&&e.phase!=='Failed'))||new Set(ledger.map(e=>e.uid)).size!==ledger.length)throw new EngineError('Invalid','job completion ledger');
 }
 if(status.kubesimRetryAt!==undefined&&(!Number.isSafeInteger(status.kubesimRetryAt)||Number(status.kubesimRetryAt)<0||Number(status.kubesimRetryAt)>maxTime))throw new EngineError('Invalid','job retry deadline')
}
const template=(j:StoredResource)=>j.spec!.template as {metadata:Record<string,unknown>;spec:Record<string,unknown>};
function supported(j:StoredResource){
 const t=template(j);
 return Object.keys(j.spec!).every(k=>allowed.has(k))&&j.spec!.completions!==undefined&&Object.keys(t).every(k=>k==='metadata'||k==='spec')&&Object.keys(t.metadata).every(k=>k==='labels'||k==='annotations')&&(t.metadata.annotations===undefined||record(t.metadata.annotations)&&Object.values(t.metadata.annotations).every(v=>typeof v==='string'))
}
function update(c:Cluster,j:StoredResource,status:Record<string,unknown>,consume:()=>void){
 if(JSON.stringify(status)===JSON.stringify(j.status))return false;
 consume();c.updateStatus('Job',j.metadata.name,status,j.metadata.resourceVersion,j.metadata.namespace);return true
}
function createPod(c:Cluster,j:StoredResource,pods:StoredResource[],consume:()=>void){
 const t=template(j),prefix=j.metadata.name.replace(/\./g,'-').slice(0,32).replace(/-+$/,'');
 const names=new Set(pods.map(p=>p.metadata.name));let name=prefix+'-job-'+c.revision;
 for(let i=0;names.has(name);i++){if(i>=256)throw new EngineError('LimitExceeded','job name collisions');name=prefix+'-job-'+c.revision+'-'+i}
 const metadata:Metadata={name,namespace:j.metadata.namespace,labels:{...(t.metadata.labels as Record<string,string>??{}),'batch.kubernetes.io/job-name':j.metadata.name.slice(0,63).replace(/[^a-zA-Z0-9]$/,''),'batch.kubernetes.io/controller-uid':j.metadata.uid},ownerReferences:[{apiVersion:'batch/v1',kind:'Job',name:j.metadata.name,uid:j.metadata.uid,controller:true,blockOwnerDeletion:true}]};
 if(t.metadata.annotations!==undefined)metadata.annotations=clone(t.metadata.annotations as Record<string,string>);
 consume();c.create({apiVersion:'v1',kind:'Pod',metadata,spec:clone(t.spec)})
}
export function reconcileJobStep(c:Cluster,consume:()=>void):boolean{
 const jobs=c.list('Job'),pods=c.list('Pod');
 for(const p of pods){const ref=p.metadata.ownerReferences?.find(o=>o.controller===true&&o.kind==='Job'&&o.apiVersion==='batch/v1');if(ref&&!jobs.some(j=>owns(j,p))){consume();c.delete('Pod',p.metadata.name,p.metadata.namespace);return true}}
 for(const j of jobs){
  const children=pods.filter(p=>owns(j,p)),active=children.filter(p=>!terminal(p)),old=j.status??{};
  const priorTerminal=Array.isArray(old.conditions)?old.conditions.find(q=>record(q)&&q.status==='True'&&(q.type==='Complete'||q.type==='Failed')):undefined;
  if(priorTerminal){
   if(active.length){consume();c.delete('Pod',active[0].metadata.name,active[0].metadata.namespace);return true}
   if(old.active!==0)return update(c,j,{...old,active:0},consume);
   continue
  }
  if(!supported(j)){if(update(c,j,{active:active.length,conditions:[{type:'UnsupportedSimulation',status:'True',reason:'UnsupportedJobSpec'}]},consume))return true;continue}
  const ledger=clone((old.kubesimCounted??[]) as Counted[]),known=new Set(ledger.map(e=>e.uid));
  let newFailure=false;
  for(const p of children.filter(terminal))if(!known.has(p.metadata.uid)){
   ledger.push({uid:p.metadata.uid,phase:p.status!.phase as Counted['phase']});known.add(p.metadata.uid);if(p.status!.phase==='Failed')newFailure=true
  }
  if(ledger.length>256)throw new EngineError('LimitExceeded','job completion ledger');
  const failed=ledger.filter(e=>e.phase==='Failed').length,succeeded=ledger.length-failed;
  const spec=j.spec!,limit=Number(spec.backoffLimit),completions=Number(spec.completions),parallelism=Number(spec.parallelism);
  const restarts=active.reduce((sum,p)=>sum+(Array.isArray(p.status?.containerStatuses)?p.status.containerStatuses.reduce((n,s)=>n+(record(s)&&Number.isSafeInteger(s.restartCount)?Number(s.restartCount):0),0):0),0);
  const exceeded=failed>limit||template(j).spec.restartPolicy==='OnFailure'&&restarts>0&&restarts>=limit;
  const complete=succeeded>=completions;
  const status:Record<string,unknown>={active:active.length,succeeded,failed,kubesimCounted:ledger};
  if(exceeded||complete){status.conditions=[{type:exceeded?'Failed':'Complete',status:'True',reason:exceeded?'BackoffLimitExceeded':'CompletionsReached'}];return update(c,j,status,consume)}
  const retryAt=newFailure?Math.min(maxTime,c.virtualTime+retryDelay(failed)):Number(old.kubesimRetryAt??0);
  if(retryAt>c.virtualTime)status.kubesimRetryAt=retryAt;
  if(update(c,j,status,consume))return true;
  const want=Math.min(parallelism,Math.max(0,completions-succeeded));
  if(active.length>want){consume();c.delete('Pod',active[active.length-1].metadata.name,j.metadata.namespace);return true}
  if(active.length<want&&retryAt<=c.virtualTime){createPod(c,j,pods.filter(p=>p.metadata.namespace===j.metadata.namespace),consume);return true}
 }
 return false
}
