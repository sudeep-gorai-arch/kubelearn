import data from './lessons/labs.json';
import {createCluster,demoCluster,execute,endpoints,routeIngress,demoManifest,type Cluster} from './simulator';
export type LabMode='demo'|'guided'|'independent';
export type LabModel={title:string;flow:string[];controls:{label:string;values:string[]}[];start:string[];guide:string[];task:string[];guideGoal:string;taskGoal:string;concept:string};
export const labModels:Record<string,LabModel>=data;
export type LabOutcome={values:string[];healthy:boolean;message:string;engine:'cluster'|'concept';events:string[]};
export function validLabInput(id:string,input:unknown):input is Record<string,string>{const m=labModels[id];if(!m||!input||typeof input!=='object'||Array.isArray(input))return false;const x=input as Record<string,unknown>;return Object.keys(x).length===m.controls.length&&m.controls.every((c,i)=>typeof x[String(i)]==='string'&&c.values.includes(x[String(i)] as string))}
export function checkLab(id:string,mode:LabMode,input:unknown){if(!validLabInput(id,input))return false;const target=mode==='independent'?labModels[id].task:labModels[id].guide;return target.every((v,i)=>input[String(i)]===v)}
export function labAnswer(values:string[]){return Object.fromEntries(values.map((v,i)=>[String(i),v]))}
const model=(values:string[],healthy:boolean,message:string,events:string[]=[]):LabOutcome=>({values,healthy,message,engine:'concept',events});
function clusterLab(id:string,a:string,b:string):LabOutcome|null{
 let s:Cluster=createCluster();const events:string[]=[];
 const apply=(yaml:string)=>run('kubectl apply -f -',yaml);
 function run(command:string,yaml=''){const result=execute(s,command,yaml);s=result.state;events.push('$ '+command,result.text);return result}
 const deploy=(image:string,replicas:string,name='web',ns='default',label='web',kind='Deployment')=>apply('apiVersion: apps/v1\nkind: '+kind+'\nmetadata: {name: '+name+', namespace: '+ns+'}\nspec:\n  replicas: '+replicas+'\n  selector: {matchLabels: {app: '+label+'}}\n  template:\n    metadata: {labels: {app: '+label+'}}\n    spec: {containers: [{name: nginx, image: '+image+'}]}');
 const service=(label:string,port='80')=>apply('apiVersion: v1\nkind: Service\nmetadata: {name: web}\nspec: {selector: {app: '+label+'}, ports: [{port: '+port+', targetPort: 80}]}');
 const outcome=(values:string[],healthy:boolean,message:string):LabOutcome=>({values,healthy,message,engine:'cluster',events});
 const pods=()=>s.objects.filter(r=>r.kind==='Pod'),ready=()=>pods().filter(p=>p.status==='Running').length;
 const podStatus=()=>pods().map(p=>p.name+': '+p.status).join(', ')||'No Pods';
 switch(id){
 case 'containers':case 'pods':case 'deployments':{
  if(id==='deployments')s=demoCluster();
  deploy(a,b);
  if(id==='deployments')for(let i=0;i<4;i++)run('kubectl rollout status deployment/web');
  const n=ready();return outcome([a,b+' desired',n+' running'],n===Number(b),podStatus())}
 case 'replicasets':{deploy(b,a,'web','default','web','ReplicaSet');return outcome([a+' desired','web',ready()+' running'],ready()===Number(a),podStatus())}
 case 'kubectl':{const y=a==='Deployment'?demoManifest.replace('name: web','name: '+b):'apiVersion: v1\nkind: '+a+'\nmetadata: {name: '+b+'}\nspec: {containers: [{name: nginx, image: nginx:1.27}]}';const r=apply(y);return outcome([a,b,r.ok?'Accepted':'Rejected'],r.ok,r.text)}
 case 'services':case 'labels':case 'capstone':{
  const label=id==='labels'?b:'web',image=id==='capstone'?a:'nginx:1.27',selector=id==='capstone'?b:a,port=id==='services'?b:'80';
  deploy(image,'2','web','default',label);service(selector,port);
  const svc=s.objects.find(r=>r.kind==='Service');const n=svc?endpoints(s,svc).length:0;
  return outcome(id==='capstone'?[ready()+' healthy Pods','app='+selector,n+' endpoints']:[id==='labels'?'app='+label:'Port '+port,'app='+selector,n+' endpoints'],n>0,n+' healthy endpoints. '+podStatus())}
 case 'config':{apply('apiVersion: v1\nkind: ConfigMap\nmetadata: {name: settings}\ndata: {mode: '+b+', region: '+b+'}');
  apply('apiVersion: v1\nkind: Pod\nmetadata: {name: config-app}\nspec:\n  containers:\n  - name: app\n    image: nginx:1.27\n    env:\n    - name: APP_SETTING\n      valueFrom: {configMapKeyRef: {name: settings, key: '+a+'}}');
  return outcome(['settings',a+' → '+(a==='missing'?'not found':b),ready()?'Running':'Config error'],ready()>0,podStatus())}
 case 'volumes':{apply('apiVersion: v1\nkind: PersistentVolume\nmetadata: {name: disk}\nspec: {capacity: {storage: '+a+'Gi}}\n---\napiVersion: v1\nkind: PersistentVolumeClaim\nmetadata: {name: claim}\nspec: {resources: {requests: {storage: '+b+'Gi}}}');apply('apiVersion: v1\nkind: Pod\nmetadata: {name: storage-app}\nspec: {containers: [{name: app, image: nginx:1.27}], volumes: [{name: data, persistentVolumeClaim: {claimName: claim}}]}');const claim=s.objects.find(r=>r.kind==='PersistentVolumeClaim');return outcome([a+'Gi',claim?.status??'Missing',ready()?'Running':'Pending'],ready()>0,podStatus())}
 case 'namespaces':{apply('apiVersion: v1\nkind: Namespace\nmetadata: {name: training}');const r=deploy('nginx:1.27',b,'web',a);return outcome([a,r.ok?'Created':'Rejected',ready()+' running'],r.ok,r.ok?podStatus():r.text)}
 case 'ingress':{deploy('nginx:1.27','2');service('web');apply('apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata: {name: web}\nspec:\n  rules:\n  - host: training.example\n    http:\n      paths:\n      - {path: /web, pathType: Prefix, backend: {service: {name: web, port: {number: 80}}}}\n      - {path: /api, pathType: Prefix, backend: {service: {name: web, port: {number: 80}}}}');
  const n=routeIngress(s,a,b).length;return outcome([a+b,n?'Matched':'No route',n+' endpoints'],n>0,n?'Request reaches healthy endpoints':'No matching host/path route')}
 case 'troubleshooting':{deploy(a,'1');run('kubectl get pods');const p=pods()[0];if(p)run('kubectl describe pod '+p.name);if(b==='restore-image'){deploy('nginx:1.27','1');run('kubectl rollout status deployment/web')}return outcome([a,b,ready()?'Recovered':pods()[0]?.status??'Unavailable'],ready()>0,podStatus())}
 default:return null
 }
}
export function evaluateLab(id:string,values:string[]):LabOutcome{
 const [a,b]=values;
 const cluster=clusterLab(id,a,b);if(cluster)return cluster;
 switch(id){
 case 'architecture':{const ok=a==='yes'&&Number(b)>0;return model([a==='yes'?'Accepted':'Unavailable',ok?b+' placements':'No placements',ok?b+' Pods start':'Waiting'],ok,ok?'API accepts the request and the scheduler assigns free slots.':'An unavailable API or insufficient capacity prevents placement.')}
 case 'probes':{const starting=a==='starting',healthy=a==='healthy',protectedStart=starting&&b==='enabled';return model([protectedStart?'Waiting':healthy?'Passed':b==='disabled'?'Not configured':'Failed',healthy?'Ready':'Not ready',healthy?'Running':protectedStart?'Deferred':'Restart on failed liveness'],healthy||protectedStart,protectedStart?'Startup protection defers liveness and readiness.':healthy?'Ready endpoints receive traffic.':'This example fails the liveness check when it is active.')}
 case 'jobs':{const total=Number(a),parallel=Number(b),batches=Math.ceil(total/parallel);return model([a+' completions',Math.min(total,parallel)+' concurrent',batches+' batches'],true,total+' successful tasks in '+batches+' simulated batches (no retries).',Array.from({length:batches},(_,i)=>'Batch '+(i+1)+': '+Math.min(parallel,total-i*parallel)+' tasks succeed'))}
 case 'stateful-daemon':{const names=Array.from({length:Number(b)},(_,i)=>a==='StatefulSet'?'db-'+i:a==='DaemonSet'?'agent on node-'+(i+1):'web-'+(i+1));return model([a,b+' targets',names.join(', ')],true,a==='StatefulSet'?'Stable ordinal identities.':a==='DaemonSet'?'One Pod per eligible node.':'Interchangeable replicas.',names)}
 case 'resources':{const request=Number(a),limit=Number(b),valid=request<=limit,fit=request<=384,oom=320>limit;return model([a+'Mi requested',!valid?'Invalid spec':fit?'Fits 384Mi free':'Pending',!valid||!fit?'Not started':oom?'OOM risk':'320Mi within limit'],valid&&fit&&!oom,!valid?'Request exceeds limit.':!fit?'Not enough allocatable memory.':oom?'Example usage exceeds memory limit.':'Request fits and example usage is below limit.')}
 case 'scheduling':{const ok=a==='general'||a==='dedicated'&&b==='dedicated';return model([a,a==='dedicated'?(b==='dedicated'?'Tolerated':'Repelled'):'No matching taint',ok?'Scheduled':'Pending'],ok,ok?'A node satisfies the placement constraints.':'No eligible node meets both selector and taint rules.')}
 case 'dns-network':{const resolved=a!=='wrong.default',ok=resolved&&Number(b)>0;return model([resolved?'Resolved':'NXDOMAIN',resolved?a:'Not found',resolved?b+' ready endpoints':'Unreachable'],ok,ok?'DNS resolves and healthy endpoints exist.':resolved?'DNS resolves, but no ready endpoints exist.':'Service name does not resolve.')}
 case 'network-policy':{const out=a!=='deny',inn=b!=='deny';return model([out?'API egress allowed':'Egress denied',inn?'API ingress allowed':'Ingress denied',out&&inn?'Connected':'Blocked'],out&&inn,out&&inn?'Both directional policies permit this API flow.':'At least one directional rule blocks this flow.')}
 case 'rbac':{const verbs=a.split(',');return model([b+' service account',b+' RoleBinding',verbs.join(' / ')],!verbs.includes('delete'),(b==='training'?'Training':'Default')+' namespace: get '+(verbs.includes('get')?'allowed':'denied')+', list '+(verbs.includes('list')?'allowed':'denied')+', delete '+(verbs.includes('delete')?'allowed':'denied')+'. Other namespaces are not granted access by this binding.')}
 case 'security':{const ok=a==='non-root'&&b==='denied';return model([a,b==='denied'?'Escalation denied':'Escalation allowed',ok?'Passes two checks':'Fails simplified checks'],ok,ok?'Both example security requirements are satisfied.':'This workload still fails at least one example security requirement.')}
 case 'autoscaling':{const desired=Math.max(1,Math.min(Number(b),Math.ceil(2*Number(a)/60)));return model([a+'% CPU',Math.ceil(2*Number(a)/60)+' calculated',desired+' desired'],true,'From 2 current replicas, target 60%, min 1 and max '+b+'. Actual controllers also account for missing metrics and stabilization.')}
 case 'storage-advanced':{const ok=a==='Immediate'||b==='yes';return model(['Claim submitted',a,ok?'Bound':'Pending'],ok,ok?'Example provisioner can allocate a volume.':'Waiting for a consumer to be scheduled.')}
 case 'helm-kustomize':return model([a,b+' requested','replicas: '+b],true,'Illustrative rendered result, not an actual Helm or Kustomize invocation.',['apiVersion: apps/v1','kind: Deployment','spec:','  replicas: '+b]);
 case 'cluster-admin':{const ok=a==='cordoned'&&Number(b)>0;return model([a,b+' allowed',ok?b+' eligible evictions':'No evictions'],ok,a==='schedulable'?'Cordon before this maintenance workflow.':ok?'Example drain can evict up to the allowed disruptions.':'Disruption budget blocks voluntary eviction.')}
 case 'operators-gitops':{const n=b==='enabled'?Number(a):1;return model([a+' desired',b,n+' observed'],n===Number(a),b==='enabled'?'Controller converges toward the desired state.':'Controller is paused; observed state remains at one replica.')}
 default:return model(['—','—','—'],false,'Unknown lab')
 }
}
