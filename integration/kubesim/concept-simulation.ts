import {labAnswer,validLabInput,type LabOutcome} from '@kube/shared';
import {Adapter,endpointPods,type View} from './adapter.js';
import {Cluster,learningNodeStatus} from './vendor/packages/core/index.js';
import {hasEngineConcept,type EngineConceptId} from './concept-scope.js';

export type EngineConceptResult={outcome:LabOutcome;state:View[]};
export function conceptFixture(id:EngineConceptId){
 const cluster=new Cluster(555,{objects:120});
 for(const [i,name] of ['worker-1','worker-2'].entries()){
  const node=cluster.create({apiVersion:'v1',kind:'Node',metadata:{name,labels:{pool:i===0?'general':'dedicated'}},spec:id==='scheduling'&&i===1?{taints:[{key:'dedicated',value:'yes',effect:'NoSchedule'}]}:{}});
  cluster.updateStatus('Node',name,learningNodeStatus(),node.metadata.resourceVersion);
 }
 return cluster.snapshot();
}
type Doc=Record<string,unknown>;
const yaml=(doc:Doc)=>JSON.stringify(doc);
const manifest=(kind:string,name:string,spec:Doc,namespace='default',apiVersion='v1')=>({apiVersion,kind,metadata:{name,namespace},spec});
const container=(image:string)=>image==='bad-image'?{name:'nginx',image:'nginx:kubesim-missing'}:image==='crash'?{name:'nginx',image:'busybox:1.36',command:['false']}:{name:'nginx',image};
const pod=(name:string,label:string,spec:Doc={},namespace='default')=>({...manifest('Pod',name,{containers:[container('nginx:1.27')],...spec},namespace),metadata:{name,namespace,labels:{app:label}}});
const workload=(kind:'Deployment'|'ReplicaSet',image:string,count:number,label='web',namespace='default',name='web')=>manifest(kind,name,{replicas:count,selector:{matchLabels:{app:label}},template:{metadata:{labels:{app:label}},spec:{containers:[container(image)]}}},namespace,'apps/v1');
const service=(label:string,port=80,namespace='default')=>manifest('Service','web',{selector:{app:label},ports:[{port,targetPort:80}]},namespace);
const ns=(name:string)=>({apiVersion:'v1',kind:'Namespace',metadata:{name}});
const pv=(capacity:string)=>({apiVersion:'v1',kind:'PersistentVolume',metadata:{name:'disk'},spec:{capacity:{storage:capacity+'Gi'},accessModes:['ReadWriteOnce'],storageClassName:'',hostPath:{path:'/simulation/lesson'}}});
const pvc=(request:string)=>manifest('PersistentVolumeClaim','claim',{accessModes:['ReadWriteOnce'],storageClassName:'',resources:{requests:{storage:request+'Gi'}}});
const ready=(p:View)=>p.kind==='Pod'&&p.ready===true;
const describePods=(state:View[])=>state.filter(p=>p.kind==='Pod').map(p=>p.name+': '+(p.status??'Unknown')+(p.node?' on '+p.node:'')).join('; ')||'No Pods observed.';
const checkAbort=(signal?:AbortSignal)=>{if(signal?.aborted)throw Error('Concept simulation cancelled')};

/** Run one complete control selection in a fresh isolated cluster. No grading or persistence. */
export async function evaluateEngineConcept(adapter:Adapter,id:EngineConceptId,values:string[],signal?:AbortSignal):Promise<EngineConceptResult>{
 if(!hasEngineConcept(id)||!validLabInput(id,labAnswer(values)))throw Error('Invalid concept controls');
 const [a,b]=values;
 let state=await adapter.inspect(),serial=0;
 const events:string[]=[];
 async function run(command:string,doc?:Doc,expectedOk=true){
  checkAbort(signal);
  const r=await adapter.execute('concept-'+serial++,command,doc?yaml(doc):undefined);
  checkAbort(signal);state=r.state;events.push('$ '+command,r.text);
  if(r.ok!==expectedOk)throw Error('Unexpected engine operation result: '+command+' '+r.text);
  return r;
 }
 const apply=(doc:Doc,expectedOk=true)=>run('kubectl apply -f -',doc,expectedOk);
 const advance=async(ms=12000)=>{checkAbort(signal);state=await adapter.advanceTime(ms);checkAbort(signal)};
 const observe=async()=>{checkAbort(signal);state=await adapter.inspect();checkAbort(signal)};
 const countReady=()=>state.filter(ready).length;
 const target=(namespace='default')=>state.find(r=>r.kind==='Service'&&r.name==='web'&&r.namespace===namespace);
 const endpoints=(namespace='default')=>{const s=target(namespace);return s?endpointPods(state,s):[]};
 const result=(values:string[],healthy:boolean,message:string):EngineConceptResult=>({outcome:{values,healthy,message,engine:'cluster',events},state:structuredClone(state)});
 const deploy=async(image:string,count:number,label='web',namespace='default',kind:'Deployment'|'ReplicaSet'='Deployment')=>{await apply(workload(kind,image,count,label,namespace));await advance()};
 const connect=async(host:string,port=80)=>{checkAbort(signal);const r=await adapter.connect({source:{name:'lesson-client',namespace:'default'},host,port,protocol:'http'});checkAbort(signal);events.push('Virtual HTTP '+host+':'+port,JSON.stringify(r));return r};
 const stabilizeCrash=async()=>{for(let i=0;i<8&&!state.some(p=>p.kind==='Pod'&&p.status==='CrashLoopBackOff');i++)await advance(1000)};
 switch(id){
 case 'kubectl':{
  const accepted=a!=='Unknown'&&b!=='INVALID';
  const doc=a==='Deployment'?workload('Deployment','nginx:1.27',1,b,'default',b):manifest(a,b,{containers:[container('nginx:1.27')]});
  const r=await apply(doc,accepted);
  if(r.ok)await advance();
  return result([a,b,r.ok?'Accepted':'Rejected'],r.ok,r.text.trim());
 }
 case 'pods':case 'replicasets':{
  const image=id==='pods'?a:b,count=Number(id==='pods'?b:a);
  await deploy(image,count,'web','default',id==='pods'?'Deployment':'ReplicaSet');
  if(image==='crash')await stabilizeCrash();
  const n=countReady();
  return result(id==='pods'?[image,count+' desired',n+' ready']:[count+' desired','web',n+' ready'],n===count,describePods(state)+(image==='bad-image'?' (bad-image maps to the engine missing-image fixture.)':image==='crash'?' (crash maps to a failing BusyBox process.)':''));
 }
 case 'services':case 'labels':case 'capstone':{
  const label=id==='labels'?b:'web',image=id==='capstone'?a:'nginx:1.27',selector=id==='capstone'?b:a,port=id==='services'?Number(b):80;
  await deploy(image,2,label);await apply(service(selector,port));await advance();
  const n=endpoints().length;
  return result(id==='capstone'?[countReady()+' ready Pods','app='+selector,n+' endpoints']:[id==='labels'?'app='+label:'Port '+port,'app='+selector,n+' endpoints'],n>0,n+' ready endpoints. '+describePods(state)+(image==='bad-image'?' (Engine missing-image fixture.)':''));
 }
 case 'volumes':{
  await apply(pv(a));await apply(pvc(b));
  await apply(pod('storage-app','storage',{containers:[{...container('nginx:1.27'),volumeMounts:[{name:'data',mountPath:'/data'}]}],volumes:[{name:'data',persistentVolumeClaim:{claimName:'claim'}}]}));await advance();
  const claim=state.find(r=>r.kind==='PersistentVolumeClaim'&&r.name==='claim'),p=state.find(r=>r.kind==='Pod'&&r.name==='storage-app');
  return result([a+'Gi',claim?.status??'Missing',p?.status??'Unknown'],claim?.status==='Bound'&&p?.ready===true,'Claim '+(claim?.status??'unknown')+(claim?.boundVolume?' to '+claim.boundVolume:'')+'. '+describePods(state)+' Disk contents are not simulated.');
 }
 case 'namespaces':{
  await apply(ns('training'));const r=await apply(workload('Deployment','nginx:1.27',Number(b),'web',a),a!=='missing');if(r.ok)await advance();
  return result([a,r.ok?'Created':'Rejected',countReady()+' ready'],r.ok,r.ok?describePods(state):r.text.trim());
 }
 case 'ingress':{
  await deploy('nginx:1.27',2);await apply(service('web'));
  const backend={service:{name:'web',port:{number:80}}};
  await apply(manifest('Ingress','web',{ingressClassName:'kubesim',rules:[{host:'training.example',http:{paths:['/web','/api'].map(path=>({path,pathType:'Prefix',backend}))}}]},'default','networking.k8s.io/v1'));await advance();
  checkAbort(signal);const r=await adapter.requestIngress({host:a,path:b});checkAbort(signal);events.push('Virtual Ingress '+a+b,JSON.stringify(r));await observe();
  return result([a+b,r.ok?'Matched':r.reason,r.ok?'HTTP '+r.httpStatus:'HTTP '+r.httpStatus],r.ok,'Virtual HTTP '+r.httpStatus+(r.ok?' via '+r.backend.name:': '+r.reason));
 }
 case 'jobs':{
  await apply(manifest('Job','lesson-job',{completions:Number(a),parallelism:Number(b),backoffLimit:1,template:{metadata:{labels:{app:'lesson-job'}},spec:{restartPolicy:'Never',containers:[{name:'task',image:'busybox:1.36',command:['true']}]}}},'default','batch/v1'));
  for(let i=0;i<4;i++){await advance();if(state.filter(p=>p.kind==='Pod'&&p.status==='Succeeded').length>=Number(a))break}
  await run('kubectl get jobs');const done=state.filter(p=>p.kind==='Pod'&&p.status==='Succeeded').length;
  return result([a+' completions',b+' parallelism',done+' succeeded'],done===Number(a),done+' successful task Pods observed.');
 }
 case 'scheduling':{
  await apply(pod('placement','placement',{nodeSelector:{pool:a},tolerations:b==='dedicated'?[{key:'dedicated',operator:'Equal',value:'yes',effect:'NoSchedule'}]:[]}));await advance();
  const p=state.find(r=>r.kind==='Pod'&&r.name==='placement');
  await run('kubectl describe pod placement');
  return result([a,b==='dedicated'?'Dedicated toleration':'No toleration',p?.node??'Pending'],!!p?.node,p?.node?'Assigned to '+p.node:'No eligible node satisfies the selected constraints.');
 }
 case 'dns-network':{
  const namespace=a==='web.training'?'training':'default';
  if(namespace==='training')await apply(ns('training'));
  await deploy('nginx:1.27',Number(b),'web',namespace);await apply(service('web',80,namespace));await apply(pod('lesson-client','client'));await advance();
  checkAbort(signal);const lookup=await adapter.resolveDNS({source:{name:'lesson-client',namespace:'default'},host:a});checkAbort(signal);events.push('Virtual DNS '+a,JSON.stringify(lookup));
  const r=await connect(a);
  return result([lookup.ok?'Resolved':lookup.reason,a,endpoints(namespace).length+' ready endpoints'],r.ok,lookup.ok?(r.ok?'DNS resolved; virtual HTTP succeeded.':'DNS resolved; connection failed: '+r.reason):'DNS failed: '+lookup.reason);
 }
 case 'network-policy':{
  await deploy('nginx:1.27',1);await apply(service('web'));await apply(pod('lesson-client','client'));await advance();
  const policy=(name:string,label:string,direction:'Ingress'|'Egress',setting:string)=>manifest('NetworkPolicy',name,{podSelector:{matchLabels:{app:label}},policyTypes:[direction],[direction.toLowerCase()]:setting==='deny'?[]:setting==='allow-all'?[{}]:[{[direction==='Ingress'?'from':'to']:[{podSelector:{matchLabels:{app:direction==='Ingress'?'client':'web'}}}],ports:[{protocol:'TCP',port:80}]}]},'default','networking.k8s.io/v1');
  await apply(policy('source-egress','client','Egress',a));await apply(policy('destination-ingress','web','Ingress',b));await advance();
  const ip=target()?.spec.clusterIP;if(typeof ip!=='string')throw Error('Service IP unavailable');
  const r=await connect(ip);
  return result([a,b,r.ok?'Connected':r.reason],r.ok,r.ok?'Virtual HTTP allowed by both directional policies.':'Virtual connection rejected: '+r.reason+'. Direct Service IP isolates the policy exercise from DNS.');
 }
 case 'rbac':{
  if(b==='training')await apply(ns('training'));
  const apiVersion='rbac.authorization.k8s.io/v1',identity='system:serviceaccount:'+b+':lesson-reader';
  await apply({apiVersion:'v1',kind:'ServiceAccount',metadata:{name:'lesson-reader',namespace:b}});
  await apply({apiVersion,kind:'Role',metadata:{name:'reader',namespace:b},rules:[{apiGroups:[''],resources:['pods'],verbs:a.split(',')}]});
  await apply({apiVersion,kind:'RoleBinding',metadata:{name:'reader',namespace:b},subjects:[{kind:'ServiceAccount',name:'lesson-reader',namespace:b}],roleRef:{apiGroup:'rbac.authorization.k8s.io',kind:'Role',name:'reader'}});
  const allowed:string[]=[];
  for(const verb of ['get','list','delete']){
   const expected=a.split(',').includes(verb);const r=await run('kubectl auth can-i '+verb+' pods -n '+b+' --as='+identity,undefined,expected);
   if(r.text.trim()!==(expected?'yes':'no'))throw Error('Unexpected authorization response');
   if(r.ok)allowed.push(verb);
  }
  const other=b==='training'?'default':'training';await run('kubectl auth can-i list pods -n '+other+' --as='+identity,undefined,false);
  return result([b+' service account',b+' RoleBinding',allowed.join(' / ')||'None'],!allowed.includes('delete'),'Allowed in '+b+': '+allowed.join(', ')+'. Cross-namespace list denied.');
 }
 case 'troubleshooting':{
  await deploy(a,1);if(a==='crash')await stabilizeCrash();await run('kubectl get pods');
  const initial=state.find(r=>r.kind==='Pod');
  if(initial)await run('kubectl describe pod '+initial.name);
  if(b==='restore-image'){await deploy('nginx:1.27',1);await advance();await run('kubectl get pods')}
  const n=countReady();
  return result([a,b,n>0?'Recovered':state.find(r=>r.kind==='Pod')?.status??'Unavailable'],n>0,describePods(state)+' (Known engine failure fixtures.)');
 }
 }
}
