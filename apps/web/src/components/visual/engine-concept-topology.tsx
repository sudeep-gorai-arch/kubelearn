'use client';
import {useMemo,useState} from 'react';
import {SpatialTopology} from '../spatial-topology';
import {displayResources,resourceIdentity,type DisplayResource} from '../playground-provider';
import {endpointPods,type View} from '../../../../../integration/kubesim/adapter';
export function EngineConceptTopology({state}:{state:View[]}){
 const [selected,setSelected]=useState('');
 const resources=useMemo(()=>displayResources(state),[state]);
 const nodes=useMemo(()=>resources.filter(r=>r.kind==='Node'),[resources]),pods=useMemo(()=>resources.filter(r=>r.kind==='Pod'),[resources]),services=useMemo(()=>resources.filter(r=>r.kind==='Service'),[resources]);
 const routeTargets=useMemo(()=>(service:DisplayResource)=>{const original=state.find(r=>resourceIdentity(r)===resourceIdentity(service));return original?displayResources(endpointPods(state,original)):[]},[state]);
 const inspected=resources.find(r=>resourceIdentity(r)===selected);
 return <details open className="lab-panel"><summary>Observed KubeSim cluster</summary><SpatialTopology ready visible resources={resources} nodes={nodes} pods={pods} services={services} selected={inspected?selected:''} onSelect={setSelected} routeTargets={routeTargets}/>{inspected&&<p>{inspected.kind} / {inspected.name} · {inspected.status??'Active'}</p>}</details>
}
