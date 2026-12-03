import {reconcileJobStep,validateJobStatus,JOB_RETRY_TASK,isJobRetryPayload} from './jobs.js';
import {reconcileReplicaStep,validateReplicaOptions,rolloutHistory,rollbackDeployment} from './replicas.js';
export {rolloutHistory,rollbackDeployment} from './replicas.js';
import {reconcileScheduling,validateTaints,validateTolerations} from './scheduler.js';
import {POD_LIFECYCLE_TASK,planPod,lifecyclePayload,isLifecyclePayload,runPodLifecycle,validateNodeStatus,containerLogs,networkFixture,diagnosticFixture} from './lifecycle.js';
export {learningNodeStatus,quantity} from './lifecycle.js';
import type {Resource,Metadata,ResourceEvent,ControllerFailure,ResourceDiscovery,DNSQuery,DNSResult,VirtualRequest,VirtualConnectionResult,NetworkFailure,VirtualBackend,IngressRequest,IngressResult,IngressMatch,AuthorizationQuery,AuthorizationResult} from '../contracts/index.js';
export interface Limits {objects:number;objectBytes:number;totalBytes:number;events:number;queue:number;steps:number;snapshotBytes:number}
type CoreResource=Resource & {metadata:Metadata;data?:Record<string,string>;binaryData?:Record<string,string>;stringData?:Record<string,string>;immutable?:boolean};
export type StoredResource=CoreResource & {metadata:{uid:string;resourceVersion:string;creationTimestamp:string}};
export interface RetryPolicy {maxAttempts:number;initialDelayMs:number}
export interface ControllerContext {attempt:number;maxAttempts:number;taskId:number}
export type {ControllerFailure} from '../contracts/index.js';
type Task={name:string;due:number;sequence:number;payload:unknown;attempt:number;retry:RetryPolicy};
type Handler=(cluster:Cluster,payload:unknown,context:ControllerContext)=>void;
const defaultRetry:RetryPolicy={maxAttempts:3,initialDelayMs:100};
const validRetry=(r:RetryPolicy)=>r&&Number.isSafeInteger(r.maxAttempts)&&r.maxAttempts>=1&&r.maxAttempts<=5&&Number.isSafeInteger(r.initialDelayMs)&&r.initialDelayMs>=1&&r.initialDelayMs<=60000;
export interface Snapshot {schema:1;profile:string;checksum:string;seed:number;limits:Limits;rng:number;revision:number;sequence:number;time:number;objects:StoredResource[];events:ResourceEvent[];queue:Task[];controllerFailures:ControllerFailure[]}
// Platform-neutral deterministic foundation. No host I/O.
export class EngineError extends Error {
  readonly reason:string;
  constructor(reason:string,message:string){super(message);this.name='EngineError';this.reason=reason}
}
function fail(r:string,m:string):never{throw new EngineError(r,m)}
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
const defaults=Object.freeze({objects:256,objectBytes:65536,totalBytes:4194304,events:256,queue:256,steps:1024,snapshotBytes:8388608});
const bytes=(x:unknown)=>new TextEncoder().encode(JSON.stringify(x)).length;
// Preflight JSON-shaped input before allocating serialized copies.
export function assertJson(value:unknown,maxBytes:number):void{
  const active=new WeakSet<object>();let units=0,nodes=0;
  function charge(n:number){units+=n;if(units>maxBytes)fail('LimitExceeded','JSON size')}
  function visit(v:unknown,depth:number):void{
    if(depth>64||++nodes>Math.min(200000,maxBytes))fail('LimitExceeded','JSON complexity');
    charge(1);
    if(v===null||typeof v==='boolean')return;
    if(typeof v==='string'){charge(v.length);return}
    if(typeof v==='number'){if(!Number.isFinite(v))fail('Invalid','nonfinite JSON number');return}
    if(typeof v!=='object')fail('Invalid','non-JSON value');
    if(active.has(v))fail('Invalid','cyclic JSON');
    const proto=Object.getPrototypeOf(v);
    if(Array.isArray(v)){if(proto!==Array.prototype)fail('Invalid','nonstandard array');if(v.length>maxBytes)fail('LimitExceeded','JSON array length')}
    else if(proto!==Object.prototype&&proto!==null)fail('Invalid','non-plain JSON object');
    // JSON.stringify invokes even non-enumerable toJSON hooks; reject hidden properties.
    for(const k of Reflect.ownKeys(v)){if(Array.isArray(v)&&k==='length')continue;const d=Object.getOwnPropertyDescriptor(v,k);if(typeof k!=='string'||!d?.enumerable||!('value' in d))fail('Invalid','hidden or accessor JSON property')}
    active.add(v);
    if(Array.isArray(v)){
      for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value' in d))fail('Invalid','sparse or accessor array');visit(d.value,depth+1)}
      if(Object.keys(v).length!==v.length)fail('Invalid','extra array keys')
    }else{
      for(const k of Object.keys(v)){charge(k.length);const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value' in d))fail('Invalid','JSON accessor');visit(d.value,depth+1)}
    }
    active.delete(v)
  }
  visit(value,0);if(bytes(value)>maxBytes)fail('LimitExceeded','JSON bytes')
}
// Deterministic corruption detector, not authentication. No external I/O.
export const snapshotChecksum=(x:unknown)=>{let h=2166136261;for(const b of new TextEncoder().encode(JSON.stringify(x)))h=Math.imul(h^b,16777619);return (h>>>0).toString(16).padStart(8,'0')};
const legacyProfile='kubernetes-v1.34-core';
const workloadProfile='kubernetes-v1.34-workloads';
const lifecycleProfile='kubernetes-v1.34-lifecycle';
const schedulerProfile='kubernetes-v1.34-scheduler';
const replicaProfile='kubernetes-v1.34-replicas';
const jobsProfile='kubernetes-v1.34-jobs';
const servicesProfile='kubernetes-v1.34-services';
const endpointsProfile='kubernetes-v1.34-endpoints';
const ingressProfile='kubernetes-v1.34-ingress';
const policyProfile='kubernetes-v1.34-networkpolicy';
const storageProfile='kubernetes-v1.34-storage';
const profile='kubernetes-v1.34-rbac';
const dnsLabel=(x:unknown):x is string=>typeof x==='string'&&x.length<=63&&/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(x);
const nameOK=(x:unknown):x is string=>typeof x==='string'&&x.length<=253&&x.split('.').every(dnsLabel);
const labelPart=(x:unknown):x is string=>typeof x==='string'&&x.length<=63&&/^[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?$/.test(x);
const qualified=(x:string)=>{const p=x.split('/');return p.length===1?labelPart(p[0]):p.length===2&&nameOK(p[0])&&labelPart(p[1])};
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const stringMap=(x:unknown):x is Record<string,string>=>record(x)&&Object.values(x).every(v=>typeof v==='string');
const equalMap=(a:Record<string,string>={},b:Record<string,string>={})=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
const base64=(s:string)=>{const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';const b=new TextEncoder().encode(s);let out='';for(let i=0;i<b.length;i+=3){const n=(b[i]<<16)|((b[i+1]??0)<<8)|(b[i+2]??0);out+=alphabet[n>>>18]+alphabet[(n>>>12)&63]+(i+1<b.length?alphabet[(n>>>6)&63]:'=')+(i+2<b.length?alphabet[n&63]:'=')}return out};
const normalizeSecret=(o:CoreResource)=>{if(o.kind==='Secret'&&o.stringData!==undefined){o.data={...o.data,...Object.fromEntries(Object.entries(o.stringData).map(([k,v])=>[k,base64(v)]))};delete o.stringData}};
const discovery:ResourceDiscovery[]=[
  {apiVersion:'v1',kind:'Namespace',name:'namespaces',shortNames:['ns'],namespaced:false,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'ConfigMap',name:'configmaps',shortNames:['cm'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'Secret',name:'secrets',shortNames:[],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'Node',name:'nodes',shortNames:['no'],namespaced:false,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'Pod',name:'pods',shortNames:['po'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'apps/v1',kind:'Deployment',name:'deployments',shortNames:['deploy'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'apps/v1',kind:'ReplicaSet',name:'replicasets',shortNames:['rs'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'batch/v1',kind:'Job',name:'jobs',shortNames:[],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'Service',name:'services',shortNames:['svc'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'discovery.k8s.io/v1',kind:'EndpointSlice',name:'endpointslices',shortNames:[],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'networking.k8s.io/v1',kind:'Ingress',name:'ingresses',shortNames:['ing'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'networking.k8s.io/v1',kind:'NetworkPolicy',name:'networkpolicies',shortNames:['netpol'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'PersistentVolume',name:'persistentvolumes',shortNames:['pv'],namespaced:false,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'PersistentVolumeClaim',name:'persistentvolumeclaims',shortNames:['pvc'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'storage.k8s.io/v1',kind:'StorageClass',name:'storageclasses',shortNames:['sc'],namespaced:false,verbs:['create','delete','get','list','update']},
  {apiVersion:'v1',kind:'ServiceAccount',name:'serviceaccounts',shortNames:['sa'],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'rbac.authorization.k8s.io/v1',kind:'Role',name:'roles',shortNames:[],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'rbac.authorization.k8s.io/v1',kind:'ClusterRole',name:'clusterroles',shortNames:[],namespaced:false,verbs:['create','delete','get','list','update']},
  {apiVersion:'rbac.authorization.k8s.io/v1',kind:'RoleBinding',name:'rolebindings',shortNames:[],namespaced:true,verbs:['create','delete','get','list','update']},
  {apiVersion:'rbac.authorization.k8s.io/v1',kind:'ClusterRoleBinding',name:'clusterrolebindings',shortNames:[],namespaced:false,verbs:['create','delete','get','list','update']}
];
const registry=new Map(discovery.map(d=>[JSON.stringify([d.apiVersion,d.kind]),d]));
const kinds=new Map(discovery.map(d=>[d.kind,d.namespaced]));
const byKind=new Map(discovery.map(d=>[d.kind,d]));
const workloadKinds=new Set(['Node','Pod','Deployment','ReplicaSet','Job']);
const generationKinds=new Set(['Deployment','ReplicaSet','Job']);
const coreKinds=new Set(['Namespace','ConfigMap','Secret']);
const registered=(o:Resource)=>registry.has(JSON.stringify([o.apiVersion,o.kind]));
const sortedJson=(v:unknown):unknown=>Array.isArray(v)?v.map(sortedJson):record(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sortedJson(v[k])])):v;
const equalJson=(a:unknown,b:unknown)=>JSON.stringify(sortedJson(a))===JSON.stringify(sortedJson(b));
const enumValue=(v:unknown,values:string[],field:string)=>{if(typeof v!=='string'||!values.includes(v))fail('Invalid',field)};
const nonnegative=(v:unknown,field:string)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>2147483647)fail('Invalid',field)};
const validLabels=(v:unknown)=>stringMap(v)&&Object.entries(v).every(([k,val])=>qualified(k)&&(val===''||labelPart(val)));
// Virtual IPv4 pools, not the reference cluster CIDRs. Canonical objects own allocations.
const servicePool=Array.from({length:64},(_,i)=>'10.96.0.'+(i+10));
const podPool=Array.from({length:254},(_,i)=>'10.244.0.'+(i+1));
function nextIP(pool:string[],used:Set<unknown>):string{
  const ip=pool.find(x=>!used.has(x));if(!ip)fail('LimitExceeded','virtual IP pool exhausted');return ip;
}
const portNumber=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=65535;
const targetName=(v:unknown):v is string=>typeof v==='string'&&v.length<=15&&/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(v)&&/[a-z]/.test(v)&&!v.includes('--');
const serviceFields=new Set(['type','selector','ports','clusterIP','clusterIPs','ipFamilies','ipFamilyPolicy','sessionAffinity','internalTrafficPolicy']);
function prepareService(o:CoreResource,used:Set<unknown>,old?:StoredResource){
  if(o.kind!=='Service')return;
  if(!dnsLabel(o.metadata.name)||!/^[a-z]/.test(o.metadata.name))fail('Invalid','Service name');
  if(!record(o.spec))fail('Invalid','Service spec required');
  const s=o.spec;
  if(Object.keys(s).some(k=>!serviceFields.has(k)))fail('Unsupported','Service spec field not implemented');
  if(s.type===undefined)s.type='ClusterIP';
  if(s.type!=='ClusterIP')fail('Unsupported','only ClusterIP and headless Services implemented');
  if(s.selector!==undefined&&!validLabels(s.selector))fail('Invalid','Service selector');
  if(s.sessionAffinity===undefined)s.sessionAffinity='None';
  if(s.sessionAffinity!=='None')fail('Unsupported','Service session affinity');
  if(s.ipFamilyPolicy===undefined)s.ipFamilyPolicy='SingleStack';
  if(s.ipFamilyPolicy!=='SingleStack')fail('Unsupported','Service IP family policy');
  if(s.ipFamilies===undefined)s.ipFamilies=['IPv4'];
  if(!equalJson(s.ipFamilies,['IPv4']))fail('Unsupported','only IPv4 Services implemented');
  if(s.internalTrafficPolicy!==undefined&&s.internalTrafficPolicy!=='Cluster')fail('Unsupported','Service traffic policy');
  if(!Array.isArray(s.ports)||!s.ports.length||s.ports.length>64)fail('Unsupported','Service requires at least one port in this profile');
  const names=new Set<string>(),ports=new Set<string>();
  for(const p of s.ports){
    if(!record(p))fail('Invalid','Service port');
    if(Object.keys(p).some(k=>!['name','port','protocol','targetPort'].includes(k)))fail('Unsupported','Service port field not implemented');
    if(!portNumber(p.port))fail('Invalid','Service port number');
    if(p.protocol===undefined)p.protocol='TCP';
    if(p.protocol!=='TCP'&&p.protocol!=='UDP')fail('Unsupported','Service port protocol');
    if(p.targetPort===undefined||p.targetPort===0)p.targetPort=p.port;
    if(!portNumber(p.targetPort)&&!targetName(p.targetPort))fail('Invalid','Service targetPort');
    if(p.name!==undefined&&p.name!==''){
      if(!dnsLabel(p.name)||names.has(p.name))fail('Invalid','duplicate or invalid Service port name');
      names.add(p.name);
    }else if(s.ports.length>1)fail('Invalid','multiple Service ports require names');
    const k=p.protocol+':'+p.port;if(ports.has(k))fail('Invalid','duplicate Service port/protocol');ports.add(k);
  }
  if(s.clusterIP===undefined||s.clusterIP===''){
    if(old)fail('Invalid','immutable Service clusterIP');
    if(s.clusterIPs!==undefined)fail('Unsupported','clusterIPs without explicit clusterIP');
    s.clusterIP=nextIP(servicePool,used);
  }
  if(s.clusterIP!=='None'){
    if(typeof s.clusterIP!=='string'||!servicePool.includes(s.clusterIP))fail('Invalid','Service clusterIP outside virtual pool');
    if(used.has(s.clusterIP))fail('Invalid','Service clusterIP already allocated');
    if(s.internalTrafficPolicy===undefined)s.internalTrafficPolicy='Cluster';
  }
  if(old&&s.clusterIP!==old.spec?.clusterIP)fail('Invalid','immutable Service clusterIP');
  if(s.clusterIPs===undefined)s.clusterIPs=[s.clusterIP];
  if(!equalJson(s.clusterIPs,[s.clusterIP]))fail('Invalid','Service clusterIPs must match clusterIP');
  o.status={};delete o.metadata.generation;
}
function validatePodIP(o:CoreResource,used:Set<unknown>){
  const ip=o.status?.podIP,ips=o.status?.podIPs;
  if(ip===undefined&&ips===undefined)return;
  if(typeof ip!=='string'||!podPool.includes(ip)||!equalJson(ips,[{ip}])||used.has(ip)||typeof o.spec?.nodeName!=='string')fail('Invalid','snapshot Pod IP');
}
const sliceManager='endpointslice-controller.k8s.io',managerLabel='endpointslice.kubernetes.io/managed-by',serviceLabel='kubernetes.io/service-name';
const isManagedSlice=(o:Resource)=>o.kind==='EndpointSlice'&&o.metadata.labels?.[managerLabel]===sliceManager;
const slicePrefix='ks-ep-';
const sliceSize=16;
function endpointIPv4(ip:unknown):ip is string{
  if(typeof ip!=='string'||!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))return false;
  const n=ip.split('.').map(Number);
  return n.join('.')===ip&&n.every(x=>x<=255)&&n[0]>0&&n[0]<224&&n[0]!==127&&!(n[0]===169&&n[1]===254);
}
function prepareSlice(o:CoreResource,allowManaged:boolean){
  if(o.kind!=='EndpointSlice')return;
  if(Object.keys(o).some(k=>!['apiVersion','kind','metadata','addressType','ports','endpoints'].includes(k)))fail('Unsupported','EndpointSlice field not implemented');
  const managed=isManagedSlice(o),labels=o.metadata.labels??{},service=labels[serviceLabel],manager=labels[managerLabel];
  if(!dnsLabel(service)||!manager)fail('Invalid','EndpointSlice service-name and managed-by labels required');
  if(managed){
    if(!allowManaged)fail('Unsupported','controller-managed EndpointSlice');
    const refs=o.metadata.ownerReferences??[],ref=refs[0];
    if(refs.length!==1||ref.apiVersion!=='v1'||ref.kind!=='Service'||ref.name!==service||ref.controller!==true||ref.blockOwnerDeletion!==true||!/^[0-9a-f]{32}$/.test(ref.uid)||!o.metadata.name.startsWith(slicePrefix+ref.uid+'-')||!/^\d+-\d+$/.test(o.metadata.name.slice((slicePrefix+ref.uid+'-').length)))fail('Invalid','managed EndpointSlice owner');
  }else if(o.metadata.name.startsWith(slicePrefix)||o.metadata.ownerReferences?.length)fail('Unsupported','manual EndpointSlice reserved name or owner');
  if(o.metadata.generation!==undefined)fail('Invalid','EndpointSlice generation');
  if(o.addressType!=='IPv4')fail('Unsupported','only IPv4 EndpointSlices implemented');
  if(o.ports===undefined)o.ports=[];
  if(!Array.isArray(o.ports)||o.ports.length>64)fail('Invalid','EndpointSlice ports');
  const portNames=new Set<string>();
  for(const p of o.ports){
    if(!record(p)||Object.keys(p).some(k=>!['name','protocol','port'].includes(k))||!portNumber(p.port))fail('Invalid','EndpointSlice port');
    if(p.protocol===undefined)p.protocol='TCP';
    if(p.protocol!=='TCP'&&p.protocol!=='UDP')fail('Unsupported','EndpointSlice protocol');
    if(p.name!==undefined&&p.name!==''&&!dnsLabel(p.name))fail('Invalid','EndpointSlice port name');
    const n=String(p.name??'');if(portNames.has(n))fail('Invalid','duplicate EndpointSlice port name');portNames.add(n);
  }
  if(!Array.isArray(o.endpoints)||o.endpoints.length>sliceSize)fail('Invalid','EndpointSlice endpoint count');
  const addresses=new Set<string>(),uids=new Set<string>();
  for(const e of o.endpoints){
    if(!record(e)||Object.keys(e).some(k=>!(managed?['addresses','conditions','targetRef','nodeName']:['addresses','conditions']).includes(k))||!Array.isArray(e.addresses)||e.addresses.length!==1||!endpointIPv4(e.addresses[0])||addresses.has(e.addresses[0]))fail('Invalid','EndpointSlice address or fields');
    addresses.add(e.addresses[0]);
    if(e.conditions===undefined)e.conditions={};
    if(!record(e.conditions)||Object.keys(e.conditions).some(k=>!['ready','serving','terminating'].includes(k))||Object.values(e.conditions).some(v=>typeof v!=='boolean'))fail('Invalid','EndpointSlice conditions');
    if(managed){
      const ref=e.targetRef;
      if(!podPool.includes(e.addresses[0])||!record(ref)||Object.keys(ref).some(k=>!['apiVersion','kind','namespace','name','uid'].includes(k))||ref.apiVersion!=='v1'||ref.kind!=='Pod'||ref.namespace!==o.metadata.namespace||!nameOK(ref.name)||typeof ref.uid!=='string'||!/^[0-9a-f]{32}$/.test(ref.uid)||uids.has(ref.uid)||!nameOK(e.nodeName)||typeof e.conditions.ready!=='boolean'||e.conditions.serving!==e.conditions.ready||e.conditions.terminating!==false)fail('Invalid','managed EndpointSlice target or conditions');
      uids.add(ref.uid);
    }
  }
}
function endpointPorts(service:StoredResource,pod:StoredResource):Record<string,unknown>[]{
  const out:Record<string,unknown>[]=[];
  for(const p of service.spec!.ports as Record<string,unknown>[]){
    let port=p.targetPort;
    if(typeof port==='string'){
      const target=port;
      port=undefined;
      for(const c of pod.spec!.containers as Record<string,unknown>[]){
        const match=Array.isArray(c.ports)?c.ports.find(q=>record(q)&&q.name===target&&q.protocol===p.protocol):undefined;
        if(match){port=match.containerPort;break}
      }
    }
    if(portNumber(port))out.push({name:p.name??'',protocol:p.protocol,port});
  }
  return out;
}
function desiredSlices(services:StoredResource[],pods:StoredResource[]):Resource[]{
  const result:Resource[]=[];
  for(const svc of services){
    const selector=svc.spec?.selector;
    if(!record(selector)||!Object.keys(selector).length)continue;
    const groups=new Map<string,{ports:Record<string,unknown>[];endpoints:Record<string,unknown>[]}>();
    const selected=pods.filter(p=>p.metadata.namespace===svc.metadata.namespace&&p.status?.phase!=='Succeeded'&&p.status?.phase!=='Failed'&&typeof p.status?.podIP==='string'&&typeof p.spec?.nodeName==='string'&&Object.entries(selector).every(([k,v])=>p.metadata.labels!==undefined&&Object.hasOwn(p.metadata.labels,k)&&p.metadata.labels[k]===v)).sort((a,b)=>a.metadata.name<b.metadata.name?-1:a.metadata.name>b.metadata.name?1:0);
    for(const p of selected){
      const ports=endpointPorts(svc,p),k=JSON.stringify(ports);
      let group=groups.get(k);if(!group){group={ports,endpoints:[]};groups.set(k,group)}
      const ready=p.status?.phase==='Running'&&Array.isArray(p.status.conditions)&&p.status.conditions.some(x=>record(x)&&x.type==='Ready'&&x.status==='True');
      group.endpoints.push({addresses:[p.status!.podIP],conditions:{ready,serving:ready,terminating:false},targetRef:{apiVersion:'v1',kind:'Pod',namespace:p.metadata.namespace,name:p.metadata.name,uid:p.metadata.uid},nodeName:p.spec!.nodeName});
    }
    if(!groups.size)groups.set('[]',{ports:[],endpoints:[]});
    let groupIndex=0;
    for(const [,group] of [...groups].sort(([a],[b])=>a<b?-1:a>b?1:0)){
      for(let i=0;i<Math.max(1,group.endpoints.length);i+=sliceSize){
        result.push({apiVersion:'discovery.k8s.io/v1',kind:'EndpointSlice',metadata:{name:slicePrefix+svc.metadata.uid+'-'+groupIndex+'-'+Math.floor(i/sliceSize),namespace:svc.metadata.namespace,labels:{[serviceLabel]:svc.metadata.name,[managerLabel]:sliceManager},ownerReferences:[{apiVersion:'v1',kind:'Service',name:svc.metadata.name,uid:svc.metadata.uid,controller:true,blockOwnerDeletion:true}]},addressType:'IPv4',ports:group.ports,endpoints:group.endpoints.slice(i,i+sliceSize)});
      }
      groupIndex++;
    }
  }
  return result;
}
// Network observations are derived from canonical state; no hidden cursor, I/O or snapshot changes.
const networkFailure=(reason:NetworkFailure):{ok:false;reason:NetworkFailure}=>({ok:false,reason});
const podReady=(p:StoredResource)=>p.status?.phase==='Running'&&Array.isArray(p.status.conditions)&&p.status.conditions.some(x=>record(x)&&x.type==='Ready'&&x.status==='True');
type NetworkInput={source:{name:string;namespace:string};host:string;port?:number;protocol?:string};
function networkInput(input:unknown,request:boolean):NetworkInput{
  assertJson(input,2048);
  if(!record(input)||Object.keys(input).some(k=>!(request?['source','host','port','protocol']:['source','host']).includes(k))||!record(input.source)||Object.keys(input.source).some(k=>k!=='name'&&k!=='namespace')||!nameOK(input.source.name)||input.source.namespace!==undefined&&!dnsLabel(input.source.namespace)||typeof input.host!=='string'||input.host.length>254)fail('Invalid','network query');
  const host=input.host.toLowerCase(),bare=host.endsWith('.')?host.slice(0,-1):host;
  if(!nameOK(bare))fail('Invalid','network host must be a DNS name or IPv4 literal');
  if(request&&(!portNumber(input.port)||typeof input.protocol!=='string'||input.protocol.length>16))fail('Invalid','network port or protocol');
  return {source:{name:input.source.name,namespace:typeof input.source.namespace==='string'?input.source.namespace:'default'},host,...(request?{port:input.port as number,protocol:input.protocol as string}:{})};
}
function serviceDNS(host:string,ns:string):{name:string;namespace:string}|undefined{
  const absolute=host.endsWith('.'),parts=(absolute?host.slice(0,-1):host).split('.');
  if(parts.length===5&&parts[2]==='svc'&&parts[3]==='cluster'&&parts[4]==='local')return {name:parts[0],namespace:parts[1]};
  if(absolute)return undefined;
  if(parts.length===1)return {name:parts[0],namespace:ns};
  if(parts.length===2||parts.length===3&&parts[2]==='svc')return {name:parts[0],namespace:parts[1]};
  return undefined;
}
type ReadyEndpoint={ip:string;pod?:StoredResource;ports:Record<string,unknown>[]};
function readyEndpoints(cluster:Cluster,svc:StoredResource,pods:StoredResource[]):ReadyEndpoint[]{
  const out:ReadyEndpoint[]=[];
  const byUID=new Map(pods.map(p=>[p.metadata.uid,p])),byIP=new Map(pods.filter(p=>typeof p.status?.podIP==='string').map(p=>[p.status!.podIP,p]));
  for(const slice of cluster.list('EndpointSlice',svc.metadata.namespace,{[serviceLabel]:svc.metadata.name})){
    const managed=isManagedSlice(slice);
    if(managed&&!slice.metadata.ownerReferences?.some(r=>r.uid===svc.metadata.uid&&r.kind==='Service'&&r.name===svc.metadata.name))continue;
    // Manual slices can coexist with automatic ones, but only selectorless Services use them in this profile.
    if(!managed&&record(svc.spec?.selector)&&Object.keys(svc.spec.selector).length)continue;
    const ports=Array.isArray(slice.ports)?slice.ports.filter(record):[];
    for(const e of Array.isArray(slice.endpoints)?slice.endpoints:[]){
      if(!record(e)||!record(e.conditions)||e.conditions.terminating===true||e.conditions.ready===false||managed&&e.conditions.ready!==true||!Array.isArray(e.addresses)||!endpointIPv4(e.addresses[0]))continue;
      const ip=e.addresses[0];
      const pod=managed&&record(e.targetRef)&&typeof e.targetRef.uid==='string'?byUID.get(e.targetRef.uid):!managed?byIP.get(ip):undefined;
      // Stale managed IPs can never be redirected to a replacement Pod that reused the address.
      if(managed&&(!pod||pod.metadata.namespace!==svc.metadata.namespace||!record(e.targetRef)||e.targetRef.name!==pod.metadata.name||e.targetRef.namespace!==pod.metadata.namespace||pod.status?.podIP!==ip||!podReady(pod)))continue;
      if(!managed&&pod&&!podReady(pod))continue;
      out.push({ip,pod,ports});
    }
  }
  return out.sort((a,b)=>a.ip<b.ip?-1:a.ip>b.ip?1:0);
}
function probeBackend(pod:StoredResource|undefined,ip:string,port:number,protocol:string):VirtualConnectionResult{
  if(!pod)return networkFailure('UnsupportedBackend');
  const fixture=networkFixture(pod);
  if(!fixture.running||!fixture.http||port!==80)return networkFailure('ConnectionRefused');
  const backend:VirtualBackend={name:pod.metadata.name,namespace:pod.metadata.namespace!,uid:pod.metadata.uid,ip,port};
  return {ok:true,backend,...(protocol==='http'?{httpStatus:200 as const}:{})};
}
// Explicit virtual controller class; no host sockets or implementation-specific annotations.
const ingressClass='kubesim';
type IngressBackend={service:{name:string;port:{number?:number;name?:string}}};
type IngressPath={path:string;pathType:'Exact'|'Prefix';backend:IngressBackend};
type IngressRule={host?:string;http:{paths:IngressPath[]}};
function validIngressPath(p:unknown):p is string{
  return typeof p==='string'&&p.length<=1024&&p.startsWith('/')&&!/[\x00-\x20\x7f\\?#%]/.test(p)&&!p.includes('//')&&!p.split('/').some(x=>x==='.'||x==='..');
}
function ingressBackend(v:unknown){
  if(!record(v)||Object.keys(v).some(k=>k!=='service')||!record(v.service)||Object.keys(v.service).some(k=>k!=='name'&&k!=='port')||!dnsLabel(v.service.name)||!record(v.service.port))fail('Invalid','Ingress service backend');
  const p=v.service.port;
  if(Object.keys(p).some(k=>k!=='name'&&k!=='number')||Object.keys(p).length!==1||!(portNumber(p.number)||dnsLabel(p.name)))fail('Invalid','Ingress backend port');
}
function prepareIngress(o:CoreResource,old?:StoredResource){
  if(o.kind!=='Ingress')return;
  if(Object.keys(o).some(k=>!['apiVersion','kind','metadata','spec','status'].includes(k))||o.metadata.ownerReferences?.length)fail('Unsupported','Ingress fields or owners');
  if(Object.keys(o.metadata.annotations??{}).some(k=>k!=='kubectl.kubernetes.io/last-applied-configuration'))fail('Unsupported','Ingress annotations not implemented');
  const s=o.spec;
  if(!record(s))fail('Invalid','Ingress spec required');
  if(Object.keys(s).some(k=>!['ingressClassName','rules','defaultBackend'].includes(k)))fail('Unsupported','Ingress TLS or controller-specific fields not implemented');
  if(s.ingressClassName!==undefined&&!nameOK(s.ingressClassName))fail('Invalid','Ingress class name');
  if(s.defaultBackend!==undefined)ingressBackend(s.defaultBackend);
  if(s.rules!==undefined){
    if(!Array.isArray(s.rules)||s.rules.length>32)fail('Invalid','Ingress rules');
    let count=0;
    for(const rule of s.rules){
      if(!record(rule)||Object.keys(rule).some(k=>k!=='host'&&k!=='http')||rule.host!==undefined&&rule.host!==''&&(!nameOK(rule.host)||endpointIPv4(rule.host))||!record(rule.http)||Object.keys(rule.http).some(k=>k!=='paths')||!Array.isArray(rule.http.paths)||!rule.http.paths.length)fail('Invalid','Ingress exact host and HTTP paths required');
      for(const p of rule.http.paths){
        if(++count>64)fail('LimitExceeded','Ingress path count');
        if(!record(p)||Object.keys(p).some(k=>!['path','pathType','backend'].includes(k))||!validIngressPath(p.path))fail('Invalid','Ingress path');
        if(p.pathType!=='Exact'&&p.pathType!=='Prefix')fail('Unsupported','Ingress pathType must be Exact or Prefix');
        ingressBackend(p.backend);
      }
    }
  }
  if(!(Array.isArray(s.rules)&&s.rules.length)&&s.defaultBackend===undefined)fail('Invalid','Ingress requires rules or defaultBackend');
  const changed=old&&!equalJson(old.spec,o.spec);
  const generation=old?old.metadata.generation!:1;
  if(changed&&generation>=Number.MAX_SAFE_INTEGER)fail('LimitExceeded','generation exhausted');
  o.metadata.generation=generation+Number(!!changed);
  o.status={loadBalancer:{}};
}
function ingressPathMatch(p:IngressPath,path:string){
  if(p.pathType==='Exact')return p.path===path;
  const prefix=p.path.replace(/\/+$/,'')||'/';
  return prefix==='/'||path===prefix||path.startsWith(prefix+'/');
}
type PolicySelector={matchLabels?:Record<string,string>;matchExpressions?:unknown[]};
type PolicyPeer={podSelector?:PolicySelector;namespaceSelector?:PolicySelector};
type PolicyPort={protocol:'TCP'|'UDP';port?:number;endPort?:number};
type PolicyRule={from?:PolicyPeer[];to?:PolicyPeer[];ports?:PolicyPort[]};
type PolicyDirection='Ingress'|'Egress';
type PolicyIdentity={namespace:string;labels:Record<string,string>;uid?:string};
function validatePolicySelector(v:unknown){
  if(!record(v)||Object.keys(v).some(k=>k!=='matchLabels'&&k!=='matchExpressions'))fail('Invalid','NetworkPolicy selector');
  if(v.matchExpressions!==undefined&&(!Array.isArray(v.matchExpressions)||v.matchExpressions.length))fail('Unsupported','NetworkPolicy matchExpressions not implemented');
  if(v.matchLabels!==undefined&&(!stringMap(v.matchLabels)||Object.entries(v.matchLabels).some(([k,x])=>!qualified(k)||(x!==''&&!labelPart(x)))))fail('Invalid','NetworkPolicy matchLabels');
}
function preparePolicy(o:CoreResource,old?:StoredResource){
  if(o.kind!=='NetworkPolicy')return;
  if(Object.keys(o).some(k=>!['apiVersion','kind','metadata','spec'].includes(k))||o.metadata.ownerReferences?.length)fail('Unsupported','NetworkPolicy fields or owners');
  const s=o.spec;
  if(!record(s))fail('Invalid','NetworkPolicy spec required');
  if(Object.keys(s).some(k=>!['podSelector','policyTypes','ingress','egress'].includes(k)))fail('Unsupported','NetworkPolicy spec field');
  validatePolicySelector(s.podSelector);
  for(const direction of ['ingress','egress'] as const){
    const rules=s[direction],peerKey=direction==='ingress'?'from':'to';
    if(rules===undefined)continue;
    if(!Array.isArray(rules)||rules.length>32)fail('Invalid','NetworkPolicy rules');
    for(const rule of rules){
      if(!record(rule)||Object.keys(rule).some(k=>k!==peerKey&&k!=='ports'))fail('Unsupported','NetworkPolicy rule field');
      const peers=rule[peerKey],ports=rule.ports;
      if(peers!==undefined){
        if(!Array.isArray(peers)||peers.length>32)fail('Invalid','NetworkPolicy peers');
        for(const peer of peers){
          if(!record(peer)||Object.keys(peer).some(k=>k!=='podSelector'&&k!=='namespaceSelector'))fail('Unsupported','NetworkPolicy ipBlock or peer field not implemented');
          if(peer.podSelector!==undefined)validatePolicySelector(peer.podSelector);
          if(peer.namespaceSelector!==undefined)validatePolicySelector(peer.namespaceSelector);
        }
      }
      if(ports!==undefined){
        if(!Array.isArray(ports)||ports.length>32)fail('Invalid','NetworkPolicy ports');
        for(const p of ports){
          if(!record(p)||Object.keys(p).some(k=>!['protocol','port','endPort'].includes(k)))fail('Unsupported','NetworkPolicy port field');
          p.protocol??='TCP';
          if(p.protocol!=='TCP'&&p.protocol!=='UDP')fail('Unsupported','NetworkPolicy protocol');
          if(typeof p.port==='string')fail('Unsupported','NetworkPolicy named ports not implemented');
          if(p.port!==undefined&&!portNumber(p.port)||p.endPort!==undefined&&(!portNumber(p.port)||!portNumber(p.endPort)||p.endPort<p.port))fail('Invalid','NetworkPolicy port or endPort');
        }
      }
    }
  }
  if(s.policyTypes===undefined||Array.isArray(s.policyTypes)&&!s.policyTypes.length)s.policyTypes=['Ingress',...(Array.isArray(s.egress)&&s.egress.length?['Egress']:[])];
  if(!Array.isArray(s.policyTypes)||s.policyTypes.length>2||!s.policyTypes.length||new Set(s.policyTypes).size!==s.policyTypes.length||s.policyTypes.some(t=>t!=='Ingress'&&t!=='Egress')||Array.isArray(s.ingress)&&s.ingress.length&&!s.policyTypes.includes('Ingress')||Array.isArray(s.egress)&&s.egress.length&&!s.policyTypes.includes('Egress'))fail('Invalid','NetworkPolicy policyTypes');
  const changed=old&&!equalJson(old.spec,o.spec);
  const generation=old?old.metadata.generation!:1;
  if(changed&&generation>=Number.MAX_SAFE_INTEGER)fail('LimitExceeded','generation exhausted');
  o.metadata.generation=generation+Number(!!changed);
}
const policyIdentity=(p:StoredResource):PolicyIdentity=>({namespace:p.metadata.namespace!,labels:p.metadata.labels??{},uid:p.metadata.uid});
const dnsIdentity:PolicyIdentity={namespace:'kube-system',labels:{'k8s-app':'kube-dns'}};
function policySelector(selector:PolicySelector,labels:Record<string,string>){
  return Object.entries(selector.matchLabels??{}).every(([k,v])=>Object.hasOwn(labels,k)&&labels[k]===v);
}
function policyDirection(cluster:Cluster,subject:PolicyIdentity,peer:PolicyIdentity|undefined,direction:PolicyDirection,port:number,protocol:'TCP'|'UDP'){
  const selected=cluster.list('NetworkPolicy',subject.namespace).filter(p=>(p.spec!.policyTypes as string[]).includes(direction)&&policySelector(p.spec!.podSelector as PolicySelector,subject.labels));
  if(!selected.length)return true;
  const namespaceLabels=peer?{...(cluster.list('Namespace').find(n=>n.metadata.name===peer.namespace)?.metadata.labels??{}),'kubernetes.io/metadata.name':peer.namespace}:{};
  const matchesPeer=(p:PolicyPeer)=>{
    if(!p.podSelector&&!p.namespaceSelector)return true;
    if(!peer)return false;
    return (p.namespaceSelector?policySelector(p.namespaceSelector,namespaceLabels):peer.namespace===subject.namespace)&&(!p.podSelector||policySelector(p.podSelector,peer.labels));
  };
  return selected.some(p=>((p.spec![direction==='Ingress'?'ingress':'egress']??[]) as PolicyRule[]).some(rule=>{
    const peers=direction==='Ingress'?rule.from:rule.to;
    return (!peers?.length||peers.some(matchesPeer))&&(!rule.ports?.length||rule.ports.some(x=>x.protocol===protocol&&(x.port===undefined||port>=x.port&&port<=(x.endPort??x.port))));
  }));
}
function policyAllows(cluster:Cluster,source:PolicyIdentity|undefined,destination:PolicyIdentity|undefined,port:number,protocol:'TCP'|'UDP'){
  if(source?.uid&&source.uid===destination?.uid)return true;
  return (!source||policyDirection(cluster,source,destination,'Egress',port,protocol))&&(!destination||policyDirection(cluster,destination,source,'Ingress',port,protocol));
}
function policyProbe(cluster:Cluster,source:PolicyIdentity|undefined,pod:StoredResource|undefined,ip:string,port:number,protocol:string):VirtualConnectionResult{
  if(!policyAllows(cluster,source,pod?policyIdentity(pod):undefined,port,'TCP'))return networkFailure('PolicyDenied');
  return probeBackend(pod,ip,port,protocol);
}
const storageKinds=new Set(['PersistentVolume','PersistentVolumeClaim','StorageClass']);
function storageBytes(v:unknown):number{
  if(typeof v!=='string'||v.length>32)fail('Invalid','storage quantity');
  const m=/^(\d+)(Ki|Mi|Gi|Ti|K|M|G|T)?$/.exec(v);
  if(!m)fail('Unsupported','storage quantity format');
  const factors:Record<string,number>={Ki:1024,Mi:1024**2,Gi:1024**3,Ti:1024**4,K:1000,M:1000**2,G:1000**3,T:1000**4};
  const n=Number(m[1])*(m[2]?factors[m[2]]:1);
  if(!Number.isSafeInteger(n)||n<=0)fail('Invalid','storage quantity range');
  return n;
}
function storageModes(v:unknown){
  if(!Array.isArray(v)||!v.length||v.length>3||new Set(v).size!==v.length)fail('Invalid','storage accessModes');
  if(v.some(x=>!['ReadWriteOnce','ReadOnlyMany','ReadWriteMany'].includes(x)))fail('Unsupported','storage access mode');
}
function storageRef(v:unknown){
  if(!record(v)||Object.keys(v).some(k=>!['apiVersion','kind','namespace','name','uid'].includes(k))||!dnsLabel(v.namespace)||!nameOK(v.name)||v.apiVersion!==undefined&&v.apiVersion!=='v1'||v.kind!==undefined&&v.kind!=='PersistentVolumeClaim'||v.uid!==undefined&&(typeof v.uid!=='string'||!/^[0-9a-f]{32}$/.test(v.uid)))fail('Invalid','PV claimRef');
  v.apiVersion??='v1';v.kind??='PersistentVolumeClaim';
}
function prepareStorage(o:CoreResource,old?:StoredResource,restore=false){
  if(!storageKinds.has(o.kind))return;
  if(o.metadata.ownerReferences?.length)fail('Unsupported','storage owner references');
  if(o.kind==='StorageClass'){
    if(Object.keys(o).some(k=>!['apiVersion','kind','metadata','provisioner','reclaimPolicy','volumeBindingMode','allowVolumeExpansion','parameters'].includes(k)))fail('Unsupported','StorageClass fields');
    if(o.provisioner!=='kubernetes.io/no-provisioner')fail('Unsupported','dynamic storage provisioner');
    if(Object.entries(o.metadata.annotations??{}).some(([k,v])=>k.includes('is-default-class')&&v==='true'))fail('Unsupported','default StorageClass selection');
    o.reclaimPolicy??='Delete';o.volumeBindingMode??='Immediate';
    if(o.reclaimPolicy!=='Retain'&&o.reclaimPolicy!=='Delete')fail('Unsupported','StorageClass reclaim policy');
    if(o.volumeBindingMode!=='Immediate'||o.allowVolumeExpansion!==undefined&&o.allowVolumeExpansion!==false||o.parameters!==undefined&&(!record(o.parameters)||Object.keys(o.parameters).length))fail('Unsupported','StorageClass binding, expansion or parameters');
    if(old&&!restore&&['provisioner','reclaimPolicy','volumeBindingMode','parameters'].some(k=>!equalJson(o[k],old[k])))fail('Invalid','immutable StorageClass fields');
    delete o.metadata.generation;return;
  }
  if(Object.keys(o).some(k=>!['apiVersion','kind','metadata','spec','status'].includes(k)))fail('Unsupported','storage fields');
  const s=o.spec;if(!record(s))fail('Invalid','storage spec required');
  storageModes(s.accessModes);s.volumeMode??='Filesystem';
  if(s.volumeMode!=='Filesystem')fail('Unsupported','block storage not implemented');
  s.storageClassName??='';
  if(s.storageClassName!==''&&!nameOK(s.storageClassName))fail('Invalid','storage class name');
  delete o.metadata.generation;
  if(o.kind==='PersistentVolume'){
    if(Object.keys(s).some(k=>!['capacity','accessModes','storageClassName','volumeMode','persistentVolumeReclaimPolicy','claimRef','hostPath'].includes(k)))fail('Unsupported','PV source or field');
    if(!record(s.capacity)||Object.keys(s.capacity).length!==1)fail('Invalid','PV capacity');storageBytes(s.capacity.storage);
    // hostPath is only a schema fixture. Never read, write or mount the path.
    if(!record(s.hostPath)||Object.keys(s.hostPath).some(k=>k!=='path'&&k!=='type')||typeof s.hostPath.path!=='string'||!s.hostPath.path.startsWith('/')||s.hostPath.path.length>1024||/[\x00-\x1f\x7f]/.test(s.hostPath.path))fail('Unsupported','PV requires inert hostPath fixture');
    s.hostPath.type??='';if(s.hostPath.type!==''&&s.hostPath.type!=='Directory'&&s.hostPath.type!=='DirectoryOrCreate')fail('Unsupported','hostPath type');
    s.persistentVolumeReclaimPolicy??='Retain';if(s.persistentVolumeReclaimPolicy!=='Retain')fail('Unsupported','only Retain PV reclaim supported');
    if(s.claimRef!==undefined)storageRef(s.claimRef);
    if(!restore&&old){
      if(!equalJson(s.hostPath,old.spec?.hostPath))fail('Invalid','immutable PV source');
      if(old.status?.phase==='Bound'&&!equalJson(s,old.spec))fail('Conflict','bound PV spec immutable');
      if(old.status?.phase==='Released'&&s.claimRef!==undefined&&!equalJson(s,old.spec))fail('Conflict','clear released claimRef before reuse');
      if(s.claimRef!==undefined&&record(s.claimRef)&&s.claimRef.uid!==undefined&&!equalJson(s.claimRef,old.spec?.claimRef))fail('Unsupported','controller-managed claim UID');
    }else if(!restore&&record(s.claimRef)&&s.claimRef.uid!==undefined)fail('Unsupported','controller-managed claim UID');
    if(!restore)o.status=old?copy(old.status):{phase:'Pending'};
    if(!record(o.status)||Object.keys(o.status).some(k=>k!=='phase')||!['Pending','Available','Bound','Released'].includes(String(o.status.phase))||['Bound','Released'].includes(String(o.status.phase))&&(!record(s.claimRef)||typeof s.claimRef.uid!=='string')&&!(o.status.phase==='Released'&&s.claimRef===undefined))fail('Invalid','PV status');
  }else{
    if(Object.keys(s).some(k=>!['resources','accessModes','storageClassName','volumeMode','volumeName'].includes(k)))fail('Unsupported','PVC field');
    if(!record(s.resources)||Object.keys(s.resources).some(k=>k!=='requests')||!record(s.resources.requests)||Object.keys(s.resources.requests).length!==1)fail('Invalid','PVC storage request');storageBytes(s.resources.requests.storage);
    if(s.volumeName!==undefined&&s.volumeName!==''&&!nameOK(s.volumeName))fail('Invalid','PVC volumeName');
    if(!restore&&old&&old.status?.phase==='Bound'&&!equalJson(s,old.spec))fail('Conflict','bound PVC spec immutable');
    if(!restore)o.status=old?copy(old.status):{phase:'Pending'};
    if(!record(o.status)||Object.keys(o.status).some(k=>!['phase','capacity','accessModes'].includes(k))||!['Pending','Bound'].includes(String(o.status.phase)))fail('Invalid','PVC status');
    if(o.status.phase==='Pending'&&(o.status.capacity!==undefined||o.status.accessModes!==undefined))fail('Invalid','pending PVC status');
    if(o.status.phase==='Bound'){
      if(!nameOK(s.volumeName)||!record(o.status.capacity)||Object.keys(o.status.capacity).length!==1)fail('Invalid','bound PVC status');
      storageBytes(o.status.capacity.storage);storageModes(o.status.accessModes);
    }
  }
}
function storageCompatible(pv:StoredResource,pvc:StoredResource){
  const p=pv.spec!,c=pvc.spec!,ref=p.claimRef;
  return p.storageClassName===c.storageClassName&&(!c.volumeName||c.volumeName===pv.metadata.name)&&storageBytes((p.capacity as Record<string,unknown>).storage)>=storageBytes(((c.resources as Record<string,unknown>).requests as Record<string,unknown>).storage)&&(c.accessModes as string[]).every(m=>(p.accessModes as string[]).includes(m))&&(!record(ref)||ref.name===pvc.metadata.name&&ref.namespace===pvc.metadata.namespace&&(!ref.uid||ref.uid===pvc.metadata.uid));
}
function podClaims(p:StoredResource):{name:string;readOnly:boolean}[]{
  const volumes=p.spec?.volumes;
  if(!Array.isArray(volumes))return [];
  const out:{name:string;readOnly:boolean}[]=[];
  for(const vol of volumes)if(record(vol)&&record(vol.persistentVolumeClaim)&&typeof vol.persistentVolumeClaim.claimName==='string'){
    const mounted=(p.spec!.containers as Record<string,unknown>[]).flatMap(c=>Array.isArray(c.volumeMounts)?c.volumeMounts:[]).filter(m=>record(m)&&m.name===vol.name);
    out.push({name:vol.persistentVolumeClaim.claimName,readOnly:vol.persistentVolumeClaim.readOnly===true||mounted.length>0&&mounted.every(m=>record(m)&&m.readOnly===true)});
  }
  return out;
}
function validatePodVolumes(spec:Record<string,unknown>){
  const names=new Set<string>();
  if(spec.volumes!==undefined){
    if(!Array.isArray(spec.volumes)||spec.volumes.length>32)fail('Invalid','Pod volumes');
    for(const v of spec.volumes){
      if(!record(v)||!dnsLabel(v.name)||names.has(v.name))fail('Invalid','Pod volume name');
      if(Object.keys(v).some(k=>k!=='name'&&k!=='persistentVolumeClaim')||!record(v.persistentVolumeClaim))fail('Unsupported','only PVC volumes supported');
      const ref=v.persistentVolumeClaim;
      if(Object.keys(ref).some(k=>k!=='claimName'&&k!=='readOnly')||!nameOK(ref.claimName)||ref.readOnly!==undefined&&typeof ref.readOnly!=='boolean')fail('Invalid','Pod PVC reference');
      names.add(v.name);
    }
  }
  for(const c of spec.containers as Record<string,unknown>[]){
    if(c.volumeMounts===undefined)continue;
    if(!Array.isArray(c.volumeMounts)||c.volumeMounts.length>32)fail('Invalid','volumeMounts');
    const paths=new Set<string>();
    for(const m of c.volumeMounts){
      if(!record(m)||typeof m.name!=='string'||!names.has(m.name)||typeof m.mountPath!=='string'||!m.mountPath.startsWith('/')||m.mountPath.length>1024||paths.has(m.mountPath)||m.readOnly!==undefined&&typeof m.readOnly!=='boolean')fail('Invalid','volumeMount');
      if(Object.keys(m).some(k=>!['name','mountPath','readOnly'].includes(k)))fail('Unsupported','volume mount field');
      paths.add(m.mountPath);
    }
  }
}
const rbacGroup='rbac.authorization.k8s.io';
const rbacKinds=new Set(['ServiceAccount','Role','ClusterRole','RoleBinding','ClusterRoleBinding']);
type RBACRule={verbs:string[];apiGroups:string[];resources:string[];resourceNames?:string[]};
type RBACSubject={kind:'ServiceAccount'|'User'|'Group';name:string;namespace?:string;apiGroup?:string};
function ruleStrings(v:unknown,check:(s:string)=>boolean,empty=false):v is string[]{
  return Array.isArray(v)&&v.length<=64&&(empty||v.length>0)&&new Set(v).size===v.length&&v.every(s=>typeof s==='string'&&s.length<=253&&check(s));
}
const identityName=(s:string)=>s.length>0&&s.length<=253&&!/[\x00-\x20\x7f]/.test(s);
export function validatePrincipal(value:unknown):string{
  if(typeof value!=='string'||!identityName(value))fail('Invalid','virtual principal');
  if(value.startsWith('system:serviceaccount:')){
    const p=value.split(':');if(p.length!==4||!dnsLabel(p[2])||!nameOK(p[3]))fail('Invalid','ServiceAccount principal');
  }
  return value;
}
function prepareRBAC(o:CoreResource,old?:StoredResource){
  if(!rbacKinds.has(o.kind))return;
  if(o.metadata.ownerReferences?.length)fail('Unsupported','RBAC owner references');
  delete o.metadata.generation;
  const fields=o.kind==='ServiceAccount'?['automountServiceAccountToken']:o.kind==='Role'||o.kind==='ClusterRole'?['rules']:['roleRef','subjects'];
  if(Object.keys(o).some(k=>!['apiVersion','kind','metadata',...fields].includes(k)))fail('Unsupported','RBAC fields, tokens or aggregation not implemented');
  if(o.kind==='ServiceAccount'){
    if(o.automountServiceAccountToken!==undefined&&o.automountServiceAccountToken!==false)fail('Unsupported','real ServiceAccount token mounting not implemented');
    return;
  }
  if(o.kind==='Role'||o.kind==='ClusterRole'){
    o.rules??=[];
    if(!Array.isArray(o.rules)||o.rules.length>64)fail('Invalid','RBAC rules');
    for(const rule of o.rules){
      if(!record(rule)||Object.keys(rule).some(k=>!['apiGroups','resources','verbs','resourceNames'].includes(k)))fail('Unsupported','RBAC non-resource URLs or rule fields');
      if(!ruleStrings(rule.verbs,s=>s==='*'||/^[a-z]+$/.test(s))||!ruleStrings(rule.apiGroups,s=>s===''||s==='*'||nameOK(s))||!ruleStrings(rule.resources,s=>s==='*'||/^(?:[a-z][a-z0-9-]*|\*)\/[a-z][a-z0-9-]*$|^[a-z][a-z0-9-]*$/.test(s))||rule.resourceNames!==undefined&&!ruleStrings(rule.resourceNames,s=>identityName(s),true))fail('Invalid','RBAC rule values');
    }
    return;
  }
  const ref=o.roleRef;
  if(!record(ref)||Object.keys(ref).some(k=>!['apiGroup','kind','name'].includes(k))||ref.apiGroup!==rbacGroup||!['Role','ClusterRole'].includes(String(ref.kind))||o.kind==='ClusterRoleBinding'&&ref.kind!=='ClusterRole'||typeof ref.name!=='string'||!identityName(ref.name))fail('Invalid','RBAC roleRef');
  if(old&&!equalJson(ref,old.roleRef))fail('Invalid','immutable roleRef');
  o.subjects??=[];
  if(!Array.isArray(o.subjects)||o.subjects.length>64)fail('Invalid','RBAC subjects');
  for(const sub of o.subjects){
    if(!record(sub)||Object.keys(sub).some(k=>!['kind','name','namespace','apiGroup'].includes(k))||typeof sub.name!=='string'||!identityName(sub.name))fail('Invalid','RBAC subject');
    if(sub.kind==='ServiceAccount'){
      if(sub.apiGroup!==undefined&&sub.apiGroup!==''||!nameOK(sub.name))fail('Invalid','ServiceAccount subject');
      if(sub.namespace===undefined&&o.kind==='RoleBinding')sub.namespace=o.metadata.namespace??'default';
      if(!dnsLabel(sub.namespace))fail('Invalid','ServiceAccount subject namespace');
      delete sub.apiGroup;
    }else if(sub.kind==='User'||sub.kind==='Group'){
      if(sub.namespace!==undefined||sub.apiGroup!==undefined&&sub.apiGroup!==rbacGroup)fail('Invalid','user or group subject');
      sub.apiGroup=rbacGroup;
    }else fail('Invalid','RBAC subject kind');
  }
}
function subjectMatches(s:RBACSubject,principal:string){
  if(s.kind==='User')return s.name===principal;
  if(s.kind==='ServiceAccount')return principal==='system:serviceaccount:'+s.namespace+':'+s.name;
  const ns=principal.startsWith('system:serviceaccount:')?principal.split(':')[2]:undefined;
  return s.name==='system:authenticated'||ns!==undefined&&(s.name==='system:serviceaccounts'||s.name==='system:serviceaccounts:'+ns);
}
function ruleMatches(rule:RBACRule,q:AuthorizationQuery){
  const sub=q.resource.split('/')[1];
  return (rule.verbs.includes('*')||rule.verbs.includes(q.verb))&&(rule.apiGroups.includes('*')||rule.apiGroups.includes(q.apiGroup))&&(rule.resources.includes('*')||rule.resources.includes(q.resource)||!!sub&&rule.resources.includes('*/'+sub))&&(!rule.resourceNames?.length||q.name!==undefined&&rule.resourceNames.includes(q.name)&&(q.verb!=='create'||q.resource.includes('/'))&&q.verb!=='list'&&q.verb!=='watch');
}
function podSpec(spec:Record<string,unknown>,restart:string){
  if(!Array.isArray(spec.containers)||!spec.containers.length)fail('Invalid','containers required');
  const names=new Set<string>(),portNames=new Set<string>();
  for(const c of spec.containers){
    if(!record(c)||!dnsLabel(c.name)||names.has(c.name)||typeof c.image!=='string'||!c.image.trim())fail('Invalid','container name or image');
    names.add(c.name);
    if(c.ports!==undefined){
      if(!Array.isArray(c.ports)||c.ports.length>64)fail('Invalid','container ports');
      for(const p of c.ports){
        if(!record(p)||!portNumber(p.containerPort))fail('Invalid','containerPort');
        if(Object.keys(p).some(k=>!['name','containerPort','protocol'].includes(k)))fail('Unsupported','container port field not implemented');
        if(p.protocol===undefined)p.protocol='TCP';
        if(p.protocol!=='TCP'&&p.protocol!=='UDP')fail('Unsupported','container port protocol');
        if(p.name!==undefined&&p.name!==''){if(!targetName(p.name)||portNames.has(p.name))fail('Invalid','container port name');portNames.add(p.name)}
      }
    }
    if(c.imagePullPolicy===undefined){const image=c.image;const last=image.slice(image.lastIndexOf('/')+1);c.imagePullPolicy=image.includes('@')?'IfNotPresent':!last.includes(':')||last.endsWith(':latest')?'Always':'IfNotPresent'}
    enumValue(c.imagePullPolicy,['Always','IfNotPresent','Never'],'imagePullPolicy');
  }
  validatePodVolumes(spec);
  if(spec.serviceAccountName!==undefined&&!nameOK(spec.serviceAccountName))fail('Invalid','serviceAccountName');
  if(spec.automountServiceAccountToken!==undefined&&spec.automountServiceAccountToken!==false)fail('Unsupported','actual ServiceAccount token mounting not implemented');
  if(spec.restartPolicy===undefined)spec.restartPolicy=restart;
  enumValue(spec.restartPolicy,['Always','OnFailure','Never'],'restartPolicy');
  if(spec.nodeName!==undefined&&!nameOK(spec.nodeName))fail('Invalid','nodeName');
  if(spec.nodeSelector!==undefined&&!validLabels(spec.nodeSelector))fail('Invalid','nodeSelector');
  if(spec.tolerations!==undefined)validateTolerations(spec.tolerations);
  if(spec.schedulerName!==undefined&&(typeof spec.schedulerName!=='string'||!nameOK(spec.schedulerName)))fail('Invalid','schedulerName');
}
function prepareWorkload(o:CoreResource){
  if(!workloadKinds.has(o.kind))return;
  if(o.kind==='Node'&&o.spec===undefined)o.spec={};
  if(!record(o.spec))fail('Invalid','workload spec required');
  const spec=o.spec;
  if(o.kind==='Node'){if(spec.unschedulable!==undefined&&typeof spec.unschedulable!=='boolean')fail('Invalid','unschedulable');if(spec.taints!==undefined)validateTaints(spec.taints);return}
  if(o.kind==='Pod'){podSpec(spec,'Always');return}
  const t=spec.template;if(!record(t)||!record(t.spec))fail('Invalid','pod template required');
  if(t.metadata===undefined)t.metadata={};
  if(!record(t.metadata))fail('Invalid','template metadata');
  if(t.metadata.labels!==undefined&&!validLabels(t.metadata.labels))fail('Invalid','template labels');
  if(o.kind==='Job'&&t.spec.restartPolicy===undefined)fail('Invalid','job restartPolicy required');
  podSpec(t.spec,'Always');
  if(o.kind==='Job'){
    enumValue(t.spec.restartPolicy,['Never','OnFailure'],'job restartPolicy');
    for(const field of ['parallelism','completions','backoffLimit'])if(spec[field]!==undefined)nonnegative(spec[field],field);
    if(spec.parallelism===undefined&&spec.completions===undefined)spec.completions=1;
    if(spec.parallelism===undefined)spec.parallelism=1;
    if(spec.backoffLimit===undefined)spec.backoffLimit=6;
  }else{
    enumValue(t.spec.restartPolicy,['Always'],'controller restartPolicy');
    if(spec.replicas===undefined)spec.replicas=1;
    nonnegative(spec.replicas,'replicas');
    validateReplicaOptions(o.kind,spec);
    const sel=spec.selector;if(!record(sel))fail('Invalid','selector required');
    if(sel.matchExpressions!==undefined&&(!Array.isArray(sel.matchExpressions)||sel.matchExpressions.length))fail('Unsupported','selector expressions not implemented');
    if(!validLabels(sel.matchLabels)||!Object.keys(sel.matchLabels as object).length)fail('Invalid','selector matchLabels required');
    const labels=t.metadata.labels;
    if(!record(labels)||!Object.entries(sel.matchLabels as Record<string,string>).every(([k,v])=>Object.hasOwn(labels,k)&&labels[k]===v))fail('Invalid','selector does not match pod template labels');
  }
}
function validateStatus(o:CoreResource){
  if(!record(o.status))fail('Invalid','workload status must be object');
  if(o.kind==='Node')validateNodeStatus(o.status);
  if(o.kind==='Job')validateJobStatus(o.status);
  if(o.kind==='Pod'&&o.status.phase!==undefined)enumValue(o.status.phase,['Pending','Running','Succeeded','Failed','Unknown'],'pod phase');
}
function initialStatus(o:CoreResource):Record<string,unknown>{return o.kind==='Pod'?{phase:'Pending'}:{}}
export function resolveResource(alias:string):ResourceDiscovery|undefined{
  const d=discovery.find(r=>r.kind.toLowerCase()===alias||r.name===alias||r.shortNames.includes(alias)||r.name+'.'+r.apiVersion.split('/')[0]===alias&&r.apiVersion.includes('/'));
  return d?copy(d):undefined
}
export function discoverResources():ResourceDiscovery[]{return copy(discovery)}
const validRevision=(v:unknown,max:number)=>typeof v==='string'&&/^[1-9]\d*$/.test(v)&&Number.isSafeInteger(Number(v))&&Number(v)<=max;
const key=(kind:string,ns:string,name:string)=>JSON.stringify([byKind.get(kind)?.apiVersion??'',kind,ns,name]);
const epoch=Date.UTC(2025,0,1);
export class Cluster {
  #objects=new Map<string,StoredResource>(); #events:ResourceEvent[]=[]; #queue:Task[]=[]; #controllerFailures:ControllerFailure[]=[]; #handlers=new Map<string,Handler>(); #listeners=new Set<(event:ResourceEvent)=>void>(); #revision=0; #sequence=0; #time=0; #rng; #seed; #limits; #notifying=false; #advancing=false; #sliceWrite=false;
  constructor(seed=1,limits:Partial<Limits>={}){
    if(!Number.isInteger(seed)||seed<1||seed>4294967295)fail('Invalid','seed must be uint32 nonzero');
    assertJson(limits,4096);if(!record(limits))fail('Invalid','limits must be an object');
    this.#seed=seed;this.#rng=seed;
    this.#limits={...defaults,...limits};
    for(const [k,v] of Object.entries(this.#limits))if(!Object.hasOwn(defaults,k)||!Number.isSafeInteger(v)||v<1||v>defaults[k as keyof Limits])fail('Invalid','invalid limit '+k);
    this.register(POD_LIFECYCLE_TASK,runPodLifecycle);
    this.register(JOB_RETRY_TASK,()=>{});
    for(const name of ['default','kube-system','kube-public','kube-node-lease'])this.create({apiVersion:'v1',kind:'Namespace',metadata:{name}});
  }
  get revision(){return String(this.#revision)}
  get virtualTime(){return this.#time}
  #assertRevision(){if(this.#revision>=Number.MAX_SAFE_INTEGER)fail('LimitExceeded','resource version exhausted')}
  #assertMutable(){if(this.#notifying)fail('Conflict','mutation during observer callback')}
  random(){this.#assertMutable();let x=this.#rng;x^=x<<13;x^=x>>>17;x^=x<<5;this.#rng=x>>>0;return this.#rng/4294967296}
  #uid(){
    // Never reuse identities that are still live or referenced by retained state, even after a restored RNG rewind.
    const used=new Set<string>();
    const remember=(v:unknown)=>{if(typeof v==='string')used.add(v)};
    for(const o of this.#objects.values()){
      remember(o.metadata.uid);
      for(const ref of o.metadata.ownerReferences??[])remember(ref.uid);
      if(o.kind==='PersistentVolume'&&record(o.spec?.claimRef))remember(o.spec.claimRef.uid);
      if(o.kind==='EndpointSlice'&&Array.isArray(o.endpoints))for(const e of o.endpoints)if(record(e)&&record(e.targetRef))remember(e.targetRef.uid);
    }
    for(const e of this.#events)remember(e.object.metadata.uid);
    for(const task of this.#queue)if(record(task.payload))remember(task.payload.uid);
    for(let attempt=0;attempt<=Math.min(used.size,1024);attempt++){
      const uid=Array.from({length:4},()=>Math.floor(this.random()*4294967296).toString(16).padStart(8,'0')).join('');
      if(!used.has(uid))return uid;
    }
    return fail('LimitExceeded','UID allocation collision budget');
  }
  #identity(obj:CoreResource):[string,string,string]{
    if(!obj||!registered(obj))fail('Unsupported','unsupported resource');
    const m=obj.metadata;if(!record(m)||!(obj.kind==='Namespace'?dnsLabel(m.name):nameOK(m.name)))fail('Invalid','invalid name');
    const ns=kinds.get(obj.kind)?m.namespace??'default':'';
    if(kinds.get(obj.kind)&&(!dnsLabel(ns)||!this.#objects.has(key('Namespace','',ns))))fail('NotFound','namespace not found');
    if(!kinds.get(obj.kind)&&m.namespace)fail('Invalid','cluster scoped resource');
    for(const field of (['labels','annotations'] as const))if(m[field]!==undefined&&(!m[field]||typeof m[field]!=='object'||Array.isArray(m[field])||Object.values(m[field]).some(v=>typeof v!=='string')))fail('Invalid','invalid '+field);
    if(m.ownerReferences!==undefined&&(!Array.isArray(m.ownerReferences)||m.ownerReferences.some(o=>!o||!(['apiVersion','kind','name','uid'] as const).every(k=>typeof o[k]==='string'&&o[k]))))fail('Invalid','invalid ownerReferences');
    for(const field of (['labels','annotations'] as const))for(const [k,v] of Object.entries(m[field]??{}))if(!qualified(k)||(field==='labels'&&v!==''&&!labelPart(v)))fail('Invalid','invalid '+field+' key or value');
    if((m.ownerReferences??[]).filter(o=>o.controller===true).length>1)fail('Invalid','multiple controlling owners');
    for(const o of m.ownerReferences??[])for(const field of (['controller','blockOwnerDeletion'] as const))if(o[field]!==undefined&&typeof o[field]!=='boolean')fail('Invalid','invalid owner reference flag');
    if(obj.kind==='ConfigMap'||obj.kind==='Secret'){
      for(const field of (obj.kind==='ConfigMap'?['data','binaryData']:['data','stringData']) as ('data'|'binaryData'|'stringData')[])if(obj[field]!==undefined&&(!stringMap(obj[field])||Object.keys(obj[field]!).some(k=>k.length>253||!/^[A-Za-z0-9._-]+$/.test(k)||k==='.'||k==='..')))fail('Invalid','invalid '+field);
      if(obj.kind==='ConfigMap'&&Object.keys(obj.data??{}).some(k=>Object.hasOwn(obj.binaryData??{},k)))fail('Invalid','overlapping data keys');
      for(const v of Object.values(obj.kind==='ConfigMap'?obj.binaryData??{}:obj.data??{}))if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v))fail('Invalid','invalid base64');
      if(obj.immutable!==undefined&&typeof obj.immutable!=='boolean')fail('Invalid','invalid immutable flag');
    }
    return [obj.kind,ns,m.name];
  }
  #checkOwners(obj:CoreResource,ns:string){
    if(!workloadKinds.has(obj.kind)&&obj.kind!=='EndpointSlice')return;
    const refs=obj.metadata.ownerReferences??[],seen=new Set<string>();
    for(const ref of refs){
      if(seen.has(ref.uid)||ref.uid===obj.metadata.uid)fail('Invalid','duplicate or self owner reference');
      seen.add(ref.uid);
      const owner=[...this.#objects.values()].find(o=>o.metadata.uid===ref.uid);
      if(owner&&(owner.kind!==ref.kind||owner.apiVersion!==ref.apiVersion||owner.metadata.name!==ref.name||(owner.metadata.namespace!==undefined&&owner.metadata.namespace!==ns)))fail('Invalid','owner identity or scope');
    }
  }
  #bounded(obj:CoreResource,old?:StoredResource){
    const n=bytes(obj);if(n>this.#limits.objectBytes)fail('LimitExceeded','object size');
    let total=n;for(const v of this.#objects.values())if(v!==old)total+=bytes(v);
    if(total>this.#limits.totalBytes)fail('LimitExceeded','cluster size');
  }
  #emit(type:ResourceEvent['type'],obj:StoredResource){const e:ResourceEvent={type,revision:this.revision,time:this.#time,object:copy(obj)};this.#events.push(e);while(this.#events.length>this.#limits.events||bytes(this.#events)>this.#limits.totalBytes)this.#events.shift();this.#notifying=true;try{for(const fn of [...this.#listeners])try{fn(copy(e))}catch{/* observers cannot roll back commits */}}finally{this.#notifying=false}}
  create(input:Resource):StoredResource{
    this.#assertMutable();
    this.#assertRevision();
    assertJson(input,this.#limits.objectBytes);
    const obj=copy(input) as CoreResource,[kind,ns,name]=this.#identity(obj),k=key(kind,ns,name);
    normalizeSecret(obj);
    prepareWorkload(obj);
    prepareService(obj,this.#serviceIPs());
    prepareSlice(obj,this.#sliceWrite);
    prepareIngress(obj);
    preparePolicy(obj);
    prepareStorage(obj);
    prepareRBAC(obj);
    if(workloadKinds.has(kind)){obj.status=initialStatus(obj);if(generationKinds.has(kind))obj.metadata.generation=1;else delete obj.metadata.generation}
    if(kind==='Namespace')obj.metadata.labels={...obj.metadata.labels,'kubernetes.io/metadata.name':name};
    if(this.#objects.has(k))fail('AlreadyExists',name);
    if(this.#objects.size>=this.#limits.objects)fail('LimitExceeded','object count');
    const previous=this.#rng;
    try{
      obj.metadata={...obj.metadata,uid:this.#uid(),resourceVersion:String(this.#revision+1),creationTimestamp:new Date(epoch+this.#time).toISOString()};
      if(ns)obj.metadata.namespace=ns;else delete obj.metadata.namespace;
      this.#checkOwners(obj,ns);this.#bounded(obj);
    }catch(e){this.#rng=previous;throw e}
    this.#revision++;this.#objects.set(k,obj as StoredResource);this.#emit('ADDED',obj as StoredResource);return copy(obj as StoredResource)
  }
  get(kind:string,name:string,ns='default'){if(!kinds.has(kind))fail('Unsupported','unsupported resource');const v=this.#objects.get(key(kind,kinds.get(kind)?ns:'',name));if(!v)fail('NotFound',name);return copy(v)}
  list(kind?:string,ns?:string,labels:Record<string,string>={}){if(kind!==undefined&&!kinds.has(kind))fail('Unsupported','unsupported resource');return [...this.#objects.values()].filter(o=>(!kind||o.kind===kind)&&(ns===undefined||o.metadata.namespace===ns)&&Object.entries(labels).every(([k,v])=>o.metadata.labels!==undefined&&Object.hasOwn(o.metadata.labels,k)&&o.metadata.labels[k]===v)).map(copy)}
  replace(input:Resource,expectedVersion?:string):StoredResource{
    this.#assertMutable();
    this.#assertRevision();
    assertJson(input,this.#limits.objectBytes);
    const obj=copy(input) as CoreResource,[kind,ns,name]=this.#identity(obj),k=key(kind,ns,name),old=this.#objects.get(k);
    if(!old)fail('NotFound',name);
    normalizeSecret(obj);
    prepareWorkload(obj);
    prepareService(obj,this.#serviceIPs(old),old);
    if(isManagedSlice(old)&&!this.#sliceWrite)fail('Unsupported','controller-managed EndpointSlice');
    prepareSlice(obj,this.#sliceWrite);
    prepareIngress(obj,old);
    preparePolicy(obj,old);
    prepareStorage(obj,old);
    prepareRBAC(obj,old);
    if(kind==='PersistentVolumeClaim'&&!equalJson(obj.spec,old.spec)&&this.list('PersistentVolume').some(p=>record(p.spec?.claimRef)&&p.spec.claimRef.uid===old.metadata.uid))fail('Conflict','PVC binding in progress or complete');
    if(kind==='EndpointSlice')this.#checkOwners({...obj,metadata:{...obj.metadata,uid:old.metadata.uid}},ns);
    let restartPod=false;
    if(workloadKinds.has(kind)){
      if(kind==='Pod'&&!equalJson(obj.spec,old.spec)){
        const next=copy(obj.spec!),prior=copy(old.spec!);
        const nc=next.containers as Record<string,unknown>[],pc=prior.containers as Record<string,unknown>[];
        if(nc.length!==1||pc.length!==1||old.status?.phase==='Succeeded'||old.status?.phase==='Failed')fail('Unsupported','pod spec mutation not implemented; use bindPod or recreate');
        nc[0].image=pc[0].image;
        if(!equalJson(next,prior))fail('Unsupported','only single-container image update supported');
        restartPod=true
      }
      if(kind==='Job'&&!equalJson(obj.spec,old.spec))fail('Unsupported','job spec mutation not implemented');
      obj.status=restartPod?this.podNetworkStatus(old,initialStatus(obj)):copy(old.status);
      if(generationKinds.has(kind)){
        if((kind==='Deployment'||kind==='ReplicaSet')&&!equalJson((obj.spec as Record<string,unknown>).selector,(old.spec as Record<string,unknown>).selector))fail('Invalid','immutable selector');
        const generation=old.metadata.generation!;
        if(!equalJson(obj.spec,old.spec)&&generation>=Number.MAX_SAFE_INTEGER)fail('LimitExceeded','generation exhausted');
        obj.metadata.generation=generation+Number(!equalJson(obj.spec,old.spec));
      }else delete obj.metadata.generation;
      this.#checkOwners({...obj,metadata:{...obj.metadata,uid:old.metadata.uid}},ns)
    }
    if(kind==='Namespace')obj.metadata.labels={...obj.metadata.labels,'kubernetes.io/metadata.name':name};
    if((expectedVersion??obj.metadata.resourceVersion)!==old.metadata.resourceVersion)fail('Conflict','stale resourceVersion');
    for(const field of (['uid','creationTimestamp'] as const))if(obj.metadata[field]!==undefined&&obj.metadata[field]!==old.metadata[field])fail('Invalid','immutable metadata '+field);
    if(old.immutable===true&&(obj.immutable!==true||!equalMap(obj.data,old.data)||!equalMap(obj.binaryData,old.binaryData)))fail('Invalid','immutable resource');
    obj.metadata={...obj.metadata,uid:old.metadata.uid,creationTimestamp:old.metadata.creationTimestamp,resourceVersion:String(this.#revision+1)};
    if(ns)obj.metadata.namespace=ns;else delete obj.metadata.namespace;
    this.#bounded(obj,old);if(restartPod)this.#queue=this.#queue.filter(t=>!(t.name===POD_LIFECYCLE_TASK&&isLifecyclePayload(t.payload)&&t.payload.uid===old.metadata.uid));this.#revision++;this.#objects.set(k,obj as StoredResource);this.#emit('MODIFIED',obj as StoredResource);return copy(obj as StoredResource)
  }
  authorize(principal:string|undefined,query:AuthorizationQuery):AuthorizationResult{
    assertJson(query,2048);
    if(!record(query)||Object.keys(query).some(k=>!['verb','apiGroup','resource','namespace','name'].includes(k))||typeof query.verb!=='string'||!/^[a-z]+$/.test(query.verb)||typeof query.apiGroup!=='string'||query.apiGroup!==''&&!nameOK(query.apiGroup)||typeof query.resource!=='string'||!/^[a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)?$/.test(query.resource)||query.namespace!==undefined&&!dnsLabel(query.namespace)||query.name!==undefined&&!identityName(query.name))fail('Invalid','authorization query');
    const base=query.resource.split('/')[0],def=discovery.find(d=>d.name===base&&(d.apiVersion.includes('/')?d.apiVersion.split('/')[0]:'')===query.apiGroup);
    if(!def||!def.namespaced&&query.namespace!==undefined||query.resource.includes('/')&&!['pods/log','pods/exec','deployments/scale','replicasets/scale'].includes(query.resource))fail('Unsupported','authorization resource or scope');
    if(principal===undefined)return {allowed:true,reason:'Allowed'};
    const identity=validatePrincipal(principal);
    const bindings=this.list('ClusterRoleBinding').concat(def.namespaced&&query.namespace?this.list('RoleBinding',query.namespace):[]);
    for(const binding of bindings){
      if(!(binding.subjects as RBACSubject[]).some(s=>subjectMatches(s,identity)))continue;
      const ref=binding.roleRef as {kind:string;name:string};
      const role=this.#objects.get(key(ref.kind,ref.kind==='Role'?binding.metadata.namespace!:'',ref.name));
      if(role&&(role.rules as RBACRule[]).some(rule=>ruleMatches(rule,query)))return {allowed:true,reason:'Allowed'};
    }
    return {allowed:false,reason:'Forbidden'};
  }
  requireAccess(principal:string|undefined,verb:string,kind:string,name?:string,namespace?:string,subresource?:string){
    if(principal===undefined)return;
    const d=byKind.get(kind);if(!d)fail('Unsupported','authorization kind');
    const resource=d.name+(subresource?'/'+subresource:'');
    const q:AuthorizationQuery={verb,apiGroup:d.apiVersion.includes('/')?d.apiVersion.split('/')[0]:'',resource,...(d.namespaced?{namespace:namespace??'default'}:{}),...(name===undefined?{}:{name})};
    if(!this.authorize(principal,q).allowed)fail('Forbidden',resource+(name?' "'+name+'"':'')+' is forbidden for '+principal+' ('+verb+(q.namespace?' in namespace '+q.namespace:'')+')');
  }
  serviceAccountProblem(pod:StoredResource):string|undefined{
    const name=String(pod.spec?.serviceAccountName??'default');
    if(name==='default')return undefined;
    if(!this.#objects.has(key('ServiceAccount',pod.metadata.namespace!,name)))return 'serviceaccount '+name+' not found';
    return undefined;
  }
  #writeStorage(old:StoredResource,next:StoredResource,consume:()=>void){
    if(equalJson(old,next))return false;
    consume();this.#assertRevision();next.metadata.resourceVersion=String(this.#revision+1);
    this.#bounded(next,old);this.#objects.set(key(next.kind,next.metadata.namespace??'',next.metadata.name),next);this.#revision++;this.#emit('MODIFIED',next);return true;
  }
  #reconcileStorage(consume:()=>void){
    const volumes=[...this.#objects.values()].filter(o=>o.kind==='PersistentVolume');
    const claims=[...this.#objects.values()].filter(o=>o.kind==='PersistentVolumeClaim');
    const lex=(a:string,b:string)=>a<b?-1:a>b?1:0;
    for(const pv of volumes){
      const ref=pv.spec!.claimRef;
      const phase=record(ref)&&typeof ref.uid==='string'?(claims.some(c=>c.metadata.uid===ref.uid&&c.metadata.name===ref.name&&c.metadata.namespace===ref.namespace)?'Bound':'Released'):'Available';
      this.#writeStorage(pv,{...copy(pv),status:{phase}},consume);
    }
    for(const claim of claims){
      if(claim.status?.phase==='Bound')continue;
      const candidates=[...this.#objects.values()].filter(p=>p.kind==='PersistentVolume'&&storageCompatible(p,claim)&&(p.status?.phase==='Available'||p.status?.phase==='Bound'&&record(p.spec!.claimRef)&&p.spec!.claimRef.uid===claim.metadata.uid));
      candidates.sort((a,b)=>Number(b.status?.phase==='Bound')-Number(a.status?.phase==='Bound')||Number(record(b.spec!.claimRef))-Number(record(a.spec!.claimRef))||storageBytes((a.spec!.capacity as Record<string,unknown>).storage)-storageBytes((b.spec!.capacity as Record<string,unknown>).storage)||lex(a.metadata.name,b.metadata.name));
      const pv=candidates[0];if(!pv)continue;
      const next=copy(pv);next.spec!.claimRef={apiVersion:'v1',kind:'PersistentVolumeClaim',namespace:claim.metadata.namespace!,name:claim.metadata.name,uid:claim.metadata.uid};next.status={phase:'Bound'};
      this.#writeStorage(pv,next,consume);
      const bound=copy(claim);bound.spec!.volumeName=pv.metadata.name;bound.status={phase:'Bound',capacity:copy(pv.spec!.capacity),accessModes:copy(pv.spec!.accessModes)};
      this.#writeStorage(claim,bound,consume);
    }
  }
  storageProblem(pod:StoredResource,nodeName?:string):string|undefined{
    for(const claim of podClaims(pod)){
      const pvc=this.#objects.get(key('PersistentVolumeClaim',pod.metadata.namespace!,claim.name));
      if(!pvc)return 'persistentvolumeclaim '+claim.name+' not found';
      if(pvc.status?.phase!=='Bound'||typeof pvc.spec?.volumeName!=='string')return 'unbound persistentvolumeclaim '+claim.name;
      const pv=this.#objects.get(key('PersistentVolume','',pvc.spec.volumeName));
      if(!pv||pv.status?.phase!=='Bound'||!record(pv.spec?.claimRef)||pv.spec.claimRef.uid!==pvc.metadata.uid)return 'volume binding unavailable '+claim.name;
      const modes=pvc.spec!.accessModes as string[];
      if(!claim.readOnly&&modes.every(m=>m==='ReadOnlyMany'))return 'read-only volume '+claim.name;
      if(nodeName&&modes.includes('ReadWriteOnce')&&!modes.includes('ReadWriteMany')){
        const attached=[...this.#objects.values()].filter(p=>p.kind==='Pod'&&p.metadata.namespace===pod.metadata.namespace&&p.status?.phase!=='Succeeded'&&p.status?.phase!=='Failed'&&typeof p.spec?.nodeName==='string'&&podClaims(p).some(c=>c.name===claim.name));
        // Existing mounted consumers take precedence; otherwise first bound consumer reserves the node.
        const owner=attached.find(p=>typeof p.status?.startTime==='string')??attached[0];
        if(owner&&owner.spec?.nodeName!==nodeName)return 'ReadWriteOnce volume in use on another node';
      }
    }
    return undefined;
  }
  #reconcileSlices(consume:()=>void){
    const services=this.list('Service');
    const existing=this.list('EndpointSlice').filter(isManagedSlice);
    if(!services.length&&!existing.length)return;
    const desired=desiredSlices(services,this.list('Pod'));
    const id=(o:Resource)=>key(o.kind,o.metadata.namespace!,o.metadata.name);
    const wanted=new Map(desired.map(o=>[id(o),o]));
    const current=new Map(existing.map(o=>[id(o),o]));
    this.#sliceWrite=true;
    try{
      for(const o of existing)if(!wanted.has(id(o))){consume();this.delete(o.kind,o.metadata.name,o.metadata.namespace)}
      for(const o of desired){
        const prior=current.get(id(o));
        if(!prior){consume();this.create(o);continue}
        if(!equalJson([prior.metadata.labels,prior.metadata.ownerReferences,prior.addressType,prior.ports,prior.endpoints],[o.metadata.labels,o.metadata.ownerReferences,o.addressType,o.ports,o.endpoints])){
          consume();this.replace({...o,metadata:{...prior.metadata,...o.metadata}},prior.metadata.resourceVersion)
        }
      }
    }finally{this.#sliceWrite=false}
  }
  #serviceIPs(exclude?:StoredResource){return new Set([...this.#objects.values()].filter(o=>o.kind==='Service'&&o!==exclude).map(o=>o.spec?.clusterIP))}
  // Pure projection: allocation commits only with the optimistic status write.
  podNetworkStatus(pod:StoredResource,status:Record<string,unknown>):Record<string,unknown>{
    const prior=pod.status?.podIP;
    const result={...status};delete result.podIP;delete result.podIPs;
    const ip=prior??(typeof status.startTime==='string'&&typeof pod.spec?.nodeName==='string'?nextIP(podPool,new Set([...this.#objects.values()].filter(o=>o.kind==='Pod'&&o.metadata.uid!==pod.metadata.uid).map(o=>o.status?.podIP))):undefined);
    if(ip!==undefined){result.podIP=ip;result.podIPs=[{ip}]}
    return result;
  }
  #networkSource(q:NetworkInput){return this.list('Pod',q.source.namespace).find(p=>p.metadata.name===q.source.name&&typeof p.status?.podIP==='string'&&networkFixture(p).running)}
  #dnsService(q:NetworkInput){const name=serviceDNS(q.host,q.source.namespace);return name?this.list('Service',name.namespace).find(s=>s.metadata.name===name.name):undefined}
  diagnosticTools(name:string,namespace:string,container?:string){
    return diagnosticFixture(this.get('Pod',name,namespace),container);
  }
  resolveDNS(query:DNSQuery):DNSResult{
    const q=networkInput(query,false);
    const source=this.#networkSource(q);if(!source)return networkFailure('SourceNotRunning');
    if(!policyAllows(this,policyIdentity(source),dnsIdentity,53,'UDP'))return networkFailure('PolicyDenied');
    const svc=this.#dnsService(q);
    if(!svc)return networkFailure('DNSNotFound');
    const headless=svc.spec!.clusterIP==='None';
    const addresses=headless?[...new Set(readyEndpoints(this,svc,this.list('Pod')).map(e=>e.ip))]:[String(svc.spec!.clusterIP)];
    if(!addresses.length)return networkFailure('NoEndpoints');
    return {ok:true,fqdn:svc.metadata.name+'.'+svc.metadata.namespace+'.svc.cluster.local',addresses,headless};
  }
  connect(request:VirtualRequest):VirtualConnectionResult{
    const q=networkInput(request,true),port=q.port!,protocol=q.protocol!;
    if(protocol!=='http'&&protocol!=='tcp')return networkFailure('UnsupportedProtocol');
    const source=this.#networkSource(q);if(!source)return networkFailure('SourceNotRunning');
    const identity=policyIdentity(source),pods=this.list('Pod'),ip=endpointIPv4(q.host);
    if(!ip&&!policyAllows(this,identity,dnsIdentity,53,'UDP'))return networkFailure('PolicyDenied');
    const svc=ip?this.list('Service').find(s=>s.spec?.clusterIP===q.host):this.#dnsService(q);
    if(!svc){
      if(!ip)return networkFailure('DNSNotFound');
      const pod=pods.find(p=>p.status?.podIP===q.host);
      return pod?policyProbe(this,identity,pod,q.host,port,protocol):!policyAllows(this,identity,undefined,port,'TCP')?networkFailure('PolicyDenied'):networkFailure('UnsupportedBackend');
    }
    const endpoints=readyEndpoints(this,svc,pods);
    if(svc.spec!.clusterIP==='None'){
      // Headless DNS returns a Pod IP; the client port is not translated by a proxy.
      const endpoint=endpoints[0];
      return endpoint?policyProbe(this,identity,endpoint.pod,endpoint.ip,port,protocol):networkFailure('NoEndpoints');
    }
    const servicePort=(svc.spec!.ports as Record<string,unknown>[]).find(p=>p.port===port&&p.protocol==='TCP');
    if(!servicePort)return networkFailure((svc.spec!.ports as Record<string,unknown>[]).some(p=>p.port===port)?'UnsupportedProtocol':'ConnectionRefused');
    for(const endpoint of endpoints){
      const target=endpoint.ports.find(p=>(p.name??'')===(servicePort.name??'')&&p.protocol==='TCP');
      if(target&&portNumber(target.port))return policyProbe(this,identity,endpoint.pod,endpoint.ip,target.port,protocol);
    }
    return networkFailure('NoEndpoints');
  }
  requestIngress(request:IngressRequest):IngressResult{
    assertJson(request,2048);
    if(!record(request)||Object.keys(request).some(k=>k!=='host'&&k!=='path')||typeof request.host!=='string'||!nameOK(request.host.toLowerCase())||endpointIPv4(request.host.toLowerCase())||!validIngressPath(request.path))fail('Invalid','Ingress request host or path');
    const host=request.host.toLowerCase(),path=request.path;
    type Candidate={ing:StoredResource;backend:IngressBackend;path?:IngressPath;hostRank:number;length:number;exact:number};
    const candidates:Candidate[]=[],defaults:Candidate[]=[];
    for(const ing of this.list('Ingress')){
      if(ing.spec?.ingressClassName!==ingressClass)continue;
      for(const rule of (ing.spec.rules??[]) as IngressRule[]){
        if(rule.host&&rule.host!==host)continue;
        for(const p of rule.http.paths)if(ingressPathMatch(p,path))candidates.push({ing,backend:p.backend,path:p,hostRank:rule.host?1:0,length:p.pathType==='Prefix'?(p.path.replace(/\/+$/,'')||'/').length:p.path.length,exact:Number(p.pathType==='Exact')});
      }
      if(ing.spec.defaultBackend)defaults.push({ing,backend:ing.spec.defaultBackend as IngressBackend,hostRank:-1,length:0,exact:0});
    }
    const choices=candidates.length?candidates:defaults;
    if(!choices.length)return {ok:false,reason:'NoRoute',httpStatus:404};
    const rank=(a:Candidate,b:Candidate)=>b.hostRank-a.hostRank||b.length-a.length||b.exact-a.exact;
    choices.sort(rank);
    const best=choices[0];
    if(choices.slice(1).some(x=>rank(best,x)===0&&(x.ing.metadata.uid!==best.ing.metadata.uid||!equalJson(x.backend,best.backend))))return {ok:false,reason:'AmbiguousRoute',httpStatus:503};
    const ns=best.ing.metadata.namespace!,service=best.backend.service;
    const svc=this.list('Service',ns).find(s=>s.metadata.name===service.name);
    const servicePort=(svc?.spec?.ports as Record<string,unknown>[]|undefined)?.find(p=>service.port.number!==undefined?p.port===service.port.number:p.name===service.port.name);
    const route:IngressMatch={name:best.ing.metadata.name,namespace:ns,uid:best.ing.metadata.uid,service:service.name,port:typeof servicePort?.port==='number'?servicePort.port:service.port.number??0,...(best.path?{path:best.path.path,pathType:best.path.pathType}:{})};
    if(!svc)return {ok:false,reason:'ServiceNotFound',httpStatus:503,route};
    if(!servicePort)return {ok:false,reason:'ConnectionRefused',httpStatus:502,route};
    if(servicePort.protocol!=='TCP')return {ok:false,reason:'UnsupportedProtocol',httpStatus:502,route};
    // Ingress controllers resolve backend endpoints directly, including headless Services.
    for(const endpoint of readyEndpoints(this,svc,this.list('Pod'))){
      const target=endpoint.ports.find(p=>(p.name??'')===(servicePort.name??'')&&p.protocol==='TCP');
      if(target&&portNumber(target.port)){
        const result=policyProbe(this,undefined,endpoint.pod,endpoint.ip,target.port,'http');
        return result.ok?{ok:true,httpStatus:200,backend:result.backend,route}:{ok:false,reason:result.reason,httpStatus:502,route};
      }
    }
    return {ok:false,reason:'NoEndpoints',httpStatus:503,route};
  }
  containerLogs(name:string,container?:string,previous=false,ns='default'):string{return containerLogs(this.get('Pod',name,ns),container,previous)}
  scale(kind:string,name:string,replicas:number,expectedVersion:string,ns='default'):StoredResource{
    this.#assertMutable();if(kind!=='Deployment'&&kind!=='ReplicaSet')fail('Unsupported','scale resource');
    nonnegative(replicas,'replicas');
    const obj=this.get(kind,name,ns);
    return this.replace({...obj,spec:{...obj.spec,replicas}},expectedVersion)
  }
  rolloutHistory(name:string,ns='default'){return rolloutHistory(this,name,ns)}
  rollback(name:string,revision?:number,ns='default'){this.#assertMutable();return rollbackDeployment(this,name,revision,ns)}
  bindPod(name:string,nodeName:string,expectedVersion:string,ns='default'):StoredResource{
    this.#assertMutable();this.#assertRevision();
    const old=this.#objects.get(key('Pod',ns,name));
    if(!old)fail('NotFound',name);
    if(old.metadata.resourceVersion!==expectedVersion)fail('Conflict','stale resourceVersion');
    if(!this.#objects.has(key('Node','',nodeName)))fail('NotFound','node not found');
    if(old.spec?.nodeName!==undefined)fail('Conflict','pod already bound');
    if(old.status?.phase!=='Pending')fail('Conflict','pod not pending');
    const account=this.serviceAccountProblem(old);if(account)fail('Conflict',account);
    const storage=this.storageProblem(old,nodeName);if(storage)fail('Conflict',storage);
    const pod=copy(old);pod.spec={...pod.spec,nodeName};pod.metadata.resourceVersion=String(this.#revision+1);
    this.#bounded(pod,old);this.#revision++;this.#objects.set(key('Pod',ns,name),pod);this.#emit('MODIFIED',pod);return copy(pod)
  }
  updateStatus(kind:string,name:string,status:Record<string,unknown>,expectedVersion:string,ns='default'):StoredResource{
    this.#assertMutable();this.#assertRevision();
    if(!workloadKinds.has(kind))fail('Unsupported','status subresource not implemented');
    assertJson(status,this.#limits.objectBytes);
    const k=key(kind,kinds.get(kind)?ns:'',name),old=this.#objects.get(k);
    if(!old)fail('NotFound',name);
    if(old.metadata.resourceVersion!==expectedVersion)fail('Conflict','stale resourceVersion');
    const obj=copy(old);obj.status=copy(status);if(kind==='Pod'){const projected=this.podNetworkStatus(old,obj.status);for(const f of ['podIP','podIPs'])if(Object.hasOwn(status,f)&&!equalJson(status[f],projected[f]))fail('Invalid','managed Pod IP');obj.status=projected}validateStatus(obj);
    obj.metadata.resourceVersion=String(this.#revision+1);
    this.#bounded(obj,old);this.#revision++;this.#objects.set(k,obj);this.#emit('MODIFIED',obj);return copy(obj)
  }
  delete(kind:string,name:string,ns='default'){
    this.#assertMutable();
    this.#assertRevision();
    if(!kinds.has(kind))fail('Unsupported','unsupported resource');
    const k=key(kind,kinds.get(kind)?ns:'',name),obj=this.#objects.get(k);
    if(!obj)fail('NotFound',name);
    if(kind==='PersistentVolumeClaim'&&this.list('Pod',ns).some(p=>p.status?.phase!=='Succeeded'&&p.status?.phase!=='Failed'&&podClaims(p).some(c=>c.name===name)))fail('Conflict','PVC in use by Pod');
    if(kind==='PersistentVolume'&&obj.status?.phase==='Bound')fail('Conflict','PV bound to claim');
    if(kind==='Namespace'&&this.list(undefined,name).length)fail('Unsupported','nonempty namespace deletion not implemented');
    if(kind==='Job')this.#queue=this.#queue.filter(t=>!(t.name===JOB_RETRY_TASK&&isJobRetryPayload(t.payload)&&t.payload.uid===obj.metadata.uid));
    if(kind==='Pod')this.#queue=this.#queue.filter(t=>!(t.name===POD_LIFECYCLE_TASK&&isLifecyclePayload(t.payload)&&t.payload.uid===obj.metadata.uid));
    this.#objects.delete(k);this.#revision++;this.#emit('DELETED',obj);return copy(obj)
  }
  events(){return copy(this.#events)}
  subscribe(fn:(event:ResourceEvent)=>void){if(typeof fn!=='function')fail('Invalid','subscriber');if(this.#listeners.size>=32)fail('LimitExceeded','subscribers');this.#listeners.add(fn);return ()=>this.#listeners.delete(fn)}
  register(name:string,handler:Handler){this.#assertMutable();if(typeof name!=='string'||name.length>128||typeof handler!=='function'||this.#handlers.size>=64||this.#handlers.has(name))fail('Invalid','controller registration');this.#handlers.set(name,handler)}
  schedule(name:string,delay:number,payload:unknown=null,retry:Partial<RetryPolicy>={}){
    this.#assertMutable();
    if(!this.#handlers.has(name)||!Number.isSafeInteger(delay)||delay<0||!Number.isSafeInteger(this.#time+delay)||this.#time+delay>253402300799999-epoch)fail('Invalid','schedule');
    assertJson(payload,this.#limits.objectBytes);
    assertJson(retry,1024);if(!record(retry)||Object.keys(retry).some(k=>k!=='maxAttempts'&&k!=='initialDelayMs'))fail('Invalid','retry policy');
    if(this.#sequence>=Number.MAX_SAFE_INTEGER)fail('LimitExceeded','controller sequence exhausted');
    const policy={...defaultRetry,...retry};
    if(!validRetry(policy))fail('Invalid','retry policy');
    const task:Task={name,due:this.#time+delay,sequence:this.#sequence+1,payload:copy(payload),attempt:1,retry:{maxAttempts:policy.maxAttempts,initialDelayMs:policy.initialDelayMs}};
    if(!this.#canEnqueue(task))fail('LimitExceeded','queue');
    this.#sequence++;this.#queue.push(task)
  }
  #canEnqueue(task:Task){return this.#queue.length<this.#limits.queue&&bytes([...this.#queue,task])<=this.#limits.totalBytes}
  controllerFailures():ControllerFailure[]{return copy(this.#controllerFailures)}
  #recordFailure(failure:ControllerFailure){this.#controllerFailures.push(failure);while(this.#controllerFailures.length>Math.min(64,this.#limits.events)||bytes(this.#controllerFailures)>this.#limits.totalBytes)this.#controllerFailures.shift()}
  #recover(task:Task){
    const failure:ControllerFailure={name:task.name,taskId:task.sequence,attempt:task.attempt,time:this.#time,outcome:'exhausted',reason:'HandlerError',nextDue:null};
    if(task.attempt<task.retry.maxAttempts){
      const due=this.#time+task.retry.initialDelayMs*2**(task.attempt-1);
      const next:Task={...task,due,attempt:task.attempt+1};
      if(due>253402300799999-epoch)failure.reason='ClockLimit';
      else if(!this.#canEnqueue(next))failure.reason='RetryCapacity';
      else{this.#queue.push(next);failure.outcome='retry';failure.nextDue=due}
    }
    this.#recordFailure(failure)
  }
  #enqueueLifecycle(){
    for(const pod of this.#objects.values()){
      if(pod.kind!=='Pod'||this.#queue.some(t=>t.name===POD_LIFECYCLE_TASK&&isLifecyclePayload(t.payload)&&t.payload.uid===pod.metadata.uid))continue;
      const plan=planPod(this,pod);if(!plan)continue;
      const delay=equalJson(pod.status,plan.status)?plan.nextDelay:0;
      if(delay!==null)this.schedule(POD_LIFECYCLE_TASK,delay,lifecyclePayload(pod))
    }
  }
  #enqueueJobRetries(){
    this.#queue=this.#queue.filter(t=>t.name!==JOB_RETRY_TASK||isJobRetryPayload(t.payload)&&[...this.#objects.values()].some(j=>j.kind==='Job'&&j.metadata.uid===(t.payload as {uid:string}).uid&&j.status?.kubesimRetryAt===t.due));
    for(const j of this.#objects.values()){
      if(j.kind!=='Job')continue;
      const at=j.status?.kubesimRetryAt;
      if(typeof at!=='number'||at<=this.#time||this.#queue.some(t=>t.name===JOB_RETRY_TASK&&isJobRetryPayload(t.payload)&&t.payload.uid===j.metadata.uid&&t.due===at))continue;
      this.schedule(JOB_RETRY_TASK,at-this.#time,{uid:j.metadata.uid})
    }
  }
  advance(duration:number){
    this.#assertMutable();if(this.#advancing)fail('Conflict','nested clock advancement');
    const target=this.#time+duration;if(!Number.isSafeInteger(duration)||duration<0||!Number.isSafeInteger(target)||target>253402300799999-epoch)fail('Invalid','duration');
    let steps=0;
    const consume=()=>{if(steps++>=this.#limits.steps)fail('LimitExceeded','controller steps')};
    const reconcile=()=>{this.#reconcileStorage(consume);while(reconcileReplicaStep(this,consume)||reconcileJobStep(this,consume)){/* bounded single writes */}reconcileScheduling(this,consume);this.#enqueueLifecycle();this.#enqueueJobRetries();this.#reconcileSlices(consume)};
    this.#advancing=true;try{reconcile();while(this.#queue.length){this.#queue.sort((a,b)=>a.due-b.due||a.sequence-b.sequence);const task=this.#queue[0];if(task.due>target)break;consume();const handler=this.#handlers.get(task.name);if(!handler)fail('Invalid','missing controller '+task.name);this.#queue.shift();this.#time=task.due;const before=this.#revision;try{handler(this,copy(task.payload),{attempt:task.attempt,maxAttempts:task.retry.maxAttempts,taskId:task.sequence})}catch{this.#recover(task)}if(this.#revision!==before||task.name===JOB_RETRY_TASK)reconcile()}
    this.#time=target;}finally{this.#advancing=false}
  }
  snapshot():Snapshot{if(this.#advancing)fail('Conflict','snapshot during controller execution');const body={schema:1 as const,profile,seed:this.#seed,limits:{...this.#limits},rng:this.#rng,revision:this.#revision,sequence:this.#sequence,time:this.#time,objects:this.list(),events:this.events(),queue:copy(this.#queue),controllerFailures:this.controllerFailures()};const s={...body,checksum:snapshotChecksum(body)};if(bytes(s)>this.#limits.snapshotBytes)fail('LimitExceeded','snapshot');return s}
  static restore(input:unknown,controllers:Record<string,Handler>={}):Cluster{
    assertJson(input,defaults.snapshotBytes);
    const s=input as Snapshot;
    if(!s||s.schema!==1||(s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&s.profile!==ingressProfile&&s.profile!==endpointsProfile&&s.profile!==servicesProfile&&s.profile!==jobsProfile&&s.profile!==replicaProfile&&s.profile!==schedulerProfile&&s.profile!==lifecycleProfile&&s.profile!==workloadProfile&&s.profile!==legacyProfile)||bytes(s)>defaults.snapshotBytes)fail('Invalid','snapshot schema, profile or size');
    const {checksum:expected,...body}=s;if(typeof expected!=='string'||snapshotChecksum(body)!==expected)fail('Invalid','snapshot checksum');
    if(!record(s.limits)||Object.keys(s.limits).length!==Object.keys(defaults).length||!Object.keys(defaults).every(k=>Object.hasOwn(s.limits,k)))fail('Invalid','snapshot limits');
    const c=new Cluster(s.seed,s.limits);
    if(bytes(s)>c.#limits.snapshotBytes||!Array.isArray(s.objects)||!Array.isArray(s.events)||!Array.isArray(s.queue)||!Array.isArray(s.controllerFailures)||s.controllerFailures.length>Math.min(64,c.#limits.events)||s.objects.length>c.#limits.objects||s.events.length>c.#limits.events||s.queue.length>c.#limits.queue)fail('Invalid','snapshot limits');
    for(const k of (['revision','sequence','time','rng'] as const))if(!Number.isSafeInteger(s[k])||s[k]<0)fail('Invalid','snapshot counter');
    if(s.revision<4||!s.rng||s.rng>4294967295||s.time>253402300799999-epoch)fail('Invalid','snapshot clock/rng');
    if(s.objects.some(o=>!record(o)||!record(o.metadata)))fail('Invalid','snapshot object');
    if(s.profile===legacyProfile&&(s.objects.some(o=>!coreKinds.has(o.kind))||s.events.some(e=>!e?.object||!coreKinds.has(e.object.kind))))fail('Invalid','legacy profile contains workloads');
    if(s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&s.profile!==ingressProfile&&s.profile!==endpointsProfile&&s.profile!==servicesProfile&&(s.objects.some(o=>o.kind==='Service'||o.kind==='Pod'&&(o.status?.podIP!==undefined||o.status?.podIPs!==undefined))||s.events.some(e=>e?.object?.kind==='Service'||e?.object?.kind==='Pod'&&(e.object.status?.podIP!==undefined||e.object.status?.podIPs!==undefined))))fail('Invalid','legacy profile contains network state');
    if(s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&s.profile!==ingressProfile&&s.profile!==endpointsProfile&&(s.objects.some(o=>o.kind==='EndpointSlice')||s.events.some(e=>e?.object?.kind==='EndpointSlice')))fail('Invalid','legacy profile contains EndpointSlices');
    if(s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&s.profile!==ingressProfile&&(s.objects.some(o=>o.kind==='Ingress')||s.events.some(e=>e?.object?.kind==='Ingress')))fail('Invalid','legacy profile contains Ingress');
    if(s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&(s.objects.some(o=>o.kind==='NetworkPolicy')||s.events.some(e=>e?.object?.kind==='NetworkPolicy')))fail('Invalid','legacy profile contains NetworkPolicy');
    if(s.profile!==profile&&s.profile!==storageProfile&&(s.objects.some(o=>storageKinds.has(o.kind))||s.events.some(e=>e?.object&&storageKinds.has(e.object.kind))))fail('Invalid','legacy profile contains storage');
    if(s.profile!==profile&&(s.objects.some(o=>rbacKinds.has(o.kind))||s.events.some(e=>e?.object&&rbacKinds.has(e.object.kind))))fail('Invalid','legacy profile contains RBAC');
    c.#objects.clear();const uids=new Set<string>(),versions=new Set<string>(),serviceIPs=new Set<unknown>(),podIPs=new Set<unknown>();
    for(const o of [...s.objects].sort((a,b)=>Number(b.kind==='Namespace')-Number(a.kind==='Namespace'))){const [kind,ns,name]=c.#identity(o),k=key(kind,ns,name),m=o.metadata;if(workloadKinds.has(kind)){const validated=copy(o);prepareWorkload(validated);validateStatus(validated);if(!equalJson(validated.spec,o.spec)||(generationKinds.has(kind)&&(!Number.isSafeInteger(m.generation)||m.generation!<1))||(!generationKinds.has(kind)&&m.generation!==undefined))fail('Invalid','snapshot workload defaults or generation')}if(kind==='Service'){const validated=copy(o);prepareService(validated,serviceIPs,o);if(!equalJson(validated.spec,o.spec)||!equalJson(validated.status,o.status)||m.generation!==undefined)fail('Invalid','snapshot Service defaults or status');if(o.spec?.clusterIP!=='None')serviceIPs.add(o.spec?.clusterIP)}if(rbacKinds.has(kind)){const validated=copy(o);prepareRBAC(validated,o);if(!equalJson(validated,o))fail('Invalid','snapshot RBAC defaults')}if(storageKinds.has(kind)){const validated=copy(o);prepareStorage(validated,o,true);if(!equalJson(validated,o))fail('Invalid','snapshot storage defaults')}if(kind==='NetworkPolicy'){const validated=copy(o);preparePolicy(validated,o);if(!equalJson(validated,o)||!Number.isSafeInteger(m.generation)||m.generation!<1)fail('Invalid','snapshot NetworkPolicy defaults or generation')}if(kind==='Ingress'){const validated=copy(o);prepareIngress(validated,o);if(!equalJson(validated,o)||!Number.isSafeInteger(m.generation)||m.generation!<1)fail('Invalid','snapshot Ingress defaults or generation')}if(kind==='EndpointSlice'){const validated=copy(o);prepareSlice(validated,true);if(!equalJson(validated,o))fail('Invalid','snapshot EndpointSlice defaults')}if(kind==='Pod'){validatePodIP(o,podIPs);if(o.status?.podIP!==undefined)podIPs.add(o.status.podIP)}if((ns&&m.namespace!==ns)||(!ns&&m.namespace!==undefined)||c.#objects.has(k)||typeof m.uid!=='string'||!/^[0-9a-f]{32}$/.test(m.uid)||uids.has(m.uid)||!validRevision(m.resourceVersion,s.revision)||versions.has(m.resourceVersion)||!Number.isFinite(Date.parse(m.creationTimestamp))||Date.parse(m.creationTimestamp)<epoch||Date.parse(m.creationTimestamp)>epoch+s.time||(kind==='Namespace'&&m.labels?.['kubernetes.io/metadata.name']!==name))fail('Invalid','snapshot metadata');c.#bounded(o);uids.add(m.uid);versions.add(m.resourceVersion);c.#objects.set(k,copy(o))}
    // Preserve original insertion order for deterministic list and replay.
    c.#objects=new Map(s.objects.map(o=>[key(o.kind,o.metadata.namespace??'',o.metadata.name),copy(o)]));
    for(const o of c.#objects.values())c.#checkOwners(o,o.metadata.namespace??'');
    for(const pvc of c.list('PersistentVolumeClaim'))if(pvc.status?.phase==='Bound'){
      const pv=c.#objects.get(key('PersistentVolume','',String(pvc.spec?.volumeName)));
      if(!pv||pv.status?.phase!=='Bound'||!record(pv.spec?.claimRef)||pv.spec.claimRef.uid!==pvc.metadata.uid||!storageCompatible(pv,pvc)||!equalJson(pvc.status.capacity,pv.spec.capacity)||!equalJson(pvc.status.accessModes,pv.spec.accessModes))fail('Invalid','snapshot PVC binding');
    }
    const claimed=new Set<string>();for(const pv of c.list('PersistentVolume')){
      if((pv.status?.phase==='Pending'||pv.status?.phase==='Available')&&record(pv.spec?.claimRef)&&pv.spec.claimRef.uid!==undefined)fail('Invalid','snapshot unbound PV has claim UID');
      if(pv.status?.phase!=='Bound'||!record(pv.spec?.claimRef))continue;
      const uid=String(pv.spec.claimRef.uid);if(claimed.has(uid))fail('Invalid','duplicate PV binding');claimed.add(uid);
      const pvc=c.list('PersistentVolumeClaim').find(x=>x.metadata.uid===uid);
      if(pvc&&(!storageCompatible(pv,pvc)||pvc.status?.phase==='Bound'&&pvc.spec?.volumeName!==pv.metadata.name))fail('Invalid','snapshot PV binding');
    }
    for(const [name,handler] of Object.entries(controllers))c.register(name,handler);
    const seq=new Set(),lifecycleUids=new Set<string>(),jobRetries=new Set<string>();for(const t of s.queue){if(t?.name===JOB_RETRY_TASK){if((s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&s.profile!==ingressProfile&&s.profile!==endpointsProfile&&s.profile!==servicesProfile&&s.profile!==jobsProfile)||!isJobRetryPayload(t.payload)||jobRetries.has(t.payload.uid+':'+t.due))fail('Invalid','snapshot job retry task');jobRetries.add(t.payload.uid+':'+t.due)}if(t?.name===POD_LIFECYCLE_TASK){if((s.profile!==profile&&s.profile!==storageProfile&&s.profile!==policyProfile&&s.profile!==ingressProfile&&s.profile!==endpointsProfile&&s.profile!==servicesProfile&&s.profile!==jobsProfile&&s.profile!==replicaProfile&&s.profile!==schedulerProfile&&s.profile!==lifecycleProfile)||!isLifecyclePayload(t.payload)||lifecycleUids.has(t.payload.uid))fail('Invalid','snapshot lifecycle task');lifecycleUids.add(t.payload.uid)}if(!t||!validRetry(t.retry)||!Number.isSafeInteger(t.attempt)||t.attempt<1||t.attempt>t.retry.maxAttempts||!c.#handlers.has(t.name)||!Number.isSafeInteger(t.due)||t.due<s.time||t.due>253402300799999-epoch||!Number.isSafeInteger(t.sequence)||t.sequence<1||t.sequence>s.sequence||seq.has(t.sequence)||bytes(t.payload)>c.#limits.objectBytes)fail('Invalid','snapshot task');seq.add(t.sequence)}
    if(bytes(s.events)>c.#limits.totalBytes||bytes(s.queue)>c.#limits.totalBytes||bytes(s.controllerFailures)>c.#limits.totalBytes)fail('Invalid','snapshot history size');
    let lastRevision=0,lastTime=0;
    for(const e of s.events){
      if(!e||!['ADDED','MODIFIED','DELETED'].includes(e.type)||!validRevision(e.revision,s.revision)||Number(e.revision)<=lastRevision||!Number.isSafeInteger(e.time)||e.time<lastTime||e.time>s.time||!record(e.object)||!record(e.object.metadata)||!registered(e.object)||typeof e.object.metadata.uid!=='string'||!/^[0-9a-f]{32}$/.test(e.object.metadata.uid)||!validRevision(e.object.metadata.resourceVersion,Number(e.revision))||bytes(e.object)>c.#limits.objectBytes)fail('Invalid','snapshot event');
      if(e.type!=='DELETED'&&e.object.metadata.resourceVersion!==e.revision)fail('Invalid','snapshot event revision');
      if(e.object.kind==='Pod')validatePodIP(e.object,new Set());
      lastRevision=Number(e.revision);lastTime=e.time
    }
    for(const f of s.controllerFailures)if(!f||typeof f.name!=='string'||f.name.length>128||!Number.isSafeInteger(f.taskId)||f.taskId<1||f.taskId>s.sequence||!Number.isSafeInteger(f.attempt)||f.attempt<1||f.attempt>5||!Number.isSafeInteger(f.time)||f.time<0||f.time>s.time||!['retry','exhausted'].includes(f.outcome)||!['HandlerError','RetryCapacity','ClockLimit'].includes(f.reason)||(f.outcome==='retry'?(f.reason!=='HandlerError'||!Number.isSafeInteger(f.nextDue)||f.nextDue===null||f.nextDue<=f.time||f.nextDue>253402300799999-epoch):f.nextDue!==null))fail('Invalid','snapshot controller failure');
    c.#controllerFailures=copy(s.controllerFailures);
    c.#rng=s.rng;c.#revision=s.revision;c.#sequence=s.sequence;c.#time=s.time;c.#events=copy(s.events);c.#queue=copy(s.queue);return c
  }
}
