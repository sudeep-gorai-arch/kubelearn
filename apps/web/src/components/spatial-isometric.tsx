import type {ReactNode} from 'react';
import type {IsoLayout,IsoNode,IsoService} from './spatial-geometry';
import {bankWidth,bankHeight,deckRect,rackRect} from './spatial-geometry';
import styles from './spatial-topology.module.css';
/** Shared presentational composition; preview and production use the same JSX and geometry. */
export function PodContents({name,status,indicator}:{name:string;status:string;indicator:ReactNode}){
 return <><span className={styles.model}><img src="/spatial/pod.svg" alt="" width={70} height={69} draggable={false}/>{indicator}</span><strong title={name}>{name}</strong><small>{status}</small></>;
}
export function IsoCanvas({layout,selected,onSelect,renderPod,trace,visible}:{layout:IsoLayout;selected:string;onSelect:(id:string)=>void;renderPod:(id:string,compact:boolean)=>ReactNode;trace:{serviceId:string;token:number}|null;visible:boolean}){
 const {width,height,banks,controls,servicePoints,routes}=layout;
 const nodes=Array.from(new Map(banks.map(b=>[b.node.id,b.node])).values());
 const nodeLabel=(n:IsoNode)=>`${n.status} · ${n.slots.filter(Boolean).length} / ${n.capacity||'unknown'} slots`;
 const serviceLabel=(s:IsoService)=>`${s.namespace} · ${s.targets.length} ready endpoint(s)`;
 return <div className={styles.isoCanvas} style={{width,height}} data-iso-canvas="true">
  <div className={styles.isoControl} style={{left:width/2-130}}><strong>Control plane</strong><img src="/spatial/control.svg" alt="" width={100} height={100}/><small>Conceptual API · scheduler · controllers</small></div>
  <svg className={styles.isoWires} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
   {controls.map(c=><path key={c.id} className={styles.isoControlWire} d={c.d}/>)}
   {routes.map(r=><path key={r.key} className={styles.isoRoute} data-spatial-scene-route={r.targetId} data-scene-service={r.serviceId} d={r.d}/>)}
   {visible&&trace&&routes.filter(r=>r.serviceId===trace.serviceId&&r.index<12).map(r=><path key={`${r.key}:${trace.token}`} className={styles.isoTrace} d={r.d} pathLength={1}/>)}
  </svg>
  {nodes.map(node=><section key={node.id} className={styles.isoWorker} data-spatial-worker={node.name} aria-label={`Worker ${node.name}`}>
   {banks.filter(b=>b.node.id===node.id).map(b=><div key={b.index} className={styles.isoBank} data-spatial-deck="true" data-iso-bank={b.index} data-iso-selected={selected===node.id?'true':undefined} style={{left:b.x,top:b.y,width:bankWidth,height:bankHeight}}>
    <img className={styles.isoDeckArt} src="/spatial/deck.svg" alt="" draggable={false} width={deckRect.width} height={deckRect.height} style={{left:deckRect.x,top:deckRect.y}}/>
    {b.index===0?<button type="button" className={styles.isoNode} aria-label={`Node / ${node.name}, ${node.status}`} aria-pressed={selected===node.id} onClick={()=>onSelect(node.id)}><strong>{node.name}</strong><small>{nodeLabel(node)}</small><img src="/spatial/rack.svg" alt="" width={rackRect.width} height={rackRect.height} draggable={false}/></button>:<div className={styles.isoExtension}>{node.name} · extension {b.index}</div>}
    {b.seats.map(seat=><div key={seat.slot} className={styles.isoSeat} data-spatial-slot={seat.slot} style={{left:seat.x-(b.index===0?62:41),top:seat.y,width:b.index===0?124:82}}>{seat.id?renderPod(seat.id,b.index!==0):null}</div>)}
    {b.index===0&&!node.slots.some(Boolean)&&<span className={styles.isoEmpty}>No assigned Pods</span>}
   </div>)}
  </section>)}
  {!nodes.length&&<p className={styles.isoNoNodes}>No worker nodes in this snapshot.</p>}
  {servicePoints.map(({service,x,y})=><button key={service.id} type="button" className={styles.isoService} style={{left:x-82,top:y}} aria-label={`Inspect Service / ${service.name}, ${serviceLabel(service)}`} aria-pressed={selected===service.id} onClick={()=>onSelect(service.id)}><img src="/spatial/service.svg" alt="" width={80} height={63}/><strong>{service.name} Service</strong><small>{service.targets.length} ready endpoint(s)</small></button>)}
 </div>;
}
