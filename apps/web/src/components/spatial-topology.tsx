'use client';
import {memo,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {motion,useReducedMotion} from 'framer-motion';
import {resourceIdentity,slotCapacity,type DisplayResource} from './playground-provider';
import styles from './spatial-topology.module.css';
import {groupPods,reconcileSlots,type Slots} from './spatial-slots';
import {advanceHistory,initialHistory,observe,workloadRevisions} from './spatial-lifecycle';
import {SpatialIndicator,RouteTrace} from './spatial-indicator';
import {SpatialResourcesPanel} from './spatial-resources-panel';
import {layoutScene,type IsoNode} from './spatial-geometry';
import {IsoCanvas,PodContents} from './spatial-isometric';

type Props={visible:boolean;ready:boolean;resources:DisplayResource[];nodes:DisplayResource[];pods:DisplayResource[];services:DisplayResource[];selected:string;onSelect:(id:string)=>void;routeTargets:(service:DisplayResource)=>DisplayResource[]};
const nameFor=(r:DisplayResource)=>`${r.kind} / ${r.name}${r.namespace?' · '+r.namespace:''}`;
function statusFor(p:DisplayResource){return p.status??'Unknown'}
function readiness(p:DisplayResource){return p.ready===false?'Not ready':p.status==='Running'&&p.ready!==true?'Readiness unknown':''}
function tone(p:DisplayResource){if(p.status==='Running')return p.ready===true?'ready':'pending';if(['Pending','ContainerCreating','Terminating'].includes(p.status??''))return 'pending';return p.status==='Succeeded'?'complete':'error'}
const PodTile=memo(function PodTile({pod,selected,onSelect,token,visible,iso=false}:{pod:DisplayResource;selected:boolean;onSelect:(id:string)=>void;token:number;visible:boolean;iso?:boolean}){
 const reduced=useReducedMotion();const id=resourceIdentity(pod);
 return <motion.button type="button" className={iso?styles.isoPod:styles.pod} data-spatial-uid={id} data-tone={tone(pod)} aria-label={`${nameFor(pod)}, ${statusFor(pod)}${readiness(pod)?' ('+readiness(pod)+')':''}`} aria-pressed={selected} onClick={()=>onSelect(id)} initial={reduced||!visible?false:{opacity:0}} animate={{opacity:1}} transition={{duration:reduced?0:.18,ease:[.22,.75,.25,1]}}>
  <PodContents name={pod.name} status={statusFor(pod)+(readiness(pod)?' · '+readiness(pod):'')} indicator={<SpatialIndicator className={styles.light} token={token} visible={visible}/>}/>
 </motion.button>
});
function PodGrid({pods,selected,onSelect,tokens,visible}:{pods:DisplayResource[];selected:string;onSelect:(id:string)=>void;tokens:ReadonlyMap<string,number>;visible:boolean}){
 const byId=new Map(pods.map(p=>[resourceIdentity(p),p]));
 const [previous,setPrevious]=useState<Slots>(()=>reconcileSlots([],Array.from(byId.keys())));
 const slots=reconcileSlots(previous,Array.from(byId.keys()));
 // Conditional render-time adjustment: no stale-frame placement or mutation of previous layout.
 if(slots!==previous)setPrevious(slots);
 return <div className={styles.pods} data-spatial-grid="true">{slots.map((id,index)=>{const p=id===null?undefined:byId.get(id);return <div key={index} className={styles.cell} data-spatial-slot={index}>{p?<PodTile key={id} pod={p} selected={selected===id} onSelect={onSelect} token={tokens.get(id!)??0} visible={visible}/>:<span aria-hidden="true" className={styles.vacant}/>}</div>})}{!pods.length&&<span className={styles.empty}>No assigned Pods</span>}</div>
}
function ServiceRoute({service,targets,selected,onSelect,visible,onTrace}:{service:DisplayResource;targets:DisplayResource[];selected:string;onSelect:(id:string)=>void;visible:boolean;onTrace:(id:string,signature:string)=>void}){
 const orderedTargets=[...targets].sort((a,b)=>resourceIdentity(a).localeCompare(resourceIdentity(b)));
 const signature=JSON.stringify(orderedTargets.map(resourceIdentity));
 const [trace,setTrace]=useState({token:0,signature,active:false});
 if(trace.signature!==signature)setTrace({...trace,signature,active:false});
 const active=trace.signature===signature&&trace.active?trace.token:0;
 return <div className={styles.service} data-spatial-service={resourceIdentity(service)}><button type="button" aria-label={`${nameFor(service)}, ${targets.length} ready endpoint(s)`} aria-pressed={selected===resourceIdentity(service)} onClick={()=>onSelect(resourceIdentity(service))}><img src="/spatial/service.svg" alt="" width={69} height={54}/><span><strong>{service.name}</strong><small>{service.namespace} · {targets.length} ready endpoint(s)</small></span></button>
 <div className={styles.targets}>{orderedTargets.map((p,i)=><button type="button" key={resourceIdentity(p)} data-route-target={resourceIdentity(p)} aria-label={p.name} aria-pressed={selected===resourceIdentity(p)} onClick={()=>onSelect(resourceIdentity(p))}><RouteTrace token={i<12?active:0} visible={visible} className={styles.routeTrace}/>{p.name}</button>)}{!targets.length&&<small>No ready endpoints</small>}</div>
 <button type="button" className={styles.traceAction} disabled={!targets.length} onClick={()=>{setTrace(t=>({token:t.token+1,signature,active:true}));onTrace(resourceIdentity(service),signature)}}>Trace ready routes</button>
 {targets.length>12&&<small>Animation limited to 12 displayed paths; all targets are listed.</small>}</div>
}
export const SpatialTopology=memo(function SpatialTopology({nodes,pods,services,resources,selected,onSelect,routeTargets,visible,ready}:Props){
 const serviceViews=useMemo(()=>services.map(service=>({service,targets:routeTargets(service)})),[services,routeTargets]);
 const snapshot=useMemo(()=>observe(pods,serviceViews.map(({service,targets})=>({id:resourceIdentity(service),name:service.namespace+'/'+service.name,targets:targets.map(resourceIdentity)}))),[pods,serviceViews]);
 const [previous,setPrevious]=useState(initialHistory);const history=advanceHistory(previous,snapshot,ready);
 if(history!==previous)setPrevious(history);
 const revisions=useMemo(()=>workloadRevisions(resources,pods),[resources,pods]);
 const {assigned:groups,pending:unassigned}=useMemo(()=>groupPods(nodes,pods),[nodes,pods]);
 const counts=useMemo(()=>new Map(serviceViews.map(({service,targets})=>[resourceIdentity(service),targets.length])),[serviceViews]);
 const viewport=useRef<HTMLDivElement>(null);
 const [viewWidth,setViewWidth]=useState(700),[zoom,setZoom]=useState(1);
 useEffect(()=>{const el=viewport.current;if(!el)return;const measure=()=>{if(el.clientWidth>0)setViewWidth(el.clientWidth)};measure();if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure)}const ro=new ResizeObserver(measure);ro.observe(el);return()=>ro.disconnect()},[]);
 const columns=viewWidth>=560?2:1;
 const [oldSlots,setOldSlots]=useState<ReadonlyMap<string,Slots>>(()=>new Map());
 const projected=useMemo(()=>{const next=new Map<string,Slots>();const isoNodes:IsoNode[]=[...nodes].sort((a,b)=>a.name.localeCompare(b.name)||resourceIdentity(a).localeCompare(resourceIdentity(b))).map(n=>{const id=resourceIdentity(n),assigned=groups.get(n.name)??[];const slots=reconcileSlots(oldSlots.get(id)??[],assigned.map(resourceIdentity));next.set(id,slots);return{id,name:n.name,status:n.status??'Unknown',capacity:slotCapacity(n),slots}});const changed=next.size!==oldSlots.size||Array.from(next).some(([id,slots])=>slots!==oldSlots.get(id));return{next,isoNodes,changed}},[nodes,groups,oldSlots]);
 if(projected.changed)setOldSlots(projected.next);
 const isoServices=useMemo(()=>serviceViews.map(({service,targets})=>({id:resourceIdentity(service),name:service.name,namespace:service.namespace,targets:targets.map(resourceIdentity).sort((a,b)=>a.localeCompare(b))})),[serviceViews]);
 const layout=useMemo(()=>layoutScene(projected.isoNodes,isoServices,columns),[projected.isoNodes,isoServices,columns]);
 const scale=Math.min(1,Math.max(.86,viewWidth/layout.width))*zoom;
 const podById=useMemo(()=>new Map(pods.map(p=>[resourceIdentity(p),p])),[pods]);
 const renderPod=useCallback((id:string)=>{const pod=podById.get(id);return pod?<PodTile key={id} iso pod={pod} selected={selected===id} onSelect={onSelect} token={history.podChanges.get(id)??0} visible={visible}/>:null},[podById,selected,onSelect,history.podChanges,visible]);
 const [sceneTrace,setSceneTrace]=useState<{serviceId:string;signature:string;token:number}|null>(null);
 const onTrace=useCallback((serviceId:string,signature:string)=>setSceneTrace(t=>({serviceId,signature,token:(t?.token??0)+1})),[]);
 if(sceneTrace&&(!visible||!isoServices.some(s=>s.id===sceneTrace.serviceId&&JSON.stringify(s.targets)===sceneTrace.signature)))setSceneTrace(null);
 return <div className={styles.scene} role="region" aria-label="Spatial cluster topology" data-spatial-scene="true">
  <div className={styles.isoToolbar}><span><i/> Sandbox / observed state</span><div role="group" aria-label="Spatial zoom"><button type="button" aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(.8,Math.round((z-.2)*10)/10))} disabled={zoom<=.8}>−</button><button type="button" aria-label="Reset spatial zoom" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</button><button type="button" aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(1.8,Math.round((z+.2)*10)/10))} disabled={zoom>=1.8}>+</button></div></div>
  <div className={styles.isoViewport} ref={viewport} tabIndex={0} role="region" aria-label="Scrollable isometric cluster canvas">
   <div className={styles.isoStage} style={{width:layout.width*scale,height:layout.height*scale}}><div className={styles.isoScale} style={{transform:`scale(${scale})`}}><IsoCanvas layout={layout} selected={selected} onSelect={onSelect} renderPod={renderPod} trace={sceneTrace} visible={visible}/></div></div>
  </div>
  <div className={styles.isoLegend}><span><i data-tone="ready"/> Ready</span><span><i data-tone="pending"/> Pending / not ready</span><span><i data-tone="error"/> Error</span><span><i className={styles.legendLine}/> Ready endpoint</span><small>Scroll to explore · zoom without shrinking hardware</small></div>
  {layout.totalRoutes>layout.routes.length&&<p className={styles.note}>Canvas shows {layout.routes.length} of {layout.totalRoutes} assigned ready links; all ready targets remain listed below.</p>}
  {unassigned.length>0&&<section className={styles.pending}><h3>Unscheduled / unavailable node</h3><PodGrid pods={unassigned} selected={selected} onSelect={onSelect} tokens={history.podChanges} visible={visible}/></section>}
  {services.length>0&&<section className={styles.services}><h3>Services &amp; ready targets</h3>{serviceViews.map(({service,targets})=><ServiceRoute key={resourceIdentity(service)} service={service} targets={targets} selected={selected} onSelect={onSelect} visible={visible} onTrace={onTrace}/>)}</section>}
  {!services.length&&<p className={styles.note}>No active Services. Load Service YAML to create one.</p>}
  {revisions.length>0&&<details className={styles.activity}><summary>Workload revisions</summary>{revisions.map(g=><div key={g.id} className={styles.revisionGroup}><strong>{g.name}</strong>{g.revisions.map(r=><div key={r.id} data-spatial-revision={r.id}><span>{r.name}</span><small>{r.ready}/{r.total} ready Pods</small></div>)}</div>)}<p className={styles.note}>Observed ReplicaSets, including inactive revisions. Multiple revisions do not by themselves imply a rollout is in progress.</p></details>}
  <SpatialResourcesPanel resources={resources} counts={counts} selected={selected} onSelect={onSelect}/>
  <details className={styles.activity} data-spatial-activity><summary>Last observed changes{history.total>0?' · '+history.total:''}</summary>{history.changes.length?<ul>{history.changes.map((c,i)=><li key={history.sequence+':'+i} data-change-kind={c.kind}>{c.text}</li>)}</ul>:<p className={styles.note}>No changes observed since initialization.</p>}{history.total>history.changes.length&&<p className={styles.note}>Showing {history.changes.length} of {history.total} changes.</p>}</details>
  <p className={styles.note}>Models illustrate observed simulator state. Route traces are educational demonstrations of ready EndpointSlice relationships, not measured network traffic. Intermediate events not present in a snapshot are not inferred.</p>
 </div>
});
