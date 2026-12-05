import {parseAllDocuments,visit,isAlias,isNode} from 'yaml';
import type {CommandResult,Resource} from './vendor/packages/contracts/index.js';
export const engineCommit='c08cfcf4de3cfb88d4f16b7960fc8866875f17ad';
export const fixtureVersion='kubelearn-demo-v1';
export const enabled=(flag:unknown)=>flag==='true';
export type WatchEvent={type:string;stdout:string;revision:string};
export type WatchStart={ok:true;initial:string}|{ok:false;error:string};
export interface Provider {startWatch?(id:string,command:string,notify:(event:WatchEvent)=>void):Promise<WatchStart>;stopWatch?(id:string):Promise<void>;requestIngress?(request:import('./vendor/packages/contracts/index.js').IngressRequest):Promise<import('./vendor/packages/contracts/index.js').IngressResult>;resolveDNS?(query:import('./vendor/packages/contracts/index.js').DNSQuery):Promise<import('./vendor/packages/contracts/index.js').DNSResult>;connect?(request:import('./vendor/packages/contracts/index.js').VirtualRequest):Promise<import('./vendor/packages/contracts/index.js').VirtualConnectionResult>;execute(command:string,id?:string,stdin?:string):Promise<CommandResult>;inspect():Promise<Resource[]>;advanceTime(ms:number):Promise<void>;snapshot():Promise<unknown>;restore(s:unknown):Promise<void>;dispose():Promise<void>}
export type Factory=()=>Promise<Provider>;
const size=(x:string)=>new TextEncoder().encode(x).length;
const key=(r:Resource)=>r.kind+'/'+(r.metadata.namespace??'')+'/'+r.metadata.name;
export type View={capacity?:Record<string,unknown>;boundVolume?:string;endpoints?:unknown[];key:string;uid?:string;kind:string;name:string;namespace:string;labels:Record<string,string>;spec:Record<string,unknown>;status?:string;owner?:string;node?:string;data?:unknown;ready?:boolean};
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
export function project(resources:Resource[]):View[]{
 const owners=new Map(resources.map(r=>[r.metadata.uid,key(r)]));
 return resources.map(r=>{
  const s=r.status??{},spec=structuredClone(r.spec??{}),owner=r.metadata.ownerReferences?.find(o=>o.controller===true);
  const waits=(Array.isArray(s.containerStatuses)?s.containerStatuses:[]).map(x=>obj(obj(obj(x).state).waiting).reason).filter(x=>typeof x==='string');
  const ready=(Array.isArray(s.conditions)?s.conditions.map(obj):[]).find(c=>c.type==='Ready');
  const status=r.kind==='Node'?(ready?.status==='True'?'Ready':ready?.status==='False'?'NotReady':undefined):r.kind==='Pod'?(waits[0]??s.phase):s.phase;
  return {key:key(r),uid:r.metadata.uid,kind:r.kind,name:r.metadata.name,namespace:r.metadata.namespace??'',labels:{...r.metadata.labels},spec,status:typeof status==='string'?status:undefined,owner:owner?owners.get(owner.uid):undefined,node:typeof spec.nodeName==='string'?spec.nodeName:undefined,data:structuredClone(r.data),capacity:r.kind==='Node'?structuredClone(obj(s.capacity)):undefined,boundVolume:r.kind==='PersistentVolumeClaim'&&typeof spec.volumeName==='string'?spec.volumeName:undefined,endpoints:r.kind==='EndpointSlice'&&Array.isArray(r.endpoints)?structuredClone(r.endpoints):undefined,ready:ready?ready.status==='True':undefined};
 });
}
// Only the observed, ready Pod targets of the named Service's EndpointSlices.
export function endpointPods(state:View[],service:View):View[]{
 if(service.kind!=='Service')return [];
 const targets=new Set<string>();
 for(const slice of state){
  if(slice.kind!=='EndpointSlice'||slice.namespace!==service.namespace||slice.labels['kubernetes.io/service-name']!==service.name)continue;
  for(const raw of slice.endpoints??[]){const ep=obj(raw),ref=obj(ep.targetRef);
   if(obj(ep.conditions).ready===true&&ref.kind==='Pod'&&ref.namespace===service.namespace&&typeof ref.uid==='string')targets.add(ref.uid);
  }
 }
 return state.filter(p=>p.kind==='Pod'&&p.namespace===service.namespace&&p.uid!==undefined&&targets.has(p.uid)&&p.ready===true);
}
// The editor is not stdin for unrelated terminal commands. Explicit CLI stdin remains native.
export const legacyEditorInput=(command:string,editor:string):string|undefined=>/^kubectl (apply|create|delete) -f -$/.test(command.trim())?editor:undefined;
export function diff(before:View[],after:View[]){
 const identity=(r:View)=>r.uid??r.key;
 const a=new Map(before.map(r=>[identity(r),r])),b=new Map(after.map(r=>[identity(r),r]));
 return {added:after.filter(r=>!a.has(identity(r))),removed:before.filter(r=>!b.has(identity(r))),changed:after.flatMap(r=>{const old=a.get(identity(r));return old&&JSON.stringify(old)!==JSON.stringify(r)?[{before:old,after:r}]:[]})};
}
function validate(v:unknown,depth=0):void{
 if(depth>32)throw Error('Manifest nesting limit');
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return;
 if(Array.isArray(v)){for(const i of v)validate(i,depth+1);return}
 if(typeof v!=='object')throw Error('Unsupported manifest value');
 for(const [k,x] of Object.entries(v)){if(['__proto__','constructor','prototype'].includes(k))throw Error('Unsafe manifest key');validate(x,depth+1)}
}
export function manifests(source:string):string[]{
 if(size(source)>16384)throw Error('Manifest exceeds 16 KiB');
 const docs=parseAllDocuments(source,{uniqueKeys:true,strict:true,schema:'core'});
 if(docs.length<1||docs.length>8)throw Error('Manifest document count limit');
 return docs.map(d=>{
  if(d.errors.length||d.warnings.length)throw Error('Invalid YAML: '+(d.errors[0]?.message??d.warnings[0]?.message));
  visit(d,(_key,node)=>{if(isAlias(node)||isNode(node)&&(('anchor' in node&&node.anchor)||node.tag))throw Error('Aliases, anchors and explicit tags are unsupported')});
  const v=d.toJS({maxAliasCount:0});
  if(v===null||typeof v!=='object'||Array.isArray(v))throw Error('Manifest must be a mapping');
  validate(v);const json=JSON.stringify(v);if(size(json)>16384)throw Error('Converted manifest exceeds 16 KiB');return json;
 });
}
export type Result={results:CommandResult[];state:View[];diff:ReturnType<typeof diff>;ok:boolean;text:string;revision:string;virtualTime:number};
const inputsFor=(command:string,stdin?:string)=>(stdin!==undefined&&/^kubectl (apply|create|delete) -f -$/.test(command)?manifests(stdin):[stdin]);
export class Adapter {
 #busy=false;#poisoned=false;#disposed=false;#used=0;#journalBytes=0;#lastId:string|undefined;
 #journal=new Map<string,{command:string;stdin?:string;result:Result}>();
 constructor(private provider:Provider,private factory:Factory){}
 async #exclusive<T>(fn:()=>Promise<T>):Promise<T>{
  if(this.#disposed||this.#poisoned)throw Error('Session unavailable; restart explicitly');
  if(this.#busy)throw Error('Operation already in flight');
  this.#busy=true;try{return await fn()}finally{this.#busy=false}
 }
 async requestIngress(request:import('./vendor/packages/contracts/index.js').IngressRequest){return this.#exclusive(async()=>{if(!this.provider.requestIngress)throw Error('Ingress probe unavailable');return this.provider.requestIngress(request)})}
 async startWatch(id:string,command:string,notify:(event:WatchEvent)=>void){return this.#exclusive(async()=>{if(!this.provider.startWatch)throw Error('Watch transport unavailable');return this.provider.startWatch(id,command,notify)})}
 async stopWatch(id:string){return this.#exclusive(async()=>{if(!this.provider.stopWatch)throw Error('Watch transport unavailable');await this.provider.stopWatch(id)})}
 async resolveDNS(query:import('./vendor/packages/contracts/index.js').DNSQuery){return this.#exclusive(async()=>{if(!this.provider.resolveDNS)throw Error('DNS probe unavailable');return this.provider.resolveDNS(query)})}
 async connect(request:import('./vendor/packages/contracts/index.js').VirtualRequest){return this.#exclusive(async()=>{if(!this.provider.connect)throw Error('Connection probe unavailable');return this.provider.connect(request)})}
 async inspect(){return this.#exclusive(async()=>project(await this.provider.inspect()))}
 async #run(id:string,command:string,stdin?:string):Promise<Result>{
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||!command.trim()||command.length>512||stdin!==undefined&&size(stdin)>16384)throw Error('Invalid operation');
  const prior=this.#journal.get(id);if(prior){if(prior.command!==command||prior.stdin!==stdin)throw Error('Operation ID conflict');if(this.#lastId!==id)throw Error('Stale operation replay; inspect current state');return structuredClone(prior.result)}
  if(this.#journal.size>=100)throw Error('Operation limit; restart explicitly');
  if(this.#journalBytes>=8*1024*1024)throw Error('Adapter journal memory limit; restart explicitly');
  const inputs=inputsFor(command,stdin);
  if(this.#used+inputs.length>128)throw Error('Request journal limit; restart explicitly');
  const before=project(await this.provider.inspect()),results:CommandResult[]=[];
  try{
   for(let i=0;i<inputs.length;i++){
    this.#used++;
    const r=await this.provider.execute(command,id+':'+i,inputs[i]);results.push(r);
    if(r.exitCode!==0)break;
   }
   const state=project(await this.provider.inspect()),last=results.at(-1)!;
   const result:Result={results,state,diff:diff(before,state),ok:results.every(r=>r.exitCode===0),text:results.map(r=>[r.stdout,r.stderr].filter(Boolean).join('\n')).join('\n'),revision:last.revision,virtualTime:last.virtualTime};
   this.#journal.set(id,{command,stdin,result:structuredClone(result)});this.#journalBytes+=size(JSON.stringify({command,stdin,result}));this.#lastId=id;return result;
  }catch(err){this.#poisoned=true;throw new Error('Uncertain operation outcome; restart explicitly',{cause:err})}
 }
 async execute(id:string,command:string,stdin?:string){return this.#exclusive(()=>this.#run(id,command,stdin))}
 async advanceTime(ms:number){return this.#exclusive(async()=>{if(!Number.isSafeInteger(ms)||ms<0||ms>12000)throw Error('Virtual time limit');try{await this.provider.advanceTime(ms);this.#lastId=undefined;return project(await this.provider.inspect())}catch(e){this.#poisoned=true;throw e}})}
 async preview(command:string,stdin?:string){return this.#exclusive(async()=>{
  if(!command.trim()||command.length>512||stdin!==undefined&&size(stdin)>16384)throw Error('Invalid operation');
  const inputs=inputsFor(command,stdin),snapshot=await this.provider.snapshot(),clone=await this.factory();
  try{
   await clone.restore(snapshot);
   const before=project(await clone.inspect()),results:CommandResult[]=[];
   for(const input of inputs){const r=await clone.execute(command,undefined,input);results.push(r);if(r.exitCode!==0)break}
   const state=project(await clone.inspect());return {results,state,diff:diff(before,state),ok:results.every(r=>r.exitCode===0)};
  }finally{await clone.dispose()}
 })}
 // Explicit restart discards the old session, including uncertain commands. No automatic replay.
 async restart(){
  if(this.#disposed||this.#busy)throw Error('Session unavailable or busy');
  this.#busy=true;this.#poisoned=true;
  try{await this.provider.dispose();this.provider=await this.factory();this.#journal.clear();this.#used=0;this.#journalBytes=0;this.#lastId=undefined;const state=project(await this.provider.inspect());this.#poisoned=false;return state}finally{this.#busy=false}
 }
 async dispose(){if(this.#busy)throw Error('Operation already in flight');if(this.#disposed)return;this.#disposed=true;await this.provider.dispose()}
}
