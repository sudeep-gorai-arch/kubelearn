import type {Adapter,View} from './adapter.js';
import type {DNSQuery,VirtualRequest,NetworkFailure} from './vendor/packages/contracts/index.js';

export const walkthroughModules = ['architecture','pods','services','replicasets','deployments','config','volumes','namespaces','ingress','labels','probes','jobs','resources','scheduling','dns-network','network-policy','containers','kubectl','rbac','security','autoscaling','storage-advanced','troubleshooting','helm-kustomize','cluster-admin','capstone'] as const;
export type WalkthroughModule = typeof walkthroughModules[number];
export function hasEngineWalkthrough(id:string):id is WalkthroughModule {
 return walkthroughModules.some(module=>module===id);
}
export type WalkthroughFrame={state:View[];observation:string;output:string;command?:string};
type Action={observation:string;command?:string;yaml?:string;advance?:number;deleteManagedPod?:true;managedNode?:'cordon'|'uncordon';managedPod?:'describe'|'logs';expectedText?:string;expectedDenied?:true;preview?:true;ingressProbe?:{host:string;path:string;expectedStatus:200|404};dnsProbe?:DNSQuery;connectionProbe?:{request:VirtualRequest;expected:true|NetworkFailure}};
const podYaml='apiVersion: v1\nkind: Pod\nmetadata: {name: lesson-demo, labels: {app: lesson-demo}}\nspec:\n  containers:\n    - name: nginx\n      image: nginx:1.27';
const createPod:Action={observation:'Submit a demonstration Pod to the simulated API.',command:'kubectl apply -f -',yaml:podYaml};
const apply=(yaml:string,observation:string):Action=>({command:'kubectl apply -f -',yaml,observation});
const run=(command:string,observation:string,advance?:number):Action=>({command,observation,advance});
const workload=(kind:'Deployment'|'ReplicaSet',name:string,replicas:number,image='nginx:1.27',namespace='default')=>`apiVersion: apps/v1
kind: ${kind}
metadata: {name: ${name}, namespace: ${namespace}}
spec:
  replicas: ${replicas}
  selector: {matchLabels: {app: ${name}}}
  template:
    metadata: {labels: {app: ${name}}}
    spec:
      containers:
        - {name: nginx, image: "${image}"}`;
const storageClaim='apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata: {name: walkthrough-claim}\nspec: {accessModes: [ReadWriteOnce], storageClassName: "", resources: {requests: {storage: 2Gi}}}';
const storageVolume='apiVersion: v1\nkind: PersistentVolume\nmetadata: {name: walkthrough-pv}\nspec: {capacity: {storage: 2Gi}, accessModes: [ReadWriteOnce], storageClassName: "", hostPath: {path: /simulation/walkthrough}}';
const mountedPod=`apiVersion: v1
kind: Pod
metadata: {name: storage-demo}
spec:
  containers:
    - name: nginx
      image: nginx:1.27
      volumeMounts: [{name: storage, mountPath: /data}]
  volumes:
    - name: storage
      persistentVolumeClaim: {claimName: walkthrough-claim}`;
const ingressYaml=`apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: {name: walkthrough}
spec:
  ingressClassName: kubesim
  rules:
    - host: training.example
      http:
        paths:
          - path: /web
            pathType: Prefix
            backend:
              service:
                name: web
                port: {number: 80}`;
const probe=(host:string,path:string,expectedStatus:200|404,observation:string):Action=>({observation,ingressProbe:{host,path,expectedStatus}});
const pod=(name:string,app:string,extra='')=>`apiVersion: v1
kind: Pod
metadata: {name: ${name}, labels: {app: ${app}}}
spec:
  containers:
    - name: nginx
      image: nginx:1.27${extra}`;
const clientPod=pod('lesson-client','client');
const batchPod=pod('lesson-batch','batch');
const clientSetup={...apply(clientPod,'Create a running demonstration client.'),advance:12000};
const exposeWeb=run('kubectl expose deployment web --port=80','Expose the existing web workload through a ClusterIP Service.',12000);
const dns=(host:string,observation:string):Action=>({observation,dnsProbe:{source:{name:'lesson-client',namespace:'default'},host}});
const connect=(name:string,host:string,port:number,expected:true|NetworkFailure,observation:string):Action=>({observation,connectionProbe:{request:{source:{name,namespace:'default'},host,port,protocol:'http'},expected}});
const jobYaml=`apiVersion: batch/v1
kind: Job
metadata: {name: lesson-job}
spec:
  completions: 3
  parallelism: 2
  backoffLimit: 1
  template:
    metadata: {labels: {app: lesson-job}}
    spec:
      restartPolicy: Never
      containers:
        - name: task
          image: busybox:1.36
          command: ["true"]`;
const ingressPolicy=`apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: lesson-allow-client}
spec:
  podSelector: {matchLabels: {app: web}}
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: {matchLabels: {app: client}}
      ports:
        - {protocol: TCP, port: 80}`;
const preview=(yaml:string,observation:string):Action=>({observation,preview:true,yaml});
const auth=(verb:string,resource:string,namespace:string,allowed:boolean,observation:string):Action=>({command:'kubectl auth can-i '+verb+' '+resource+' -n '+namespace+' --as=system:serviceaccount:training:lesson-reader',expectedText:allowed?'yes':'no',...(!allowed?{expectedDenied:true}:{}),observation});
const reader='apiVersion: v1\nkind: ServiceAccount\nmetadata: {name: lesson-reader, namespace: training}';
const role=`apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: {name: lesson-list, namespace: training}
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["list"]`;
const binding=`apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: {name: lesson-binding, namespace: training}
subjects:
  - {kind: ServiceAccount, name: lesson-reader, namespace: training}
roleRef: {apiGroup: rbac.authorization.k8s.io, kind: Role, name: lesson-list}`;
const namespaceSetup=run('kubectl create namespace training','Create the training namespace.');
const wrongService='apiVersion: v1\nkind: Service\nmetadata: {name: web}\nspec: {selector: {app: wrong}, ports: [{port: 80, targetPort: 80}]}';
const fixedService=wrongService.replace('app: wrong','app: web');
const staticClass=`apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: {name: lesson-static}
provisioner: kubernetes.io/no-provisioner
volumeBindingMode: Immediate
reclaimPolicy: Retain`;
const classClaim=storageClaim.replace('storageClassName: ""','storageClassName: lesson-static');
const classVolume=storageVolume.replace('storageClassName: ""','storageClassName: lesson-static');
const observe=(observation:string):Action=>({observation});
const advance=(ms:number,observation:string):Action=>({advance:ms,observation});
/** One action for each frame of the complete curriculum sequence, in chapter order.
 * Observations describe actual operations; the accompanying lesson illustration remains conceptual.
 */
const plans:Record<WalkthroughModule,readonly Action[]>={
 architecture:[
  createPod,
  observe('Inspect the accepted API object. Actual etcd internals are not exposed.'),
  advance(1000,'Advance the simulated scheduler and inspect node assignment.'),
  observe('Inspect the observed worker assignment.'),
  advance(1000,'Advance the simulated container lifecycle.'),
  advance(12000,'Allow the workload to reconcile; inspect its observed readiness.'),
  observe('Inspect the reconciled state; this is not an internal scheduler trace.'),
  observe('Compare the Pod assignment with the available nodes.'),
  observe('Inspect the final workload status.')
 ],
 pods:[
  createPod,
  advance(1000,'Advance scheduling and observe the assigned worker.'),
  advance(12000,'Observe the demonstration Pod after container lifecycle reconciliation.'),
  observe('Observe the Pod status. The sample uses one container, not a live sidecar socket.'),
  observe('Shared localhost networking is explained in the illustration, not measured here.'),
  {observation:'Delete the original managed web Pod; observe the immediate API state.',deleteManagedPod:true},
  advance(12000,'Allow the Deployment to reconcile and inspect the replacement Pod UID.')
 ],
 services:[
  {observation:'Create a Service for the existing web Deployment.',command:'kubectl expose deployment web --port=80'},
  advance(12000,'Allow EndpointSlice reconciliation; inspect the ready targets.'),
  observe('Inspect the eligible backend. This is not a measured client connection.'),
  {observation:'Read EndpointSlices published by the simulated controller.',command:'kubectl get endpointslices -l kubernetes.io/service-name=web'},
  observe('Inspect the ready endpoint relationship; node dataplane internals are conceptual.'),
  observe('Observe the final Service and ready backend relationship.')
 ],
 replicasets:[
  {...apply(workload('ReplicaSet','lesson-rs',1),'Create a standalone ReplicaSet with one desired replica.'),advance:12000},
  run('kubectl scale replicaset/lesson-rs --replicas=2','Increase the desired replica count to two.'),
  advance(12000,'Reconcile the ReplicaSet and observe both ready Pods.'),
  run('kubectl get replicasets','Inspect the desired and observed ReplicaSet counts.'),
  observe('Inspect the nodes assigned to the new Pods.')
 ],
 deployments:[
  apply(workload('Deployment','web',1,'nginx:1.28'),'Update the web Deployment template to nginx:1.28.'),
  advance(1000,'Advance rollout reconciliation and observe the ReplicaSets.'),
  advance(12000,'Observe the replacement Pod readiness.'),
  advance(12000,'Allow the previous revision to scale down.'),
  run('kubectl rollout status deployment/web','Read the actual rollout status; traffic admission is not measured here.'),
  run('kubectl rollout undo deployment/web','Restore the previous template and reconcile the rollback.',12000)
 ],
 config:[
  apply('apiVersion: v1\nkind: ConfigMap\nmetadata: {name: settings}\ndata: {mode: prod}','Create the settings ConfigMap with mode prod.'),
  run('kubectl get configmap settings -o yaml','Read the stored ConfigMap. Environment references remain conceptual.'),
  observe('The pinned engine does not implement configMapKeyRef environment injection. No injected variable is claimed.'),
  apply('apiVersion: v1\nkind: Secret\nmetadata: {name: lesson-credential}\ntype: Opaque\nstringData: {example: demo-only}','Create a synthetic Secret object. Its contents are not shown.'),
  observe('Observe the configuration objects. Projected file refresh is a conceptual illustration.')
 ],
 volumes:[
  apply(storageClaim,'Request 2 Gi of persistent storage before a matching volume exists.'),
  {...apply(storageVolume,'Create a matching PersistentVolume and reconcile the claim binding.'),advance:12000},
  {...apply(mountedPod,'Create a Pod referencing the bound claim; inspect its scheduled state.'),advance:12000},
  run('kubectl delete pod storage-demo','Delete the demonstration Pod; observe that its storage claim remains. File writes are not executed.',12000),
  {...apply(mountedPod,'Recreate the Pod with the same claim. Observe the retained binding, not actual file contents.'),advance:12000}
 ],
 namespaces:[
  run('kubectl create namespace training','Create a separate training namespace.'),
  observe('Inspect the stored Namespace object; access checks remain conceptual in this example.'),
  {...apply(workload('Deployment','web',1,'nginx:1.27','training'),'Create a second web Deployment in training, distinct from default/web.'),advance:12000},
  observe('Namespace quota enforcement is not tested by this demonstration.'),
  run('kubectl get deployment -n training','Inspect the workload scoped to the training namespace.')
 ],
 ingress:[
  run('kubectl expose deployment web --port=80','Create the backend Service before configuring Ingress.',12000),
  {...apply(ingressYaml,'Configure host training.example and path /web to reach the web Service.'),advance:12000},
  probe('training.example','/web',200,'Send a real KubeSim virtual HTTP request and observe its result.'),
  observe('External DNS resolution is conceptual here; the virtual request supplies the host directly.'),
  observe('An external load balancer is not simulated by this walkthrough.'),
  probe('wrong.example','/web',404,'Probe an unmatched hostname and observe its rejected route.'),
  run('kubectl describe ingress walkthrough','Inspect the actual Ingress backend configuration.'),
  probe('training.example','/web',200,'Repeat the matching virtual request and observe its successful backend response.')
 ],
 labels:[
  run('kubectl get pods -l app=web','Observe the existing Pods selected by app=web.'),
  exposeWeb,
  run('kubectl get endpointslices -l kubernetes.io/service-name=web','Read the published backend endpoints.'),
  {...apply(batchPod,'Create an unrelated running Pod with app=batch; it is excluded from the web selector.'),advance:12000},
  observe('Inspect ready Service targets, not physical node dataplane rules.'),
  run('kubectl get endpointslices -l kubernetes.io/service-name=web','Re-read EndpointSlices after the unrelated Pod starts.'),
  observe('Compare the running batch Pod with the unchanged web endpoints.')
 ],
 probes:[
  apply(podYaml,'Create a demonstration Pod. Configurable startup, liveness and readiness probes are not implemented in this engine.'),
  advance(1000,'Advance the supported container startup lifecycle and inspect readiness.'),
  advance(12000,'Inspect observed ready status; the scripted probe sequence is conceptual.'),
  run('kubectl delete pod lesson-demo','Delete the demonstration Pod. Graceful connection draining is not measured.'),
  observe('Inspect the resulting state; SIGTERM and preStop execution are not simulated here.'),
  {...apply(podYaml,'Recreate the demonstration Pod and inspect the replacement readiness.'),advance:12000},
  observe('Pod recreation is observed; a liveness-triggered restart is only explained by the lesson.')
 ],
 jobs:[
  apply(jobYaml,'Submit a fixed-completion Job with three completions and parallelism two.'),
  advance(1000,'Advance the Job and observe its task Pods.'),
  advance(12000,'Reconcile the supported finite task workload.'),
  run('kubectl get jobs','Inspect the Job result. CronJob scheduling is not implemented.'),
  observe('A scheduled Job would require a CronJob controller; no synthetic scheduled Job is created.'),
  advance(12000,'Allow remaining fixed-completion tasks to finish.'),
  run('kubectl get jobs','Read the actual final Job completion count.')
 ],
 resources:[
  apply(pod('lesson-small','small','\n      resources: {requests: {memory: 256Mi}, limits: {memory: 512Mi}}'),'Submit a Pod with a 256 Mi request and 512 Mi limit.'),
  advance(12000,'Observe whether the scheduler can place the requested workload.'),
  observe('Inspect the scheduled Pod; real process memory use is not measured.'),
  observe('LimitRange admission is conceptual in the pinned engine.'),
  observe('ResourceQuota admission is conceptual in the pinned engine.'),
  {...apply(pod('lesson-oversized','oversized','\n      resources: {requests: {memory: 32Gi}, limits: {memory: 32Gi}}'),'Submit a request larger than either worker can fit. This demonstrates scheduling rejection, not OOM termination.'),advance:12000},
  run('kubectl describe pod lesson-oversized','Inspect the oversized Pending Pod and its scheduling status.')
 ],
 scheduling:[
  run('kubectl label node worker-2 pool=batch','Label worker-2 as the batch pool. Taints are not applied in this example.'),
  apply(pod('lesson-selected','selected')+'\n  nodeSelector: {pool: batch}','Submit a Pod constrained to the batch pool.'),
  advance(12000,'Observe the scheduler binding the selected Pod to worker-2.'),
  run('kubectl cordon worker-2','Cordon worker-2. Existing Pods are retained.'),
  observe('PodDisruptionBudget-aware eviction is not implemented in this demonstration.'),
  {...apply(pod('lesson-pending','pending')+'\n  nodeSelector: {pool: batch}','Submit another batch-selected Pod while its only eligible node is cordoned.'),advance:12000},
  run('kubectl describe pod lesson-pending','Inspect the unassigned Pending Pod.')
 ],
 'dns-network':[
  clientSetup,
  exposeWeb,
  dns('web.default','Resolve the web Service from the real virtual client in default namespace.'),
  connect('lesson-client','web.default',80,true,'Open a virtual HTTP connection to the Service and observe the selected backend.'),
  connect('lesson-client','web.default',80,true,'Observe a successful virtual HTTP response; no external socket is opened.'),
  dns('web.default','Repeat the virtual DNS lookup and inspect its returned address.'),
  connect('lesson-client','web.default',81,'ConnectionRefused','Use an undeclared Service port and observe the real rejection.'),
  connect('lesson-client','web.default',80,true,'Return to the valid Service port and observe success.')
 ],
 'network-policy':[
  clientSetup,
  exposeWeb,
  {...apply(ingressPolicy,'Apply an ingress allow rule for app=client to web on port 80. Egress isolation is not configured in this example.'),advance:12000},
  connect('lesson-client','web.default',80,true,'Probe the allowed client using the engine policy evaluator.'),
  {...apply(batchPod,'Create an unrelated peer that is not selected by the ingress allow rule.'),advance:12000},
  connect('lesson-batch','web.default',80,'PolicyDenied','Probe the nonmatching peer and observe PolicyDenied.'),
  connect('lesson-client','web.default',80,true,'Verify the allowed client still reaches the backend.')
 ],
 containers:[
  observe('Image building and layer creation are conceptual; no container image is built.'),
  observe('The pinned engine uses known image fixtures, not a live registry.'),
  apply(podYaml,'Submit the known nginx image in a Pod manifest.'),
  advance(1000,'Advance scheduling and inspect node assignment.'),
  advance(12000,'Observe the supported container lifecycle and readiness.'),
  run('kubectl get pods -o wide','Read the assigned worker and Pod state.'),
  run('kubectl describe pod lesson-demo','Inspect the declared image and observed container status.')
 ],
 kubectl:[
  apply(workload('Deployment','lesson-cli',1),'Submit an actual Deployment manifest through the simulated kubectl API.'),
  run('kubectl get deployment lesson-cli -o yaml','Read the accepted object.'),
  advance(12000,'Reconcile the desired workload.'),
  run('kubectl get replicasets','Inspect the controller-created ReplicaSets.'),
  preview(workload('Deployment','lesson-cli',3),'Validate a proposed update on an isolated adapter clone; this is not native server-side dry run.'),
  {...apply(workload('Deployment','lesson-cli',3),'Apply the reviewed manifest and reconcile the new replica count.'),advance:12000}
 ],
 rbac:[
  namespaceSetup,
  apply(reader+'\n---\n'+role+'\n---\n'+binding,'Create a ServiceAccount, namespace Role and RoleBinding.'),
  auth('list','pods','training',true,'Evaluate the actual list permission for the service account.'),
  auth('delete','pods','training',false,'Verify that list permission does not grant deletion.'),
  auth('list','pods','default',false,'Verify the namespace scope of the RoleBinding.'),
  auth('list','pods','training',true,'Repeat the effective permission check.'),
  auth('delete','pods','training',false,'Confirm the restricted identity still cannot delete Pods.')
 ],
 security:[
  namespaceSetup,
  apply(reader+'\n---\n'+role+'\n---\n'+binding,'Set up a narrowly authorized identity. Security-context admission is not implemented.'),
  {...apply(pod('lesson-secure','secure')+'\n  serviceAccountName: default','Start a supported Pod; runtime security contexts and OS isolation are conceptual.'),advance:12000},
  apply('apiVersion: v1\nkind: Secret\nmetadata: {name: lesson-private, namespace: training}\ntype: Opaque\nstringData: {example: synthetic-demo}','Create a synthetic Secret; no real credentials are used.'),
  auth('get','secrets','training',false,'Verify that the narrow service account cannot read Secrets. Image digest enforcement is conceptual.'),
  auth('list','pods','training',true,'Verify its intended Pod-list permission. Seccomp and capability enforcement are not modeled.'),
  observe('Inspect the stored resources; the demonstration proves API access boundaries, not OS-level hardening.')
 ],
 autoscaling:[
  run('kubectl scale deployment/web --replicas=2','Set a two-replica baseline. The engine does not implement a metrics server.',12000),
  observe('The HPA formula is a conceptual calculation using the lesson metrics; no HPA controller is running.'),
  run('kubectl scale deployment/web --replicas=4','Manually apply the calculated replica target of four.',12000),
  run('kubectl get replicasets','Inspect actual reconciliation of the desired replicas.'),
  observe('Inspect worker placement of the additional Pods.'),
  observe('HPA stabilization and policy windows remain conceptual.'),
  run('kubectl get deployment web','Read the observed scale target and readiness.')
 ],
 'storage-advanced':[
  apply(staticClass+'\n---\n'+classClaim,'Create a static Immediate-binding StorageClass and PVC. WaitForFirstConsumer is not implemented.'),
  observe('Inspect the pending claim; zone-aware scheduling is conceptual.'),
  {...apply(classVolume,'Create a matching static PV and reconcile binding; no CSI provisioning occurs.'),advance:12000},
  {...apply(mountedPod,'Start a Pod referencing the bound claim; physical device attachment is not simulated.'),advance:12000},
  observe('VolumeSnapshot and filesystem recovery remain conceptual.'),
  run('kubectl get storageclass lesson-static','Read the actual static StorageClass.'),
  run('kubectl get pvc walkthrough-claim','Verify the claim remains bound to the supplied volume.')
 ],
 troubleshooting:[
  {...apply(workload('Deployment','web',1,'nginx:kubesim-missing'),'Introduce a missing image tag in the web Deployment.'),advance:12000},
  run('kubectl get pods','Inspect the actual image-pull failure state.'),
  apply(workload('Deployment','web',1,'nginx:1.27'),'Restore a supported image in the Deployment template.'),
  advance(12000,'Allow the repaired workload to reconcile.'),
  observe('Metrics and distributed tracing are not modeled here.'),
  run('kubectl get pods','Inspect observed Pod status after the repair.'),
  {...exposeWeb,observation:'Expose the repaired workload through a Service.'},
  observe('Verify observed ready Pods and Service targets; the capstone additionally performs a virtual request.')
 ],
 'helm-kustomize':[
  {...apply(workload('Deployment','lesson-render',1),'Apply the base Deployment with one replica.'),advance:12000},
  observe('A values or overlay change to three replicas is conceptual; no Helm or Kustomize renderer executes.'),
  preview(workload('Deployment','lesson-render',3),'Validate the pre-authored example manifest in an isolated clone.'),
  observe('Overlay selection is explained by the lesson, not executed.'),
  observe('The final manifest is authored for the demonstration; no composition tool runs.'),
  preview(workload('Deployment','lesson-render',3),'Review the simulated API changes without mutating the active cluster.'),
  {...apply(workload('Deployment','lesson-render',3),'Apply the example final manifest and reconcile three replicas.'),advance:12000}
 ],
 'cluster-admin':[
  run('kubectl get nodes -o wide','Inspect existing registered workers; bootstrap is not simulated.'),
  observe('Inspect observed worker readiness; node leases are conceptual.'),
  {managedNode:'cordon',observation:'Cordon the node hosting the original managed web Pod.'},
  observe('Drain and disruption-budget checks are conceptual; the next step uses explicit Pod deletion instead.'),
  {deleteManagedPod:true,advance:12000,observation:'Delete the managed Pod and reconcile its replacement on the remaining eligible worker.'},
  observe('An etcd backup is conceptual; no etcd or volume backup runs.'),
  observe('Inspect the reconciled state. This is not a backup restore test.'),
  run('kubectl get nodes','Inspect worker status after cordoning.'),
  run('kubectl get pods -o wide','Read the replacement Pod assignment.'),
  {managedNode:'uncordon',observation:'Uncordon the original worker, restoring ordinary placement eligibility.'}
 ],
 capstone:[
  {...apply(workload('Deployment','web',2),'Declare two desired web replicas.'),advance:12000},
  run('kubectl get replicasets','Inspect actual controller reconciliation.'),
  clientSetup,
  {...apply(wrongService,'Create a Service with a mismatched selector.'),advance:12000},
  connect('lesson-client','web.default',80,'NoEndpoints','Verify that the incorrect selector prevents a virtual connection.'),
  {...apply(fixedService,'Correct the Service selector and reconcile endpoints.'),advance:12000},
  run('kubectl get endpointslices -l kubernetes.io/service-name=web','Inspect the actual ready backend relationships.'),
  connect('lesson-client','web.default',80,true,'Make a virtual HTTP request after the repair.'),
  connect('lesson-client','web.default',80,true,'Repeat the successful virtual request.')
 ]
};
export function walkthroughLength(id:WalkthroughModule){return plans[id].length}
/** A fresh isolated adapter is required. Capture each state once; seeking never replays a mutation. */
export async function captureWalkthrough(a:Adapter,id:WalkthroughModule,signal?:AbortSignal):Promise<WalkthroughFrame[]> {
 const frames:WalkthroughFrame[]=[];
 let cordonedNode:string|undefined;
 let state=await a.inspect();
 for(const [index,action] of plans[id].entries()){
  if(signal?.aborted)throw Error('Walkthrough cancelled');
  let command=action.command,output='';
  if(action.deleteManagedPod){
   const pod=state.find(r=>r.kind==='Pod'&&r.labels.app==='web'&&r.owner);
   if(!pod)throw Error('Expected a managed web Pod in the walkthrough fixture');
   command='kubectl delete pod '+pod.name;
  }
  if(action.managedNode){
   if(action.managedNode==='cordon')cordonedNode=state.find(r=>r.kind==='Pod'&&r.labels.app==='web'&&r.owner&&r.ready)?.node;
   if(!cordonedNode)throw Error('Expected an assigned web Pod for node maintenance');
   command='kubectl '+action.managedNode+' '+cordonedNode;
  }
  if(action.managedPod){
   const pod=state.find(r=>r.kind==='Pod'&&r.labels.app==='web'&&r.owner&&r.ready);
   if(!pod)throw Error('Expected a ready managed Pod');
   command=action.managedPod==='logs'?'kubectl logs '+pod.name:'kubectl describe pod '+pod.name;
  }
  if(action.preview){
   const before=await a.inspect();
   const result=await a.preview('kubectl apply -f -',action.yaml);
   state=await a.inspect();
   if(!result.ok||JSON.stringify(before)!==JSON.stringify(state))throw Error('Isolated preview failed or changed active state');
   output=result.results.map(r=>[r.stdout,r.stderr].filter(Boolean).join('\n')).join('\n')+'\nActive cluster unchanged.';
  }else if(command){
   const result=await a.execute('walkthrough-'+index,command,action.yaml);
   if((action.expectedDenied?result.ok:!result.ok)||action.expectedText!==undefined&&result.text.trim()!==action.expectedText)throw Error('Unexpected walkthrough operation result: '+command+'\n'+result.text);
   state=result.state;output=result.text;
   if(action.advance!==undefined)state=await a.advanceTime(action.advance);
  }else if(action.ingressProbe){
   const {host,path,expectedStatus}=action.ingressProbe;
   const result=await a.requestIngress({host,path});
   if(result.httpStatus!==expectedStatus)throw Error('Unexpected virtual HTTP response: '+JSON.stringify(result));
   output=JSON.stringify(result,null,2);state=await a.inspect();
  }else if(action.dnsProbe){
   const result=await a.resolveDNS(action.dnsProbe);
   if(!result.ok)throw Error('Unexpected virtual DNS result: '+JSON.stringify(result));
   output=JSON.stringify(result,null,2);state=await a.inspect();
  }else if(action.connectionProbe){
   const {request,expected}=action.connectionProbe;
   const result=await a.connect(request);
   if(expected===true?!result.ok:result.ok||result.reason!==expected)throw Error('Unexpected virtual connection result: '+JSON.stringify(result));
   output=JSON.stringify(result,null,2);state=await a.inspect();
  }else if(action.advance!==undefined){
   state=await a.advanceTime(action.advance);
  }else state=await a.inspect();
  if(signal?.aborted)throw Error('Walkthrough cancelled');
  frames.push({state:structuredClone(state),observation:action.observation,output,...(command?{command}:{})});
 }
 return frames;
}
