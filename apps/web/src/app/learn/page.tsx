'use client';
import Link from 'next/link';
import {Fragment, Suspense} from 'react';
import {useSearchParams} from 'next/navigation';
import dynamic from 'next/dynamic';
import {ModeSwitch,useLearningMode} from '../../components/visual/mode-switch';
const Catalog=dynamic(()=>import('../../components/visual/catalog'),{loading:()=> <div className="panel route-skeleton-line" style={{height:360}} role="status" aria-label="Loading visual curriculum"/>});
import {lessons,lessonGroups,resumeLesson} from '@kube/shared';
import {motion,useReducedMotion} from 'framer-motion';
import {Mascot,ProgressRing,Badge} from '../../components/ui';
import {GuestWarning} from '../../components/guest-warning';
import {MapSkeleton} from '../../components/route-skeletons';
import {refreshSession,useSession} from '../../components/session';
import {useProgress,xpOf} from '../../components/progress';

function stageTitle(group:{id:string;title:string}){return group.id==='foundations'?'Beginner':group.id==='advanced'?'Advanced & production':group.title}
function Lock(){return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>}
export default function MapPage(){return <Suspense fallback={<MapSkeleton/>}><LearningMap/></Suspense>}
function LearningMap(){
 const visual=useLearningMode(useSearchParams().get('mode'));
 const {progress,ready}=useProgress();const session=useSession();const reduced=useReducedMotion();const current=lessons.findIndex(l=>!progress.completed.includes(l.id));const completed=progress.completed.length;const resume=resumeLesson(progress);
 if(!ready)return <MapSkeleton/>;
 if(session.status==='error')return <main className="shell"><section className="panel" role="alert"><h2>Could not load your learning path.</h2><button onClick={()=>void refreshSession('core')}>Retry</button></section></main>;
 return <main className="shell learning quest-page"><GuestWarning/>
  <header className="map-head"><div><Badge>YOUR LEARNING PATH</Badge><h1>Cluster quest<span className="quest-title-dot">.</span></h1><p>Follow the trail, unlock Kubernetes milestones and master your cluster.</p><div className="quest-overview"><span>{completed} of {lessons.length} milestones</span><span>✦ {xpOf(progress)} XP earned</span></div></div><div className="xp-panel"><ProgressRing value={Math.round(completed/lessons.length*100)}/><strong>{xpOf(progress)} XP</strong></div></header>
  <ModeSwitch path="/learn" visual={visual}/>{resume&&<section className="panel resume-card"><div><span className="section-kicker">{resume.position>0?'PICK UP WHERE YOU LEFT OFF':'YOUR NEXT MILESTONE'}</span><h2>{resume.title}</h2><p>Step {resume.position+1} of {resume.total} · {resume.stepTitle}</p></div><Link className="primary" href={'/learn/'+resume.id+'?mode='+(visual?'visual':'guided')}>{resume.position>0?'Resume learning':'Begin next lesson'} →</Link></section>}
  {visual?(ready?<Catalog current={current} completed={progress.completed}/>:<p role="status">Loading lessons…</p>):<><div className="quest-intro"><div><span className="section-kicker">THE KUBERNETES JOURNEY</span><h2>One milestone at a time.</h2></div><div className="quest-legend"><span><i className="legend-dot legend-done"/>Completed</span><span><i className="legend-dot legend-current"/>Current</span><span><i className="legend-dot legend-locked"/>Locked</span></div></div>
  <nav className="curriculum-stages" aria-label="Course stages">{lessonGroups.map(g=><a key={g.id} href={`#stage-${g.id}`}><strong>{stageTitle(g)}</strong><span>{g.lessonIds.length} lessons · {g.description}</span></a>)}</nav><section className="quest-map quest-maze" aria-label="Kubernetes lesson map">
   <div className="trail-start"><span>START</span><i/></div>
   {lessons.map((l,i)=>{
    const group=lessonGroups.find(g=>g.lessonIds.includes(l.id));const done=progress.completed.includes(l.id),active=ready&&i===current,side=i%2?'right':'left',x=i%2?76:24;
    const upper=i===0?`M50 0 C50 22 ${x} 22 ${x} 50`:`M50 0 C50 23 ${x} 23 ${x} 50`;
    const lower=`M${x} 50 C${x} 77 50 77 50 100`;
    return <Fragment key={l.id}>{group&&group.lessonIds[0]===l.id&&<div className={'quest-stage-divider stage-'+group.id} id={`stage-${group.id}`}><h2>{stageTitle(group)}</h2><span>{group.lessonIds.length} lessons</span></div>}<article className={'maze-row '+side+(done?' maze-done':active?' maze-active':' maze-locked')}>
      <div className="maze-track" aria-hidden="true"><svg className="maze-path" viewBox="0 0 100 100" preserveAspectRatio="none"><path d={upper+' '+lower} className="maze-path-base" vectorEffect="non-scaling-stroke"/>{(done||active)&&<path d={done?upper+' '+lower:upper} className="maze-path-filled" vectorEffect="non-scaling-stroke"/>}{active&&<path d={upper} className="maze-path-flow" vectorEffect="non-scaling-stroke"/>}</svg><div className="maze-node-position" style={{left:x+'%'}}><div className="maze-node">{done?'✓':active?'⬡':<Lock/>}</div><span className="maze-step">{String(i+1).padStart(2,'0')}</span></div></div>
      <motion.div className="maze-card-wrap" initial={reduced?false:{opacity:.45,y:18}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.15}} transition={reduced?{duration:0}:{duration:.45,delay:(i%3)*.075,ease:[.22,1,.36,1]}}><div className="quest-copy maze-card"><div className="maze-card-top"><Badge tone={done?'success':active?'warning':'neutral'}>{done?'Completed':active?'Current quest':'Locked'}</Badge><span className="maze-xp">+{l.xp} XP</span></div><h2>{l.title}</h2><p>{l.summary}</p>{ready&&(done||active)?<Link className="primary maze-action" href={`/learn/${l.id}?mode=guided`}>{done?'Replay lesson':progress.positions[l.id]>0?'Resume quest':'Begin quest'} <span aria-hidden="true">→</span></Link>:<span className="maze-lock-text"><Lock/> Complete the previous milestone</span>}{!l.steps.length&&<small>Coming in a future phase</small>}</div></motion.div>
      {active&&<div className="maze-mascot"><Mascot expression="happy"/><span>You are here!</span></div>}
    </article></Fragment>
   })}
   <div className="trail-end"><div className="trail-trophy" aria-hidden="true">✦</div><strong>Cluster champion</strong><span>{completed===lessons.length?'All milestones complete!':'Your foundation for real-world Kubernetes practice'}</span></div>
  </section></>}
 </main>
}
