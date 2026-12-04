import {stringify} from 'yaml';
import {resolveResource} from './vendor/packages/core/index.js';
import type {CommandResult,Resource,ResourceDiscovery} from './vendor/packages/contracts/index.js';

type Plan={command:string;mode?:'table'|'wide'|'yaml'|'json'|'delete'|'create'|'discovery';namespace?:string;resource?:ResourceDiscovery;noHeaders?:boolean};
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const list=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown,fallback='<unknown>')=>typeof v==='string'||typeof v==='number'?String(v):fallback;
const count=(v:unknown)=>Object.keys(obj(v)).length;
const num=(v:unknown)=>typeof v==='number'?v:0;
const epoch=Date.UTC(2025,0,1);
// Preserve the engine's exact argument spelling and quoting; never reinterpret shell operators.
function tokens(command:string):{raw:string;value:string}[]|undefined{
 const out:{raw:string;value:string}[]=[];let value='',q='',start=-1;
 const push=(end:number)=>{if(start>=0){out.push({raw:command.slice(start,end),value});value='';start=-1}};
 for(let i=0;i<command.length;i++){
  const ch=command[i];if(/[\x00-\x08\x0a-\x1f\x7f]/.test(ch))return;
  if(q){if(ch===q){q='';continue}if(q==='"'&&ch==='\\'&&(command[i+1]==='"'||command[i+1]==='\\')){value+=command[++i];continue}value+=ch;continue}
  if(/\s/.test(ch)){push(i);continue}
  if(start<0)start=i;
  if(ch==="'"||ch==='"'){q=ch;continue}
  if(/[;&|<>$\x60\\]/.test(ch))return;
  value+=ch;
 }
 if(q)return;push(command.length);return out.length<=64?out:undefined;
}
export function terminalPlan(command:string):Plan{
 const native={command},ts=tokens(command);
 if(!ts||ts[0]?.value!=='kubectl')return native;
 const verb=ts[1]?.value;
 if(verb==='delete')return {...native,mode:'delete'};
 if(verb==='create')return {...native,mode:'create'};
 if(verb==='api-resources')return {...native,mode:'discovery'};
 if(verb!=='get')return native;
 // Rewrite only a fully understood get argument list; unsupported options remain native.
 const args:string[]=[],seen=new Set<string>(),raw=ts.slice(0,2).map(t=>t.raw);
 let format:string|undefined,namespace='default',noHeaders=false;
 const aliases:Record<string,string>={'-n':'namespace','--namespace':'namespace','-o':'output','--output':'output','-l':'selector','--selector':'selector','--field-selector':'field-selector','--ignore-not-found':'ignore-not-found','--as':'as','--no-headers':'no-headers'};
 for(let i=2;i<ts.length;i++){
  const t=ts[i],v=t.value;
  if(!v.startsWith('-')||v==='-'){args.push(v);raw.push(t.raw);continue}
  const eq=v.indexOf('='),key=eq<0?v:v.slice(0,eq),flag=Object.hasOwn(aliases,key)?aliases[key]:undefined;
  if(!flag||seen.has(flag))return native;seen.add(flag);
  if(flag==='no-headers'||flag==='ignore-not-found'){
   const b=eq<0?'true':v.slice(eq+1);if(b!=='true'&&b!=='false')return native;
   if(flag==='no-headers'){noHeaders=b==='true';continue}raw.push(t.raw);continue;
  }
  const next=eq<0?ts[++i]:undefined,val=eq<0?next?.value:v.slice(eq+1);
  if(!val||val.startsWith('-'))return native;
  if(flag==='namespace')namespace=val;
  if(flag==='output'){
   format=val;if(['wide','table','yaml'].includes(val)){raw.push('-o','json');continue}
  }
  raw.push(t.raw);if(next)raw.push(next.raw);
 }
 if(!args.length||args.length>2)return native;
 const resource=resolveResource(args[0].split('/')[0]);if(!resource)return native;
 if(seen.has('no-headers')&&format!==undefined&&!['wide','table'].includes(format))return native;
 if(format!==undefined&&!['wide','table','yaml','json'].includes(format))return native;
 const mode=format==='wide'?'wide':format==='yaml'?'yaml':format==='json'?'json':'table';
 return {command:raw.join(' '),mode,namespace,resource,noHeaders};
}
function duration(ms:number):string{
 const s=Math.max(0,Math.floor(ms/1000)),m=Math.floor(s/60),h=Math.floor(m/60),d=Math.floor(h/24),y=Math.floor(d/365);
 if(s<60)return s+'s';if(m<10)return m+'m'+s%60+'s';if(m<60)return m+'m';
 if(h<8)return h+'h'+m%60+'m';if(h<48)return h+'h';if(d<8)return d+'d'+h%24+'h';if(d<365)return d+'d';return y+'y';
}
const age=(r:Resource,time:number)=>{const created=Date.parse(r.metadata.creationTimestamp??'');return Number.isFinite(created)?duration(epoch+time-created):'<unknown>'};
const condition=(status:Record<string,unknown>,type:string)=>list(status.conditions).map(obj).find(c=>c.type===type);
const join=(v:unknown)=>list(v).map(x=>str(x)).join(',');
const access=(v:unknown)=>list(v).map(x=>({ReadWriteOnce:'RWO',ReadOnlyMany:'ROX',ReadWriteMany:'RWX',ReadWriteOncePod:'RWOP'}[str(x) as 'ReadWriteOnce']??str(x))).join(',');
const labels=(v:unknown)=>Object.entries(obj(v)).map(([k,x])=>k+'='+str(x)).join(',')||'<none>';
function render(headers:string[],rows:string[][],noHeaders=false):string{
 const widths=headers.map((h,i)=>Math.max(noHeaders?0:h.length,...rows.map(r=>r[i]?.length??0)));
 return [...(noHeaders?[]:[headers]),...rows].map(r=>r.map((s,i)=>i===r.length-1?s:s.padEnd(widths[i]+3)).join('').trimEnd()).join('\n')+'\n';
}
function resourceRow(r:Resource,time:number,wide:boolean):[string[],string[]]{
 const p=obj(r.spec),s=obj(r.status),name=r.metadata.name,a=age(r,time);
 const result=(h:string[],v:string[],wh:string[]=[],wv:string[]=[]):[string[],string[]]=>[['NAME',...h,'AGE',...(wide?wh:[])],[name,...v,a,...(wide?wv:[])]];
 switch(r.kind){
  case 'Pod':{
   const containers=list(p.containers).map(obj),statuses=list(s.containerStatuses).map(obj);
   const reason=statuses.map(x=>obj(obj(x.state).waiting).reason).find(x=>typeof x==='string')??statuses.map(x=>obj(obj(x.state).terminated).reason).find(x=>typeof x==='string');
   const init=list(s.initContainerStatuses).map(obj),initPending=init.findIndex(x=>obj(obj(x.state).terminated).exitCode!==0);
   const phase=r.metadata&&obj(r.metadata).deletionTimestamp?'Terminating':initPending>=0?'Init:'+initPending+'/'+init.length:str(reason??s.reason??s.phase,'Pending');
   return result(['READY','STATUS','RESTARTS'],[statuses.filter(x=>x.ready===true).length+'/'+containers.length,phase,String([...statuses,...init].reduce((n,x)=>n+num(x.restartCount),0))],['IP','NODE','NOMINATED NODE','READINESS GATES'],[str(s.podIP,'<none>'),str(p.nodeName,'<none>'),str(s.nominatedNodeName,'<none>'),list(p.readinessGates).length?'<unknown>':'<none>']);
  }
  case 'Deployment':return result(['READY','UP-TO-DATE','AVAILABLE'],[num(s.readyReplicas)+'/'+num(p.replicas),String(num(s.updatedReplicas)),String(num(s.availableReplicas))],['CONTAINERS','IMAGES','SELECTOR'],[list(obj(obj(p.template).spec).containers).map(x=>str(obj(x).name)).join(','),list(obj(obj(p.template).spec).containers).map(x=>str(obj(x).image)).join(','),labels(obj(p.selector).matchLabels)]);
  case 'ReplicaSet':return result(['DESIRED','CURRENT','READY'],[String(num(p.replicas)),String(num(s.replicas)),String(num(s.readyReplicas))],['CONTAINERS','IMAGES','SELECTOR'],[list(obj(obj(p.template).spec).containers).map(x=>str(obj(x).name)).join(','),list(obj(obj(p.template).spec).containers).map(x=>str(obj(x).image)).join(','),labels(obj(p.selector).matchLabels)]);
  case 'Service':{
   const type=str(p.type,'ClusterIP'),external=join(p.externalIPs)||list(obj(s.loadBalancer).ingress).map(x=>str(obj(x).ip??obj(x).hostname)).join(',')||(type==='ExternalName'?str(p.externalName,'<none>'):type==='LoadBalancer'?'<pending>':'<none>');
   return result(['TYPE','CLUSTER-IP','EXTERNAL-IP','PORT(S)'],[type,str(p.clusterIP,'<none>'),external,list(p.ports).map(x=>{const o=obj(x);return str(o.port)+(o.nodePort?':'+str(o.nodePort):'')+'/'+str(o.protocol,'TCP')}).join(',')||'<none>'],['SELECTOR'],[labels(p.selector)]);
  }
  case 'Node':{
   const roles=Object.keys(r.metadata.labels??{}).filter(k=>k.startsWith('node-role.kubernetes.io/')).map(k=>k.split('/')[1]).join(',')||'<none>',info=obj(s.nodeInfo);
   const address=(type:string)=>str(list(s.addresses).map(obj).find(x=>x.type===type)?.address,'<none>');
   return [['NAME','STATUS','ROLES','AGE','VERSION',...(wide?['INTERNAL-IP','EXTERNAL-IP','OS-IMAGE','KERNEL-VERSION','CONTAINER-RUNTIME']:[])],[name,(condition(s,'Ready')?.status==='True'?'Ready':'NotReady')+(p.unschedulable?',SchedulingDisabled':''),roles,a,str(info.kubeletVersion),...(wide?[address('InternalIP'),address('ExternalIP'),str(info.osImage),str(info.kernelVersion),str(info.containerRuntimeVersion)]:[])]];
  }
  case 'Namespace':return result(['STATUS'],[str(s.phase,'Active')]);
  case 'ConfigMap':return result(['DATA'],[String(count(r.data)+count(r.binaryData))]);
  case 'Secret':return result(['TYPE','DATA'],[str(r.type,'Opaque'),String(count(r.data))]);
  case 'ServiceAccount':return result(['SECRETS'],[String(list(r.secrets).length)]);
  case 'Role':case 'ClusterRole':return result([],[]);
  case 'RoleBinding':case 'ClusterRoleBinding':return result(['ROLE'],[str(obj(r.roleRef).kind)+'/'+str(obj(r.roleRef).name)],['USERS','GROUPS','SERVICEACCOUNTS'],['User','Group','ServiceAccount'].map(k=>list(r.subjects).map(obj).filter(x=>x.kind===k).map(x=>(k==='ServiceAccount'?str(x.namespace,'')+'/':'')+str(x.name)).join(',')));
  case 'PersistentVolume':return result(['CAPACITY','ACCESS MODES','RECLAIM POLICY','STATUS','CLAIM','STORAGECLASS','VOLUMEATTRIBUTESCLASS','REASON'],[str(obj(p.capacity).storage,''),access(p.accessModes),str(p.persistentVolumeReclaimPolicy,''),str(s.phase),p.claimRef?str(obj(p.claimRef).namespace)+'/'+str(obj(p.claimRef).name):'',str(p.storageClassName,''),str(p.volumeAttributesClassName,'<unset>'),str(s.reason,'')]);
  case 'PersistentVolumeClaim':return [['NAME','STATUS','VOLUME','CAPACITY','ACCESS MODES','STORAGECLASS','VOLUMEATTRIBUTESCLASS','AGE'],[name,str(s.phase),str(p.volumeName,''),str(obj(s.capacity).storage,''),access(s.accessModes),str(p.storageClassName,''),str(p.volumeAttributesClassName,'<unset>'),a]];
  case 'StorageClass':return result(['PROVISIONER','RECLAIMPOLICY','VOLUMEBINDINGMODE','ALLOWVOLUMEEXPANSION'],[str(r.provisioner),str(r.reclaimPolicy),str(r.volumeBindingMode),String(r.allowVolumeExpansion===true)]);
  case 'NetworkPolicy':return result(['POD-SELECTOR'],[labels(obj(p.podSelector).matchLabels)]);
  case 'Ingress':return result(['CLASS','HOSTS','ADDRESS','PORTS'],[str(p.ingressClassName,'<none>'),list(p.rules).map(x=>str(obj(x).host,'*')).join(',')||'*',list(obj(s.loadBalancer).ingress).map(x=>str(obj(x).ip??obj(x).hostname)).join(','),list(p.tls).length?'80, 443':'80']);
  case 'EndpointSlice':return result(['ADDRESSTYPE','PORTS','ENDPOINTS'],[str(r.addressType),list(r.ports).map(x=>str(obj(x).port)).join(',')||'<unset>',list(r.endpoints).flatMap(x=>list(obj(x).addresses).map(a=>str(a))).join(',')||'<none>']);
  case 'Job':{
   const start=Date.parse(str(s.startTime,'')),end=Date.parse(str(s.completionTime,''));
   const elapsed=Number.isFinite(start)?duration((Number.isFinite(end)?end:epoch+time)-start):'';
   const state=condition(s,'Complete')?.status==='True'?'Complete':condition(s,'Failed')?.status==='True'?'Failed':p.suspend?'Suspended':'Running';
   return result(['STATUS','COMPLETIONS','DURATION'],[state,num(s.succeeded)+'/'+str(p.completions,'1'),elapsed],['CONTAINERS','IMAGES','SELECTOR'],[list(obj(obj(p.template).spec).containers).map(x=>str(obj(x).name)).join(','),list(obj(obj(p.template).spec).containers).map(x=>str(obj(x).image)).join(','),labels(obj(p.selector).matchLabels)]);
  }
  default:return result([],[]);
 }
}
const isResource=(v:unknown):v is Resource=>typeof obj(v).kind==='string'&&typeof obj(v).apiVersion==='string'&&typeof obj(obj(v).metadata).name==='string';
export function terminalText(plan:Plan,r:CommandResult):string{
 const native=[r.stdout,r.stderr].filter(Boolean).join('\n');
 if(r.exitCode!==0||!r.stdout||!plan.mode)return native;
 let data:unknown;try{data=JSON.parse(r.stdout)}catch{return native}
 let output:string;
 if(plan.mode==='delete'||plan.mode==='create'){
  if(!isResource(data)||plan.mode==='create'&&data.kind!=='Namespace')return native;
  const group=data.apiVersion.includes('/')?'.'+data.apiVersion.split('/')[0]:'',kind=data.kind.toLowerCase()+group;
  output=plan.mode==='delete'?kind+' "'+data.metadata.name+'" deleted\n':kind+'/'+data.metadata.name+' created\n';
 }else if(plan.mode==='discovery'){
  if(!Array.isArray(data)||!data.every(x=>typeof obj(x).name==='string'&&typeof obj(x).kind==='string'))return native;
  output=render(['NAME','SHORTNAMES','APIVERSION','NAMESPACED','KIND'],data.map(x=>{const d=obj(x);return [str(d.name),join(d.shortNames),str(d.apiVersion),String(d.namespaced===true),str(d.kind)]}));
 }else{
  const items=obj(data).kind==='List'?obj(data).items:Array.isArray(data)?data:undefined;
  const rows=Array.isArray(items)?items:isResource(data)?[data]:undefined;
  if(!rows||!rows.every(isResource))return native;
  if(plan.mode==='json'||plan.mode==='yaml'){
   const document=Array.isArray(items)?{apiVersion:'v1',kind:'List',metadata:{},items:rows}:data;
   output=plan.mode==='json'?JSON.stringify(document,null,2)+'\n':stringify(document);
  }else if(!rows.length){
   output=plan.noHeaders?'':plan.resource?.namespaced?'No resources found in '+(plan.namespace??'default')+' namespace.\n':'No resources found\n';
  }else{
   const pairs=rows.map(x=>resourceRow(x,r.virtualTime,plan.mode==='wide'));
   output=render(pairs[0][0],pairs.map(x=>x[1]),plan.noHeaders);
  }
 }
 return [output,r.stderr].filter(Boolean).join('\n');
}
