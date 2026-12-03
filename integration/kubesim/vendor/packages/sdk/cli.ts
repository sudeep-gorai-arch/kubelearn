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
const options:Record<string,string>={'-n':'namespace','--namespace':'namespace','-o':'output','--output':'output','-l':'selector','--selector':'selector','-f':'filename','--filename':'filename','-p':'patch','--patch':'patch','--type':'type','--replicas':'replicas','-c':'container','--container':'container','--previous':'previous','--tail':'tail','--to-revision':'to-revision','--image':'image','--restart':'restart','--watch':'watch','--as':'as','--subresource':'subresource','--overwrite':'overwrite','--ignore-not-found':'ignore-not-found','--field-selector':'field-selector','--from-literal':'from-literal'};
const booleanFlags=new Set(['previous','watch','overwrite','ignore-not-found']);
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
function table(rows:StoredResource[],kind:string){
 let headers=['NAME'],data:string[][]=[];
 if(kind==='Pod'){headers=['NAME','READY','STATUS','RESTARTS','NODE','IP'];data=rows.map(p=>{const s=podState(p);return [p.metadata.name,s.ready+'/'+s.total,s.status,String(s.restarts),String(p.spec?.nodeName??'<none>'),String(p.status?.podIP??'<none>')]})}
 else if(kind==='Service'){headers=['NAME','TYPE','CLUSTER-IP','PORT(S)'];data=rows.map(r=>[r.metadata.name,String(r.spec?.type),String(r.spec?.clusterIP),Array.isArray(r.spec?.ports)?r.spec.ports.map(p=>record(p)?String(p.port)+'/'+String(p.protocol):'').join(','):''])}
 else if(kind==='ServiceAccount'){headers=['NAME','SECRETS'];data=rows.map(r=>[r.metadata.name,'0'])}
 else if(kind==='Role'||kind==='ClusterRole'){headers=['NAME','RULES'];data=rows.map(r=>[r.metadata.name,String(Array.isArray(r.rules)?r.rules.length:0)])}
 else if(kind==='RoleBinding'||kind==='ClusterRoleBinding'){headers=['NAME','ROLE'];data=rows.map(r=>[r.metadata.name,record(r.roleRef)?String(r.roleRef.kind)+'/'+String(r.roleRef.name):''])}
 else if(kind==='PersistentVolume'){headers=['NAME','CAPACITY','ACCESS MODES','RECLAIM POLICY','STATUS','CLAIM','STORAGECLASS'];data=rows.map(r=>[r.metadata.name,String(record(r.spec?.capacity)?r.spec.capacity.storage:''),String(r.spec?.accessModes),String(r.spec?.persistentVolumeReclaimPolicy),String(r.status?.phase),record(r.spec?.claimRef)?String(r.spec.claimRef.namespace)+'/'+String(r.spec.claimRef.name):'',String(r.spec?.storageClassName??'')])}
 else if(kind==='PersistentVolumeClaim'){headers=['NAME','STATUS','VOLUME','CAPACITY','ACCESS MODES','STORAGECLASS'];data=rows.map(r=>[r.metadata.name,String(r.status?.phase),String(r.spec?.volumeName??''),String(record(r.status?.capacity)?r.status.capacity.storage:''),String(r.status?.accessModes??''),String(r.spec?.storageClassName??'')])}
 else if(kind==='StorageClass'){headers=['NAME','PROVISIONER','RECLAIMPOLICY','VOLUMEBINDINGMODE'];data=rows.map(r=>[r.metadata.name,String(r.provisioner),String(r.reclaimPolicy),String(r.volumeBindingMode)])}
 else if(kind==='NetworkPolicy'){headers=['NAME','POD-SELECTOR'];data=rows.map(r=>[r.metadata.name,record(r.spec?.podSelector)&&record(r.spec.podSelector.matchLabels)?Object.entries(r.spec.podSelector.matchLabels).map(([k,v])=>k+'='+String(v)).join(',')||'<none>':'<none>'])}
 else if(kind==='Ingress'){headers=['NAME','CLASS','HOSTS','ADDRESS','PORTS'];data=rows.map(r=>[r.metadata.name,String(r.spec?.ingressClassName??'<none>'),Array.isArray(r.spec?.rules)?r.spec.rules.map(x=>record(x)?String(x.host||'*'):'').join(',')||'*':'*','<none>','80'])}
 else if(kind==='EndpointSlice'){headers=['NAME','ADDRESSTYPE','PORTS','ENDPOINTS'];data=rows.map(r=>[r.metadata.name,String(r.addressType),Array.isArray(r.ports)?r.ports.map(p=>record(p)?String(p.port):'').join(',')||'<unset>':'<unset>',Array.isArray(r.endpoints)?r.endpoints.flatMap(e=>record(e)&&Array.isArray(e.addresses)?e.addresses.map(String):[]).join(',')||'<none>':'<none>'])}
 else if(kind==='Deployment'||kind==='ReplicaSet'){headers=['NAME','DESIRED','READY','AVAILABLE'];data=rows.map(r=>[r.metadata.name,String(r.spec?.replicas??0),String(r.status?.readyReplicas??0),String(r.status?.availableReplicas??0)])}
 else if(kind==='Job'){headers=['NAME','COMPLETIONS','ACTIVE','FAILED'];data=rows.map(r=>[r.metadata.name,String(r.status?.succeeded??0)+'/'+String(r.spec?.completions??'?'),String(r.status?.active??0),String(r.status?.failed??0)])}
 else if(kind==='Node'){headers=['NAME','STATUS','SCHEDULING'];data=rows.map(r=>[r.metadata.name,Array.isArray(r.status?.conditions)&&r.status.conditions.some(x=>record(x)&&x.type==='Ready'&&x.status==='True')?'Ready':'NotReady',r.spec?.unschedulable?'SchedulingDisabled':'Enabled'])}
 else data=rows.map(r=>[r.metadata.name]);
 const widths=headers.map((h,i)=>Math.max(h.length,...data.map(r=>r[i].length)));
 return [headers,...data].map(r=>r.map((s,i)=>i===r.length-1?s:s.padEnd(widths[i]+2)).join('')).join('\n')+'\n'
}
function describe(c:Cluster,o:StoredResource){
 const rows=['Name: '+o.metadata.name,'Kind: '+o.kind,'Namespace: '+(o.metadata.namespace??'<cluster>'),'Labels: '+JSON.stringify(o.metadata.labels??{}),'Annotations: '+(o.kind==='Secret'?'[omitted]':JSON.stringify(o.metadata.annotations??{}))];
 if(o.kind==='Pod'){const p=podState(o);rows.push('Node: '+String(o.spec?.nodeName??'<none>'),'Status: '+p.status,'Ready: '+p.ready+'/'+p.total,'Restarts: '+p.restarts,'Containers: '+JSON.stringify(o.status?.containerStatuses??[]))}
 if(o.kind==='Secret')rows.push('Data keys: '+Object.keys(o.data??{}).join(', '));else if(o.spec)rows.push('Spec: '+JSON.stringify(o.spec));
 if(o.kind==='Role'||o.kind==='ClusterRole')rows.push('Rules: '+JSON.stringify(o.rules));
 if(o.kind==='RoleBinding'||o.kind==='ClusterRoleBinding')rows.push('Role reference: '+JSON.stringify(o.roleRef),'Subjects: '+JSON.stringify(o.subjects));
 if(o.kind==='PersistentVolume'||o.kind==='PersistentVolumeClaim')rows.push('Storage spec: '+JSON.stringify(o.spec),'Storage status: '+JSON.stringify(o.status));
 if(o.kind==='StorageClass')rows.push('Provisioner: '+String(o.provisioner),'Binding mode: '+String(o.volumeBindingMode),'Reclaim policy: '+String(o.reclaimPolicy));
 if(o.kind==='NetworkPolicy')rows.push('Pod selector: '+JSON.stringify(o.spec?.podSelector),'Policy types: '+JSON.stringify(o.spec?.policyTypes),'Ingress rules: '+JSON.stringify(o.spec?.ingress??[]),'Egress rules: '+JSON.stringify(o.spec?.egress??[]));
 if(o.kind==='Ingress')rows.push('Virtual controller: '+(o.spec?.ingressClassName==='kubesim'?'kubesim (HTTP entrypoint)':'not selected'),'Rules: '+JSON.stringify(o.spec?.rules??[]),'Default backend: '+JSON.stringify(o.spec?.defaultBackend??null));
 if(o.kind==='EndpointSlice')rows.push('AddressType: '+String(o.addressType),'Ports: '+JSON.stringify(o.ports),'Endpoints: '+JSON.stringify(o.endpoints));
 if(o.kind==='Service'){const slices=c.list('EndpointSlice',o.metadata.namespace,{'kubernetes.io/service-name':o.metadata.name});const ready=slices.flatMap(s=>Array.isArray(s.endpoints)?s.endpoints:[]).filter(e=>record(e)&&record(e.conditions)&&e.conditions.ready===true);rows.push('Ready endpoints (observed): '+(ready.flatMap(e=>record(e)&&Array.isArray(e.addresses)?e.addresses:[]).join(', ')||'<none>'))}
 if(o.status)rows.push('Status details: '+JSON.stringify(o.status));
 rows.push('Resource changes (simulated):');for(const e of c.events().filter(e=>e.object.metadata.uid===o.metadata.uid).slice(-12))rows.push('  '+e.time+'ms '+e.type+' revision '+e.revision);return rows.join('\n')+'\n'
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
 if(verb==='api-resources'){only(flags,[]);if(args.length)invalid('unexpected argument');return {stdout:JSON.stringify(discoverResources()),secret:false}}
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
 if(verb==='cordon'||verb==='uncordon'){
  only(flags,[]);if(args.length!==1||!nameOK(args[0]))invalid('node name required');
  access('get','Node',args[0]);write('patch','Node',args[0]);const n=c.get('Node',args[0]);c.replace({...n,spec:{...n.spec,unschedulable:verb==='cordon'}});return {stdout:'node/'+args[0]+' '+(verb==='cordon'?'cordoned':'uncordoned')+'\n',secret:false}
 }
 if(verb==='logs'){
  only(flags,['namespace','container','previous','tail']);if(args.length!==1)invalid('one pod or job required');
  const {def,name}=ref([args[0].includes('/')?args[0]:'pod/'+args[0]]);let pod=name!;
  if(def.kind==='Job'){access('get','Job',pod,ns);access('list','Pod',undefined,ns);const j=c.get('Job',pod,ns);const p=c.list('Pod',ns).find(p=>p.metadata.ownerReferences?.some(r=>r.uid===j.metadata.uid&&r.controller===true));if(!p)return fail('NotFound','job pod not found');pod=p.metadata.name}
  else if(def.kind!=='Pod')return unsupported('logs resource unsupported');
  access('get','Pod',pod,ns,'log');let out=c.containerLogs(pod,flags.container,flags.previous==='true',ns);
  if(flags.tail!==undefined&&flags.tail!=='-1'){const n=numeric(flags.tail,'tail');const lines=out.replace(/\n$/,'').split('\n');out=n===0||!out?'':lines.slice(-n).join('\n')+(out.endsWith('\n')?'\n':'')}
  return {stdout:out,secret:false}
 }
 if(verb==='rollout'){
  const [op,...resource]=args;const {def,name}=ref(resource);if(def.kind!=='Deployment')return unsupported('only deployment rollout supported');
  access('get',def.kind,name!,ns);const d=c.get(def.kind,name!,ns);
  if(op==='history'){only(flags,['namespace']);access('list','ReplicaSet',undefined,ns);return {stdout:'REVISION  REPLICASET\n'+c.rolloutHistory(name!,ns).map(r=>r.revision+'         '+r.replicaSet).join('\n')+'\n',secret:false}}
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
 const {def,name}=ref(args,verb!=='get'&&verb!=='describe');const kind=def.kind,secret=kind==='Secret';
 if(verb==='get'||verb==='describe'){
  only(flags,verb==='get'?['namespace','output','selector','field-selector','ignore-not-found']:['namespace','selector']);
  if(name&&(flags.selector!==undefined||flags['field-selector']!==undefined))return invalid('selector with named resource');
  if(!name&&flags['ignore-not-found']!==undefined)return unsupported('ignore-not-found requires named get');
  const format=flags.output;
  const scalar=format?.startsWith('jsonpath=')?scalarPath(format):undefined;
  if(scalar&&!name)return unsupported('JSONPath requires named get');
  if(format!==undefined&&!scalar&&!['wide','table','name','json'].includes(format))return unsupported('output format unsupported');
  access(name?'get':'list',kind,name,ns);if(verb==='describe'&&kind==='Service')access('list','EndpointSlice',undefined,ns);
  const predicate=fieldPredicate(flags['field-selector'],def);
  const named=name?(verb==='get'?readNamed(c,def,name,ns,flags['ignore-not-found']==='true'):c.get(kind,name,ns)):undefined;
  if(name&&!named)return {stdout:'',secret};
  const rows=named?[named]:c.list(kind,def.namespaced?ns:undefined,selector(flags.selector)).filter(predicate);
  if(scalar)return {stdout:scalar(rows[0]),secret};
  if(verb==='describe')return {stdout:rows.map(o=>describe(c,o)).join('\n'),secret};
  if(format==='wide'||format==='table')return {stdout:table(rows,kind),secret};
  if(format==='name')return {stdout:rows.map(r=>def.kind.toLowerCase()+(def.apiVersion.includes('/')?'.'+def.apiVersion.split('/')[0]:'')+'/'+r.metadata.name).join('\n')+(rows.length?'\n':''),secret};
  return {stdout:JSON.stringify(name?rows[0]:format==='json'?{apiVersion:'v1',kind:'List',items:rows}:rows),secret}
 }
 if(verb==='create'&&kind==='Namespace'){only(flags,[]);write('create',kind);return {stdout:JSON.stringify(c.create({apiVersion:'v1',kind,metadata:{name:name!}})),secret}}
 if(verb==='delete'){only(flags,['namespace']);write('delete',kind,name!,ns);const removed=c.delete(kind,name!,ns);return {stdout:principal===undefined?JSON.stringify(removed):label(def,name!)+' deleted\n',secret}}
 if(verb==='scale'){only(flags,['namespace','replicas']);access('get',kind,name!,ns);write('update',kind,name!,ns,'scale');const o=c.get(kind,name!,ns);c.scale(kind,name!,numeric(flags.replicas,'replicas'),o.metadata.resourceVersion,ns);return {stdout:label(def,name!)+' scaled\n',secret}}
 if(verb==='patch'){
  only(flags,['namespace','patch','type']);if(flags.type!=='merge')return unsupported('only --type=merge supported');
  if(flags.patch===undefined)invalid('patch required');const p=parseJSON(flags.patch);if(!record(p))return invalid('merge patch must be object');checkPatch(p,kind);
  access('get',kind,name!,ns);write('patch',kind,name!,ns);const old=c.get(kind,name!,ns);c.replace(merge(old,p) as Resource,old.metadata.resourceVersion);return {stdout:label(def,name!)+' patched\n',secret}
 }return unsupported('command not supported')
}
