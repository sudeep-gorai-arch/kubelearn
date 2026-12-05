/** Presentation-only projection of observed KubeSim snapshots. Never dispatches commands. */
export type ObservedResource={kind:string;namespace:string;name:string;uid?:string;node?:string;status?:string;ready?:boolean;owner?:string;labels?:Readonly<Record<string,string>>};
export type ObservedService={id:string;name:string;targets:readonly string[]};
export type PodObservation={id:string;name:string;namespace:string;node:string;status:string;ready:boolean|undefined;owner:string};
export type Snapshot={pods:readonly PodObservation[];services:readonly ObservedService[]};
export type ChangeKind='created'|'removed'|'scheduled'|'assignment'|'ready'|'not-ready'|'status'|'routes';
export type Change={id:string;kind:ChangeKind;text:string};
export type History={snapshot:Snapshot|null;sequence:number;changes:readonly Change[];total:number;podChanges:ReadonlyMap<string,number>};
export const identity=(r:ObservedResource)=>r.uid?'uid:'+r.uid:`${r.kind}/${r.namespace}/${r.name}`;
const key=(r:ObservedResource)=>`${r.kind}/${r.namespace}/${r.name}`;
const ordered=<T extends {id:string}>(items:readonly T[])=>[...items].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const qualified=(r:{name:string;namespace:string})=>`${r.namespace||'default'}/${r.name}`;
export function observe(pods:readonly ObservedResource[],services:readonly ObservedService[]):Snapshot{
 return {pods:ordered(pods.filter(p=>p.kind==='Pod').map(p=>({id:identity(p),name:p.name,namespace:p.namespace,node:p.node??'',status:p.status??'Unknown',ready:p.ready,owner:p.owner??''}))),services:ordered(services.map(s=>({id:s.id,name:s.name,targets:[...new Set(s.targets)].sort()})))};
}
export const sameSnapshot=(a:Snapshot,b:Snapshot)=>JSON.stringify(a)===JSON.stringify(b);
export function observedChanges(before:Snapshot,after:Snapshot):Change[]{
 const prev=new Map(before.pods.map(p=>[p.id,p])),next=new Map(after.pods.map(p=>[p.id,p]));const changes:Change[]=[];
 for(const p of before.pods)if(!next.has(p.id))changes.push({id:p.id,kind:'removed',text:`${qualified(p)} removed`});
 for(const p of after.pods){const old=prev.get(p.id),name=qualified(p);
  if(!old){changes.push({id:p.id,kind:'created',text:`${name} appeared${p.node?' on '+p.node:''} · ${p.status}`});continue}
  if(old.node!==p.node)changes.push({id:p.id,kind:!old.node&&p.node?'scheduled':'assignment',text:`${name}: ${old.node||'unassigned'} → ${p.node||'unassigned'}`});
  if(old.status!==p.status)changes.push({id:p.id,kind:'status',text:`${name}: ${old.status} → ${p.status}`});
  if(old.ready!==p.ready)changes.push({id:p.id,kind:p.ready===true?'ready':p.ready===false?'not-ready':'status',text:`${name}: ${p.ready===true?'Ready':p.ready===false?'Not ready':'Readiness unknown'}`});
 }
 const prevServices=new Map(before.services.map(s=>[s.id,s])),nextServices=new Map(after.services.map(s=>[s.id,s]));
 for(const s of before.services)if(!nextServices.has(s.id))changes.push({id:s.id,kind:'routes',text:`${s.name}: Service removed`});
 for(const s of after.services){const old=prevServices.get(s.id);if(!old||JSON.stringify(old.targets)!==JSON.stringify(s.targets)){
  const a=new Set(old?.targets??[]),b=new Set(s.targets);const added=s.targets.filter(t=>!a.has(t)).length,removed=[...a].filter(t=>!b.has(t)).length;
  changes.push({id:s.id,kind:'routes',text:`${s.name}: ${s.targets.length} ready target(s) (+${added} / −${removed})`});
 }}
 return changes;
}
export const initialHistory=():History=>({snapshot:null,sequence:0,changes:[],total:0,podChanges:new Map()});
/** Keep at most eight messages, one marker token per present Pod. Initial state is not an event. */
export function advanceHistory(previous:History,snapshot:Snapshot,ready:boolean):History{
 if(!ready)return previous;
 if(!previous.snapshot)return {...previous,snapshot};
 if(sameSnapshot(previous.snapshot,snapshot))return previous;
 const changes=observedChanges(previous.snapshot,snapshot);const sequence=previous.sequence+(changes.length?1:0);
 const present=new Set(snapshot.pods.map(p=>p.id)),tokens=new Map([...previous.podChanges].filter(([id])=>present.has(id)));
 for(const c of changes)if(c.kind!=='routes'&&c.kind!=='removed'&&present.has(c.id))tokens.set(c.id,sequence);
 return {snapshot,sequence,changes:changes.length?changes.slice(0,8):previous.changes,total:changes.length||previous.total,podChanges:tokens};
}
/** Only observed controller relationships, not inferred rollout progress or timestamps. */
export function workloadRevisions(resources:readonly ObservedResource[],pods:readonly ObservedResource[]){
 const deployments=new Map(resources.filter(r=>r.kind==='Deployment').map(r=>[key(r),r]));
 const groups=new Map<string,{id:string;name:string;revisions:{id:string;name:string;ready:number;total:number}[]}>();
 const owned=new Map<string,ObservedResource[]>();for(const p of pods)if(p.owner){const a=owned.get(p.owner)??[];a.push(p);owned.set(p.owner,a)}
 for(const rs of resources){if(rs.kind!=='ReplicaSet'||!rs.owner)continue;const d=deployments.get(rs.owner);if(!d||d.namespace!==rs.namespace)continue;
  const assigned=(owned.get(key(rs))??[]).filter(p=>p.namespace===rs.namespace),id=identity(d),group=groups.get(id)??{id,name:qualified(d),revisions:[]};
  group.revisions.push({id:identity(rs),name:rs.name,ready:assigned.filter(p=>p.ready===true).length,total:assigned.length});groups.set(id,group);
 }
 return ordered([...groups.values()]).map(g=>({...g,revisions:ordered(g.revisions)}));
}
