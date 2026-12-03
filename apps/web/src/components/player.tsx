'use client';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {useState,useEffect,useRef} from 'react';
import {motion,useReducedMotion} from 'framer-motion';
import {lessonUnlocked,lessons} from '@kube/shared';
import {Button,Mascot,ThemeToggle,Badge} from './ui';
import dynamic from 'next/dynamic';
import {ModeSwitch,useLearningMode} from './visual/mode-switch';
import {LessonSkeletonContent,PlaygroundSkeletonContent} from './route-skeletons';
import {refreshSession,useSession} from './session';
import {ProofRecovery} from './proof-recovery';
const Studio=dynamic(()=>import('./visual/studio'),{loading:()=> <div className="panel route-skeleton-line" style={{height:320}} role="status" aria-label="Loading visual lesson"/>});
const Playground=dynamic(()=>import('./playground').then(m=>m.Playground),{loading:()=> <PlaygroundSkeletonContent/>});
import {Quiz} from './quizzes';
import {ConceptLab} from './concept-lab';
import {ExerciseToggle,practicalRequired} from './training-panel';
import {schedule} from './review';
import {GuestWarning} from './guest-warning';
import {useProgress} from './progress';
import {createPositionSync,type PositionSyncStatus} from './position-sync';

function Diagram(){return <svg className="pod-diagram" viewBox="0 0 320 180" role="img" aria-label="One node contains a Pod with two containers sharing networking and a volume"><rect x="5" y="5" width="310" height="170" rx="15" fill="none" stroke="currentColor" opacity=".5"/><text x="20" y="25" fill="currentColor" fontSize="12">Node</text><rect x="25" y="35" width="270" height="125" rx="15" fill="rgb(var(--panel))" stroke="#2A9D8F"/><text x="40" y="53" fill="currentColor" fontSize="12">Pod · shared network</text>{[45,170].map((x,i)=><g key={x}><rect x={x} y="65" width="105" height="42" rx="8" fill="#264653"/><text x={x+52} y="90" textAnchor="middle" fill="#F4EDE4" fontSize="12">Container {i+1}</text><path d={`M${x+52} 107 L160 125`} stroke="#2a9d8f"/></g>)}<rect x="105" y="125" width="110" height="23" rx="6" fill="#264653"/><text x="160" y="141" textAnchor="middle" fill="#F4EDE4" fontSize="11">Shared volume</text></svg>}
export default function Player({lessonId}:{lessonId:string}){const visual=useLearningMode(useSearchParams().get('mode'));const [sceneMemory]=useState(()=>new Map<string,number>());const lesson=lessons.find(l=>l.id===lessonId)!;const mapHref=visual?'/learn?mode=visual':'/learn?mode=guided';const {progress,ready,saveLesson,savePosition,warning,canSave}=useProgress();const session=useSession();const router=useRouter();const [index,setIndex]=useState(0);const [passed,setPassed]=useState(false);const [complete,setComplete]=useState(false);const [award,setAward]=useState(0);const [saving,setSaving]=useState(false);
const [sync,setSync]=useState<PositionSyncStatus>('idle');
const [positionSync]=useState(createPositionSync);
const [visit,setVisit]=useState(0);
const activeVisit=useRef(0);
const finishing=useRef(false);
const reduced=useReducedMotion();
const upcoming=lessons[lessons.findIndex(l=>l.id===lessonId)+1]?.id;
useEffect(()=>{if(ready&&upcoming&&index>=lesson.steps.length-2&&(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData!==true)router.prefetch('/learn/'+upcoming+'?mode='+(visual?'visual':'guided'))},[ready,upcoming,index,lesson.steps.length,visual,router]);
useEffect(()=>{if(ready){setIndex(progress.completed.includes(lesson.id)?0:Math.max(0,Math.min(lesson.steps.length-1,Number.isInteger(progress.positions[lesson.id])?progress.positions[lesson.id]:0)))}},[ready]);
useEffect(()=>{
 if(sync!=='saving'&&sync!=='failed'&&!saving)return;
 const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};
 window.addEventListener('beforeunload',warn);
 return()=>window.removeEventListener('beforeunload',warn);
},[sync,saving]);
const step=lesson.steps[index];
const quiz=step.type==='quiz-mcq'||step.type==='quiz-match'||step.type==='fix-yaml';
const required=quiz||step.type==='playground'||step.type==='concept-lab'&&step.mode!=='demo';
const unsaved=sync==='saving'||sync==='failed';
function pass(){if(activeVisit.current===visit)setPassed(true)}
function persistPosition(position:number){void positionSync.save(position,()=>savePosition(lesson,position),setSync)}
function move(position:number){
 if(finishing.current||!canSave||activeVisit.current!==visit)return;
 activeVisit.current++;setVisit(activeVisit.current);setIndex(position);setPassed(false);
 persistPosition(position);
}
async function next(){
 if(finishing.current||saving||!canSave||activeVisit.current!==visit||required&&!passed)return;
 if(index!==lesson.steps.length-1){move(index+1);return}
 if(unsaved)return;
 finishing.current=true;setSaving(true);
 try{const result=await saveLesson(lesson,0,true);if(!result)return;setAward(result.award);schedule(lesson.id);setComplete(true)}
 finally{finishing.current=false;setSaving(false)}
}
if(ready&&canSave&&!lessonUnlocked(lesson.id,progress.completed))return <main className="shell learning player"><section className="panel"><h1>Lesson locked</h1><p>Complete the previous milestones to unlock {lesson.title}.</p><Link className="primary" href={mapHref}>Return to map →</Link></section></main>;
return <main className="shell learning player"><GuestWarning/><nav className="nav"><Link href={mapHref} aria-disabled={unsaved||saving} onClick={e=>{if(unsaved||saving)e.preventDefault()}}>← Lesson map</Link><ThemeToggle/></nav><ModeSwitch path={'/learn/'+lesson.id} visual={visual}/>{warning&&<p role="alert">Progress could not be saved. {practicalRequired?'Check that every required practical exercise has been verified, then retry.':'Please check your connection and try again.'}</p>}{sync==='saving'&&<p role="status" className="position-sync">Saving your progress…</p>}{sync==='failed'&&<div role="alert" className="position-sync">Progress is not saved yet. Reconnect and retry before leaving or finishing. <button type="button" className="outline-button" disabled={!canSave} onClick={()=>persistPosition(index)}>Retry save</button></div>}{!ready?<LessonSkeletonContent/>:!canSave?<section className="panel" role="alert"><h2>Could not load your learning account.</h2><button className="outline-button" onClick={()=>void refreshSession('core')}>Retry</button></section>:saving?<section className="completion panel" role="status" aria-busy="true"><Mascot expression="happy"/><Badge>FINALIZING LESSON</Badge><h1>Saving your achievement…</h1><p>Confirming your lesson completion and XP.</p></section>:complete?<section className="completion panel">{!reduced&&<div className="confetti" aria-hidden="true">{Array.from({length:24},(_,i)=><motion.i key={i} style={{left:`${i*37%100}%`,background:['#2a9d8f','#2a9d8f','#e76f51'][i%3]}} initial={{y:-40,rotate:0,opacity:1}} animate={{y:420,rotate:360,opacity:0}} transition={{duration:1.5,delay:i*.025}}/>)}</div>}<Mascot expression="celebrating"/><Badge tone="success">LESSON COMPLETE</Badge><h1>{lesson.title} mastered!</h1><motion.strong className="xp-total" animate={reduced?{}:{scale:[.6,1.25,1]}} transition={{duration:.6}}>+{award} XP</motion.strong><p>{award?'Your milestone is complete.':'Replay complete. XP is awarded once per lesson.'}</p><Link className="primary inline-cta" href={mapHref}>Return to map →</Link></section>:<><header className="player-head"><Badge>{lesson.title}</Badge><span className="lesson-step-kind">{step.type==='concept-lab'?(step.mode==='demo'?'Visual demonstration':step.mode==='guided'?'Guided practical':'Independent assessment'):step.type==='playground'?'Hands-on cluster lab':quiz?'Knowledge check':step.type==='analogy'?'Real-world analogy':'Theory'}</span><p>Step {index+1} of {lesson.steps.length}</p><div className="lesson-progress" role="progressbar" aria-label="Lesson progress" aria-valuenow={index+1} aria-valuemin={0} aria-valuemax={lesson.steps.length}><motion.div animate={{width:`${(index+1)/lesson.steps.length*100}%`}}/></div></header>{visual&&(step.type==='explain'||step.type==='analogy')&&<Studio key={lesson.id+index} lessonId={lesson.id} position={index} memory={sceneMemory}/>}{(!visual||(step.type!=='explain'&&step.type!=='analogy'))&&<motion.section key={index} className="panel lesson-step" initial={reduced?false:{opacity:.85,x:10}} animate={{opacity:1,x:0}} transition={{duration:reduced?0:.14}}><h2>{step.title}</h2>{step.type==='explain'&&<><p>{step.body}</p>{!visual&&step.diagram&&(step.diagramText?<div className="diagram-flow" role="img" aria-label={step.diagramText}>{step.diagramText.split(" → ").map((part,i)=><span key={i}>{i>0?" → ":""}{part}</span>)}</div>:<Diagram/>)}</>}{step.type==='analogy'&&<div className="analogy"><Mascot expression="happy"/><div><Badge>REAL-WORLD ANALOGY</Badge><p>{step.body}</p></div></div>}{step.type==='playground'&&<ExerciseToggle kind="lesson" id={lesson.id+':'+index} onPass={pass}><Playground goal={step.goal} initialManifest={step.manifest} onPass={pass}/></ExerciseToggle>}{step.type==='concept-lab'&&<ConceptLab visual={visual} step={step} quizId={lesson.id+':'+index} onPass={pass}/>} {quiz&&<Quiz quizId={`${lesson.id}:${index}`} step={step} onPass={pass}/>}</motion.section>}{practicalRequired&&session.status==='signed-in'&&session.profile&&!progress.completed.includes(lesson.id)&&step.type!=='playground'&&<ProofRecovery key={session.profile.id+':'+lesson.id} lessonId={lesson.id} position={index}/>}<div className="player-actions"><button className="outline-button" disabled={index===0||saving||!canSave} onClick={()=>move(index-1)}>Back</button><Button disabled={saving||!canSave||required&&!passed||(index===lesson.steps.length-1&&unsaved)} onClick={next}>{index===lesson.steps.length-1?'Finish lesson':'Continue'} →</Button></div></>}</main>}
