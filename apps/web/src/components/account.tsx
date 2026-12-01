'use client';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
import {lessons,lessonGroups,challenges,resumeLesson} from '@kube/shared';
import {api} from './api';
import {GoogleSignIn} from './google-sign-in';
import {Avatar} from './avatar';
import {accountAction,accountWrite,refreshSession,useSession,type Profile} from './session';
import {ActivityPanel} from './activity-panel';
import {ProgressRing} from './ui';
import {allDashboardSections,noDashboardSections,type DashboardLoaded} from './dashboard-data';
type LeaderboardEntry={rank:number;name:string;xp:number|null};
type Action='logout'|'reset'|'delete';
function ConfirmAction({action,busy,onClose,onConfirm}:{action:Action|null;busy:boolean;onClose:()=>void;onConfirm:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),title=useId(),[confirm,setConfirm]=useState('');
 useEffect(()=>{setConfirm('');const d=ref.current;if(action&&!d?.open)d?.showModal();else if(!action&&d?.open)d.close()},[action]);
 const destructive=action==='reset'||action==='delete',word=action==='delete'?'DELETE':'RESET';
 return <dialog ref={ref} className="lab-help-dialog account-confirm" aria-labelledby={title} onCancel={e=>{e.preventDefault();if(!busy)onClose()}}><div className="lab-help-content"><div className="lab-help-head"><span className="lab-kicker">ACCOUNT SECURITY</span><button type="button" aria-label="Close confirmation" className="lab-icon-button" disabled={busy} onClick={onClose}>×</button></div><h2 id={title}>{action==='delete'?'Delete your account?':action==='reset'?'Reset your learning journey?':'Log out?'}</h2><p>{action==='delete'?'Your KubeLearn account and all saved learning progress, XP, quiz attempts, badges, streaks, reviews, practice statistics and challenge scores, bookmarks and weekly goal will be permanently deleted. Your Google account will not be affected.':action==='reset'?'All saved learning progress, XP, quiz attempts, badges, streaks, reviews, practice statistics and challenge scores will be cleared. Your account, Google profile, saved reference bookmarks and weekly goal will stay intact. Other sessions will be signed out.':'Your saved progress will remain in your account. You can sign in again with Google at any time.'}</p>{destructive&&<label className="account-confirm-label">Type {word} to confirm<input autoComplete="off" value={confirm} onChange={e=>setConfirm(e.target.value)} disabled={busy}/></label>}<div className="lab-help-actions"><button className="outline-button" disabled={busy} onClick={onClose}>Cancel</button><button className={destructive?'account-danger-button':'primary'} disabled={busy||destructive&&confirm!==word} onClick={onConfirm}>{busy?'Processing…':action==='delete'?'Permanently delete':action==='reset'?'Reset progress':'Log out'}</button></div></div></dialog>
}
// Placeholders share the real cards, grid and typography; the surrounding
// layout stays mounted as each independently fetched section becomes ready.
function Placeholder({width='100%',height='1em',shape='line'}:{width?:string;height?:string;shape?:'line'|'pill'|'avatar'|'ring'|'title'|'value'}){
 return <span aria-hidden="true" className={'dashboard-placeholder dashboard-placeholder-'+shape} style={{width,height}}/>;
}
const emptyProfile:Profile={id:'',email:'',optIn:false,xp:0,level:1,progress:[],badges:[]};
function Dashboard({data:actual,loaded=allDashboardSections,interactive=true,loadError=false}:{data:Profile|null;loaded?:DashboardLoaded;interactive?:boolean;loadError?:boolean}){
 const data=actual??emptyProfile;
 const [action,setAction]=useState<Action|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const ready=loaded.core&&loaded.practice&&loaded.badges&&loaded.quiz;
 const loading=!ready&&!loadError;
 const done=new Set(data.progress.filter(p=>p.completedAt).map(p=>p.lessonId)),completed=lessons.filter(l=>done.has(l.id)).length,pct=Math.round(completed/lessons.length*100);
 const started=lessons.filter(l=>!done.has(l.id)&&data.progress.some(p=>p.lessonId===l.id&&p.position>0)).length;
 const next=resumeLesson({completed:[...done],positions:Object.fromEntries(data.progress.map(p=>[p.lessonId,p.position]))});
 const scores=(data.challengeScores??[]).filter(s=>challenges.some(c=>c.id===s.challengeId)),starCount=scores.reduce((n,s)=>n+s.stars,0);
 const attempts=data._count?.attempts??0,correct=data.correctAttempts??0,accuracy=attempts?Math.round(correct/attempts*100):null;
 const rank=completed===lessons.length&&scores.length===challenges.length?'Expert':pct>=60?'Advanced':pct>=25?'Intermediate':'Beginner';
 const rankReady=loaded.core&&(completed!==lessons.length||loaded.practice);
 const rankMessage=rank==='Expert'?'All course milestones and challenges completed.':rank==='Advanced'?'Build mastery by completing all lessons and challenges.':rank==='Intermediate'?'Keep working through the course toward 60% completion.':'Complete 25% of the course to reach Intermediate.';
 const reviewRows=data.reviews??[],due=data.progress.filter(p=>{if(!p.completedAt)return false;const row=reviewRows.find(r=>r.lessonId===p.lessonId),stage=row?.stage??0;return stage<3&&Date.now()-Date.parse(row?.reviewedAt??p.completedAt)>=[1,3,7][stage]*86400000}).length;
 async function confirmAction(){if(!action||busy||!interactive)return;setBusy(true);setError('');try{await accountAction(action)}catch(e){setError(e instanceof Error?e.message:'Unable to complete action.');setAction(null)}finally{setBusy(false)}}
 const metrics=[
  {label:'Total XP',value:data.xp,detail:'Lesson rewards',ready:loaded.core},
  {label:'Quiz accuracy',value:accuracy===null?'—':accuracy+'%',detail:attempts+' recorded attempts',ready:loaded.quiz},
  {label:'Learning streak',value:data.streak?.count??0,detail:'Consecutive learning days',ready:loaded.core},
  {label:'Challenges solved',value:scores.length+'/'+challenges.length,detail:starCount+' stars earned',ready:loaded.practice}
 ];
 const practices=[
  {label:'Playground commands',value:data.playground?.commands??0,detail:(data.playground?.successful??0)+' successful',href:'/playground',link:'Practice →'},
  {label:'Challenge stars',value:starCount+'/'+challenges.length*3,detail:scores.length+' incidents resolved',href:'/challenges',link:'Solve challenges →'},
  {label:'Reviews due',value:due,detail:'Spaced repetition',href:'/review',link:'Review topics →'},
  {label:'Review sessions',value:reviewRows.reduce((n,r)=>n+r.stage,0),detail:'Completed revisions'}
 ];
 return <main className="shell account-dashboard sim lab-workspace" data-loading={loading?'true':'false'}>
  <span className="dashboard-sr-only" role="status">{loading?'Loading dashboard sections…':loadError?'Some dashboard data could not be loaded.':'Dashboard loaded.'}</span>
  <ConfirmAction action={action} busy={busy} onClose={()=>setAction(null)} onConfirm={()=>void confirmAction()}/>
  <header className="account-hero lab-header" aria-busy={loading&&!rankReady}>
   <div className="account-identity">
    {loaded.core?<Avatar key={data.picture??data.id} profile={data}/>:<Placeholder shape="avatar"/>}
    <div className="dashboard-identity-text">
     <span className="lab-kicker">YOUR LEARNING DASHBOARD</span>
     {loaded.core?<><h1 className="lab-title">Welcome, {data.name?.trim()||'Learner'}<span>.</span></h1><p>{data.email}</p>{!data.name?.trim()&&<p className="lab-note">Log out and sign in with Google again to sync your profile name and photo.</p>}</>:<div className="dashboard-identity-placeholder"><Placeholder shape="title" width="23rem"/><Placeholder width="14rem" height=".85rem"/></div>}
     {rankReady?<span className="account-rank">✦ {rank} · Level {data.level}</span>:<div className="dashboard-rank-placeholder"><Placeholder shape="pill" width="9rem" height="30px"/></div>}
    </div>
   </div>
   <div className="account-hero-right">
    {loaded.core?<ProgressRing value={pct}/>:<Placeholder shape="ring"/>}
    <div className="dashboard-hero-copy">
     {loaded.core?<strong>{completed}/{lessons.length} lessons completed</strong>:<Placeholder width="13rem" height="1rem"/>}
     {loaded.core&&next&&<p>Next: {next.title} · Step {next.position+1}/{next.total}</p>}{rankReady?<p>{rankMessage}</p>:<div className="dashboard-copy-placeholder"><Placeholder width="100%" height=".7rem"/><Placeholder width="75%" height=".7rem"/></div>}
     {loaded.core?<Link className="primary" href={next?'/learn/'+next.id:'/learn'}>{next?(next.position>0?'Resume learning →':'Continue learning →'):'Revisit lessons →'}</Link>:<Placeholder shape="pill" width="10rem" height="34px"/>}
    </div>
   </div>
  </header>
  {loadError&&<div className="auth-error panel" role="alert">Some profile information could not be loaded. <button className="outline-button" type="button" onClick={()=>void refreshSession()}>Retry loading</button>{!loaded.core&&<Link href="/login"> Sign in again</Link>}</div>}
  {error&&<p className="auth-error panel" role="alert">{error}</p>}
  <div className="account-metrics">
   {metrics.map(m=><div key={m.label} className="lab-metric account-metric" aria-busy={loading&&!m.ready}><div>
    <span>{m.label}</span>
    {m.ready?<><strong>{m.value}</strong><small>{m.detail}</small></>:<><Placeholder shape="value" width="5.4rem"/><Placeholder width="8rem" height=".72rem"/></>}
   </div></div>)}
  </div>
  <div className="account-columns">
   <section className="lab-panel" aria-busy={loading&&!loaded.core}>
    <div className="lab-panel-head"><div><span className="lab-kicker">01 / COURSE MASTERY</span><h2>Learning progress</h2></div>{loaded.core?<span className="lab-status">{started} in progress</span>:<Placeholder shape="pill" width="6rem" height="26px"/>}</div>
    <div className="account-stage-list">
     {lessonGroups.map(g=>{const total=g.lessonIds.length,n=g.lessonIds.filter(id=>done.has(id)).length;return <div className="account-stage" key={g.id}><div><strong>{g.title}</strong>{loaded.core?<span>{n}/{total}</span>:<Placeholder width="2.5rem" height=".8rem"/>}</div>{loaded.core?<div className="challenge-progress" role="progressbar" aria-label={g.title+' progress'} aria-valuemin={0} aria-valuemax={total} aria-valuenow={n}><i style={{width:(total?n/total*100:0)+'%'}}/></div>:<Placeholder shape="pill" height="9px"/>}</div>})}
    </div>
    <p className="lab-note">Your rank reflects KubeLearn course completion, not a professional certification. Beginner: below 25%; Intermediate: 25–59%; Advanced: 60% or more; Expert: all lessons and challenges.</p>
   </section>
   <section className="lab-panel" aria-busy={loading&&!loaded.practice}>
    <div className="lab-panel-head"><div><span className="lab-kicker">02 / PRACTICE PERFORMANCE</span><h2>Hands-on experience</h2></div></div>
    <div className="account-practice-grid">
     {practices.map(p=><div key={p.label}><span>{p.label}</span>{loaded.practice?<><strong>{p.value}</strong><small>{p.detail}</small>{p.href&&<Link href={p.href}>{p.link}</Link>}</>:<><Placeholder width="4rem" height="1.5rem"/><Placeholder width="7.4rem" height=".74rem"/>{p.href&&<Placeholder width="5rem" height=".74rem"/>}</>}</div>)}
    </div>
    <p className="lab-note">Practice statistics are personal simulator results. Playground cluster state is temporary.</p>
   </section>
  </div>
  <section className="lab-panel" aria-busy={loading&&!loaded.badges}>
   <div className="lab-panel-head"><div><span className="lab-kicker">03 / ACHIEVEMENTS</span><h2>Badge shelf</h2></div>{loaded.badges?<span className="lab-status">{data.badges.length} earned</span>:<Placeholder shape="pill" width="5rem" height="26px"/>}</div>
   <div className="account-badges">{loaded.badges?(data.badges.length?data.badges.map(b=><div className="earned-badge" key={b.badgeId}>✦ {b.badge.title}</div>):<p>Complete lessons to earn your first badge.</p>):<><Placeholder width="9.5rem" height="48px"/><Placeholder width="8rem" height="48px"/></>}</div>
  </section>
  {loaded.core?<ActivityPanel key={data.id}/>:<section className="lab-panel" aria-busy="true"><div className="lab-panel-head"><div><span className="lab-kicker">LEARNING HABITS</span><h2>Activity &amp; weekly goal</h2></div></div><Placeholder width="60%" height="24px"/><div className="activity-grid" style={{marginTop:12}}>{Array.from({length:84},(_,i)=><span key={i} className="route-skeleton-line" style={{aspectRatio:1}}/>)}</div></section>}
  <section className="lab-panel account-settings" aria-busy={loading&&!interactive}>
   <div className="lab-panel-head"><div><span className="lab-kicker">04 / ACCOUNT SETTINGS</span><h2>Manage your account</h2></div>{loaded.core?<span className="lab-status">Google connected</span>:<Placeholder shape="pill" width="8rem" height="26px"/>}</div>
   <div className="account-setting-row"><div><strong>Community leaderboard</strong><p>Share your XP anonymously on the weekly leaderboard.</p></div>{loaded.core?<label className="profile-setting"><input type="checkbox" aria-label="Join anonymised leaderboard" checked={data.optIn} disabled={busy||!interactive} onChange={async e=>{const optIn=e.target.checked;setBusy(true);setError('');try{await accountWrite('/me/settings',{optIn})}catch(e){setError(e instanceof Error?e.message:'Could not save setting')}finally{setBusy(false)}}}/><span>Opt in</span></label>:<Placeholder shape="pill" width="5rem" height="36px"/>}</div>
   <div className="account-setting-row"><div><strong>Log out</strong><p>End this session without losing saved progress.</p></div>{loaded.core?<button type="button" disabled={busy||!interactive} onClick={()=>setAction('logout')}>Log out</button>:<Placeholder width="5rem" height="42px"/>}</div>
   <div className="account-setting-row account-risk"><div><strong>Reset account progress</strong><p>Start from zero. Keep your Google-linked account and identity.</p></div>{loaded.core?<button className="account-danger-button" type="button" disabled={busy||!interactive} onClick={()=>setAction('reset')}>Reset account</button>:<Placeholder width="7rem" height="42px"/>}</div>
   <div className="account-setting-row account-risk"><div><strong>Delete account</strong><p>Permanently remove your KubeLearn account and all associated progress.</p></div>{loaded.core?<button className="account-danger-button" type="button" disabled={busy||!interactive} onClick={()=>setAction('delete')}>Delete account</button>:<Placeholder width="7rem" height="42px"/>}</div>
  </section>
 </main>
}
export function ProfileLoading(){return <Dashboard data={null} loaded={noDashboardSections} interactive={false}/>}
export function Account({mode}:{mode:'login'|'profile'|'leaderboard'}){
 const session=useSession();const [rows,setRows]=useState<LeaderboardEntry[]|null>(null),[error,setError]=useState('');
 useEffect(()=>{if(mode==='profile')void refreshSession();if(mode==='leaderboard')api<LeaderboardEntry[]>('/leaderboard').then(setRows).catch(e=>setError(e.message))},[mode]);
 if(mode==='profile'){
  if(session.status==='signed-in'&&session.profile)return <Dashboard data={session.profile} loaded={session.partial?(session.dashboard?.loaded??{...noDashboardSections,core:true}):allDashboardSections} loadError={!!session.partial&&!!session.refreshError} interactive={!session.partial}/>;
  if(session.status==='loading'||session.status==='error')return <Dashboard data={session.dashboard?.data??null} loaded={session.dashboard?.loaded??noDashboardSections} interactive={false} loadError={session.status==='error'}/>;
 }
 if(mode==='login'||mode==='profile'){
 if(session.status==='signed-in'&&session.profile)return <main className="shell auth-page"><section className="auth-card panel"><Avatar profile={session.profile}/><h1>You&apos;re signed in.</h1><p>{session.profile.email}</p><Link className="primary" href="/profile">Open your dashboard →</Link></section></main>;
 if(session.status==='loading')return <main className="shell"><p role="status">Checking your account…</p></main>;
 return <main className="shell auth-page"><section className="auth-card panel"><div className="auth-mark" aria-hidden="true">⬡</div><span className="section-kicker">YOUR CLOUD NATIVE JOURNEY</span><h1>Welcome to KubeLearn.</h1><p className="auth-intro">Sign in with Google to save your future learning progress, practice stats and challenge scores. An account is created automatically on your first sign-in.</p>{error&&<p className="auth-error" role="alert">{error}</p>}{session.status==='error'&&<p role="alert">Account status unavailable. <button onClick={()=>void refreshSession()}>Retry</button></p>}<GoogleSignIn onSuccess={()=>{window.location.assign(new URL('/profile',window.location.origin).href)}} onError={setError}/><p className="auth-note">Guest progress is not transferred to an account.</p><Link href="/learn">Continue as a guest →</Link></section><aside className="auth-art"><span className="section-kicker">LEARN. PRACTICE. MASTER.</span><h2>Make Kubernetes click.</h2><p>Your personal cloud-native learning lab.</p><div aria-hidden="true" className="auth-orb">⬡</div></aside></main>
 }
 return <main className="shell learning account-page"><header className="page-banner"><span className="section-kicker">COMMUNITY</span><h1>Weekly leaderboard</h1><p>See how the KubeLearn community is progressing.</p></header>{error?<p className="auth-error" role="alert">{error}</p>:rows?<section className="panel leaderboard-panel">{rows.length?<ol className="leaderboard-list">{rows.map(r=><li key={r.rank}><span className="rank-number">{r.rank}</span><strong>{r.name}</strong><span>{r.xp??0} XP</span></li>)}</ol>:<p>No rankings yet this week. Start learning to make your mark.</p>}</section>:<p role="status">Loading…</p>}</main>
}
