'use client';
import {accountWrite,useSession} from './session';
import {useRef,useState} from 'react';
import {motion,useReducedMotion} from 'framer-motion';
import {checkManifest,type Step} from '@kube/shared';
import CodeMirror from '@uiw/react-codemirror';
import {yaml} from '@codemirror/lang-yaml';
import {parseDocument} from 'yaml';
import {submitQuizFeedback} from './quiz-feedback';
import {Button,Mascot} from './ui';
export function validPod(source:string){try{if(source.length>16384)return false;const doc=parseDocument(source,{uniqueKeys:true});if(doc.errors.length)return false;const p=doc.toJS({maxAliasCount:0});return p?.apiVersion==='v1'&&p.kind==='Pod'&&p.metadata?.name==='web'&&Array.isArray(p.spec?.containers)&&p.spec.containers.length===1&&p.spec.containers[0]?.name==='nginx'&&typeof p.spec.containers[0]?.image==='string'&&/^nginx(?::[\w.-]+)?$/.test(p.spec.containers[0].image)}catch{return false}}
// Resume audio directly from the answer-check gesture before any network request.
function prepareChime(){
 let ctx:AudioContext|undefined;let resumed:Promise<void>|undefined;
 try{ctx=new AudioContext();resumed=ctx.resume().catch(()=>{})}catch{}
 return (correct:boolean)=>{if(!ctx)return;const audio=ctx;if(!correct){void audio.close().catch(()=>{});return}void (async()=>{try{await resumed;if(audio.state!=='running'){await audio.close();return}const start=audio.currentTime;const gain=audio.createGain();gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.045,start+.015);gain.gain.exponentialRampToValueAtTime(.0001,start+.25);gain.connect(audio.destination);const first=audio.createOscillator(),second=audio.createOscillator();first.type='sine';second.type='sine';first.frequency.value=660;second.frequency.value=880;first.connect(gain);second.connect(gain);first.start(start);first.stop(start+.11);second.start(start+.11);second.stop(start+.26);second.onended=()=>{void audio.close().catch(()=>{})}}catch{void audio.close().catch(()=>{})}})()}
}
export function Quiz({step,onPass,quizId}:{quizId?:string;step:Extract<Step,{type:'quiz-mcq'|'quiz-match'|'fix-yaml'}>;onPass:()=>void}){const session=useSession();const [checking,setChecking]=useState(false);const inFlight=useRef(false);const [confirmed,setConfirmed]=useState(false);const [saveError,setSaveError]=useState('');const [choice,setChoice]=useState(-1);const [selected,setSelected]=useState('');const [matches,setMatches]=useState<Record<string,string>>({});const [code,setCode]=useState(step.type==='fix-yaml'?step.starter:'');const [hint,setHint]=useState(0);const [result,setResult]=useState<'correct'|'wrong'|null>(null);const [attempt,setAttempt]=useState(0);const reduced=useReducedMotion();const [dark]=useState(()=>typeof document!=='undefined'&&document.documentElement.classList.contains('dark'));const correct=result==='correct';const passed=correct&&confirmed;const locked=checking||passed;
async function check(){
 if(inFlight.current||passed)return;
 setSaveError('');
 if(session.status==='loading'||session.status==='error'){setSaveError('Account status unavailable. Please retry after reconnecting.');return}
 inFlight.current=true;setChecking(true);setConfirmed(false);
 const local=step.type==='quiz-mcq'?choice===step.answer:step.type==='quiz-match'?step.pairs.every(p=>matches[p.id]===p.id):quizId?.startsWith('pods:')?validPod(code):checkManifest(code,step.solution);
 const answer=step.type==='quiz-mcq'?choice:step.type==='fix-yaml'?code:Object.fromEntries(step.pairs.map((p,i)=>['d'+(step.pairs.length-1-i),matches[p.id]]));
 const chime=prepareChime();
 try{
   await submitQuizFeedback(local,{
     showLocal(ok){setResult(ok?'correct':'wrong');setAttempt(a=>a+1);chime(ok)},
     persist:quizId&&session.status==='signed-in'?async()=> (await accountWrite<{correct:boolean}>('/quizzes/'+quizId+'/submit',{answer},false)).correct:undefined,
     confirm(ok){setResult(ok?'correct':'wrong');setConfirmed(ok);if(ok)onPass()}
   });
 }catch{setSaveError('Your local result is shown, but the attempt could not be saved. Check your connection and retry.')}
 finally{inFlight.current=false;setChecking(false)}
}
function drop(target:string,id:string){if(locked||step.type!=='quiz-match'||!step.pairs.some(p=>p.id===id))return;setMatches(old=>({...Object.fromEntries(Object.entries(old).filter(([,v])=>v!==id)),[target]:id}));setSelected('');setResult(null);setSaveError('')}return <div className="quiz">{step.type==='quiz-mcq'&&step.options.map((o,i)=><motion.button key={o} disabled={locked} aria-pressed={choice===i} className={'answer '+(choice===i?'chosen':'')} onClick={()=>{setChoice(i);setResult(null);setSaveError('')}} whileTap={reduced?{}:{scale:.97}}>{o}</motion.button>)}{step.type==='quiz-match'&&<><p>Drag a term onto its definition, or select a term and tap its match.</p><div className="match-grid"><div>{step.pairs.map(p=><button key={p.id} draggable={!locked} disabled={locked} onDragStart={e=>e.dataTransfer.setData('text/plain',p.id)} onClick={()=>setSelected(p.id)} aria-pressed={selected===p.id} className={'answer '+(selected===p.id?'chosen':'')}>{p.left}</button>)}</div><div>{[...step.pairs].reverse().map(p=><motion.button key={p.id+':'+(matches[p.id]||'')} initial={reduced?false:{scaleX:1.08,scaleY:.85}} animate={{scaleX:1,scaleY:1}} disabled={locked} className="answer drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();drop(p.id,e.dataTransfer.getData('text/plain'))}} onClick={()=>drop(p.id,selected)}>{p.right}<strong>{step.pairs.find(x=>x.id===matches[p.id])?.left||'Drop term here'}</strong></motion.button>)}</div></div></>}{step.type==='fix-yaml'&&<><p>Repair the manifest using the hints. Keep the other fields unchanged.</p><div className="editor"><CodeMirror value={code} height="280px" extensions={[yaml()]} theme={dark?'dark':'light'} editable={!locked} onChange={v=>{if(inFlight.current||passed)return;setCode(v);setResult(null);setSaveError('')}}/></div><button className="outline-button" disabled={locked||hint===step.hints.length} onClick={()=>setHint(h=>h+1)}>Reveal hint ({hint}/{step.hints.length})</button>{step.hints.slice(0,hint).map(h=><p key={h}>{h}</p>)}</>}{!passed&&<Button disabled={checking||(step.type==='quiz-mcq'?choice<0:step.type==='quiz-match'?Object.keys(matches).length!==step.pairs.length:!code.trim())} onClick={check}>{checking?'Saving answer…':saveError&&result?'Retry saving answer':'Check answer'}</Button>}{checking&&result&&<p role="status">Saving your attempt…</p>}{saveError&&<p role="alert">{saveError}</p>}{result&&<motion.div key={attempt} role="status" className={'feedback '+result} initial={reduced?false:{scale:.94}} animate={reduced?{}:result==='wrong'?{x:[0,-7,7,-4,0],scale:1}:{scale:[.94,1.06,1]}}><Mascot expression={correct?'happy':'worried'}/><div><strong>{correct?'Great work!':'Not quite — try again.'}</strong><p>{correct?(step.type==='quiz-mcq'?step.feedback:'You got it!'):step.type==='fix-yaml'?'Check the YAML structure and required fields.':'Review your selection and retry.'}</p></div></motion.div>}</div>}
