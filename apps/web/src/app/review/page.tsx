'use client';
import Link from 'next/link';
import {Suspense,useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {lessons,lessonGroups} from '@kube/shared';
import {dueReviews,reviewed} from '../../components/review';
import {refreshSession,useSession} from '../../components/session';
import {Quiz} from '../../components/quizzes';
import {revisionQuestions} from '../../components/library-data';
import {ReviewSkeleton} from '../../components/route-skeletons';
export default function Page(){return <Suspense fallback={<ReviewSkeleton/>}><ReviewPage/></Suspense>}
function ReviewPage(){
 const session=useSession(),query=useSearchParams().get('topic'),owner=session.profile?.id;
 const validTopic=lessons.find(l=>l.id===query)?.id;
 const [mode,setMode]=useState<'due'|'practice'>(validTopic?'practice':'due'),[topic,setTopic]=useState(validTopic??lessons[0].id);
 const [due,setDue]=useState<string[]>([]),[index,setIndex]=useState(0),[passed,setPassed]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false),[practiceComplete,setPracticeComplete]=useState(false),[reviewedCount,setReviewedCount]=useState(0);
 const inFlight=useRef(false);
 useEffect(()=>{if(!session.partial){setDue(dueReviews());setIndex(0);setPassed(false)}},[session.status,owner,session.partial]);
 useEffect(()=>{if(validTopic){setMode('practice');setTopic(validTopic);setIndex(0);setPassed(false);setPracticeComplete(false)}},[validTopic]);
 const lesson=lessons.find(l=>l.id===(mode==='practice'?topic:due[0]));
 const questions=lesson?revisionQuestions(lesson):[],step=questions[index];
 const waiting=session.status==='loading'||session.partial&&mode==='due'&&!session.refreshError;
 function choose(nextMode:'due'|'practice',nextTopic=topic){if(inFlight.current||nextMode===mode&&nextTopic===topic&&!practiceComplete)return;setMode(nextMode);setTopic(nextTopic);setIndex(0);setPassed(false);setPracticeComplete(false);setError('')}
 async function next(){
  if(!lesson||!passed||inFlight.current)return;
  if(index+1<questions.length){setIndex(index+1);setPassed(false);return}
  if(mode==='practice'){setPracticeComplete(true);return}
  inFlight.current=true;setSaving(true);setError('');
  try{await reviewed(lesson.id);setReviewedCount(v=>v+1);setDue(d=>d.slice(1));setIndex(0);setPassed(false)}
  catch{setError('Could not save this review. Retry below.')}finally{inFlight.current=false;setSaving(false)}
 }
 return <main className="shell learning review-page"><header className="page-banner"><span className="section-kicker">SPACED REPETITION</span><h1>Review your knowledge.</h1><p>Revisit completed lessons after 1, 3 and 7 days, or choose any topic for a practice round.</p><Link href="/library" className="primary">Browse knowledge library →</Link></header>
 <section className="panel review-topic-picker"><div className="review-nav" style={{marginTop:0}}><button className="outline-button" aria-pressed={mode==='due'} disabled={saving} onClick={()=>choose('due')}>Due reviews {session.partial||session.status==='loading'?'':('· '+due.length)}</button><button className="outline-button" aria-pressed={mode==='practice'} disabled={saving} onClick={()=>choose('practice')}>Practice any topic</button></div>{mode==='practice'&&<><label>Choose a topic<select value={topic} onChange={e=>choose('practice',e.target.value)}>{lessonGroups.map(g=><optgroup key={g.id} label={g.title}>{g.lessonIds.map(id=><option key={id} value={id}>{lessons.find(l=>l.id===id)?.title}</option>)}</optgroup>)}</select></label><p className="lab-note">Ungraded revision. This does not award XP, unlock lessons, alter quiz accuracy or advance a scheduled review.</p></>}</section>
 {waiting?<section className="panel route-skeleton-stack" role="status" aria-label="Loading reviews"><div className="route-skeleton-line" style={{height:24,width:'60%'}}/>{[0,1,2].map(i=><div key={i} className="route-skeleton-line" style={{height:44}}/>)}</section>:session.status==='error'||mode==='due'&&session.refreshError&&session.partial?<p role="alert">Could not load your account. <button onClick={()=>void refreshSession()}>Retry</button></p>:practiceComplete?<section className="panel"><span className="section-kicker">PRACTICE COMPLETE</span><h2>{lesson?.title} revised!</h2><p>You completed all {questions.length} revision questions. Revisit the explanations anytime in the library.</p><button className="primary" onClick={()=>choose('practice')}>Practice again</button></section>:!lesson||!step?<section className="panel"><h2>{reviewedCount?'All due reviews complete!':'No reviews due'}</h2><p>Complete a lesson to start its review schedule, or choose a topic to practice now.</p><button className="primary" onClick={()=>choose('practice')}>Practice any topic →</button></section>:<section className="panel"><span className="section-kicker">{mode==='due'?due.length+' TOPICS DUE':'PRACTICE ROUND'} · QUESTION {index+1}/{questions.length}</span><h2>{lesson.title}: {step.title}</h2><Quiz key={mode+lesson.id+index} step={step} onPass={()=>setPassed(true)}/>{passed&&<div className="review-nav"><button className="primary" disabled={saving} onClick={()=>void next()}>{saving?'Saving review…':index+1===questions.length?'Finish '+(mode==='practice'?'practice':'review'):'Next question →'}</button></div>}{error&&<p role="alert">{error}</p>}</section>}
 </main>
}
