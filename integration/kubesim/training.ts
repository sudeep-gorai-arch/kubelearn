import {lessons,challenges,stars,demoManifest,labModels} from '@kube/shared';
import {Adapter,engineCommit,endpointPods,legacyEditorInput,manifests,type View} from './adapter.js';
import {fixture} from './node.js';
import {Session} from './vendor/packages/sdk/index.js';
import type {Snapshot} from './vendor/packages/core/index.js';
export const trainingVersion='phase64-v3';
export const lessonIds=['pods:6','pods:7','replicasets:6','deployments:6','services:6','config:6','volumes:6','namespaces:6','ingress:6'] as const;
export const challengeIds=['image','selector','port','replicas','namespace','rollout','compound-web','crash'] as const;
export const companionIds:Record<string,string>={pods:'pods:6',replicasets:'replicasets:6',deployments:'deployments:6',services:'services:6',volumes:'volumes:6',namespaces:'namespaces:6',ingress:'ingress:6',config:'config:6'};
export const learningFlag=(value:unknown)=>value==='true';
export type ExerciseKind='lesson'|'challenge';
export type Operation={command:string;yaml?:string};
export const scope=(kind:ExerciseKind,id:string)=>kind==='lesson'?lessonIds.some(x=>x===id):challengeIds.some(x=>x===id);
const service=(selector='web',port=80,name='web')=>'apiVersion: v1\nkind: Service\nmetadata: {name: '+name+'}\nspec: {selector: {app: '+selector+'}, ports: [{port: '+port+', targetPort: '+port+'}]}';
const bad=demoManifest.replace('nginx:1.27','nginx:kubesim-missing');
// Actual supported failing container, not the legacy invented image alias.
const crash=demoManifest.replace('image: nginx:1.27','image: busybox:1.36\n          command: ["false"]');
const ns='apiVersion: v1\nkind: Namespace\nmetadata: {name: staging}';
const pv='apiVersion: v1\nkind: PersistentVolume\nmetadata: {name: training-pv}\nspec: {capacity: {storage: 2Gi}, accessModes: [ReadWriteOnce], storageClassName: "", hostPath: {path: /simulation/training}}';
export function exercise(kind:ExerciseKind,id:string){
 if(!scope(kind,id))throw Error('Unsupported exercise');
 if(kind==='lesson'){
  const [lesson,index]=id.split(':'),s=lessons.find(l=>l.id===lesson)?.steps[Number(index)];
  if(s?.type!=='playground')throw Error('Curriculum mismatch');
  return {title:s.title,manifest:(s.manifest??demoManifest).replace('kind: Ingress\nmetadata:\n  name: training\nspec:\n','kind: Ingress\nmetadata:\n  name: training\nspec:\n  ingressClassName: kubesim\n'),objective:s.goal==='heal'?'Delete the initial managed Pod and observe a new ready UID.':s.goal==='scale'?'Reconcile three ready owned Pods.':s.goal==='volume'?'Create the training PVC and bind it to the supplied PV.':s.goal==='ingress'?'Create the training Ingress using the kubesim class and existing web Service.':s.goal==='service'?'Create training Service with a ready web endpoint.':s.goal==='config'?'Create training ConfigMap with mode production.':'Create training Namespace.'};
 }
 const c=challenges.find(x=>x.id===id)!;
 const manifest=id==='crash'?crash:id==='image'||id==='rollout'?bad:id==='compound-web'?bad+'\n---\n'+service('wrong',81):id==='selector'?service('wrong'):id==='port'?service('web',81):id==='replicas'?demoManifest.replace('replicas: 1','replicas: 0'):demoManifest.replace('  name: web','  name: web\n  namespace: staging');
 return {title:c.title,manifest,objective:id==='crash'?'Repair the repeatedly failing BusyBox container: restore nginx:1.27 and remove the failing command.':id==='compound-web'||id==='port'?'Restore healthy web workload and Service port/targetPort 80.':id==='selector'?'Restore ready web endpoints.':id==='namespace'?'Restore web Deployment in default namespace.':'Restore a ready web Deployment using nginx:1.27.'};
}
export async function trainingFixture(kind:ExerciseKind,id:string):Promise<Snapshot>{
 const ex=exercise(kind,id),p=new Session(555,{},undefined,fixture());
 const apply=async(y:string)=>{for(const doc of manifests(y)){const r=await p.execute('kubectl apply -f -',undefined,doc);if(r.exitCode!==0)throw Error('Invalid training fixture: '+r.stderr)}};
 try{
  if(kind==='lesson'){if(id==='volumes:6')await apply(pv);if(id==='ingress:6')await apply(service());}
  else{if(id==='namespace'){const r=await p.execute('kubectl delete deployment/web');if(r.exitCode!==0)throw Error('fixture delete');await p.advanceTime(12000);await apply(ns)}await apply(ex.manifest)}
  await p.advanceTime(12000);
  // A 12s sample can land at the restart boundary, when the container is briefly Running.
  // Observe a genuine backoff state in bounded deterministic increments; fail fixture setup if absent.
  if(kind==='challenge'&&id==='crash'){
   const backoff=async()=>(await p.inspect()).some(r=>r.kind==='Pod'&&Array.isArray(r.status?.containerStatuses)&&r.status.containerStatuses.some(c=>record(record(record(c).state).waiting).reason==='CrashLoopBackOff'));
   for(let i=0;i<8&&!await backoff();i++)await p.advanceTime(1000);
   if(!await backoff())throw Error('Crash fixture did not reach actual CrashLoopBackOff');
  }
  return (await p.snapshot()).cluster;
 }finally{await p.dispose()}
}
export async function trainingNode(kind:ExerciseKind,id:string){
 const initial=await trainingFixture(kind,id);
 const factory=async()=>new Session(555,{},undefined,initial);
 return new Adapter(await factory(),factory);
}
const find=(s:View[],kind:string,name:string,namespace='default')=>s.find(x=>x.kind===kind&&x.name===name&&x.namespace===namespace);
const owned=(s:View[],workload:View|undefined)=>!workload?[]:s.filter(p=>p.kind==='Pod'&&p.namespace===workload.namespace&&(workload.kind==='ReplicaSet'?p.owner===workload.key:s.some(r=>r.kind==='ReplicaSet'&&r.owner===workload.key&&r.key===p.owner)));
const healthy=(p:View)=>p.ready===true&&p.status==='Running';
const record=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const image=(w:View|undefined)=>{const containers=record(record(w?.spec.template).spec).containers;return Array.isArray(containers)&&containers.length===1?record(containers[0]).image:undefined};
const readyWeb=(s:View[])=>{const w=find(s,'Deployment','web'),pods=owned(s,w);return image(w)==='nginx:1.27'&&Number(w?.spec.replicas)>0&&pods.length===Number(w?.spec.replicas)&&pods.every(healthy)?pods:[]};
export function objective(kind:ExerciseKind,id:string,s:View[],initial:View[]){
 if(!scope(kind,id))return false;
 if(kind==='lesson'){
  if(id==='pods:6'||id==='replicasets:6'||id==='deployments:6'){const w=find(s,id==='replicasets:6'?'ReplicaSet':'Deployment',id==='pods:6'?'web':'training'),ps=owned(s,w);return w?.spec.replicas===3&&image(w)==='nginx:1.27'&&ps.length===3&&ps.every(healthy)}
  if(id==='pods:7'){const old=owned(initial,find(initial,'Deployment','web')),now=readyWeb(s);return old.length===1&&now.length===1&&now[0].uid!==old[0].uid&&now[0].owner===old[0].owner}
  if(id==='services:6'){const svc=find(s,'Service','training');return !!svc&&endpointPods(s,svc).some(p=>readyWeb(s).some(w=>w.uid===p.uid))}
  if(id==='config:6')return record(find(s,'ConfigMap','training')?.data).mode==='production';
  if(id==='volumes:6')return find(s,'PersistentVolumeClaim','training')?.status==='Bound'&&find(s,'PersistentVolumeClaim','training')?.boundVolume==='training-pv';
  if(id==='namespaces:6')return !!find(s,'Namespace','training','');
  if(id==='ingress:6'){const ing=find(s,'Ingress','training'),svc=find(s,'Service','web');const rules=ing?.spec.rules;return ing?.spec.ingressClassName==='kubesim'&&Array.isArray(rules)&&rules.some(r=>record(r).host==='training.example'&&Array.isArray(record(record(r).http).paths)&&(record(record(r).http).paths as unknown[]).some(p=>record(p).path==='/'&&record(p).pathType==='Prefix'&&record(record(record(p).backend).service).name==='web'&&record(record(record(record(p).backend).service).port).number===80))&&!!svc&&endpointPods(s,svc).length>0}
  return false
 }
 const pods=readyWeb(s);if(!pods.length)return false;
 if(['selector','port','compound-web'].includes(id)){
  const svc=find(s,'Service','web');if(!svc||!endpointPods(s,svc).some(p=>pods.some(w=>w.uid===p.uid)))return false;
  if(id!=='selector'){const ports=svc.spec.ports;if(!Array.isArray(ports)||!ports.some(p=>record(p).port===80&&record(p).targetPort===80))return false}
 }
 return true
}
export async function verifiedObjective(a:Adapter,kind:ExerciseKind,id:string,state:View[],initial:View[]){
 if(!objective(kind,id,state,initial))return false;
 if(kind==='lesson'&&id==='ingress:6')return (await a.requestIngress({host:'training.example',path:'/'})).ok;
 return true
}
export async function trainingStep(a:Adapter,op:Operation,index:number){
 const r=await a.execute('training'+index,op.command,legacyEditorInput(op.command,op.yaml??''));
 const state=await a.advanceTime(12000);return {...r,state};
}
// The server derives the objective, fixture, count and score. No client result, state or hints accepted.
export async function replay(kind:ExerciseKind,id:string,operations:Operation[]){
 if(!scope(kind,id)||operations.length<1||operations.length>100||new TextEncoder().encode(JSON.stringify(operations)).length>30000)return null;
 const a=await trainingNode(kind,id);try{
  const initial=await a.inspect();if(objective(kind,id,initial,initial))throw Error('Fixture already solved');
  for(const [i,op] of operations.entries()){
   if(!op.command.trim()||op.command.length>512||op.yaml!==undefined&&new TextEncoder().encode(op.yaml).length>16384)return null;
   const r=await trainingStep(a,op,i);
   if(r.ok&&await verifiedObjective(a,kind,id,r.state,initial)){
    if(i!==operations.length-1)return null;
    return {correct:true as const,commands:operations.length,...(kind==='challenge'?{score:{challengeId:id,commands:operations.length,hints:0,stars:stars(operations.length,0)}}:{})}
   }
  }return null
 }catch{return null}finally{await a.dispose()}
}
export function curriculumInventory(){return lessons.map(l=>({id:l.id,xp:l.xp,steps:l.steps.length,labs:l.steps.flatMap((s,i)=>s.type==='concept-lab'?[{id:l.id+':'+i,mode:s.mode,labId:s.labId,policy:s.mode==='demo'&&companionIds[s.labId]?'optional engine companion':'legacy assessment/model',controls:labModels[s.labId].controls.length}]:[]),practical:l.steps.flatMap((s,i)=>s.type==='playground'?[{id:l.id+':'+i,policy:scope('lesson',l.id+':'+i)?'opt-in engine':'legacy'}]:[])}))}
export const trainingPin={engineCommit,trainingVersion};
