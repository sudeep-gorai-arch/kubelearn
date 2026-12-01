import {demoCluster,demoManifest,execute,endpoints,type Cluster} from './simulator';
const svc=(selector='web',port=80)=>`apiVersion: v1\nkind: Service\nmetadata: {name: web}\nspec: {selector: {app: ${selector}}, ports: [{port: ${port}, targetPort: ${port}}]}`;
const config=`apiVersion: v1\nkind: ConfigMap\nmetadata: {name: settings}\ndata: {mode: production}`;
const configPod=`apiVersion: v1\nkind: Pod\nmetadata: {name: config-app}\nspec:\n  containers:\n    - name: app\n      image: nginx\n      env:\n        - name: MODE\n          valueFrom:\n            configMapKeyRef: {name: settings, key: missing}`;
const ns=`apiVersion: v1\nkind: Namespace\nmetadata: {name: staging}`;
function webPods(s:Cluster){
 const owners=new Set(s.objects.filter(r=>r.kind==='ReplicaSet'&&r.owner==='Deployment/default/web').map(r=>'ReplicaSet/default/'+r.name));
 return s.objects.filter(r=>r.kind==='Pod'&&r.namespace==='default'&&r.owner&&owners.has(r.owner)&&r.status==='Running');
}
const running=(s:Cluster)=>webPods(s).length>0;
function routesToWeb(s:Cluster,portRequired:boolean){
 const pods=webPods(s);
 const service=s.objects.find(r=>r.kind==='Service'&&r.namespace==='default'&&r.name==='web');
 return !!service&&(!portRequired||service.spec.ports.some((p:{port:number;targetPort?:number|string})=>p.port===80&&(p.targetPort??p.port)===80))&&endpoints(s,service).some(p=>pods.includes(p));
}
const apply=(s:Cluster,y:string)=>execute(s,'kubectl apply -f -',y).state;
const compound=demoManifest.replace('nginx:1.27','bad-image')+'\n---\n'+svc('wrong',81);
export const challenges=[
{id:'image',title:'ImagePullBackOff',broken:demoManifest.replace('nginx:1.27','bad-image'),hints:['Inspect the Pods.','Repair the image to nginx:1.27. Apply the manifest.'],pass:(s:Cluster)=>running(s)&&!s.objects.some(p=>p.kind==='Pod'&&p.status==='ImagePullBackOff')},
{id:'selector',title:'Wrong label selector',broken:svc('wrong'),hints:['Describe the Service.','Set selector app: web.'],pass:(s:Cluster)=>routesToWeb(s,false)},
{id:'port',title:'Wrong port',broken:svc('web',81),hints:['Inspect Service ports.','Use port and targetPort 80.'],pass:(s:Cluster)=>routesToWeb(s,true)},
{id:'replicas',title:'No replicas',broken:demoManifest.replace('replicas: 1','replicas: 0'),hints:['Get deployments.','Scale web to at least one replica.'],pass:running},
{id:'config',title:'Bad ConfigMap key',broken:configPod,hints:['Describe config-app.','Change missing to mode and apply.'],pass:(s:Cluster)=>s.objects.some(p=>p.kind==='Pod'&&p.namespace==='default'&&p.name==='config-app'&&p.status==='Running')},
{id:'crash',title:'CrashLoopBackOff',broken:demoManifest.replace('nginx:1.27','crash'),hints:['Read Pod logs.','Restore nginx:1.27.'],pass:(s:Cluster)=>running(s)&&!s.objects.some(p=>p.kind==='Pod'&&p.status==='CrashLoopBackOff')},
{id:'namespace',title:'Namespace mix-up',broken:demoManifest.replace('  name: web','  name: web\n  namespace: staging'),hints:['Get deployments -A.','Deploy web into default, not staging.'],pass:(s:Cluster)=>running(s)},
{id:'rollout',title:'Failed rollout',broken:demoManifest.replace('nginx:1.27','bad-image'),hints:['Check rollout status.','Run kubectl rollout undo deployment/web.'],pass:(s:Cluster)=>running(s)&&!s.objects.some(p=>p.kind==='Pod'&&p.status==='ImagePullBackOff')},
{id:'compound-web',title:'Production web outage',broken:compound,hints:['Inspect both Pods and Services.','Check the image, selector and both Service ports.','Restore nginx:1.27, app: web and port/targetPort 80.'],pass:(s:Cluster)=>routesToWeb(s,true)&&!s.objects.some(p=>p.kind==='Pod'&&p.namespace==='default'&&p.labels.app==='web'&&p.status!=='Running')},
{id:'compound-config',title:'Configuration and capacity outage',broken:demoManifest.replace('replicas: 1','replicas: 0')+'\n---\n'+configPod,hints:['Inspect deployment replica counts and config-app events.','Check the settings ConfigMap and restore web replicas.','Use key mode and at least one web replica.'],pass:(s:Cluster)=>running(s)&&s.objects.some(p=>p.kind==='Pod'&&p.name==='config-app'&&p.namespace==='default'&&p.status==='Running')}
];
export function challengeState(id:string){const c=challenges.find(x=>x.id===id);if(!c)throw Error('Unknown challenge');let s=demoCluster();if(id==='config'||id==='compound-config')s=apply(s,config);if(id==='namespace'){s=execute(s,'kubectl delete deployment web').state;s=apply(s,ns);}return apply(s,c.broken);}
export const stars=(commands:number,hints:number)=>commands<=3&&hints===0?3:commands<=6&&hints<=1?2:1;
