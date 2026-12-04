// Deterministic, closed-world workload fixtures; never executes a container or host command.
import {EngineError} from './index.js';
import type {Cluster,StoredResource} from './index.js';
import type {NodeResources} from '../contracts/index.js';
export const POD_LIFECYCLE_TASK='kubesim/pod-lifecycle-v1';
const epoch=Date.UTC(2025,0,1);
const iso=(ms:number)=>new Date(epoch+ms).toISOString();
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const invalid=(message:string):never=>{throw new EngineError('Invalid',message)};
type ResourceKey='cpu'|'memory'|'pods';
const keys:ResourceKey[]=['cpu','memory','pods'];
// Intentionally narrow exact quantity subset; no floating-point scheduling arithmetic.
export function quantity(value:unknown,kind:ResourceKey):number{
 if(typeof value!=='string'||value.length>32)invalid('resource quantity must be a string');
 const text=value as string;
 let n:number;
 if(kind==='cpu'){
  if(/^\d+m$/.test(text))n=Number(text.slice(0,-1));
  else if(/^\d+(?:\.\d{1,3})?$/.test(text)){const [whole,fraction='']=text.split('.');n=Number(whole)*1000+Number(fraction.padEnd(3,'0'))}
  else return invalid('unsupported CPU quantity')
 }else if(kind==='memory'){
  const m=/^(\d+)(Ki|Mi|Gi|Ti)?$/.exec(text);
  if(!m)return invalid('unsupported memory quantity');
  const units:Record<string,number>={Ki:1024,Mi:1024**2,Gi:1024**3,Ti:1024**4};
  n=Number(m[1])*(m[2]?units[m[2]]:1)
 }else{
  if(!/^\d+$/.test(text))return invalid('unsupported pod count');n=Number(text)
 }
 if(!Number.isSafeInteger(n)||n<0)return invalid('resource quantity out of range');
 return n
}
function resourceMap(value:unknown):Record<ResourceKey,number>{
 if(!obj(value))return invalid('node resources must be an object');
 if(Object.keys(value).some(k=>!keys.includes(k as ResourceKey)))return invalid('unsupported node resource');
 return {cpu:quantity(value.cpu,'cpu'),memory:quantity(value.memory,'memory'),pods:quantity(value.pods,'pods')}
}
export function validateNodeStatus(status:Record<string,unknown>){
 if(status.capacity!==undefined||status.allocatable!==undefined){
  const cap=resourceMap(status.capacity),alloc=resourceMap(status.allocatable);
  for(const k of keys)if(alloc[k]>cap[k])invalid('allocatable exceeds capacity: '+k)
 }
 if(status.conditions!==undefined){
  if(!Array.isArray(status.conditions))return invalid('node conditions must be an array');
  const seen=new Set<string>();
  for(const c of status.conditions){
   if(!obj(c)||typeof c.type!=='string'||!c.type||seen.has(c.type)||(typeof c.status!=='string'||!['True','False','Unknown'].includes(c.status)))return invalid('invalid node condition');
   seen.add(c.type)
  }
 }
}
export function learningNodeStatus(capacity:NodeResources={cpu:'4',memory:'8Gi',pods:'110'},allocatable:NodeResources=capacity,ready=true):Record<string,unknown>{
 const result={capacity:{...capacity},allocatable:{...allocatable},conditions:[{type:'Ready',status:ready?'True':'False'}]};
 validateNodeStatus(result);return result
}
type Fixture={name:string;image:string;mode:'service'|'exit'|'pull';exitCode:number;output:string;duration?:number};
type TaskPayload={name:string;namespace:string;uid:string};
const supportedPodFields=new Set(['containers','restartPolicy','nodeName','nodeSelector','tolerations','schedulerName','volumes','serviceAccountName','automountServiceAccountToken']);
const supportedContainerFields=new Set(['name','image','imagePullPolicy','command','args','resources','ports','volumeMounts']);
const exact=(v:unknown,expected:string)=>Array.isArray(v)&&v.length===1&&v[0]===expected;
function fixtures(pod:StoredResource):Fixture[]|undefined{
 const spec=pod.spec!;
 if(Object.keys(spec).some(k=>!supportedPodFields.has(k)))return undefined;
 const rows:Fixture[]=[];
 for(const c of spec.containers as Record<string,unknown>[]){
  if(Object.keys(c).some(k=>!supportedContainerFields.has(k))||c.imagePullPolicy==='Never'||(c.args!==undefined&&(!Array.isArray(c.args)||c.args.length)))return undefined;
  if(c.resources!==undefined){
   if(!obj(c.resources)||Object.keys(c.resources).some(k=>k!=='requests'&&k!=='limits'))return undefined;
   for(const group of Object.values(c.resources)){
    if(!obj(group)||Object.keys(group).some(k=>k!=='cpu'&&k!=='memory'))return undefined;
    for(const [k,v] of Object.entries(group))try{quantity(v,k as 'cpu'|'memory')}catch{return undefined}
   }
  }
  const name=String(c.name),image=String(c.image);
  if(image==='nginx:kubesim-missing'&&(c.command===undefined||Array.isArray(c.command)&&!c.command.length))rows.push({name,image,mode:'pull',exitCode:0,output:''});
  else if((image==='nginx:1.27'||image==='nginx:1.28')&&(c.command===undefined||Array.isArray(c.command)&&!c.command.length))rows.push({name,image,mode:'service',exitCode:0,output:'[simulated] nginx started\n[simulated] configuration loaded\n[simulated] worker process initialized\n[simulated] HTTP listener ready\n'});
  else if(image==='busybox:1.36'&&Array.isArray(c.command)&&c.command.length===2&&c.command[0]==='sleep'&&['600','3600'].includes(String(c.command[1]))&&typeof c.command[1]==='string')rows.push({name,image,mode:'exit',exitCode:0,output:'',duration:Number(c.command[1])*1000});
  else if(image==='busybox:1.36'&&(exact(c.command,'true')||exact(c.command,'false')))rows.push({name,image,mode:'exit',exitCode:exact(c.command,'true')?0:1,output:''});
  else if(image==='busybox:1.36'&&Array.isArray(c.command)&&c.command.length===2&&c.command[0]==='echo'&&typeof c.command[1]==='string'&&c.command[1].length<=1024&&!c.command[1].startsWith('-')&&!/[\\\x00-\x1f\x7f]/.test(c.command[1]))rows.push({name,image,mode:'exit',exitCode:0,output:c.command[1]+'\n'});
  else return undefined
 }
 return rows
}
const conditions=(ready:boolean)=>[
 {type:'PodScheduled',status:'True'},
 {type:'Initialized',status:'True'},
 {type:'ContainersReady',status:ready?'True':'False'},
 {type:'Ready',status:ready?'True':'False'}
];
function waiting(pod:StoredResource,reason:string,scheduled:boolean):Record<string,unknown>{
 const containers=pod.spec!.containers as Record<string,unknown>[];
 return {phase:'Pending',reason,conditions:[{type:'PodScheduled',status:scheduled?'True':'False'},{type:'Ready',status:'False'}],
 containerStatuses:containers.map(c=>({name:c.name,image:c.image,ready:false,started:false,restartCount:0,state:{waiting:{reason}}}))}
}
function nodeReady(node:StoredResource|undefined):boolean{
 return !!node&&Array.isArray(node.status?.conditions)&&node.status.conditions.some(c=>obj(c)&&c.type==='Ready'&&c.status==='True')
}
type Termination={exitCode:number;reason:string;startedAt:string;finishedAt:string};
type ContainerState={waiting?:{reason:string};running?:{startedAt:string};terminated?:Termination};
type TimedContainer={status:{name:string;image:string;restartCount:number;ready:boolean;started:boolean;state:ContainerState;lastState?:{terminated:Termination}};startedOnce:boolean;next:number|null};
const backoff=(attempt:number)=>Math.min(300000,10000*2**Math.min(attempt,5));
// At most six initial exponential intervals, then arithmetic on capped intervals.
function cycleAt(elapsed:number,first:number,run:number){
 let n=0,at=first;
 while(n<6&&elapsed>=at+run+backoff(n)){at+=run+backoff(n);n++}
 if(n===6&&elapsed>=at){const cycles=Math.floor((elapsed-at)/(run+300000));n+=cycles;at+=cycles*(run+300000)}
 return {n,at}
}
function containerAt(c:Fixture,policy:string,start:number,elapsed:number):TimedContainer{
 const base={name:c.name,image:c.image,restartCount:0,ready:false,started:false};
 const duration=c.duration??1000;
 const term=(at:number):Termination=>({exitCode:c.exitCode,reason:c.exitCode===0?'Completed':'Error',startedAt:iso(start+at),finishedAt:iso(start+at+duration)});
 if(elapsed<1000)return {status:{...base,state:{waiting:{reason:'ContainerCreating'}}},startedOnce:false,next:1000};
 if(c.mode==='pull'){
  const {n,at}=cycleAt(elapsed,1000,1000);
  const error=elapsed<at+1000;
  return {status:{...base,state:{waiting:{reason:error?'ErrImagePull':'ImagePullBackOff'}}},startedOnce:false,next:error?at+1000:at+1000+backoff(n)}
 }
 const restart=c.mode==='exit'&&(policy==='Always'||policy==='OnFailure'&&c.exitCode!==0);
 const {n,at}=restart?cycleAt(elapsed,1000,duration):{n:0,at:1000};
 const previous=n>0?{terminated:term(at-duration-backoff(n-1))}:undefined;
 const common={...base,restartCount:n,...(previous?{lastState:previous}:{})};
 if(c.mode==='exit'&&elapsed>=at+duration){
  const ended=term(at);
  if(restart)return {status:{...common,state:{waiting:{reason:'CrashLoopBackOff'}},lastState:{terminated:ended}},startedOnce:true,next:at+duration+backoff(n)};
  return {status:{...common,state:{terminated:ended}},startedOnce:true,next:null}
 }
 const isReady=elapsed>=at+500;
 return {status:{...common,ready:isReady,started:true,state:{running:{startedAt:iso(start+at)}}},startedOnce:true,next:!isReady?at+500:c.mode==='exit'?at+duration:null}
}
// Known process listeners only: containerPort is metadata, not a listener declaration.
export function networkFixture(pod:StoredResource):{running:boolean;http:boolean}{
 const rows=fixtures(pod),statuses=pod.status?.containerStatuses;
 if(!rows||pod.status?.phase!=='Running'||!Array.isArray(statuses))return {running:false,http:false};
 const running=rows.filter(c=>statuses.some(s=>obj(s)&&s.name===c.name&&s.image===c.image&&obj(s.state)&&obj(s.state.running)));
 return {running:running.length>0,http:running.some(c=>c.mode==='service')};
}
// Explicit diagnostic tool capabilities, not a general-purpose container filesystem or shell.
export function diagnosticFixture(pod:StoredResource,container?:string):'busybox'|'nginx'{
 const rows=fixtures(pod);
 if(!rows)throw new EngineError('Unsupported','container diagnostic fixture unsupported');
 const fixture=rows.find(c=>c.name===(container??rows[0]?.name));
 if(!fixture)throw new EngineError('NotFound','container not found');
 const statuses=pod.status?.containerStatuses;
 const status=Array.isArray(statuses)?statuses.find(s=>obj(s)&&s.name===fixture.name&&s.image===fixture.image):undefined;
 if(pod.status?.phase!=='Running'||!obj(status)||!obj(status.state)||!obj(status.state.running))throw new EngineError('Invalid','SourceNotRunning: container is not running');
 if(fixture.image==='busybox:1.36'&&fixture.duration!==undefined)return 'busybox';
 if(fixture.mode==='service')return 'nginx';
 throw new EngineError('Unsupported','container diagnostic toolset unsupported');
}
// Logs are deterministic fixture stdout for current/previous container only, not host output.
export function containerLogs(pod:StoredResource,container?:string,previous=false):string{
 const rows=fixtures(pod);
 if(!rows)throw new EngineError('Unsupported','container log fixture unsupported');
 if(container===undefined&&rows.length!==1)throw new EngineError('Invalid','container name required');
 const fixture=rows.find(c=>c.name===(container??rows[0].name));
 if(!fixture)throw new EngineError('NotFound','container not found');
 const statuses=pod.status?.containerStatuses;
 const status=Array.isArray(statuses)?statuses.find(s=>obj(s)&&s.name===fixture.name):undefined;
 if(!obj(status)||!obj(status.state))throw new EngineError('Invalid','container has not started');
 if(previous){if(!obj(status.lastState)||!obj(status.lastState.terminated))throw new EngineError('NotFound','previous terminated container not found')}
 else if(!status.state.running&&!status.state.terminated&&!(obj(status.lastState)&&obj(status.lastState.terminated)))throw new EngineError('Invalid','container has not started');
 return fixture.output
}

export type LifecyclePlan={status:Record<string,unknown>;nextDelay:number|null};
function planPodState(cluster:Cluster,pod:StoredResource):LifecyclePlan|undefined{
 const spec=pod.spec!,old=pod.status??{};
 if(typeof spec.nodeName!=='string')return undefined;
 if(old.phase==='Succeeded'||old.phase==='Failed')return undefined;
 // A previously hand-written Running status is not claimed as a managed fixture.
 if(old.phase==='Running'&&typeof old.startTime!=='string')return undefined;
 const node=cluster.list('Node').find(n=>n.metadata.name===spec.nodeName);
 if(!nodeReady(node)){
  // Node loss after Running is deliberately left to a future node-failure model.
  if(old.phase==='Running')return undefined;
  return {status:waiting(pod,node?'NodeNotReady':'NodeNotFound',true),nextDelay:null}
 }
 const account=cluster.serviceAccountProblem(pod);if(account&&old.phase!=='Running')return {status:waiting(pod,'ServiceAccountNotFound',true),nextDelay:null};
 const storage=cluster.storageProblem(pod,spec.nodeName);if(storage)return {status:waiting(pod,'FailedMount',true),nextDelay:null};
 const rows=fixtures(pod);
 if(!rows)return {status:waiting(pod,'UnsupportedSimulation',true),nextDelay:null};
 const previous=typeof old.startTime==='string'?Date.parse(old.startTime)-epoch:NaN;
 const start=Number.isSafeInteger(previous)&&previous>=0&&previous<=cluster.virtualTime?previous:cluster.virtualTime;
 const elapsed=cluster.virtualTime-start;
 const statusRows=rows.map(c=>containerAt(c,String(spec.restartPolicy),start,elapsed));
 const allExited=statusRows.every(c=>'terminated' in c.status.state);
 const anyStarted=statusRows.some(c=>c.startedOnce);
 const phase=allExited?(rows.some(c=>c.exitCode!==0)?'Failed':'Succeeded'):anyStarted?'Running':'Pending';
 const ready=phase==='Running'&&statusRows.every(c=>c.status.ready);
 const status:Record<string,unknown>={phase,startTime:iso(start),conditions:conditions(ready),containerStatuses:statusRows.map(c=>c.status)};
 if(phase==='Pending')status.reason=statusRows.find(c=>'waiting' in c.status.state)?.status.state.waiting?.reason??'ContainerCreating';
 if(allExited)status.reason=phase==='Succeeded'?'Completed':'Error';
 const deadlines=statusRows.flatMap(c=>c.next===null?[]:[c.next]);
 return {status,nextDelay:deadlines.length?Math.min(...deadlines)-elapsed:null}
}
export function planPod(cluster:Cluster,pod:StoredResource):LifecyclePlan|undefined{
 const plan=planPodState(cluster,pod);return plan?{...plan,status:cluster.podNetworkStatus(pod,plan.status)}:undefined;
}
export function lifecyclePayload(pod:StoredResource):TaskPayload{return {name:pod.metadata.name,namespace:pod.metadata.namespace!,uid:pod.metadata.uid}}
export function isLifecyclePayload(v:unknown):v is TaskPayload{
 return obj(v)&&typeof v.name==='string'&&typeof v.namespace==='string'&&typeof v.uid==='string'&&/^[0-9a-f]{32}$/.test(v.uid)
}
export function runPodLifecycle(cluster:Cluster,payload:unknown){
 if(!isLifecyclePayload(payload))invalid('invalid lifecycle task');
 const p=payload as TaskPayload;
 const pod=cluster.list('Pod',p.namespace).find(o=>o.metadata.name===p.name&&o.metadata.uid===p.uid);
 if(!pod)return; // Deleted/recreated name must not receive stale work.
 const plan=planPod(cluster,pod);if(!plan)return;
 if(JSON.stringify(pod.status)!==JSON.stringify(plan.status))cluster.updateStatus('Pod',p.name,plan.status,pod.metadata.resourceVersion,p.namespace);
 if(plan.nextDelay!==null)cluster.schedule(POD_LIFECYCLE_TASK,plan.nextDelay,p)
}
