'use client';
import {useState} from 'react';
import {api} from './api';
import {TrainingPanel} from './training-panel';
type Missing={id:string;position:number;title:string};
type Recovery={engineCommit:string;trainingVersion:string;enabled:boolean;strict:boolean;completed:boolean;missing:Missing[]};
export function ProofRecovery({lessonId,position}:{lessonId:string;position:number}){
 const [status,setStatus]=useState<Recovery|null>(null),[active,setActive]=useState<Missing|null>(null),[verified,setVerified]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){
  setBusy(true);setError('');setStatus(null);
  try{
   const [r,m]=await Promise.all([api<Recovery>('/me/kubesim/recovery/'+encodeURIComponent(lessonId)),import('../../../../integration/kubesim/training')]);
   if(!r.enabled||!r.strict||r.engineCommit!==m.trainingPin.engineCommit||r.trainingVersion!==m.trainingPin.trainingVersion)throw Error('Learning versions differ. Reload the current page before verifying. If the problem continues, contact support.');
   setStatus(r);
  }catch(e){setError('Could not check practical proofs. '+String(e)+' Reload to the current version or retry.')}
  finally{setBusy(false)}
 }
 const earlier=status?.missing.filter(p=>p.position<position)??[];
 return <section className="panel proof-recovery" aria-label="Practical proof recovery">
  <h3>Recover earlier practical exercises</h3><p>Verify missing practicals from earlier steps without changing your saved lesson position or quiz results.</p>
  {!active&&<button className="outline-button" type="button" disabled={busy} onClick={()=>void load()}>{busy?'Checking…':'Check missing practical proofs'}</button>}
  {error&&<p role="alert">{error}</p>}
  {!active&&status&&<><p role="status">{status.completed?'This lesson is already complete.':earlier.length===0?'No earlier practical proofs missing.':earlier.length+' earlier practical proof'+(earlier.length===1?'':'s')+' missing.'}</p>{earlier.map(p=><button className="outline-button" key={p.id} type="button" onClick={()=>{setVerified(false);setActive(p)}}>Recover step {p.position+1}: {p.title}</button>)}</>}
  {active&&<div><p>Recovering step {active.position+1}. Your normal lesson position is unchanged.</p><TrainingPanel key={active.id} kind="lesson" id={active.id} onPass={()=>setVerified(true)}/><button className="outline-button" type="button" onClick={()=>{setActive(null);setVerified(false);void load()}}>{verified?'Return to saved lesson':'Cancel recovery'}</button></div>}
 </section>
}
