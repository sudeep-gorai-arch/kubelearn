'use client';
import {memo,useMemo} from 'react';
import type {DisplayResource} from './playground-provider';
import {resourceCards,storageBindings,ingressRoutes,resourceId} from './spatial-resources';
import styles from './spatial-topology.module.css';
export const SpatialResourcesPanel=memo(function SpatialResourcesPanel({resources,counts,selected,onSelect}:{resources:DisplayResource[];counts:ReadonlyMap<string,number>;selected:string;onSelect:(id:string)=>void}){
 const cards=useMemo(()=>resourceCards(resources),[resources]);
 const bindings=useMemo(()=>storageBindings(resources),[resources]);
 const ingresses=useMemo(()=>resources.filter(r=>r.kind==='Ingress').map(i=>({resource:i,routes:ingressRoutes(i,resources,counts)})),[resources,counts]);
 if(!cards.length)return null;
 const select=(id:string,name:string)=> <button type="button" className={styles.resourceLink} aria-pressed={selected===id} onClick={()=>onSelect(id)}>{name}</button>;
 const group=(title:string,kinds:string[])=>{const rows=cards.filter(c=>kinds.includes(c.kind));if(!rows.length)return null;return <section className={styles.resourceGroup}><h4>{title}</h4><div className={styles.resourceGrid}>{rows.map(c=><button type="button" key={c.id} data-spatial-resource={c.id} data-resource-kind={c.kind} className={styles.resourceTile} aria-label={`${c.kind} / ${c.name}${c.namespace?' · '+c.namespace:''}, ${c.status}`} aria-pressed={selected===c.id} onClick={()=>onSelect(c.id)}><img src={'/spatial/'+c.asset+'.svg'} alt="" width={76} height={68} draggable={false}/><strong>{c.name}</strong><small>{c.kind}</small><small>{c.namespace||'Cluster scoped'} · {c.status}</small></button>)}</div></section>};
 return <details className={styles.activity} data-spatial-infrastructure><summary>Storage, routing &amp; configuration · {cards.length}</summary>
 {group('Persistent storage',['PersistentVolume','PersistentVolumeClaim','StorageClass'])}
 {bindings.length>0&&<div className={styles.relationList}><h4>Volume bindings</h4>{bindings.map(b=><div className={styles.relationRow} key={b.claim.id} data-storage-claim={b.claim.id} data-binding-state={b.state}>{select(b.claim.id,b.claim.name)}<span>{b.volume?'↔':'·'} {b.state}</span>{b.volume?select(b.volume.id,b.volume.name):<small>{b.detail}</small>}</div>)}<p className={styles.note}>Binding relationships only; disk activity and mount success are not inferred.</p></div>}
 {group('Ingress &amp; network policy',['Ingress','NetworkPolicy'])}
 {ingresses.map(({resource:i,routes})=><section key={resourceId(i)} className={styles.relationList}><h4>{i.namespace}/{i.name} · configured backends</h4>{routes.map(r=><div key={r.id} className={styles.relationRow} data-ingress-route={r.id} data-route-state={r.state}><span>{r.host} · {r.path} ({r.pathType})</span><span>{r.state}</span>{r.service?select(r.service.id,r.service.name):<small>{r.backend}</small>}<small>Port {r.port}{r.readyTargets!==null?' · '+r.readyTargets+' ready endpoint(s)':''}</small></div>)}</section>)}
 {!!ingresses.length&&<p className={styles.note}>Configured backend links do not verify host/path requests, policy enforcement or reachability. Ready endpoints are observed, not a traffic measurement.</p>}
 {group('Configuration &amp; isolation',['ConfigMap','Secret','Namespace'])}
 <p className={styles.note}>Models show metadata only. Secret values and configuration contents are never rendered by this panel.</p>
 </details>
});
