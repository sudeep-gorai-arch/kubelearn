'use client';
import CodeMirror,{EditorView} from '@uiw/react-codemirror';
import {yaml as yamlLanguage} from '@codemirror/lang-yaml';
import {apiBase} from './api';
import {accountWrite,sessionSnapshot} from './session';
import {useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import {useDarkTheme} from './ui';
import {motion,AnimatePresence,useReducedMotion} from 'framer-motion';
import {SpatialTopology} from './spatial-topology';
import {autocomplete,challenges,challengeState,workerIncident,demoCluster,demoManifest,execute,endpoints,type Cluster,type Resource,type Result} from '@kube/shared';

import type {Adapter,View} from '../../../../integration/kubesim/adapter';
import {diff as engineDiff,endpointPods,legacyEditorInput} from '../../../../integration/kubesim/adapter';
import {displayResources,slotCapacity,workerFlag,workerHelp,recoverableInputError,workerStorage,resourceIdentity,type DisplayResource} from './playground-provider';

type Goal='scale'|'heal'|'service'|'config'|'volume'|'namespace'|'ingress';
type LogLine={command:string;text:string;ok:boolean};
const resourceKey=resourceIdentity;
const playgroundWelcome='Welcome to KubeLearn Playground!!';
const manifestExtensions=[yamlLanguage(),EditorView.contentAttributes.of({'aria-label':'manifest.yaml',tabindex:'0'})];
const manifestSetup={lineNumbers:true,foldGutter:true,highlightActiveLine:true};
const commandName=(r:DisplayResource)=>r.kind.toLowerCase()+'/'+r.name+(r.namespace?' -n '+r.namespace:'');
const helpSteps=[
 {title:'Your safe Kubernetes lab',body:'This is a simulated cluster, not a real Kubernetes installation. It starts with two worker nodes and a web Deployment. You can experiment without affecting any production resources.',example:'Start by exploring the cluster overview.'},
 {title:'Inspect your cluster',body:'The overview shows worker capacity, Pods, deployments and services. Click a Pod or choose any resource in the inspector to see its namespace, status, labels and specification.',example:'kubectl get pods -A'},
 {title:'Run kubectl commands',body:'Use the terminal or quick actions. Enter runs the command, the Up/Down keys recall previous commands, and Tab completes supported command names. Open the command library for examples and explanations.',example:'kubectl scale deployment web --replicas=3'},
 {title:'Observe recovery and networking',body:'Select a managed Pod and choose Delete pod. Its controller recreates it. Expose the web Deployment to create a Service and observe its healthy endpoints.',example:'kubectl expose deployment web --port=80'},
 {title:'Edit and apply YAML',body:'Choose a sample manifest, edit it, then use Check manifest to preview simulator validation without changing the cluster. Apply YAML updates your simulated resources. Use Reset cluster to start again. Some advanced Kubernetes commands and resource types are not simulated.',example:'kubectl apply -f -'}
];
const commandLibrary=[
 {group:'Workloads',label:'Create deployment',command:'kubectl create deployment demo --image=nginx:1.27',description:'Create a Deployment and its managed Pod.'},
 {group:'Workloads',label:'Run standalone Pod',command:'kubectl run debug --image=nginx:1.27',description:'Create a Pod without a workload controller.'},
 {group:'Workloads',label:'Create namespace',command:'kubectl create namespace training',description:'Create an isolated logical resource scope.'},
 {group:'Inspect',label:'List ReplicaSets',command:'kubectl get replicasets -A',description:'Inspect the controllers that maintain Pod replicas.'},
 {group:'Inspect',label:'List Pods',command:'kubectl get pods -A',description:'View Pods across namespaces.'},
 {group:'Inspect',label:'List nodes',command:'kubectl get nodes',description:'See worker nodes and readiness.'},
 {group:'Inspect',label:'List deployments',command:'kubectl get deployments -A',description:'Inspect desired replica counts.'},
 {group:'Inspect',label:'List services',command:'kubectl get services -A',description:'See Services and endpoint counts.'},
 {group:'Inspect',label:'List namespaces',command:'kubectl get namespaces',description:'Discover logical cluster partitions.'},
 {group:'Inspect',label:'List storage claims',command:'kubectl get pvc -A',description:'Check persistent volume claims.'},
 {group:'Workloads',label:'Scale to three replicas',command:'kubectl scale deployment web --replicas=3',description:'Request three replicas of the demo application.'},
 {group:'Workloads',label:'Describe web',command:'kubectl describe deployment web',description:'Read the deployment configuration and labels.'},
 {group:'Workloads',label:'Advance rollout',command:'kubectl rollout status deployment/web',description:'Inspect rollout status; each successful command advances the simulated reconciliation.'},
 {group:'Workloads',label:'Rollback web',command:'kubectl rollout undo deployment/web',description:'Restore an earlier template if rollout history exists.'},
 {group:'Networking',label:'Expose web',command:'kubectl expose deployment web --port=80',description:'Create a Service for the web Deployment.'},
 {group:'Networking',label:'List Ingresses',command:'kubectl get ingress -A',description:'View configured HTTP routes.'},
 {group:'Manifests',label:'Apply editor YAML',command:'kubectl apply -f -',description:'Create or update resources from the manifest editor.'}
];
const templates=[
 {id:'deployment',label:'Web Deployment',yaml:demoManifest},
 {id:'service',label:'Web Service',yaml:'apiVersion: v1\nkind: Service\nmetadata:\n  name: web\nspec:\n  selector:\n    app: web\n  ports:\n  - port: 80\n    targetPort: 80\n'},
 {id:'pod',label:'Standalone Pod',yaml:'apiVersion: v1\nkind: Pod\nmetadata:\n  name: debug-pod\nspec:\n  containers:\n  - name: nginx\n    image: nginx:1.27\n'},
 {id:'namespace',label:'Namespace',yaml:'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: training\n'},
 {id:'configmap',label:'ConfigMap',yaml:'apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: web-config\ndata:\n  APP_ENV: training\n'},
 {id:'storage',label:'Volume and claim',yaml:'apiVersion: v1\nkind: PersistentVolume\nmetadata:\n  name: training-disk\nspec:\n  capacity:\n    storage: 2Gi\n---\napiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: training-claim\nspec:\n  resources:\n    requests:\n      storage: 1Gi\n'},
 {id:'ingress',label:'Web Ingress',yaml:'apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: web-ingress\nspec:\n  rules:\n  - host: training.example\n    http:\n      paths:\n      - path: /\n        pathType: Prefix\n        backend:\n          service:\n            name: web\n            port:\n              number: 80\n'}
];
function Icon({name}:{name:'help'|'nodes'|'pods'|'deploy'|'service'|'terminal'|'file'|'reset'|'search'|'close'}){
 const paths={help:'M9 9a3 3 0 1 1 5.2 2c-1.5 1.2-2.2 1.5-2.2 3M12 18h.01',nodes:'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',pods:'m12 3 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8',deploy:'M12 3v6M9 6l3 3 3-3M4 13h7v7H4zM13 13h7v7h-7zM12 9v2H7.5v2M12 11h4.5v2',service:'M12 12h.01M4 4h6v6H4zM14 14h6v6h-6zM14 4h6v6h-6zM4 14h6v6H4zM10 10l4 4M14 10l-4 4',terminal:'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5',file:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',reset:'M4 11a8 8 0 1 1 2 6M4 5v6h6',search:'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M16 16l4 4',close:'m6 6 12 12M18 6 6 18'};
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}
function HelpGuide({open,onClose,experimental=false}:{open:boolean;onClose:()=>void;experimental?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),title=useId();const [step,setStep]=useState(0);
 const steps=experimental?helpSteps.map((s,i)=>i===3?{...s,body:'Delete a managed Pod and observe its replacement. Expose the web Deployment to see ready EndpointSlice targets. Pause auto time for step-by-step practice.',example:'kubectl expose deployment web --port=80'}:s):helpSteps;
 useEffect(()=>{const d=dialog.current;if(!d)return;if(open&&!d.open){setStep(0);d.showModal()}else if(!open&&d.open)d.close()},[open]);
 return <dialog ref={dialog} className="lab-help-dialog" aria-labelledby={title} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===dialog.current)onClose()}}><div className="lab-help-content"><div className="lab-help-head"><span className="lab-kicker">PLAYGROUND QUICK START</span><button type="button" className="lab-icon-button" aria-label="Close help" onClick={onClose}><Icon name="close"/></button></div><div className="lab-help-progress" aria-label={'Step '+(step+1)+' of '+steps.length}>{steps.map((s,i)=><button type="button" key={s.title} aria-label={'Go to step '+(i+1)+': '+s.title} aria-current={step===i?'step':undefined} onClick={()=>setStep(i)} className={i<=step?'filled':''}/>)}</div><div className="lab-help-symbol"><Icon name={(['nodes','pods','terminal','service','file'] as const)[step]}/></div><p className="lab-kicker">STEP {step+1} / {steps.length}</p><h2 id={title}>{steps[step].title}</h2><p>{steps[step].body}</p><div className="lab-help-example"><code>{steps[step].example}</code></div><div className="lab-help-actions"><button type="button" className="outline-button" onClick={step?()=>setStep(step-1):onClose}>{step?'Back':'Skip tour'}</button><button type="button" className="primary" onClick={step===steps.length-1?onClose:()=>setStep(step+1)}>{step===steps.length-1?'Start exploring':'Next →'}</button></div></div></dialog>
}
function meetsGoal(goal:Goal|undefined,initialManifest:string|undefined,command:string,result:Result){
 if(!result.ok)return false;const objects=result.state.objects,pods=objects.filter(x=>x.kind==='Pod'&&x.status==='Running');
 if(goal==='scale')return (pods.length===3&&objects.some(x=>x.kind==='Deployment'&&x.name==='web'&&x.spec.replicas===3))||!!(initialManifest&&objects.some(x=>['Deployment','ReplicaSet'].includes(x.kind)&&x.name==='training'&&x.spec.replicas===3));
 if(goal==='heal')return result.diff.removed.some(x=>x.kind==='Pod'&&x.owner)&&result.diff.added.some(x=>x.kind==='Pod'&&x.owner);
 const target=({service:'Service',config:'ConfigMap',volume:'PersistentVolumeClaim',namespace:'Namespace',ingress:'Ingress'} as Record<string,string>)[goal??''];
 return !!(initialManifest&&target&&command.startsWith('kubectl apply')&&objects.some(x=>x.name==='training'&&x.kind===target));
}
type Props={goal?:Goal;onPass?:()=>void;initialManifest?:string;standalone?:boolean;learningSandbox?:boolean;visible?:boolean};
export function Playground(props:Props){
 const useWorker=workerFlag(props.standalone===true,process.env.NEXT_PUBLIC_KUBESIM_PLAYGROUND);
 const [generation,setGeneration]=useState(0);
 return <PlaygroundSession key={generation} {...props} experimental={useWorker} restartWorker={()=>setGeneration(n=>n+1)}/>;
}
function PlaygroundSession({goal,onPass,initialManifest,standalone=false,learningSandbox=false,visible=true,experimental,restartWorker}:Props&{experimental:boolean;restartWorker:()=>void}){
 const [state,setState]=useState(demoCluster),stateRef=useRef(state);
 const [workerViews,setWorkerViews]=useState<View[]>([]),workerViewsRef=useRef<View[]>([]);
 const workerRef=useRef<Adapter|null>(null),workerAbort=useRef<AbortController|null>(null),operation=useRef(0);
 const [workerReady,setWorkerReady]=useState(false),[workerFault,setWorkerFault]=useState('');
 const elapsedRef=useRef(0),clockTask=useRef<Promise<void>|null>(null),clockFault=useRef(false);
 const [autoClock,setAutoClock]=useState(true),[watching,setWatching]=useState(false);
 const activeWatch=useRef<string|null>(null),watchSeq=useRef(0);
 const [lines,setLines]=useState<LogLine[]>([{command:'',text:playgroundWelcome,ok:true}]);
 useEffect(()=>{
  if(!experimental)return;
  const controller=new AbortController();workerAbort.current=controller;
  void import('../../../../integration/kubesim/worker').then(async mod=>{
   const adapter=await mod.workerAdapter(undefined,15000,controller.signal);
   if(controller.signal.aborted){await adapter.dispose();return}
   workerRef.current=adapter;
   const view=await adapter.inspect();if(controller.signal.aborted)return;
   workerViewsRef.current=view;setWorkerViews(view);setWorkerReady(true);
   setLines([{command:'',text:playgroundWelcome,ok:true}]);
  }).catch(e=>{if(!controller.signal.aborted)setWorkerFault(String(e))});
  return()=>{controller.abort();workerRef.current=null;workerAbort.current=null};
 },[experimental]);
 const [manifest,setManifest]=useState(initialManifest??demoManifest),[input,setInput]=useState(''),[history,setHistory]=useState<string[]>([]);
 const cursor=useRef(0),output=useRef<HTMLDivElement>(null),terminalInput=useRef<HTMLInputElement>(null),followOutput=useRef(true);
 const socket=useRef<WebSocket|null>(null),pending=useRef<string|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [online,setOnline]=useState(false),[connecting,setConnecting]=useState(false),[busy,setBusy]=useState(false),[passed,setPassed]=useState(false);
 const [selected,setSelected]=useState(''),[kind,setKind]=useState('All'),[search,setSearch]=useState(''),[group,setGroup]=useState('All');
 const [spatial,setSpatial]=useState(true);
 // Compact panels are only enabled on the free-practice Playground route.
 const compact=standalone&&!learningSandbox&&!goal;
 const panelId=useId();
 const [inspectorOpen,setInspectorOpen]=useState(!compact),[libraryOpen,setLibraryOpen]=useState(!compact),[relationshipsOpen,setRelationshipsOpen]=useState(!compact);
 const selectSpatial=useCallback((id:string)=>{setKind('All');setSelected(id);setInspectorOpen(true)},[]);
 const toggleLabel=(open:boolean,name:string)=>(open?'Collapse ':'Expand ')+name;
 const showSpatial=standalone&&experimental&&spatial;
 const [help,setHelp]=useState(false),[editorOpen,setEditorOpen]=useState(!compact||!!initialManifest),[template,setTemplate]=useState(''),[validation,setValidation]=useState<{ok:boolean;text:string}|null>(null);
 const [scenario,setScenario]=useState(''),[hintCount,setHintCount]=useState(0);
 const [changedKeys,setChangedKeys]=useState<string[]>([]);
 const [lastDiff,setLastDiff]=useState<{added:number;removed:number;changed:number}|null>(null);
 const dark=useDarkTheme();const reduced=useReducedMotion();const onPassRef=useRef(onPass);
 useEffect(()=>{onPassRef.current=onPass},[onPass]);
 useEffect(()=>{if(!standalone||learningSandbox)return;try{if(localStorage.getItem('kubelearn.playground.tour.v1')!=='seen')setHelp(true)}catch{setHelp(true)}},[standalone,learningSandbox]);
 const closeHelp=()=>{setHelp(false);try{localStorage.setItem('kubelearn.playground.tour.v1','seen')}catch{}};
 const accept=useCallback((command:string,result:Result)=>{
  stateRef.current=result.state;setState(result.state);if(standalone&&!learningSandbox&&sessionSnapshot().status==='signed-in')void accountWrite('/me/playground',{ok:result.ok},false).catch(()=>setLines(x=>[...x.slice(-79),{command:'',text:'Practice activity could not be saved to your account.',ok:false}]));setValidation(null);setChangedKeys([...result.diff.added.map(resourceKey),...result.diff.changed.map(x=>resourceKey(x.after))]);setLastDiff({added:result.diff.added.length,removed:result.diff.removed.length,changed:result.diff.changed.length});
  setLines(x=>[...x.slice(-79),{command,text:result.text,ok:result.ok}]);setHistory(x=>{const h=[...x.slice(-99),command];cursor.current=h.length;return h});setInput('');
  if(meetsGoal(goal,initialManifest,command,result)){setPassed(true);onPassRef.current?.()}
 },[goal,initialManifest,standalone,learningSandbox]);
 const release=useCallback(()=>{if(timer.current)clearTimeout(timer.current);timer.current=undefined;pending.current=null;setBusy(false)},[]);
 useEffect(()=>{
  if(experimental||!apiBase)return;let ws:WebSocket;try{ws=new WebSocket(apiBase.replace(/^http/,'ws')+'/simulator')}catch{return}
  socket.current=ws;setConnecting(true);
  ws.onmessage=e=>{if(socket.current!==ws)return;try{const m=JSON.parse(e.data);if(m.type==='init'){stateRef.current=m.state;setState(m.state);setOnline(true);setConnecting(false);return}const command=pending.current;release();if(m.type==='result'&&command)accept(command,m);else if(m.type==='error')setLines(x=>[...x.slice(-79),{command:command??'',text:m.message,ok:false}])}catch{release();setLines(x=>[...x.slice(-79),{command:'',text:'Unable to read the server response.',ok:false}])}};
  ws.onclose=()=>{if(socket.current!==ws)return;socket.current=null;setOnline(false);setConnecting(false);if(pending.current)setLines(x=>[...x.slice(-79),{command:'',text:'Connection closed before confirmation. Browser simulation is available; retry the command if needed.',ok:false}]);release()};
  ws.onerror=()=>{if(socket.current===ws)ws.close()};
  const connectionTimeout=setTimeout(()=>{if(socket.current===ws&&ws.readyState!==WebSocket.OPEN)ws.close()},6500);
  return()=>{clearTimeout(connectionTimeout);if(timer.current)clearTimeout(timer.current);pending.current=null;ws.onmessage=null;ws.onclose=null;ws.onerror=null;if(socket.current===ws)socket.current=null;ws.close()}
 },[accept,release,experimental]);
 function disconnect(){const ws=socket.current;socket.current=null;if(ws){ws.onmessage=null;ws.onclose=null;ws.onerror=null;ws.close()}release();setOnline(false);setConnecting(false)}
 const blocked=busy||(experimental&&(!workerReady||!!workerFault));
 function workerAction(command:string,action:(adapter:Adapter)=>Promise<void>){
  const a=workerRef.current,signal=workerAbort.current?.signal;if(!a||!signal||signal.aborted||blocked||pending.current)return;
  pending.current=command;setBusy(true);
  void (async()=>{await clockTask.current;if(signal.aborted)return;if(clockFault.current)throw Error('Clock unavailable; reset the cluster');await action(a)})().catch(e=>{if(signal.aborted)return;const message=e instanceof Error?e.message:String(e);setLines(x=>[...x.slice(-79),{command,text:message,ok:false}]);if(!recoverableInputError(e))setWorkerFault(message)}).finally(()=>{if(!signal.aborted)release()});
 }
 const updateWorker=useCallback((view:View[],delta:ReturnType<typeof engineDiff>,foreground=true)=>{
  workerViewsRef.current=view;if(delta.added.length||delta.removed.length||delta.changed.length){setWorkerViews(view);setSelected(previous=>view.some(r=>resourceKey(r)===previous)?previous:'')}
  if(foreground){setChangedKeys([...delta.added.map(resourceKey),...delta.changed.map(x=>resourceKey(x.after))]);setLastDiff({added:delta.added.length,removed:delta.removed.length,changed:delta.changed.length})}
 },[]);
 useEffect(()=>{
  if(!experimental||!workerReady||workerFault||!autoClock||!visible)return;
  const clock=setInterval(()=>{
   const a=workerRef.current,signal=workerAbort.current?.signal;
   if(!a||!signal||signal.aborted||pending.current||clockTask.current||clockFault.current||document.visibilityState!=='visible')return;
   // A background tick never changes foreground busy state or disables controls.
   const task=a.advanceTime(1000).then(view=>{if(signal.aborted)return;const delta=engineDiff(workerViewsRef.current,view);if(delta.added.length||delta.removed.length||delta.changed.length)updateWorker(view,delta,false);elapsedRef.current+=1000;}).catch(e=>{if(!signal.aborted){clockFault.current=true;setWorkerFault(e instanceof Error?e.message:String(e))}}).finally(()=>{if(clockTask.current===task)clockTask.current=null});
   clockTask.current=task;
  },1000);
  return()=>clearInterval(clock);
 },[experimental,workerReady,workerFault,autoClock,updateWorker,visible]);
 function stopWatching(){
  if(!activeWatch.current)return;
  workerAction('Stop watch',async a=>{const id=activeWatch.current;if(!id)return;await a.stopWatch(id);activeWatch.current=null;setWatching(false);setLines(x=>[...x.slice(-79),{command:'',text:'Watch stopped.',ok:true}])})
 }
 function run(command:string){
  const value=command.trim();if(!value||pending.current)return;
  if(experimental){
   workerAction(value,async a=>{
    const signal=workerAbort.current!.signal;
    if(/^kubectl\s+get(?:\s|$)/.test(value)&&/\s(?:-w|--watch)(?:=true)?(?:\s|$)/.test(value)){
     if(activeWatch.current){await a.stopWatch(activeWatch.current);activeWatch.current=null;setWatching(false)}
     const id='watch'+(++watchSeq.current);
     const result=await a.startWatch(id,value,event=>{if(!signal.aborted&&activeWatch.current===id)setLines(x=>[...x.slice(-79),{command:'',text:event.type+'  '+event.stdout,ok:true}])});
     if(signal.aborted)return;
     if(result.ok){activeWatch.current=id;setWatching(true)}
     setLines(x=>[...x.slice(-79),{command:value,text:result.ok?result.initial:result.error,ok:result.ok}]);setHistory(x=>{const h=[...x.slice(-99),value];cursor.current=h.length;return h});setInput('');return;
    }
    const result=await a.execute('ui'+(++operation.current),value,legacyEditorInput(value,manifest));
    if(signal.aborted)return;updateWorker(result.state,result.diff);setValidation(null);
    const hint=result.results.some(r=>r.unsupported)?workerHelp(value):'';
    setLines(x=>[...x.slice(-79),{command:value,text:result.text+(hint?'\n'+hint:''),ok:result.ok}]);setHistory(x=>{const h=[...x.slice(-99),value];cursor.current=h.length;return h});setInput('');
    if(standalone&&!learningSandbox&&sessionSnapshot().status==='signed-in')void accountWrite('/me/playground',{ok:result.ok},false).catch(()=>{if(!signal.aborted)setLines(x=>[...x.slice(-79),{command:'',text:'Practice activity could not be saved to your account.',ok:false}])});
   });return
  }
  if(socket.current?.readyState===WebSocket.OPEN&&online){pending.current=value;setBusy(true);try{socket.current.send(JSON.stringify({command:value,yaml:manifest}));timer.current=setTimeout(()=>{disconnect();setLines(x=>[...x.slice(-79),{command:value,text:'No server confirmation. Switched to browser simulation; inspect resources before retrying.',ok:false}])},8000)}catch{disconnect();setLines(x=>[...x.slice(-79),{command:value,text:'Could not send command. Retry in browser simulation.',ok:false}])}return}
  if(socket.current)disconnect();accept(value,execute(stateRef.current,value,manifest));
 }
 function reset(){if(experimental){restartWorker();return}setScenario('');setHintCount(0);disconnect();const next=demoCluster();stateRef.current=next;setState(next);setManifest(initialManifest??demoManifest);setTemplate('');setValidation(null);setLastDiff(null);setChangedKeys([]);setSelected('');setHistory([]);cursor.current=0;setInput('');setLines([{command:'',text:'Cluster reset to its starting state in browser simulation.',ok:true}])}
 function startScenario(id:string){reset();if(!id)return;const challenge=challenges.find(c=>c.id===id);if(!challenge&&id!=='worker')return;const next=id==='worker'?workerIncident(demoCluster(),'worker-1','fail').state:challengeState(id);stateRef.current=next;setState(next);setScenario(id);if(challenge)setManifest(challenge.broken);setLines([{command:'',text:'Troubleshooting scenario started. Inspect the cluster before making changes.',ok:true}])}
 function insert(command:string){setInput(command);terminalInput.current?.focus()}
 function advanceWorker(){workerAction('Advance virtual time +4s',async a=>{const signal=workerAbort.current!.signal;const view=await a.advanceTime(4000);if(signal.aborted)return;updateWorker(view,engineDiff(workerViewsRef.current,view));elapsedRef.current+=4000;setLines(x=>[...x.slice(-79),{command:'',text:'Virtual time advanced by 4 seconds. Inspect current resource readiness.',ok:true}])})}
 function checkManifest(){if(experimental){workerAction('Check manifest',async a=>{const signal=workerAbort.current!.signal;const result=await a.preview('kubectl apply -f -',manifest);if(signal.aborted)return;setValidation({ok:result.ok,text:result.results.map(r=>r.stdout||r.stderr).join('\n')+'\nPreview only — no resources changed.'})});return}const result=execute(stateRef.current,'kubectl apply -f -',manifest);setValidation({ok:result.ok,text:result.ok?result.text+'\nChanges: +'+result.diff.added.length+' / −'+result.diff.removed.length+' / ~'+result.diff.changed.length+'\nPreview only — no resources changed.':result.text})}
 useEffect(()=>{if(output.current&&followOutput.current)output.current.scrollTop=output.current.scrollHeight},[lines]);
 const objects:DisplayResource[]=useMemo(()=>experimental?displayResources(workerViews):state.objects,[experimental,workerViews,state.objects]);
 const {nodes,pods,deployments,services}=useMemo(()=>({nodes:objects.filter(x=>x.kind==='Node'),pods:objects.filter(x=>x.kind==='Pod'),deployments:objects.filter(x=>x.kind==='Deployment'),services:objects.filter(x=>x.kind==='Service')}),[objects]);
 const routeTargets=useCallback((r:DisplayResource):DisplayResource[]=>experimental?displayResources(endpointPods(workerViews,workerViews.find(v=>resourceKey(v)===resourceKey(r))!)):endpoints(state,state.objects.find(x=>resourceKey(x)===resourceKey(r))!),[experimental,workerViews,state]);
 const availableTemplates=experimental?templates.map(t=>t.id==='storage'?{...t,yaml:workerStorage}:t.id==='ingress'?{...t,yaml:t.yaml.replace('spec:\n','spec:\n  ingressClassName: kubesim\n')}:t):templates;
 const loadTemplate=(id:string)=>{setTemplate(id);const item=availableTemplates.find(t=>t.id===id);if(item){setManifest(item.yaml);setValidation(null);setEditorOpen(true)}};
 const deployment=deployments.find(x=>x.name==='web'&&x.namespace==='default'),running=pods.filter(p=>p.status==='Running').length;
 const selectedResource=objects.find(x=>resourceKey(x)===selected),kinds=['All',...new Set(objects.map(x=>x.kind))];
 const resources=objects.filter(x=>kind==='All'||x.kind===kind);
 const availableCommands=experimental?commandLibrary.map(c=>c.label==='Advance rollout'?{...c,label:'Rollout status',description:'Inspect rollout status; use Advance time to run controllers.'}:c):commandLibrary;
 const matches=availableCommands.filter(c=>(group==='All'||c.group===group)&&[c.label,c.command,c.description].join(' ').toLowerCase().includes(search.toLowerCase()));
 const suggestions=input.trim()?autocomplete(input).filter(c=>c.trim()!==input.trim()).slice(0,4):[];
 const activeScenario=challenges.find(c=>c.id===scenario);
 const scenarioPassed=activeScenario?activeScenario.pass(state):scenario==='worker'&&nodes.every(n=>n.status!=='NotReady')&&pods.some(p=>p.status==='Running');
 const scenarioHints=activeScenario?.hints??['Inspect worker nodes and affected Pods.','Select the unavailable worker and restore it.'];
 const goalText=passed?'Challenge complete':goal==='scale'?(initialManifest?'Apply the supplied training manifest or scale web to three replicas.':'Scale the web Deployment to three replicas.'):goal==='heal'?'Select a managed Pod, delete it from the inspector and observe its replacement.':'Apply the supplied manifest using the YAML editor.';
 return <section data-engine={experimental?'kubesim':'legacy'} data-worker-ready={experimental&&workerReady&&!workerFault?'true':undefined} className={'sim lab-workspace'+(standalone?' lab-standalone':' lab-embedded')+(compact?' lab-compact':'')}>
  <HelpGuide open={help&&visible} onClose={closeHelp} experimental={experimental}/>
  <header className="lab-header compact-page-header"><div className="page-title-copy"><span className="lab-kicker">INTERACTIVE KUBERNETES LAB</span><h1 className="lab-title">{standalone?'Cluster playground':'Practice workspace'}<span>.</span></h1></div><div className="lab-header-actions"><span className="lab-connection" data-online={online}><i/>{experimental?(workerFault?'KubeSim unavailable':workerReady?'KubeSim Worker':'Starting KubeSim…'):online?'Server simulation':connecting?'Connecting…':'Browser simulation'}</span><button type="button" className="lab-help-button" onClick={()=>setHelp(true)}><Icon name="help"/> Help &amp; guide</button><button type="button" onClick={reset}><Icon name="reset"/> Reset cluster</button></div></header>
  {experimental&&workerFault&&<div className="lab-goal" role="status"><strong>Session stopped — reset the cluster to restart KubeSim</strong><span>{workerFault}</span></div>}
  {goal&&<div className="lab-goal" role="status"><strong>{passed?'✓ Complete':'Your objective'}</strong><span>{goalText}</span></div>}
  {standalone&&!experimental&&<section className="lab-panel"><div className="lab-panel-head"><div><span className="lab-kicker">GUIDED PRACTICE</span><h2>Troubleshooting scenarios</h2></div></div><label className="lab-label">Choose a scenario (resets the sandbox)<select disabled={blocked} value={scenario} onChange={e=>startScenario(e.target.value)}><option value="">Free practice</option>{challenges.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}<option value="worker">Worker unavailable</option></select></label>{scenario&&<div role="status"><p>{scenarioPassed?'✓ Scenario recovered':'Investigate the fault and restore a healthy cluster.'}</p>{!scenarioPassed&&<button type="button" disabled={hintCount>=scenarioHints.length} onClick={()=>setHintCount(n=>n+1)}>Reveal next hint</button>}{scenarioHints.slice(0,hintCount).map(h=><p key={h}>{h}</p>)}</div>}</section>}
  <div className="lab-metrics">{([{label:'Worker nodes',value:nodes.length,detail:'Simulated compute',icon:'nodes'},{label:'Running Pods',value:running+'/'+pods.length,detail:experimental?pods.filter(p=>p.ready===true).length+' ready':pods.length-running+' not running',icon:'pods'},{label:'Deployments',value:deployments.length,detail:'Workload controllers',icon:'deploy'},{label:'Services',value:services.length,detail:'Stable network access',icon:'service'}] as const).map(m=><div className="lab-metric" key={m.label}><div className="lab-metric-icon"><Icon name={m.icon}/></div><div><span>{m.label}</span><strong>{m.value}</strong><small>{m.detail}</small></div></div>)}</div>
  <div className="lab-main-grid" data-topology-mode={showSpatial?'spatial':'list'}>
   <div className="lab-left"><section className="lab-panel sim-visual"><div className="lab-panel-head"><div><span className="lab-kicker">01 / CLUSTER TOPOLOGY</span><h2>Cluster overview</h2></div><span className="lab-status">SIMULATED</span></div>{standalone&&experimental&&<div className="lab-filters" role="group" aria-label="Cluster view"><button type="button" aria-pressed={spatial} onClick={()=>setSpatial(true)}>Spatial</button><button type="button" aria-pressed={!spatial} onClick={()=>setSpatial(false)}>List</button></div>}{!showSpatial&&<div className="lab-control-plane"><Icon name="nodes"/><div><strong>Control plane</strong><small>API · scheduler · controllers (conceptual)</small></div><span>↓</span></div>}
    {deployment&&<div className="lab-scale"><label htmlFor={standalone?'lab-replicas':'embedded-replicas'}><span>Web Deployment replicas</span><strong>{deployment.spec.replicas} desired</strong></label><input id={standalone?'lab-replicas':'embedded-replicas'} type="range" min="0" max="20" disabled={blocked} value={deployment.spec.replicas} onChange={e=>run('kubectl scale deployment web --replicas='+e.target.value)}/><small>Capacity: {nodes.reduce((sum,n)=>sum+slotCapacity(n),0)} Pod slots. Extra Pods may remain Pending.</small></div>}
    {standalone&&experimental&&<div hidden={!showSpatial}><SpatialTopology visible={showSpatial&&visible} ready={workerReady} resources={objects} nodes={nodes} pods={pods} services={services} selected={selected} onSelect={selectSpatial} routeTargets={routeTargets}/></div>}{!showSpatial&&<><div className="sim-nodes">{nodes.map(n=>{const assigned=pods.filter(p=>p.node===n.name),capacity=slotCapacity(n);return <div className="sim-node" key={resourceKey(n)}><div className="lab-node-head"><Icon name="nodes"/><div><button type="button" aria-pressed={selected===resourceKey(n)} onClick={()=>selectSpatial(resourceKey(n))}>{n.name}</button><small>{assigned.length} / {capacity} slots used</small></div><span className="lab-status">{n.status??(experimental?'Unknown':'Ready')}</span></div><div className="lab-capacity"><i style={{width:Math.min(100,capacity?assigned.length/capacity*100:0)+'%'}}/></div><div className="sim-pods"><AnimatePresence>{assigned.map(p=><motion.button type="button" layout={!reduced&&!experimental} initial={reduced?false:{scale:.9,opacity:0}} animate={{scale:!reduced&&!experimental&&changedKeys.includes(resourceKey(p))?[1,1.04,1]:1,opacity:1}} exit={reduced?{opacity:0}:{scale:.9,opacity:0}} className="sim-pod" aria-pressed={selected===resourceKey(p)} data-status={p.status} key={resourceKey(p)} onClick={()=>selectSpatial(resourceKey(p))}><Icon name="pods"/><span><b>{p.name}</b><small>{p.status} · {p.namespace}</small></span></motion.button>)}</AnimatePresence>{!assigned.length&&<small className="lab-empty">No assigned Pods</small>}</div></div>})}</div>
    {pods.some(p=>!p.node)&&<div className="lab-pending"><strong>Unscheduled Pods</strong><div className="sim-pods">{pods.filter(p=>!p.node).map(p=><button type="button" className="sim-pod" data-status={p.status} key={resourceKey(p)} aria-pressed={selected===resourceKey(p)} onClick={()=>selectSpatial(resourceKey(p))}>{p.name} · {p.status}</button>)}</div></div>}
    </>}
    <div className="lab-services lab-relationships"><div className="lab-disclosure-heading"><h3>Resource relationships</h3>{compact&&showSpatial&&<button type="button" className="lab-disclosure-button" aria-label={toggleLabel(relationshipsOpen,'resource relationships')} aria-expanded={relationshipsOpen} aria-controls={panelId+'-relationships'} onClick={()=>setRelationshipsOpen(v=>!v)}>{relationshipsOpen?'Collapse':'Expand'} <span aria-hidden="true">{relationshipsOpen?'−':'+'}</span></button>}</div><div id={panelId+'-relationships'} hidden={compact&&showSpatial&&!relationshipsOpen}><p className="lab-note">Select a resource to inspect it. Arrows show controller ownership, not network traffic.</p>{objects.filter(r=>r.kind==='Namespace').map(ns=><div className="sim-node" key={resourceKey(ns)}><button type="button" aria-pressed={selected===resourceKey(ns)} onClick={()=>selectSpatial(resourceKey(ns))}>Namespace / {ns.name}</button>{objects.filter(r=>r.namespace===ns.name&&['Deployment','ReplicaSet','Pod','Service'].includes(r.kind)).map(r=><div key={resourceKey(r)} style={{marginBlock:'8px',paddingInlineStart:r.kind==='Pod'?'24px':r.kind==='ReplicaSet'?'12px':'0'}}><button type="button" className="sim-pod" data-status={r.status} aria-pressed={selected===resourceKey(r)} onClick={()=>selectSpatial(resourceKey(r))}><span><b>{r.kind} / {r.name}</b><small>{r.owner?'↳ Owned by '+r.owner:r.kind==='Service'?'Routes to '+routeTargets(r).length+' healthy endpoints':r.status??'Active'}</small></span></button></div>)}</div>)}</div></div>
    {!showSpatial&&<div className="lab-services"><h3>Service routing</h3>{services.length?services.map(s=><div key={resourceKey(s)} className="sim-service"><button type="button" onClick={()=>selectSpatial(resourceKey(s))}>{s.name} · {routeTargets(s).length} endpoints</button>{routeTargets(s).map(p=><div className="sim-traffic" key={resourceKey(p)}><svg viewBox="0 0 120 28" aria-hidden="true"><path d="M4 14 Q60 -10 116 14" fill="none" stroke="currentColor" strokeDasharray="4 4"/>{!reduced&&<circle r="3" fill="#2a9d8f"><animateMotion dur="2s" repeatCount="indefinite" path="M4 14 Q60 -10 116 14"/></circle>}</svg><small>{p.name}</small></div>)}</div>):<p>{experimental?'No Services yet. Use Expose web or apply Service YAML.':'No Services yet. Use Expose web to create one.'}</p>}</div>}
   </section>
   <section className="lab-panel lab-inspector" data-collapsed={compact&&!inspectorOpen}><div className="lab-panel-head"><div><span className="lab-kicker">02 / RESOURCES</span><h2>Resource inspector</h2></div><div className="lab-disclosure-actions"><span className="lab-status">{objects.length} objects</span>{compact&&<button type="button" className="lab-disclosure-button" aria-label={toggleLabel(inspectorOpen,'resource inspector')} aria-expanded={inspectorOpen} aria-controls={panelId+'-inspector'} onClick={()=>setInspectorOpen(v=>!v)}>{inspectorOpen?'Collapse':'Expand'} <span aria-hidden="true">{inspectorOpen?'−':'+'}</span></button>}</div></div><div id={panelId+'-inspector'} hidden={compact&&!inspectorOpen}><label className="lab-label">Resource type<select aria-label="Resource type" value={kind} onChange={e=>{setKind(e.target.value);setSelected('')}}>{kinds.map(k=><option key={k}>{k}</option>)}</select></label><label className="lab-label">Select a resource<select aria-label="Select a resource" value={selectedResource&&resources.some(x=>resourceKey(x)===selected)?selected:''} onChange={e=>setSelected(e.target.value)}><option value="">Choose resource…</option>{resources.map(r=><option key={resourceKey(r)} value={resourceKey(r)}>{r.kind} / {r.name}{r.namespace?' · '+r.namespace:''}</option>)}</select></label>
   {selectedResource?<div className="lab-resource-detail"><div className="lab-resource-title"><strong>{selectedResource.name}</strong><span className="lab-status">{selectedResource.status??'Active'}</span></div><dl><dt>Kind</dt><dd>{selectedResource.kind}</dd><dt>Namespace</dt><dd>{selectedResource.namespace||'Cluster scoped'}</dd><dt>Node</dt><dd>{selectedResource.node||'—'}</dd><dt>Owner</dt><dd>{selectedResource.owner||'—'}</dd></dl><details><summary>Labels &amp; specification</summary><pre>{JSON.stringify({labels:selectedResource.labels,spec:selectedResource.kind==='Secret'?{}:selectedResource.spec,...(experimental?{uid:selectedResource.uid,ready:selectedResource.ready,capacity:selectedResource.capacity,data:selectedResource.kind==='Secret'?undefined:selectedResource.data,endpoints:selectedResource.endpoints,boundVolume:selectedResource.boundVolume}:{})},null,2)}</pre></details><div className="lab-resource-actions"><button type="button" disabled={blocked} onClick={()=>run('kubectl describe '+commandName(selectedResource))}>Describe</button>{standalone&&selectedResource.kind==='Node'&&scenario==='worker'&&<button type="button" disabled={blocked||selectedResource.status!=='NotReady'} onClick={()=>accept('Restore worker (simulation)',workerIncident(stateRef.current,selectedResource.name,'restore'))}>Restore worker</button>}{selectedResource.kind==='Pod'&&<><button type="button" disabled={blocked} onClick={()=>run('kubectl logs '+commandName(selectedResource))}>View logs</button><button type="button" className="lab-coral" disabled={blocked} onClick={()=>run('kubectl delete '+commandName(selectedResource))}>Delete pod</button></>}</div></div>:<p className="lab-empty">Click a Pod in the topology or choose a resource above to inspect it.</p>}</div></section>
   </div>
   <div className="lab-right"><section className="lab-panel lab-console"><div className="lab-panel-head"><div><span className="lab-kicker">03 / COMMAND CENTER</span><h2>kubectl terminal</h2></div><button type="button" onClick={()=>{followOutput.current=true;setLines([{command:'',text:'Terminal cleared. Cluster state is unchanged.',ok:true}])}}>Clear output</button></div><div className="sim-terminal"><header><span className="sim-dots">● ● ●</span> sandbox / kubectl <span className="lab-terminal-mode">{experimental?'KUBESIM WORKER':online?'SERVER':'LOCAL'}</span></header><div className="sim-output" ref={output} role="log" aria-live="polite" tabIndex={0} aria-label="Terminal output" onScroll={e=>{const el=e.currentTarget;followOutput.current=el.scrollHeight-el.scrollTop-el.clientHeight<32}}>{lines.map((l,i)=><div key={i}>{l.command&&<div className="sim-command">$ {l.command}</div>}<pre className={l.ok?'':'sim-error'}>{l.text}</pre></div>)}{busy&&<p className="lab-terminal-wait">Executing command…</p>}</div><form onSubmit={e=>{e.preventDefault();run(input)}}><span>$</span><input ref={terminalInput} aria-label="kubectl command" placeholder="kubectl get pods" autoComplete="off" spellCheck={false} maxLength={512} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.ctrlKey&&e.key==='c'&&watching&&!window.getSelection()?.toString()){e.preventDefault();stopWatching();return}if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();cursor.current=Math.max(0,Math.min(history.length,cursor.current+(e.key==='ArrowUp'?-1:1)));setInput(history[cursor.current]??'')}if(e.key==='Tab'&&suggestions.length){e.preventDefault();setInput(suggestions[0]+' ')}}}/><button type="submit" disabled={blocked||!input.trim()}>Run ↵</button></form></div>{suggestions.length>0&&<div className="lab-suggestions">{suggestions.map(c=><button type="button" key={c} onClick={()=>insert(c+' ')}>{c}</button>)}</div>}<div className="lab-terminal-footer"><span>↑ ↓ History · Tab Complete · Enter Run</span>{lastDiff&&<span>Last command: +{lastDiff.added} / −{lastDiff.removed} / ~{lastDiff.changed} resources</span>}</div><div className="sim-toolbar sim-quick-actions"><button type="button" disabled={blocked} onClick={()=>run('kubectl get pods')}>Get pods</button>{experimental?<><button type="button" disabled={blocked} onClick={()=>loadTemplate('service')}>Load Service YAML</button><button type="button" aria-pressed={autoClock} onClick={()=>setAutoClock(v=>!v)}>{autoClock?'Pause auto time':'Resume auto time'}</button><button type="button" disabled={blocked} onClick={advanceWorker}>Advance time +4s</button>{watching&&<button type="button" disabled={blocked} onClick={stopWatching}>Stop watch (Ctrl+C)</button>}<button type="button" disabled={blocked} onClick={()=>run('kubectl rollout status deployment/web')}>Rollout status</button></>:<><button type="button" disabled={blocked} onClick={()=>run('kubectl expose deployment web --port=80')}>Expose web</button><button type="button" disabled={blocked} onClick={()=>run('kubectl rollout status deployment/web')}>Advance rollout</button></>}</div></section>
   <section className="lab-panel lab-command-library" data-collapsed={compact&&!libraryOpen}><div className="lab-panel-head"><div><span className="lab-kicker">04 / COMMAND REFERENCE</span><h2>Command library</h2></div>{compact?<button type="button" className="lab-disclosure-button" aria-label={toggleLabel(libraryOpen,'command library')} aria-expanded={libraryOpen} aria-controls={panelId+'-commands'} onClick={()=>setLibraryOpen(v=>!v)}>{libraryOpen?'Collapse':'Expand'} <span aria-hidden="true">{libraryOpen?'−':'+'}</span></button>:<Icon name="search"/>}</div><div id={panelId+'-commands'} hidden={compact&&!libraryOpen}><label className="lab-label">Find a command<input type="search" placeholder="Search commands, e.g. scale" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="lab-filters">{['All','Inspect','Workloads','Networking','Manifests'].map(g=><button type="button" key={g} aria-pressed={group===g} onClick={()=>setGroup(g)}>{g}</button>)}</div><div className="lab-command-list">{matches.map(c=><div key={c.command} className="lab-command"><div><strong>{c.label}</strong><code>{c.command}</code><small>{c.description}</small></div><button type="button" onClick={()=>insert(c.command)} aria-label={'Use '+c.label+' →'}>Use →</button></div>)}{!matches.length&&<p>No matching commands.</p>}</div><p className="lab-note">Use inserts a command without executing it. Only supported simulator commands are listed.</p></div></section>
   </div>
  </div>
  <section className="lab-panel lab-editor" data-collapsed={compact&&!editorOpen}><div className="lab-panel-head"><div><span className="lab-kicker">05 / DECLARATIVE WORKSPACE</span><h2>YAML manifest editor</h2>{(!compact||editorOpen)&&<p>Define resources, check the manifest, then apply changes.</p>}</div><button type="button" className={compact?'lab-disclosure-button':undefined} aria-label={compact?toggleLabel(editorOpen,'YAML editor'):undefined} aria-expanded={editorOpen} aria-controls={panelId+'-editor'} onClick={()=>setEditorOpen(v=>!v)}>{editorOpen?'Collapse':'Expand'}{compact&&<span aria-hidden="true"> {editorOpen?'−':'+'}</span>}</button></div><div id={panelId+'-editor'} hidden={!editorOpen}>{editorOpen&&<><div className="lab-editor-toolbar"><label className="lab-label">Sample manifest<select value={template} onChange={e=>loadTemplate(e.target.value)}><option value="">Choose a template…</option>{availableTemplates.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label><div className="lab-editor-actions"><button type="button" onClick={checkManifest} disabled={blocked||manifest.length>16384}>Check manifest</button><button type="button" className="lab-coral" onClick={()=>run('kubectl apply -f -')} disabled={blocked||manifest.length>16384}>Apply YAML →</button></div></div><div className="lab-editor-body"><div><div className="lab-label">manifest.yaml<CodeMirror theme={dark?'dark':'light'} value={manifest} height="300px" extensions={manifestExtensions} basicSetup={manifestSetup} onChange={value=>{setManifest(value);setValidation(null)}} editable={!blocked}/></div><span className="lab-note">{manifest.length} / 16384 characters · {manifest.split('\n').length} lines</span></div><aside className="lab-editor-guide"><Icon name="file"/><h3>Manifest checklist</h3><ol><li>Choose the correct apiVersion and kind.</li><li>Set metadata.name and namespace if needed.</li><li>Define spec, matching labels and selectors.</li><li>Check, then apply and inspect resources.</li></ol>{validation&&<pre className={'lab-validation '+(validation.ok?'ok':'error')} role="status">{validation.text}</pre>}</aside></div></>}</div></section>
  <div className="lab-bottom-note">This is a teaching simulator. No real containers, cloud infrastructure or production clusters are created. <button type="button" onClick={()=>setHelp(true)}>Reopen guide →</button></div>
 </section>
}
