'use client';
import {useEffect,useRef,useState} from 'react';
import {accountWrite,useSession} from './session';
import type {Adapter,View} from '../../../../integration/kubesim/adapter';
import type {ExerciseKind,Operation} from '../../../../integration/kubesim/training';
type Engine=typeof import('../../../../integration/kubesim/training');
export const learningAvailable=process.env.NEXT_PUBLIC_KUBESIM_LEARNING==='true';
export const practicalRequired=process.env.NEXT_PUBLIC_KUBESIM_REQUIRE_PRACTICAL_PROOF==='true';
export function TrainingPanel({kind,id,onPass,practiceOnly=false}:{kind:ExerciseKind;id:string;onPass?:()=>void;practiceOnly?:boolean}){
 const session=useSession();
 const [generation,setGeneration]=useState(0);
 return <section className="lab-panel kubesim-training" aria-label="KubeSim exercise"><div className="lab-panel-head"><div><h3>Experimental KubeSim exercise</h3><p>Isolated Worker · 12 seconds of virtual reconciliation per command · no hints in this attempt.</p></div><button type="button" onClick={()=>setGeneration(n=>n+1)}>Restart exercise</button></div><Attempt key={id+':'+generation} kind={kind} id={id} onPass={onPass} practiceOnly={practiceOnly} signedIn={session.status==='signed-in'} accountReady={session.status==='guest'||session.status==='signed-in'}/></section>
}
function Attempt({kind,id,onPass,practiceOnly,signedIn,accountReady}:{kind:ExerciseKind;id:string;onPass?:()=>void;practiceOnly:boolean;signedIn:boolean;accountReady:boolean}){
 const [command,setCommand]=useState(''),[yaml,setYaml]=useState(''),[title,setTitle]=useState(''),[objectiveText,setObjectiveText]=useState(''),[state,setState]=useState<View[]>([]),[logs,setLogs]=useState<string[]>([]),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[solved,setSolved]=useState(false),[confirmed,setConfirmed]=useState(false),[error,setError]=useState(''),[fatal,setFatal]=useState(false);
 const adapter=useRef<Adapter|null>(null),engine=useRef<Engine|null>(null),initial=useRef<View[]>([]),ops=useRef<Operation[]>([]),pending=useRef(false),abort=useRef<AbortController|null>(null);
 useEffect(()=>{
  const controller=new AbortController();abort.current=controller;
  void (async()=>{const m=await import('../../../../integration/kubesim/training');const w=await import('../../../../integration/kubesim/worker');const ex=m.exercise(kind,id),fixture=await m.trainingFixture(kind,id);if(controller.signal.aborted)return;
   const a=await w.workerAdapter(undefined,15000,controller.signal,fixture);if(controller.signal.aborted){await a.dispose();return}
   const view=await a.inspect();if(controller.signal.aborted)return;
   adapter.current=a;engine.current=m;initial.current=view;setState(view);setTitle(ex.title);setObjectiveText(ex.objective);setYaml(ex.manifest);setReady(true);
  })().catch(e=>{if(!controller.signal.aborted){setError(String(e));setFatal(true)}});
  return()=>{controller.abort();adapter.current=null;engine.current=null};
 },[kind,id]);
 async function verify(){
  const signal=abort.current?.signal,m=engine.current;if(!m||!signal||signal.aborted||pending.current||!solved||confirmed||!accountReady&&!practiceOnly)return;
  pending.current=true;setBusy(true);setError('');
  try{if(signedIn&&!practiceOnly){const result=await accountWrite<{correct:boolean}>('/me/kubesim/verify',{kind,id,...m.trainingPin,operations:ops.current});if(!result.correct)throw Error('Server rejected the attempt')}
   if(!signal.aborted){setConfirmed(true);if(!practiceOnly)onPass?.()}
  }catch(e){if(!signal.aborted)setError('Verification failed. Retry or return to legacy mode. '+String(e))}
  finally{pending.current=false;if(!signal.aborted)setBusy(false)}
 }
 async function run(value:string){
  const a=adapter.current,m=engine.current,signal=abort.current?.signal,c=value.trim();if(!a||!m||!signal||signal.aborted||pending.current||solved||fatal||!c)return;
  if(ops.current.length>=100){setError('Attempt limit reached; restart.');return}
  const op:Operation={command:c,...(/^kubectl (apply|create|delete) -f -$/.test(c)?{yaml}:{})};
  if(new TextEncoder().encode(JSON.stringify([...ops.current,op])).length>30000){setError('Attempt size limit reached; restart.');return}
  pending.current=true;setBusy(true);setError('');
  try{const result=await m.trainingStep(a,op,ops.current.length);if(signal.aborted)return;ops.current.push(op);setState(result.state);setLogs(old=>[...old.slice(-79),'$ '+c+'\n'+result.text]);setCommand('');if(result.ok&&await m.verifiedObjective(a,kind,id,result.state,initial.current)&&!signal.aborted)setSolved(true)}
  catch(e){if(!signal.aborted){setError('Attempt stopped; restart to recover. '+String(e));setFatal(true)}}finally{pending.current=false;if(!signal.aborted)setBusy(false)}
 }
 return <div><h4>{title||'Preparing exercise…'}</h4><p>{objectiveText}</p><p role="status" aria-live="polite">{confirmed?'Exercise verified':solved?'Objective observed; verify to complete':ready?'Engine ready':'Starting Worker…'}</p>
 <p>Commands: {logs.length>=80?'80+':logs.length} · {practiceOnly?'Practice only; does not affect grades.':signedIn?'Server verifies submitted command history.':'Guest results are temporary.'}</p>
 <div className="challenge-resource-table" role="region" aria-label="Scrollable exercise resources" tabIndex={0}><table aria-label="Exercise resources"><thead><tr><th scope="col">Resource</th><th scope="col">Namespace</th><th scope="col">Status</th></tr></thead><tbody>{state.filter(r=>r.kind!=='Secret').map(r=><tr key={r.uid??r.key}><td>{r.kind} / {r.name}</td><td>{r.namespace||'—'}</td><td>{r.status??'Active'}{r.ready===true?' · Ready':''}</td></tr>)}</tbody></table></div>
 <div className="sim-terminal"><div className="sim-output" role="log" aria-label="KubeSim exercise output" tabIndex={0}>{logs.map((s,i)=><pre key={i}>{s}</pre>)}</div><form onSubmit={e=>{e.preventDefault();void run(command)}}><input aria-label="Exercise kubectl command" value={command} maxLength={512} onChange={e=>setCommand(e.target.value)} disabled={!ready||busy||solved||fatal}/><button type="submit" disabled={!ready||busy||solved||fatal||!command.trim()}>Run command</button></form></div>
 <label className="lab-label">Exercise YAML<textarea aria-label="Exercise YAML" rows={10} value={yaml} maxLength={16384} onChange={e=>setYaml(e.target.value)} disabled={!ready||busy||solved||fatal}/></label><button type="button" disabled={!ready||busy||solved||fatal} onClick={()=>void run('kubectl apply -f -')}>Apply exercise YAML</button>
 {solved&&!confirmed&&<button type="button" disabled={busy||!accountReady&&!practiceOnly} onClick={()=>void verify()}>Verify exercise</button>}{error&&<p role="alert">{error}</p>}
 </div>
}
export function ExerciseToggle({kind,id,onPass,children,practiceOnly=false}:{kind:ExerciseKind;id:string;onPass?:()=>void;children?:React.ReactNode;practiceOnly?:boolean}){
 const [active,setActive]=useState(false);if(kind==='lesson'&&!practiceOnly&&practicalRequired){return learningAvailable?<TrainingPanel kind={kind} id={id} onPass={onPass}/>:<p role="alert">Verified practical exercises are unavailable. Contact support.</p>}if(!learningAvailable)return <>{children}</>;
 return <><button type="button" aria-expanded={active} onClick={()=>setActive(v=>!v)}>{active?'Return to existing exercise (reset)':'Try experimental KubeSim exercise'}</button>{active?<TrainingPanel kind={kind} id={id} onPass={onPass} practiceOnly={practiceOnly}/>:children}</>
}
