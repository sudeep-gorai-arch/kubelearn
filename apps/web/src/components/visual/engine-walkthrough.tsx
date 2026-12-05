'use client';
import {useEffect,useMemo,useState} from 'react';
import {SpatialTopology} from '../spatial-topology';
import {displayResources,resourceIdentity,type DisplayResource} from '../playground-provider';
import {endpointPods} from '../../../../../integration/kubesim/adapter';
import {captureWalkthrough,walkthroughLength,type WalkthroughFrame,type WalkthroughModule} from '../../../../../integration/kubesim/walkthrough';

export function EngineWalkthrough({lessonId,frameIndex,sequenceLength,visible=true}:{lessonId:WalkthroughModule;frameIndex:number;sequenceLength:number;visible?:boolean}){
 const [result,setResult]=useState<{key:string;frames:WalkthroughFrame[];error:string}|null>(null),[attempt,setAttempt]=useState(0),[selected,setSelected]=useState('');
 const key=JSON.stringify([lessonId,sequenceLength,attempt]);
 const mismatch=sequenceLength!==walkthroughLength(lessonId);
 // Derive invalidation from the current request identity rather than resetting state in an effect.
 const current=result?.key===key?result:null;
 const frames=current?.frames??[];
 const error=mismatch?'The lesson sequence has changed. Engine playback requires an updated walkthrough plan.':current?.error??'';
 useEffect(()=>{
  if(mismatch)return;
  const controller=new AbortController();
  void (async()=>{
   const {workerAdapter}=await import('../../../../../integration/kubesim/worker');
   if(controller.signal.aborted)return;
   const adapter=await workerAdapter(undefined,15000,controller.signal);
   try{
    const captured=await captureWalkthrough(adapter,lessonId,controller.signal);
    if(!controller.signal.aborted)setResult({key,frames:captured,error:''});
   }finally{await adapter.dispose()}
  })().catch(e=>{if(!controller.signal.aborted)setResult({key,frames:[],error:e instanceof Error?e.message:String(e)})});
  return ()=>controller.abort();
 },[lessonId,key,mismatch]);
 const frame=frames[frameIndex];
 const resources=useMemo(()=>displayResources(frame?.state??[]),[frame]);
 const nodes=useMemo(()=>resources.filter(r=>r.kind==='Node'),[resources]);
 const pods=useMemo(()=>resources.filter(r=>r.kind==='Pod'),[resources]);
 const services=useMemo(()=>resources.filter(r=>r.kind==='Service'),[resources]);
 const routeTargets=useMemo(()=> (service:DisplayResource)=>{
  const original=frame?.state.find(r=>resourceIdentity(r)===resourceIdentity(service));
  return original&&frame?displayResources(endpointPods(frame.state,original)):[];
 },[frame]);
 const inspected=resources.find(r=>resourceIdentity(r)===selected);
 return <section className="lab-panel" aria-label="KubeSim walkthrough evidence" data-engine-walkthrough={lessonId} data-engine-frame={frame?frameIndex:undefined}>
  <div className="lab-panel-head"><div><h3>KubeSim walkthrough</h3><p>Observed Worker snapshots synchronized with lesson playback. Concept illustrations are not controller traces.</p></div></div>
  {error?<div role="alert"><p>{error}</p><button type="button" onClick={()=>setAttempt(n=>n+1)}>Retry engine walkthrough</button></div>:!frame?<p role="status">Preparing isolated KubeSim snapshots…</p>:<>
   <p><strong>Observed frame {frameIndex+1} / {frames.length}</strong> · {frame.observation}</p>
   {(frame.command||frame.output)&&<details><summary>{frame.command?'Command output':'Engine result'}</summary><pre>{(frame.command?'$ '+frame.command+'\n':'')+frame.output}</pre></details>}
   <SpatialTopology visible={visible} ready resources={resources} nodes={nodes} pods={pods} services={services} selected={inspected?selected:''} onSelect={setSelected} routeTargets={routeTargets}/>
   {inspected&&<p><strong>{inspected.kind} / {inspected.name}</strong> · {inspected.status??'Active'}{inspected.uid?' · UID '+inspected.uid:''}</p>}
  </>}
 </section>
}
