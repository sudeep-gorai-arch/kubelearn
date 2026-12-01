'use client';
import {useMemo,useState} from 'react';
import dynamic from 'next/dynamic';
const ModelDiagram=dynamic(()=>import('./visual/model-diagram').then(m=>m.ModelDiagram));
import {motion,useReducedMotion} from 'framer-motion';
import {labModels,evaluateLab,checkLab,labAnswer,type Step} from '@kube/shared';
import {accountWrite,useSession} from './session';
type LabStep=Extract<Step,{type:'concept-lab'}>;
export function ConceptLab({step,quizId,onPass,visual=false,practiceOnly=false}:{visual?:boolean;practiceOnly?:boolean;step:LabStep;quizId:string;onPass:()=>void}){
 const m=labModels[step.labId],session=useSession(),reduced=useReducedMotion();
 const [values,setValues]=useState(()=>[...m.start]),[passed,setPassed]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[showEvents,setShowEvents]=useState(false);
 const outcome=useMemo(()=>evaluateLab(step.labId,values),[step.labId,values]);
 const demo=step.mode==='demo',guided=step.mode==='guided';
 function update(i:number,v:string){setValues(old=>old.map((x,j)=>i===j?v:x));setFeedback('')}
 async function verify(){
  if(busy||passed)return;setBusy(true);setFeedback('');
  try{
   let correct=checkLab(step.labId,step.mode,labAnswer(values));
   if(!practiceOnly&&step.mode==='independent'&&session.status==='signed-in')correct=(await accountWrite<{correct:boolean}>('/quizzes/'+quizId+'/submit',{answer:labAnswer(values)})).correct;
   else if(!practiceOnly&&step.mode==='independent'&&session.status!=='guest')throw Error('Account status unavailable. Reconnect and retry.');
   if(correct){setPassed(true);setFeedback('Objective achieved! You can continue.');onPass()}else setFeedback('The current configuration does not meet the objective. Inspect the outcome, adjust the controls and retry.');
  }catch(e){setFeedback(e instanceof Error?e.message:'Could not verify this practical. Please retry.')}finally{setBusy(false)}
 }
 return <div className="concept-lab">
  <div className="concept-lab-intro"><span className="section-kicker">{demo?'EXPLORE THE CONCEPT':guided?'FOLLOW THE GUIDED PRACTICE':'INDEPENDENT PRACTICAL'}</span><p>{m.concept}</p><span className="lab-status">{outcome.engine==='cluster'?'Simulated cluster execution':'Focused concept simulation'}</span><small>{outcome.engine==='cluster'?'Controls generate commands for the built-in teaching simulator.':'An interactive model of the concept, not a real Kubernetes controller or command execution.'}</small></div>
  {!demo&&<div className="concept-objective"><span className="lab-kicker">YOUR OBJECTIVE</span><strong>{guided?m.guideGoal:m.taskGoal}</strong>{guided&&<p>Follow the suggested settings below and observe how the resource state changes.</p>}</div>}
  {visual?<ModelDiagram id={step.labId} outcome={outcome} values={values} update={update} disabled={passed||busy} guided={guided}/>:<div className="concept-flow" aria-label="Live simulation results">{m.flow.map((label,i)=><div className="concept-flow-part" key={label}>{i>0&&<motion.span className="concept-connector" aria-hidden="true" animate={reduced?{}:{opacity:[.45,1,.45]}} transition={{duration:1.6,repeat:Infinity}}>→</motion.span>}<motion.div className={'concept-flow-node '+(i===m.flow.length-1?(outcome.healthy?'concept-good':'concept-attention'):'')} layout={!reduced}><span className="concept-node-index">{String(i+1).padStart(2,'0')}</span><strong>{label}</strong><motion.div key={outcome.values[i]} initial={reduced?false:{opacity:.3,y:5}} animate={{opacity:1,y:0}} transition={{duration:.2}}>{outcome.values[i]}</motion.div></motion.div></div>)}</div>}
  {!visual&&<div className="concept-controls">{m.controls.map((c,i)=><label key={c.label}><span>{c.label}</span><select disabled={passed||busy} value={values[i]} onChange={e=>update(i,e.target.value)}>{c.values.map(v=><option key={v} value={v}>{v}</option>)}</select>{guided&&<small>Try: {m.guide[i]}</small>}</label>)}</div>}
  <div className="concept-outcome" role="status"><span className="lab-kicker">OBSERVED RESULT</span><p>{outcome.message}</p></div>
  {outcome.events.length>0&&<div className="concept-events"><button className="outline-button" type="button" aria-expanded={showEvents} onClick={()=>setShowEvents(v=>!v)}>{showEvents?'Hide':'View'} {outcome.engine==='cluster'?'command output':'model events'} {showEvents?'−':'+'}</button>{showEvents&&<pre>{outcome.events.join('\n')}</pre>}</div>}
  <div className="concept-actions"><button type="button" className="outline-button" disabled={passed||busy} onClick={()=>{setValues([...m.start]);setFeedback('')}}>Reset settings</button>{demo?<button type="button" className="outline-button" onClick={()=>setValues([...m.guide])}>Show working example</button>:<button type="button" className="primary" disabled={passed||busy} onClick={()=>void verify()}>{passed?'✓ Practical complete':busy?'Checking…':'Check objective →'}</button>}</div>
  {feedback&&<p className={'concept-feedback '+(passed?'passed':'retry')} role="status">{feedback}</p>}
 </div>
}
