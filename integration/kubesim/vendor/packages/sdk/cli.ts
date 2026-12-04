import {EngineError,resolveResource,discoverResources,assertJson,validatePrincipal} from '../core/index.js';
import type {Cluster,StoredResource} from '../core/index.js';
import type {Resource,ResourceDiscovery} from '../contracts/index.js';
import {parseManifest,parseJSON,merge,record,inputLimit} from './manifest.js';
const fail=(reason:string,message:string):never=>{throw new EngineError(reason,message)};
const unsupported=(m:string):never=>fail('Unsupported',m);
const invalid=(m:string):never=>fail('Invalid',m);
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
const nameOK=(v:string)=>v.length<=253&&v.split('.').every(p=>p.length<=63&&/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(p));
function tokenize(command:string){
 const tokens:string[]=[];let value='',q='',started=false;
 for(let i=0;i<command.length;i++){
  const ch=command[i];if(/[\x00-\x08\x0a-\x1f\x7f]/.test(ch))invalid('command control character');
  if(q){if(ch===q){q='';continue}if(q==='"'&&ch==='\\'&&(command[i+1]==='"'||command[i+1]==='\\')){value+=command[++i];continue}value+=ch;continue}
  if(ch==="'"||ch==='"'){q=ch;started=true;continue}
  if(/[;&|<>$\x60\\]/.test(ch))unsupported('shell operators and expansion unsupported');
  if(/\s/.test(ch)){if(started){tokens.push(value);value='';started=false}continue}
  value+=ch;started=true
 }
 if(q)invalid('unclosed quote');if(started)tokens.push(value);if(tokens.length>64)fail('LimitExceeded','command tokens');return tokens
}
const options:Record<string,string>={'-n':'namespace','--namespace':'namespace','-o':'output','--output':'output','-l':'selector','--selector':'selector','-f':'filename','--filename':'filename','-p':'patch','--patch':'patch','--type':'type','--replicas':'replicas','-c':'container','--container':'container','--previous':'previous','--tail':'tail','--to-revision':'to-revision','--image':'image','--restart':'restart','-w':'watch','--watch':'watch','--revision':'revision','--as':'as','--subresource':'subresource','--overwrite':'overwrite','--ignore-not-found':'ignore-not-found','--field-selector':'field-selector','--from-literal':'from-literal','-A':'all-namespaces','--all-namespaces':'all-namespaces','--no-headers':'no-headers','--all':'all','--port':'port','--target-port':'target-port','--name':'name'};
const booleanFlags=new Set(['previous','watch','overwrite','ignore-not-found','all-namespaces','no-headers','all']);
function parse(tokens:string[],verb:string){
 const args:string[]=[],flags:Record<string,string>=Object.create(null);
 for(let i=0;i<tokens.length;i++){
  const raw=tokens[i];if(!raw.startsWith('-')||raw==='-'){args.push(raw);continue}
  const eq=raw.indexOf('='),key=eq<0?raw:raw.slice(0,eq);
  const flag=key==='-p'&&verb==='logs'?'previous':Object.hasOwn(options,key)?options[key]:undefined;
  if(!flag)return unsupported('unknown flag '+key);
  if(Object.hasOwn(flags,flag))invalid('duplicate flag '+key);
  if(booleanFlags.has(flag)){flags[flag]=eq<0?'true':raw.slice(eq+1);if(!['true','false'].includes(flags[flag]))invalid('invalid boolean flag')}
  else{const val=eq<0?tokens[++i]:raw.slice(eq+1);if(val===undefined||val===''||val.startsWith('-')&&val!=='-'&&!(flag==='tail'&&val==='-1'))invalid('missing flag value '+key);flags[flag]=val}
 }return {args,flags}
}
function only(flags:Record<string,string>,allowed:string[]){for(const k of Object.keys(flags))if(!allowed.includes(k))unsupported('flag not supported: '+k)}
function numeric(v:string|undefined,field:string){if(v===undefined||!/^(0|[1-9]\d*)$/.test(v)||Number(v)>2147483647)return invalid('invalid '+field);return Number(v)}
function ref(args:string[],required=true):{def:ResourceDiscovery;name?:string}{
 if(!args.length||args.length>2)invalid('resource argument required');
 const parts=args[0].split('/');if(parts.length>2||parts.length===2&&args.length!==1)invalid('invalid resource reference');
 const def=resolveResource(parts[0]);if(!def)return unsupported('unsupported resource '+parts[0]);
 const name=parts[1]??args[1];if((required||name!==undefined)&&(!name||!nameOK(name)))invalid('invalid resource name');
 return {def,name}
}
function namespace(_c:Cluster,flags:Record<string,string>){const ns=flags.namespace??'default';if(!nameOK(ns)||ns.includes('.')||ns.length>63)invalid('invalid namespace');return ns}
function selector(text:string|undefined){const pairs:Record<string,string>=Object.create(null);if(text===undefined)return pairs;
 for(const item of text.split(',')){const m=/^([A-Za-z0-9_.\/-]+)(?:==|=)([A-Za-z0-9_.-]*)$/.exec(item);if(!m)return unsupported('only equality selectors supported');if(Object.hasOwn(pairs,m[1]))invalid('duplicate selector');pairs[m[1]]=m[2]}return pairs
}
const label=(d:ResourceDiscovery,name:string)=>d.kind.toLowerCase()+'/'+name;
const resourceName=(d:ResourceDiscovery)=>d.name+(d.apiVersion.includes('/')?'.'+d.apiVersion.split('/')[0]:'');
// Presentation-only error. Core EngineError reason/message and authorization remain unchanged.
export class CLIResourceNotFound extends EngineError{
 readonly stderr:string;
 constructor(def:ResourceDiscovery,name:string){super('NotFound',name);this.stderr='Error from server (NotFound): '+resourceName(def)+' '+JSON.stringify(name)+' not found\n'}
}
function readNamed(c:Cluster,def:ResourceDiscovery,name:string,ns:string,ignore:boolean):StoredResource|undefined{
 try{return c.get(def.kind,name,ns)}catch(e){
  if(!(e instanceof EngineError)||e.reason!=='NotFound')throw e;
  if(ignore)return undefined;
  throw new CLIResourceNotFound(def,name)
 }
}
function fieldPredicate(text:string|undefined,def:ResourceDiscovery):(o:StoredResource)=>boolean{
 if(text===undefined)return ()=>true;
 const terms=text.split(',');if(terms.length>8)return invalid('field selector limit');
 const rules=terms.map(term=>{
  const m=/^(metadata\.(?:name|namespace))(==|!=|=)([a-z0-9.-]+)$/.exec(term);
  if(!m)return unsupported('only metadata.name and metadata.namespace equality/inequality field selectors supported');
  if(!nameOK(m[3]))return invalid('invalid field selector value');
  if(m[1]==='metadata.namespace'&&!def.namespaced)return unsupported('namespace field on cluster-scoped resource');
  return {key:m[1]==='metadata.name'?'name' as const:'namespace' as const,negated:m[2]==='!=',value:m[3]}
 });
 return o=>rules.every(r=>(o.metadata[r.key]===r.value)!==r.negated)
}
// Named resources only. No range, filters, wildcard, templates, recursive descent or arbitrary object traversal.
const scalarPaths=new Set(['metadata.name','metadata.namespace','metadata.generation','spec.replicas','spec.clusterIP','spec.type','spec.nodeName','status.phase','status.readyReplicas','status.availableReplicas']);
function scalarPath(format:string):(o:StoredResource)=>string{
 const match=/^jsonpath=\{\.([a-zA-Z.]+)\}$/.exec(format);
 if(!match||!scalarPaths.has(match[1]))return unsupported('only declared scalar JSONPath expressions supported');
 const [section,field]=match[1].split('.');
 return o=>{
  const value=(o as unknown as Record<string,unknown>)[section];
  if(!record(value)||!Object.hasOwn(value,field))return '';
  const v=value[field];
  return typeof v==='string'||typeof v==='number'||typeof v==='boolean'?String(v):''
 }
}
function podState(p:StoredResource){
 const rows=Array.isArray(p.status?.containerStatuses)?p.status.containerStatuses:[];
 const waiting=rows.find(r=>record(r)&&record(r.state)&&record(r.state.waiting));
 const reason=waiting&&record(waiting.state)&&record(waiting.state.waiting)?waiting.state.waiting.reason:undefined;
 return {ready:rows.filter(r=>record(r)&&r.ready===true).length,total:Array.isArray(p.spec?.containers)?p.spec.containers.length:0,restarts:rows.reduce((n,r)=>n+(record(r)&&typeof r.restartCount==='number'?r.restartCount:0),0),status:String(reason??p.status?.reason??p.status?.phase??'Pending')}
}
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const list=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown,fallback='<unknown>')=>typeof v==='string'||typeof v==='number'?String(v):fallback;
const count=(v:unknown)=>Object.keys(obj(v)).length;
const num=(v:unknown)=>typeof v==='number'?v:0;
const epoch=Date.UTC(2025,0,1);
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

// Serialize JSON-compatible engine objects as YAML without executable tags, anchors or dependencies.
function yamlOutput(value:unknown,indent=0):string{
 const pad=' '.repeat(indent);
 // Conservative plain scalars: quote ambiguous numbers, booleans, timestamps, and all special syntax.
 const plain=(v:string)=>/^[A-Za-z_][A-Za-z0-9_.\/:@-]*$/.test(v)&&!/^(?:null|true|false|yes|no|on|off|y|n|nan|inf)$/i.test(v)&&!v.endsWith(':');
 const scalar=(x:unknown)=>x===null?'null':typeof x==='string'?(plain(x)?x:JSON.stringify(x)):String(x);
 const complex=(x:unknown)=>x!==null&&typeof x==='object'&&Object.keys(x).length>0;
 const simple=(x:unknown)=>Array.isArray(x)?'[]':x!==null&&typeof x==='object'?'{}':scalar(x);
 const key=(k:string)=>plain(k)?k:JSON.stringify(k);
 if(Array.isArray(value))return value.length?value.map(x=>{
  if(!complex(x))return pad+'- '+simple(x);
  const nested=yamlOutput(x,indent+2);
  return Array.isArray(x)?pad+'-\n'+nested:pad+'- '+nested.slice(indent+2);
 }).join('\n'):pad+'[]';
 if(value!==null&&typeof value==='object')return Object.keys(value).length?Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>complex(x)?Array.isArray(x)?pad+key(k)+':\n'+yamlOutput(x,indent):pad+key(k)+':\n'+yamlOutput(x,indent+2):pad+key(k)+': '+simple(x)).join('\n'):pad+'{}';
 return pad+scalar(value);
}
function resourceTable(rows:StoredResource[],kind:string,time:number,wide:boolean,noHeaders:boolean,all:boolean,ns:string,namespaced:boolean){
 if(!rows.length)return noHeaders?'':namespaced&&!all?'No resources found in '+ns+' namespace.\n':'No resources found\n';
 const pairs=rows.map(r=>resourceRow(r,time,wide));
 return render([...(all&&namespaced?['NAMESPACE']:[]),...pairs[0][0]],pairs.map((p,i)=>[...(all&&namespaced?[rows[i].metadata.namespace??'']:[]),...p[1]]),noHeaders);
}
// Render only observed fields; unknown runtime details are not invented.
const display=(v:unknown):string=>v===undefined||v===null?'<none>':typeof v==='boolean'?(v?'True':'False'):typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,c=>JSON.stringify(c).slice(1,-1)):String(v);
function describe(c:Cluster,o:StoredResource){
 const rows:string[]=[],p=obj(o.spec),s=obj(o.status);
 const field=(key:string,v:unknown,indent=0)=>rows.push(' '.repeat(indent)+(key+':').padEnd(Math.max(key.length+2,19-indent))+display(v));
 const mapping=(key:string,v:unknown,indent=0)=>{
  const entries=Object.entries(obj(v));
  if(!entries.length){field(key,'<none>',indent);return}
  entries.forEach(([k,val],i)=>rows.push(' '.repeat(indent)+(i===0?(key+':').padEnd(Math.max(2,19-indent)):' '.repeat(Math.max(2,19-indent)))+display(k)+'='+display(val)));
 };
 // Nested values are shown as indented fields, never raw JSON.
 const tree=(key:string,v:unknown,indent=0)=>{
  if(v===undefined)return;
  if(Array.isArray(v)){if(!v.length){field(key,'<none>',indent);return}rows.push(' '.repeat(indent)+key+':');v.forEach((x,i)=>tree(String(i+1),x,indent+2));return}
  if(v!==null&&typeof v==='object'){const entries=Object.entries(obj(v));if(!entries.length){field(key,'<none>',indent);return}rows.push(' '.repeat(indent)+key+':');for(const [k,x] of entries)tree(k,x,indent+2);return}
  field(key,v,indent);
 };
 const conditions=()=>{const cs=list(s.conditions).map(obj);if(cs.length){rows.push('Conditions:');rows.push(render(['Type','Status','Reason','Message'],cs.map(x=>[display(x.type),display(x.status),display(x.reason),display(x.message)])).trimEnd().split('\n').map(x=>'  '+x).join('\n'))}};
 const containers=(spec:Record<string,unknown>,statuses:unknown[]=[],indent=0)=>{
  const cs=list(spec.containers).map(obj);
  rows.push(' '.repeat(indent)+'Containers:');
  if(!cs.length){rows.push(' '.repeat(indent+2)+'<none>');return}
  for(const x of cs){
   rows.push(' '.repeat(indent+2)+display(x.name)+':');
   field('Image',x.image,indent+4);
   if(x.ports!==undefined)field('Port',list(x.ports).map(y=>{const z=obj(y);return display(z.containerPort)+'/'+display(z.protocol??'TCP')}).join(', ')||'<none>',indent+4);
   const st=statuses.map(obj).find(y=>y.name===x.name);
   if(st){const state=obj(st.state);for(const k of ['running','waiting','terminated'])if(state[k]!==undefined){field('State',k[0].toUpperCase()+k.slice(1),indent+4);const info=obj(state[k]);for(const [key,title] of [['reason','Reason'],['message','Message'],['exitCode','Exit Code'],['startedAt','Started'],['finishedAt','Finished']])if(info[key]!==undefined)field(title,info[key],indent+6)}if(st.lastState!==undefined)tree('Last State',st.lastState,indent+4);field('Ready',st.ready,indent+4);field('Restart Count',st.restartCount,indent+4)}
   for(const [key,title] of [['command','Command'],['args','Args'],['env','Environment'],['resources','Resources'],['volumeMounts','Mounts']])tree(title,x[key],indent+4);
  }
 };
 field('Name',o.metadata.name);
 if(o.metadata.namespace)field('Namespace',o.metadata.namespace);
 if(o.kind==='Pod'){field('Node',p.nodeName);if(s.startTime!==undefined)field('Start Time',s.startTime)}
 mapping('Labels',o.metadata.labels);
 if(o.kind==='Secret')field('Annotations','[omitted]');else mapping('Annotations',o.metadata.annotations);
 const owner=o.metadata.ownerReferences?.find(x=>x.controller===true);if(owner)field('Controlled By',owner.kind+'/'+owner.name);
 switch(o.kind){
  case 'Pod':{
   field('Status',s.phase??'Pending');if(s.reason!==undefined)field('Reason',s.reason);if(s.message!==undefined)field('Message',s.message);
   field('IP',s.podIP);if(list(s.podIPs).length)field('IPs',list(s.podIPs).map(x=>display(obj(x).ip)).join(', '));
   containers(p,list(s.containerStatuses));conditions();tree('Volumes',p.volumes??[]);tree('Node-Selectors',p.nodeSelector??{});tree('Tolerations',p.tolerations??[]);break
  }
  case 'Deployment':case 'ReplicaSet':case 'Job':{
   field('Creation Timestamp',o.metadata.creationTimestamp);if(p.selector!==undefined)field('Selector',labels(obj(p.selector).matchLabels));
   if(o.kind==='Deployment'||o.kind==='ReplicaSet'){field('Replicas',num(p.replicas)+' desired | '+num(s.replicas)+' total | '+num(s.readyReplicas)+' ready | '+num(s.availableReplicas)+' available');if(o.kind==='Deployment'){field('StrategyType',obj(p.strategy).type??'RollingUpdate');tree('RollingUpdateStrategy',obj(p.strategy).rollingUpdate);field('MinReadySeconds',p.minReadySeconds??0)}}
   else {field('Completions',num(s.succeeded)+'/'+str(p.completions,'1'));field('Pods Statuses',num(s.active)+' Active / '+num(s.succeeded)+' Succeeded / '+num(s.failed)+' Failed');field('Parallelism',p.parallelism??1)}
   const t=obj(p.template);rows.push('Pod Template:');mapping('Labels',obj(t.metadata).labels,2);containers(obj(t.spec),[],2);tree('Volumes',obj(t.spec).volumes??[],2);conditions();break
  }
  case 'Service':{
   field('Selector',labels(p.selector));field('Type',p.type);field('IP Family Policy',p.ipFamilyPolicy);field('IP Families',join(p.ipFamilies));field('IP',p.clusterIP);field('IPs',join(p.clusterIPs));
   const slices=c.list('EndpointSlice',o.metadata.namespace,{'kubernetes.io/service-name':o.metadata.name});
   const ready=slices.flatMap(x=>list(x.endpoints)).map(obj).filter(x=>obj(x.conditions).ready===true);
   const addresses=ready.flatMap(x=>list(x.addresses)).map(display);
   for(const port of list(p.ports).map(obj)){field('Port',display(port.name)+' '+display(port.port)+'/'+display(port.protocol??'TCP'));field('TargetPort',display(port.targetPort??port.port)+'/'+display(port.protocol??'TCP'));field('Endpoints',addresses.length?addresses.map(ip=>ip+':'+display(port.targetPort??port.port)).join(', '):'<none>')}
   field('Session Affinity',p.sessionAffinity);if(p.internalTrafficPolicy!==undefined)field('Internal Traffic Policy',p.internalTrafficPolicy);
   // Retain the explicitly simulated diagnostic used by previous exercises.
   rows.push('Ready endpoints (observed): '+(addresses.join(', ')||'<none>'));break
  }
  case 'Secret':field('Type',o.type??'Opaque');rows.push('Data');rows.push('====');for(const [key,value] of Object.entries(obj(o.data)))field(key,typeof value==='string'?Math.max(0,Math.floor(value.length*3/4)-(value.endsWith('==')?2:value.endsWith('=')?1:0))+' bytes':'<unknown>');break;
  case 'ConfigMap':for(const [title,data] of [['Data',o.data],['BinaryData',o.binaryData]] as const){rows.push(title);rows.push('====');for(const [k,v] of Object.entries(obj(data))){rows.push(display(k)+':');rows.push('----');rows.push(title==='BinaryData'?'<encoded binary data>':display(v))}}break;
  case 'Node':field('Unschedulable',p.unschedulable??false);tree('Taints',p.taints??[]);conditions();tree('Addresses',s.addresses);tree('Capacity',s.capacity);tree('Allocatable',s.allocatable);tree('System Info',s.nodeInfo);break;
  case 'Namespace':field('Status',s.phase??'Active');conditions();break;
  case 'Role':case 'ClusterRole':tree('PolicyRule',o.rules);break;
  case 'RoleBinding':case 'ClusterRoleBinding':tree('Role',o.roleRef);tree('Subjects',o.subjects);break;
  case 'ServiceAccount':tree('Mountable secrets',o.secrets??[]);tree('Image pull secrets',o.imagePullSecrets??[]);break;
  case 'PersistentVolume':case 'PersistentVolumeClaim':field('Status',s.phase);field('StorageClass',p.storageClassName);tree('Storage spec',p);tree('Storage status',s);break;
  case 'StorageClass':field('Provisioner',o.provisioner);field('Binding mode',o.volumeBindingMode);field('Reclaim policy',o.reclaimPolicy);tree('Parameters',o.parameters??{});field('AllowVolumeExpansion',o.allowVolumeExpansion??false);break;
  case 'NetworkPolicy':tree('Pod selector',p.podSelector);field('Policy types',join(p.policyTypes));tree('Ingress rules',p.ingress??[]);tree('Egress rules',p.egress??[]);break;
  case 'Ingress':field('Ingress Class',p.ingressClassName);field('Virtual controller',p.ingressClassName==='kubesim'?'kubesim (HTTP entrypoint)':'not selected');tree('Default backend',p.defaultBackend);tree('Rules',p.rules??[]);tree('TLS',p.tls);break;
  case 'EndpointSlice':field('AddressType',o.addressType);tree('Ports',o.ports);tree('Endpoints',o.endpoints);break;
  default:tree('Spec',o.spec);tree('Status',o.status);
 }
 // Core journal entries are mutations, not Kubernetes Event API records.
 rows.push('Resource changes (simulated):');const changes=c.events().filter(e=>e.object.metadata.uid===o.metadata.uid).slice(-12);
 if(!changes.length)rows.push('  <none>');for(const e of changes)rows.push('  '+e.time+'ms '+e.type+' revision '+e.revision);
 return rows.join('\n')+'\n';
}
function fieldsForKind(kind:string):string[]{return kind==='ConfigMap'?['data','binaryData','immutable']:kind==='Secret'?['data','stringData','immutable','type']:kind==='Namespace'?[]:kind==='EndpointSlice'?['addressType','ports','endpoints']:kind==='StorageClass'?['provisioner','reclaimPolicy','volumeBindingMode','allowVolumeExpansion','parameters']:kind==='ServiceAccount'?['automountServiceAccountToken']:kind==='Role'||kind==='ClusterRole'?['rules']:kind==='RoleBinding'||kind==='ClusterRoleBinding'?['roleRef','subjects']:['spec']}
function manifestResource(raw:Record<string,unknown>,flags:Record<string,string>,ns:string):Resource{
 if(typeof raw.kind!=='string'||typeof raw.apiVersion!=='string'||!record(raw.metadata)||typeof raw.metadata.name!=='string')return invalid('apiVersion, kind and metadata.name required');
 const d=discoverResources().find(d=>d.kind===raw.kind&&d.apiVersion===raw.apiVersion);if(!d)return unsupported('manifest resource version unsupported');
 if(Object.keys(raw).some(k=>!['apiVersion','kind','metadata',...fieldsForKind(d.kind)].includes(k))||raw.status!==undefined||Object.keys(raw.metadata).some(k=>!['name','namespace','labels','annotations'].includes(k)))return unsupported('server-managed manifest fields unsupported');
 if(raw.metadata.namespace!==undefined&&(typeof raw.metadata.namespace!=='string'||!nameOK(raw.metadata.namespace)))invalid('invalid manifest namespace');
 if(!d.namespaced&&raw.metadata.namespace!==undefined)invalid('cluster scoped manifest cannot specify namespace');
 if(d.namespaced){if(flags.namespace&&raw.metadata.namespace!==undefined&&raw.metadata.namespace!==ns)invalid('manifest namespace conflicts with flag');raw.metadata.namespace=raw.metadata.namespace??ns}
 assertJson(raw,inputLimit);return raw as unknown as Resource
}
function checkPatch(p:Record<string,unknown>,kind:string){
 if(Object.keys(p).some(k=>!['metadata',...fieldsForKind(kind)].includes(k)))unsupported('patch field unsupported');
 if(p.metadata!==undefined&&(!record(p.metadata)||Object.keys(p.metadata).some(k=>!['labels','annotations'].includes(k))))unsupported('patch metadata field unsupported')
}
export function executeCLI(c:Cluster,command:string,stdin?:string,principal?:string):{stdout:string;secret:boolean;exitCode?:number}{
 const [binary,verb,...rest]=tokenize(command);if(binary!=='kubectl'||!verb)return unsupported('only kubectl subset supported');
 const separator=verb==='exec'?rest.indexOf('--'):-1;
 const execArgs=separator>=0?rest.slice(separator+1):[];
 const {args,flags}=parse(separator>=0?rest.slice(0,separator):rest,verb);
 if(flags.as!==undefined){if(principal!==undefined)fail('Forbidden','guest impersonation is not allowed');principal=validatePrincipal(flags.as);delete flags.as}
 const access=(verb:string,kind:string,name?:string,ns?:string,subresource?:string)=>c.requireAccess(principal,verb,kind,name,ns,subresource);
 const write=(verb:string,kind:string,name?:string,ns?:string,subresource?:string)=>{
   access(verb,kind,name,ns,subresource);
   if(principal!==undefined&&['Role','ClusterRole','RoleBinding','ClusterRoleBinding'].includes(kind))fail('Forbidden','RBAC administration requires trusted setup; bind/escalate not modeled');
 };
 if(stdin!==undefined&&flags.filename!=='-')invalid('stdin requires -f -');
 if(verb==='auth'){
  only(flags,['namespace','subresource']);if(args[0]!=='can-i'||args.length<3||args.length>4)return unsupported('only auth can-i VERB RESOURCE [NAME] supported');
  const {def,name}=ref(args.slice(2),false);const sub=flags.subresource;
  const result=c.authorize(principal,{verb:args[1],apiGroup:def.apiVersion.includes('/')?def.apiVersion.split('/')[0]:'',resource:def.name+(sub?'/'+sub:''),...(def.namespaced?{namespace:namespace(c,flags)}:{}),...(name?{name}:{})});
  return {stdout:result.allowed?'yes\n':'no\n',secret:false,exitCode:result.allowed?0:1};
 }
 if(verb==='api-resources'){only(flags,[]);if(args.length)invalid('unexpected argument');return {stdout:render(['NAME','SHORTNAMES','APIVERSION','NAMESPACED','KIND'],discoverResources().map(d=>[d.name,d.shortNames.join(','),d.apiVersion,String(d.namespaced),d.kind])),secret:false}}
 if(flags.filename!==undefined){
  only(flags,['filename','namespace']);if(flags.filename!=='-'||!['apply','create','delete'].includes(verb)||args.length)return unsupported('only one stdin manifest with -f - supported');
  if(stdin===undefined)return invalid('manifest stdin required');
  const resource=manifestResource(parseManifest(stdin),flags,namespace(c,flags)),name=resource.metadata.name,ns=resource.metadata.namespace;
  let action='created';
  if(verb==='delete'){write('delete',resource.kind,name,ns);c.delete(resource.kind,name,ns);action='deleted'}
  else if(verb==='create'){write('create',resource.kind,undefined,ns);c.create(resource)}
  else {access('get',resource.kind,name,ns);let old:StoredResource|undefined;try{old=c.get(resource.kind,name,ns)}catch(e){if(!(e instanceof EngineError)||e.reason!=='NotFound')throw e}
   if(!old){write('create',resource.kind,undefined,ns);c.create(resource)}else{write('patch',resource.kind,name,ns);if(resource.metadata.ownerReferences!==undefined)return unsupported('apply ownerReferences update unsupported');c.replace(merge(old,resource) as Resource,old.metadata.resourceVersion);action='configured'}}
  return {stdout:resource.kind.toLowerCase()+'/'+name+' '+action+'\n',secret:resource.kind==='Secret'}
 }
 const ns=namespace(c,flags);
 if(verb==='exec'){
  only(flags,['namespace','container']);
  if(separator<0||args.length!==1||!execArgs.length)return unsupported('exec requires one Pod and -- diagnostic command');
  const {def,name}=ref([args[0].includes('/')?args[0]:'pod/'+args[0]]);
  if(def.kind!=='Pod')return unsupported('exec supports Pod only');
  access('get','Pod',name!,ns);access('create','Pod',name!,ns,'exec');
  const tools=c.diagnosticTools(name!,ns,flags.container);
  const source={name:name!,namespace:ns};
  const [tool,...params]=execArgs;
  if(tool==='nslookup'){
   const host=params.length===1&&!params[0].startsWith('-')?params[0]:params.length===2&&params[0]==='-type=A'&&!params[1].startsWith('-')?params[1]:undefined;
   if(tools!=='busybox'||host===undefined)return unsupported('nslookup [-type=A] HOST supported on BusyBox sleep fixture');
   const dns=c.resolveDNS({source,host});
   if(!dns.ok)return fail(dns.reason,'nslookup: virtual DNS lookup failed');
   return {stdout:'Name: '+dns.fqdn+'\n'+dns.addresses.map(ip=>'Address: '+ip).join('\n')+'\n',secret:false};
  }
  let url:string|undefined,format:'status'|'silent'='silent';
  if(tool==='wget'&&tools==='busybox'){
   // Exact supported option forms; no download or file operations.
   if(params.length===4&&params[0]==='-q'&&params[1]==='-O'&&params[2]==='/dev/null')url=params[3];
   else if(params.length===5&&params[0]==='-T'&&params[1]==='3'&&params[2]==='-O'&&params[3]==='/dev/null')url=params[4];
  }else if(tool==='curl'&&tools==='nginx'){
   if(params.length===6&&params[0]==='-s'&&params[1]==='-o'&&params[2]==='/dev/null'&&params[3]==='-w'&&params[4]==='%{http_code}'){url=params[5];format='status'}
  }
  if(url===undefined)return unsupported('only virtual nslookup, wget -q -O /dev/null, wget -T 3 -O /dev/null, or curl -s -o /dev/null -w %{http_code} supported on matching fixtures');
  const match=/^http:\/\/([a-zA-Z0-9.-]+)(?::([0-9]{1,5}))?\/?$/.exec(url);
  if(!match)return unsupported('only HTTP root connectivity probes; no arbitrary paths, TLS, credentials or external I/O');
  const port=match[2]===undefined?80:Number(match[2]);
  if(port<1||port>65535)return invalid('invalid HTTP port');
  const connection=c.connect({source,host:match[1],port,protocol:'http'});
  if(!connection.ok)return fail(connection.reason,tool+': virtual HTTP connection failed');
  return {stdout:format==='status'?String(connection.httpStatus):'',secret:false};
 }
 if(verb==='label'||verb==='annotate'){
  only(flags,['namespace','overwrite']);
  if(args.length<2||args.length>3)return invalid('one resource and one key=value or key- required');
  const {def,name}=ref(args.slice(0,-1)),assignment=args[args.length-1],eq=assignment.indexOf('=');
  const remove=eq<0&&assignment.endsWith('-');
  const key=remove?assignment.slice(0,-1):eq>0?assignment.slice(0,eq):'';
  const parts=key.split('/'),part=parts.at(-1)??'';
  if(parts.length>2||parts.length===2&&!nameOK(parts[0])||part.length>63||!/^[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?$/.test(part)||['__proto__','constructor','prototype'].includes(key))return invalid('invalid metadata key');
  const field=verb==='label'?'labels':'annotations';
  if(def.kind==='Namespace'&&field==='labels'&&key==='kubernetes.io/metadata.name')return invalid('namespace name label is managed');
  access('get',def.kind,name!,ns);write('patch',def.kind,name!,ns);
  const o=c.get(def.kind,name!,ns),map={...o.metadata[field]},exists=Object.hasOwn(map,key);
  if(remove){if(!exists)return {stdout:label(def,name!)+' not changed\n',secret:def.kind==='Secret'};delete map[key]}
  else{
   const value=assignment.slice(eq+1);
   if(exists&&map[key]!==value&&flags.overwrite!=='true')return fail('Conflict','metadata key already exists; use --overwrite');
   if(exists&&map[key]===value)return {stdout:label(def,name!)+' not changed\n',secret:def.kind==='Secret'};
   Object.defineProperty(map,key,{value,enumerable:true,writable:true,configurable:true});
  }
  c.replace({...o,metadata:{...o.metadata,[field]:map}},o.metadata.resourceVersion);
  return {stdout:label(def,name!)+' '+(verb==='label'?'labeled':'annotated')+'\n',secret:def.kind==='Secret'};
 }
 if(verb==='create'&&['configmap','cm','configmaps'].includes(args[0])){
  only(flags,['namespace','from-literal']);
  if(args.length!==2||!nameOK(args[1])||flags['from-literal']===undefined)return invalid('one ConfigMap name and --from-literal=KEY=VALUE required');
  const literal=flags['from-literal'],eq=literal.indexOf('='),key=literal.slice(0,eq);
  if(eq<1||key.length>253||!/^[A-Za-z0-9_.-]+$/.test(key)||['__proto__','constructor','prototype'].includes(key))return invalid('invalid ConfigMap literal key');
  write('create','ConfigMap',undefined,ns);
  c.create({apiVersion:'v1',kind:'ConfigMap',metadata:{name:args[1],namespace:ns},data:{[key]:literal.slice(eq+1)}});
  return {stdout:'configmap/'+args[1]+' created\n',secret:false}
 }
 if(verb==='run'||verb==='create'&&['deployment','deploy'].includes(args[0])){
  only(flags,verb==='run'?['namespace','image','restart']:['namespace','image','replicas']);
  const name=verb==='run'?args[0]:args[1];if(args.length!==(verb==='run'?1:2)||!name||!nameOK(name)||!flags.image)invalid('name and --image required');
  const metadata={name,namespace:ns},containers=[{name,image:flags.image}];
  const o:Resource=verb==='run'?{apiVersion:'v1',kind:'Pod',metadata,spec:{containers,restartPolicy:flags.restart??'Always'}}:{apiVersion:'apps/v1',kind:'Deployment',metadata,spec:{replicas:flags.replicas===undefined?1:numeric(flags.replicas,'replicas'),selector:{matchLabels:{app:name}},template:{metadata:{labels:{app:name}},spec:{containers}}}};
  write('create',o.kind,undefined,ns);c.create(o);return {stdout:o.kind.toLowerCase()+'/'+name+' created\n',secret:false}
 }
 if(verb==='expose'){
  only(flags,['namespace','port','target-port','name','type']);
  const {def,name}=ref(args);if(!['Pod','Deployment','ReplicaSet'].includes(def.kind))return unsupported('expose supports Pod, Deployment or ReplicaSet');
  if(flags.type!==undefined&&flags.type!=='ClusterIP')return unsupported('only ClusterIP services supported');
  const serviceName=flags.name??name!;if(!nameOK(serviceName))return invalid('invalid service name');
  access('get',def.kind,name,ns);write('create','Service',undefined,ns);
  const source=c.get(def.kind,name!,ns);
  const match=def.kind==='Pod'?source.metadata.labels:obj(source.spec?.selector).matchLabels;
  if(!record(match)||!Object.keys(match).length||Object.values(match).some(v=>typeof v!=='string'))return invalid('expose requires a nonempty equality selector');
  const port=numeric(flags.port,'port'),target=flags['target-port']===undefined?port:numeric(flags['target-port'],'target-port');
  if(port<1||port>65535||target<1||target>65535)return invalid('invalid port');
  c.create({apiVersion:'v1',kind:'Service',metadata:{name:serviceName,namespace:ns},spec:{type:'ClusterIP',selector:match,ports:[{port,targetPort:target,protocol:'TCP'}]}});
  return {stdout:'service/'+serviceName+' exposed\n',secret:false};
 }
 if(verb==='cordon'||verb==='uncordon'){
  only(flags,[]);if(args.length!==1||!nameOK(args[0]))invalid('node name required');
  access('get','Node',args[0]);write('patch','Node',args[0]);const n=c.get('Node',args[0]);c.replace({...n,spec:{...n.spec,unschedulable:verb==='cordon'}});return {stdout:'node/'+args[0]+' '+(verb==='cordon'?'cordoned':'uncordoned')+'\n',secret:false}
 }
 if(verb==='logs'){
  only(flags,['namespace','container','previous','tail']);if(args.length!==1)invalid('one pod or job required');
  const {def,name}=ref([args[0].includes('/')?args[0]:'pod/'+args[0]]);let pod=name!;
  if(def.kind==='Job'){access('get','Job',pod,ns);access('list','Pod',undefined,ns);const j=c.get('Job',pod,ns);const p=c.list('Pod',ns).find(p=>p.metadata.ownerReferences?.some(r=>r.uid===j.metadata.uid&&r.controller===true));if(!p)return fail('NotFound','job pod not found');pod=p.metadata.name}
  else if(def.kind==='Deployment'||def.kind==='ReplicaSet'){
   access('get',def.kind,pod,ns);access('list','Pod',undefined,ns);
   const workload=c.get(def.kind,pod,ns);
   let owners=[workload.metadata.uid];
   if(def.kind==='Deployment'){access('list','ReplicaSet',undefined,ns);owners=c.list('ReplicaSet',ns).filter(r=>r.metadata.ownerReferences?.some(x=>x.uid===workload.metadata.uid&&x.controller===true)).map(r=>r.metadata.uid)}
   const selected=c.list('Pod',ns).filter(p=>p.metadata.ownerReferences?.some(x=>owners.includes(x.uid)&&x.controller===true)).sort((a,b)=>Number(b.status?.phase==='Running')-Number(a.status?.phase==='Running')||a.metadata.name.localeCompare(b.metadata.name))[0];
   if(!selected)return fail('NotFound','workload pod not found');pod=selected.metadata.name;
  }else if(def.kind!=='Pod')return unsupported('logs resource unsupported');
  access('get','Pod',pod,ns,'log');let out=c.containerLogs(pod,flags.container,flags.previous==='true',ns);
  if(flags.tail!==undefined&&flags.tail!=='-1'){const n=numeric(flags.tail,'tail');const lines=out.replace(/\n$/,'').split('\n');out=n===0||!out?'':lines.slice(-n).join('\n')+(out.endsWith('\n')?'\n':'')}
  return {stdout:out,secret:false}
 }
 if(verb==='rollout'){
  const [op,...resource]=args;const {def,name}=ref(resource);if(def.kind!=='Deployment')return unsupported('only deployment rollout supported');
  access('get',def.kind,name!,ns);const d=c.get(def.kind,name!,ns);
  if(op==='history'){
   only(flags,['namespace','revision']);access('list','ReplicaSet',undefined,ns);
   const history=c.rolloutHistory(name!,ns);
   const revision=flags.revision===undefined?0:numeric(flags.revision,'revision');
   if(revision!==0){
    const entry=history.find(r=>r.revision===revision);if(!entry)return fail('NotFound','rollout revision not found');
    const rs=c.list('ReplicaSet',ns).find(r=>r.metadata.name===entry.replicaSet)!;
    const t=obj(rs.spec?.template),meta=obj(t.metadata),ps=obj(t.spec);
    const out=['deployment.apps/'+name+' with revision #'+revision,'Pod Template:','  Labels: '+labels(meta.labels),'  Containers:'];
    for(const x of list(ps.containers).map(obj))out.push('   '+display(x.name)+':','    Image: '+display(x.image));
    return {stdout:out.join('\n')+'\n',secret:false};
   }
   return {stdout:'deployment.apps/'+name+'\n'+render(['REVISION','CHANGE-CAUSE'],history.map(r=>[String(r.revision),c.list('ReplicaSet',ns).find(x=>x.metadata.name===r.replicaSet)?.metadata.annotations?.['kubernetes.io/change-cause']??'<none>'])),secret:false}
  }
  if(op==='undo'){only(flags,['namespace','to-revision']);write('patch',def.kind,name!,ns);access('list','ReplicaSet',undefined,ns);c.rollback(name!,flags['to-revision']===undefined||flags['to-revision']==='0'?undefined:numeric(flags['to-revision'],'revision'),ns);return {stdout:label(def,name!)+' rolled back\n',secret:false}}
  if(op==='status'){only(flags,['namespace','watch']);if(flags.watch==='true')return unsupported('blocking watch unsupported; advance virtual time');const done=d.status?.observedGeneration===d.metadata.generation&&Array.isArray(d.status?.conditions)&&d.status.conditions.some(x=>record(x)&&x.reason==='NewReplicaSetAvailable');return {stdout:done?'deployment "'+name+'" successfully rolled out\n':'Waiting for deployment "'+name+'" rollout: '+String(d.status?.updatedReplicas??0)+' of '+String(d.spec?.replicas??0)+' updated, '+String(d.status?.readyReplicas??0)+' ready\n',secret:false}}
  if(op==='pause'||op==='resume'||op==='restart'){
   only(flags,['namespace']);write('patch',def.kind,name!,ns);const spec=clone(d.spec!);
   if(op==='restart'){const t=spec.template as {metadata:Record<string,unknown>};t.metadata.annotations={...(t.metadata.annotations as Record<string,string>??{}),'kubectl.kubernetes.io/restartedAt':new Date(Date.UTC(2025,0,1)+c.virtualTime).toISOString()}}
   else spec.paused=op==='pause';
   c.replace({...d,spec});return {stdout:label(def,name!)+' '+(op==='restart'?'restarted':op==='pause'?'paused':'resumed')+'\n',secret:false}
  }return unsupported('rollout operation unsupported')
 }
 if(verb==='set'){
  only(flags,['namespace']);if(args[0]!=='image'||args.length<3||args.length>4)return unsupported('only one container image assignment supported');
  const {def,name}=ref(args.slice(1,-1));if(!['Pod','Deployment'].includes(def.kind))return unsupported('set image resource unsupported');
  const assignment=args[args.length-1],eq=assignment.indexOf('=');if(eq<1||!assignment.slice(eq+1))invalid('container=image required');
  access('get',def.kind,name!,ns);write('patch',def.kind,name!,ns);const o=c.get(def.kind,name!,ns),spec=clone(o.spec!),ps=def.kind==='Pod'?spec:(spec.template as {spec:Record<string,unknown>}).spec;
  const container=(ps.containers as Record<string,unknown>[]).find(x=>x.name===assignment.slice(0,eq));if(!container)return fail('NotFound','container not found');container.image=assignment.slice(eq+1);
  c.replace({...o,spec});return {stdout:label(def,name!)+' image updated\n',secret:false}
 }
 const {def,name}=ref(args,verb!=='get'&&verb!=='describe'&&verb!=='delete');const kind=def.kind,secret=kind==='Secret';
 if(verb==='get'||verb==='describe'){
  only(flags,verb==='get'?['namespace','output','selector','field-selector','ignore-not-found','all-namespaces','no-headers','watch']:['namespace','selector']);
  if(flags.watch==='true')return unsupported('streaming watch requires a host subscription; use Session.watch');
  if(name&&(flags.selector!==undefined||flags['field-selector']!==undefined))return invalid('selector with named resource');
  if(!name&&flags['ignore-not-found']!==undefined)return unsupported('ignore-not-found requires named get');
  const format=flags.output;
  const scalar=format?.startsWith('jsonpath=')?scalarPath(format):undefined;
  if(scalar&&!name)return unsupported('JSONPath requires named get');
  if(format!==undefined&&!scalar&&!['wide','table','name','json','yaml'].includes(format))return unsupported('output format unsupported');
  const all=flags['all-namespaces']==='true';
  if(all&&name)return invalid('all namespaces with named resource');
  if(all&&def.namespaced){const query={verb:'list',apiGroup:def.apiVersion.includes('/')?def.apiVersion.split('/')[0]:'',resource:def.name};if(!c.authorize(principal,query).allowed)return fail('Forbidden',def.name+' is forbidden at cluster scope');}else access(name?'get':'list',kind,name,ns);if(verb==='describe'&&kind==='Service')access('list','EndpointSlice',undefined,ns);
  const predicate=fieldPredicate(flags['field-selector'],def);
  const named=name?(readNamed(c,def,name,ns,verb==='get'&&flags['ignore-not-found']==='true')):undefined;
  if(name&&!named)return {stdout:'',secret};
  const rows=named?[named]:c.list(kind,def.namespaced&&!all?ns:undefined,selector(flags.selector)).filter(predicate).sort((a,b)=>(a.metadata.namespace??'').localeCompare(b.metadata.namespace??'')||a.metadata.name.localeCompare(b.metadata.name));
  if(scalar)return {stdout:scalar(rows[0]),secret};
  if(verb==='describe')return {stdout:rows.map(o=>describe(c,o)).join('\n'),secret};
  if(format===undefined||format==='wide'||format==='table')return {stdout:resourceTable(rows,kind,c.virtualTime,format==='wide',flags['no-headers']==='true',all,ns,def.namespaced),secret};
  if(format==='name')return {stdout:rows.map(r=>def.kind.toLowerCase()+(def.apiVersion.includes('/')?'.'+def.apiVersion.split('/')[0]:'')+'/'+r.metadata.name).join('\n')+(rows.length?'\n':''),secret};
  const document=name?rows[0]:{apiVersion:'v1',kind:'List',metadata:{},items:rows};
  return {stdout:format==='yaml'?yamlOutput(document)+'\n':JSON.stringify(document,null,2)+'\n',secret}
 }
 if(verb==='create'&&kind==='Namespace'){only(flags,[]);write('create',kind);c.create({apiVersion:'v1',kind,metadata:{name:name!}});return {stdout:'namespace/'+name+' created\n',secret}}
 if(verb==='delete'){
  only(flags,['namespace','selector','all','ignore-not-found']);
  const bulk=flags.all==='true'||flags.selector!==undefined;
  if(name&&bulk||flags.all==='true'&&flags.selector!==undefined||!name&&!bulk)return invalid('specify a name, selector, or --all');
  const out=(n:string)=>def.kind.toLowerCase()+(def.apiVersion.includes('/')?'.'+def.apiVersion.split('/')[0]:'')+' "'+n+'" deleted\n';
  if(name){write('delete',kind,name,ns);try{c.delete(kind,name,ns)}catch(e){if(e instanceof EngineError&&e.reason==='NotFound'){if(flags['ignore-not-found']==='true')return {stdout:'',secret};throw new CLIResourceNotFound(def,name)}throw e}return {stdout:out(name),secret}}
  access('list',kind,undefined,ns);
  const targets=c.list(kind,def.namespaced?ns:undefined,selector(flags.selector));
  // Preauthorize every target before any mutation; individual core validation remains authoritative.
  for(const target of targets)write('delete',kind,target.metadata.name,ns);
  let stdout='';for(const target of targets){c.delete(kind,target.metadata.name,ns);stdout+=out(target.metadata.name)}
  return {stdout:stdout||'No resources found\n',secret}
 }
 if(verb==='scale'){only(flags,['namespace','replicas']);access('get',kind,name!,ns);write('update',kind,name!,ns,'scale');const o=c.get(kind,name!,ns);c.scale(kind,name!,numeric(flags.replicas,'replicas'),o.metadata.resourceVersion,ns);return {stdout:label(def,name!)+' scaled\n',secret}}
 if(verb==='patch'){
  only(flags,['namespace','patch','type']);if(flags.type!=='merge')return unsupported('only --type=merge supported');
  if(flags.patch===undefined)invalid('patch required');const p=parseJSON(flags.patch);if(!record(p))return invalid('merge patch must be object');checkPatch(p,kind);
  access('get',kind,name!,ns);write('patch',kind,name!,ns);const old=c.get(kind,name!,ns);c.replace(merge(old,p) as Resource,old.metadata.resourceVersion);return {stdout:label(def,name!)+' patched\n',secret}
 }return unsupported('command not supported')
}

// The streaming host API is separate from execute(): no blocking RPC or journal replay.
export function watchCLI(c:Cluster,command:string,notify:(event:{type:string;stdout:string;revision:string})=>void){
 const [binary,verb,...rest]=tokenize(command);if(binary!=='kubectl'||verb!=='get')return unsupported('watch requires kubectl get');
 const {args,flags}=parse(rest,verb);
 only(flags,['namespace','output','selector','field-selector','all-namespaces','no-headers','watch']);
 if(flags.watch!=='true')return invalid('watch flag required');
 const {def,name}=ref(args,false),ns=namespace(c,flags),all=flags['all-namespaces']==='true',wide=flags.output==='wide',noHeaders=flags['no-headers']==='true';
 if(def.kind==='Secret')return unsupported('Secret streaming not supported');
 if(flags.output!==undefined&&!['wide','table'].includes(flags.output))return unsupported('watch supports table output only');
 if(name&&(all||flags.selector!==undefined||flags['field-selector']!==undefined))return invalid('invalid named watch selector');
 const pairs=selector(flags.selector),predicate=fieldPredicate(flags['field-selector'],def);
 const matches=(o:StoredResource)=>o.kind===def.kind&&(!def.namespaced||all||o.metadata.namespace===ns)&&(!name||o.metadata.name===name)&&Object.entries(pairs).every(([k,v])=>Object.hasOwn(o.metadata.labels??{},k)&&o.metadata.labels?.[k]===v)&&predicate(o);
 const selected=c.list(def.kind,def.namespaced&&!all?ns:undefined).filter(matches);
 if(name&&!selected.length)throw new CLIResourceNotFound(def,name);
 const initial=resourceTable(selected,def.kind,c.virtualTime,wide,noHeaders,all,ns,def.namespaced);
 // UID membership handles objects entering/leaving selectors. Emit only visible resource rows.
 const visible=new Map(selected.map(o=>[o.metadata.uid,o]));
 const stop=c.subscribe(e=>{
  const o=e.object as StoredResource,previous=visible.get(o.metadata.uid),next=e.type!=='DELETED'&&matches(o);
  if(!previous&&!next)return;
  if(next)visible.set(o.metadata.uid,o);else visible.delete(o.metadata.uid);
  const type=next?(previous?'MODIFIED':'ADDED'):'DELETED';
  notify({type,stdout:resourceTable([next?o:previous!],def.kind,e.time,wide,true,all,ns,def.namespaced),revision:e.revision});
 });
 return {initial,stop};
}
