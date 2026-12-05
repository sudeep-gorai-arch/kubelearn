'use client';
import {useMemo,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
const ModelDiagram=dynamic(()=>import('./visual/model-diagram').then(m=>m.ModelDiagram));
const EngineConceptTopology=dynamic(()=>import('./visual/engine-concept-topology').then(m=>m.EngineConceptTopology));
import {useEngineConcept} from './use-engine-concept';
import {motion,useReducedMotion} from 'framer-motion';
import {labModels,evaluateLab,checkLab,labAnswer,type Step} from '@kube/shared';
import {accountWrite,useSession} from './session';
import {submitQuizFeedback} from './quiz-feedback';
import {ExerciseToggle} from './training-panel';
const companions:Record<string,string>={pods:'pods:6',replicasets:'replicasets:6',deployments:'deployments:6',services:'services:6',volumes:'volumes:6',namespaces:'namespaces:6',ingress:'ingress:6',config:'config:6'};
type LabStep=Extract<Step,{type:'concept-lab'}>;
export function ConceptLab({step,quizId,onPass,visual=false,practiceOnly=false,active=true}:{visual?:boolean;practiceOnly?:boolean;active?:boolean;step:LabStep;quizId:string;onPass:()=>void}){
 const m=labModels[step.labId],session=useSession(),reduced=useReducedMotion();
 const [values,setValues]=useState(()=>[...m.start]),[passed,setPassed]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[showEvents,setShowEvents]=useState(false);
 const inFlight=useRef(false),[localResult,setLocalResult]=useState<boolean|null>(null),[saveError,setSaveError]=useState('');
 const engine=useEngineConcept(step.labId,values,active);
 const simulationPending=engine.supported&&!engine.result&&!engine.error;
 const outcome=useMemo(()=>engine.supported?(engine.result?.outcome??{values:m.flow.map(()=>engine.error?'Unavailable':'Awaiting engine'),healthy:false,message:engine.error?'KubeSim could not complete this run. Retry the simulation.':'Preparing the observed cluster result…',engine:'cluster' as const,events:[]}):evaluateLab(step.labId,values),[engine.supported,engine.result,engine.error,m,step.labId,values]);
 const demo=step.mode==='demo',guided=step.mode==='guided';
 function clearFeedback(){setFeedback('');setLocalResult(null);setSaveError('')}
 function update(i:number,v:string){if(inFlight.current||passed)return;setValues(old=>old.map((x,j)=>i===j?v:x));clearFeedback()}
 async function verify(){
  if(inFlight.current||passed||simulationPending)return;
  const assessed=!practiceOnly&&step.mode==='independent';
  if(assessed&&session.status!=='guest'&&session.status!=='signed-in'){setSaveError('Account status unavailable. Reconnect and retry.');return}
  inFlight.current=true;setBusy(true);clearFeedback();
  const answer=labAnswer(values);
  const wrong='The current configuration does not meet the objective. Inspect the outcome, adjust the controls and retry.';
  try{
   await submitQuizFeedback(checkLab(step.labId,step.mode,answer),{
    showLocal(correct){setLocalResult(correct);setFeedback(correct?'Objective achieved!':wrong)},
    persist:assessed&&session.status==='signed-in'?async()=> (await accountWrite<{correct:boolean}>('/quizzes/'+quizId+'/submit',{answer},false)).correct:undefined,
    confirm(correct){setLocalResult(correct);setFeedback(correct?'Objective achieved! You can continue.':wrong);if(correct){setPassed(true);onPass()}}
   });
  }catch{setSaveError('Your result is shown, but the attempt could not be saved. Reconnect and press Verify again.')}
  finally{inFlight.current=false;setBusy(false)}
 }
 return <div className="concept-lab" data-engine-concept={engine.supported?step.labId:undefined} data-engine-concept-state={engine.supported?(engine.result?'ready':engine.error?'error':'loading'):undefined}>
  <div className="concept-lab-intro"><span className="section-kicker">{demo?'EXPLORE THE CONCEPT':guided?'FOLLOW THE GUIDED PRACTICE':'INDEPENDENT PRACTICAL'}</span><p>{m.concept}</p><span className="lab-status">{engine.supported?'KubeSim Engine':outcome.engine==='cluster'?'Teaching simulator (not KubeSim)':'Focused concept simulation'}</span><small>{engine.supported?'Controls run in an isolated KubeSim Worker. Assessment still uses the existing lesson answer.':outcome.engine==='cluster'?'This lab uses the original teaching simulator until its missing engine capabilities are implemented.':'An interactive concept model, not KubeSim controller execution.'}</small></div>
  {!demo&&<div className="concept-objective"><span className="lab-kicker">YOUR OBJECTIVE</span><strong>{guided?m.guideGoal:m.taskGoal}</strong>{guided&&<p>Follow the suggested settings below and observe how the resource state changes.</p>}</div>}
  {visual?<ModelDiagram id={step.labId} outcome={outcome} values={values} update={update} disabled={passed||busy} guided={guided}/>:<div className="concept-flow" aria-label="Live simulation results">{m.flow.map((label,i)=><div className="concept-flow-part" key={label}>{i>0&&<motion.span className="concept-connector" aria-hidden="true" animate={reduced?{}:{opacity:[.45,1,.45]}} transition={{duration:1.6,repeat:Infinity}}>→</motion.span>}<motion.div className={'concept-flow-node '+(i===m.flow.length-1?(outcome.healthy?'concept-good':'concept-attention'):'')} layout={!reduced}><span className="concept-node-index">{String(i+1).padStart(2,'0')}</span><strong>{label}</strong><motion.div key={outcome.values[i]} initial={reduced?false:{opacity:.3,y:5}} animate={{opacity:1,y:0}} transition={{duration:.2}}>{outcome.values[i]}</motion.div></motion.div></div>)}</div>}
  {!visual&&<div className="concept-controls">{m.controls.map((c,i)=><label key={c.label}><span>{c.label}</span><select disabled={passed||busy} value={values[i]} onChange={e=>update(i,e.target.value)}>{c.values.map(v=><option key={v} value={v}>{v}</option>)}</select>{guided&&<small>Try: {m.guide[i]}</small>}</label>)}</div>}
  <div className="concept-outcome" role="status"><span className="lab-kicker">OBSERVED RESULT</span><p>{outcome.message}</p></div>
  {engine.error&&<div role="alert"><p>{engine.error}</p><button type="button" className="outline-button" onClick={engine.retry}>Retry simulation</button>{!demo&&<p>You can still verify the lesson answer; an engine failure does not change grading.</p>}</div>}
  {engine.result&&visual&&<EngineConceptTopology state={engine.result.state}/>}
  {outcome.events.length>0&&<div className="concept-events"><button className="outline-button" type="button" aria-expanded={showEvents} onClick={()=>setShowEvents(v=>!v)}>{showEvents?'Hide':'View'} {outcome.engine==='cluster'?'command output':'model events'} {showEvents?'−':'+'}</button>{showEvents&&<pre>{outcome.events.join('\n')}</pre>}</div>}
  {demo&&companions[step.labId]&&<ExerciseToggle kind="lesson" id={companions[step.labId]} practiceOnly/>}
  <div className="concept-actions"><button type="button" className="outline-button" disabled={passed||busy} onClick={()=>{setValues([...m.start]);clearFeedback()}}>Reset settings</button>{demo?<button type="button" className="outline-button" onClick={()=>setValues([...m.guide])}>Show working example</button>:<button type="button" className="primary" disabled={passed||busy||simulationPending} onClick={()=>void verify()}>{passed?'✓ Practical complete':busy?'Verifying…':'Verify →'}</button>}</div>
  {feedback&&<p className={'concept-feedback '+(localResult===true?'passed':'retry')} role="status">{feedback}</p>}{busy&&feedback&&<p role="status">Saving your attempt…</p>}{saveError&&<p role="alert">{saveError}</p>}
 </div>
}
