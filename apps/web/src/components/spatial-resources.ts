/** Read-only, metadata-only resource relationships. Never consume Secret data or infer live traffic. */
export type ResourceInput={kind:string;name:string;namespace:string;uid?:string;status?:string;spec:Record<string,unknown>;boundVolume?:string};
export type Link={id:string;name:string};
export type Binding={claim:Link;volume?:Link;state:'Bound'|'Unverified'|'Pending'|'Unknown';detail:string};
export type Route={id:string;host:string;path:string;pathType:string;backend:string;port:string;service?:Link;state:'Configured'|'Missing Service'|'Port mismatch'|'Unsupported class'|'Invalid backend';readyTargets:number|null};
export type ResourceCard={id:string;kind:string;name:string;namespace:string;status:string;asset:string};
const rec=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown)=>typeof v==='string'?v:'';
export const resourceId=(r:ResourceInput)=>r.uid?'uid:'+r.uid:`${r.kind}/${r.namespace}/${r.name}`;
const link=(r:ResourceInput):Link=>({id:resourceId(r),name:r.name});
const sort=<T extends {id:string}>(rows:T[])=>rows.sort((a,b)=>a.id.localeCompare(b.id));
export function storageBindings(resources:readonly ResourceInput[]):Binding[]{
 const volumes=new Map(resources.filter(r=>r.kind==='PersistentVolume'&&r.namespace==='').map(r=>[r.name,r]));
 return resources.filter(r=>r.kind==='PersistentVolumeClaim').sort((a,b)=>resourceId(a).localeCompare(resourceId(b))).map(c=>{
  const claim=link(c),name=c.boundVolume??str(c.spec.volumeName),pv=volumes.get(name),ref=rec(pv?.spec.claimRef);
  const reciprocal=!!pv&&pv.status==='Bound'&&ref.name===c.name&&ref.namespace===c.namespace&&typeof ref.uid==='string'&&ref.uid===c.uid;
  if(c.status==='Bound'&&reciprocal&&pv)return {claim,volume:link(pv),state:'Bound',detail:'Observed reciprocal binding'};
  if(c.status==='Bound')return {claim,state:'Unverified',detail:'Bound claim; matching volume binding not observed'};
  return {claim,state:c.status==='Pending'?'Pending':'Unknown',detail:name?'Requested volume: '+name:'No confirmed volume binding'};
 });
}
/** Configuration edges, not ingress request results. Endpoint count is observational only. */
export function ingressRoutes(ing:ResourceInput,resources:readonly ResourceInput[],counts:ReadonlyMap<string,number>):Route[]{
 if(ing.kind!=='Ingress')return [];
 const services=new Map(resources.filter(r=>r.kind==='Service'&&r.namespace===ing.namespace).map(r=>[r.name,r]));
 const routes:Route[]=[];
 const add=(host:string,path:string,pathType:string,raw:unknown)=>{
  const backend=rec(rec(raw).service),name=str(backend.name),port=rec(backend.port),number=typeof port.number==='number'&&Number.isInteger(port.number)&&port.number>0?port.number:undefined,portName=str(port.name),valid=!!name&&((number!==undefined)!==!!portName),svc=services.get(name);
  const match=valid&&!!svc&&arr(svc.spec.ports).some(p=>number!==undefined?rec(p).port===number:rec(p).name===portName);
  const state:Route['state']=!valid?'Invalid backend':ing.spec.ingressClassName!=='kubesim'?'Unsupported class':!svc?'Missing Service':!match?'Port mismatch':'Configured';
  routes.push({id:resourceId(ing)+':'+routes.length,host,path,pathType,backend:name||'Unknown',port:number!==undefined?String(number):portName||'Unknown',service:state==='Configured'&&svc?link(svc):undefined,state,readyTargets:state==='Configured'&&svc?counts.get(resourceId(svc))??null:null});
 };
 for(const r of arr(ing.spec.rules)){const rule=rec(r);for(const p of arr(rec(rule.http).paths)){const row=rec(p);add(str(rule.host)||'Any host',str(row.path)||'Unknown',str(row.pathType)||'Unknown',row.backend)}}
 if(ing.spec.defaultBackend!==undefined)add('Any host','Default backend','Fallback',ing.spec.defaultBackend);
 return routes;
}
const assets:Record<string,string>={PersistentVolume:'volume',PersistentVolumeClaim:'claim',Ingress:'ingress',ConfigMap:'config',Secret:'secret',Namespace:'namespace',StorageClass:'volume',NetworkPolicy:'secret'};
export function resourceCards(resources:readonly ResourceInput[]):ResourceCard[]{
 return sort(resources.filter(r=>Object.hasOwn(assets,r.kind)).map(r=>({id:resourceId(r),kind:r.kind,name:r.name,namespace:r.namespace,status:r.status??'Present',asset:assets[r.kind]})));
}
