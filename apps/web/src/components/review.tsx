'use client';
import {resumeLesson} from '@kube/shared';
import {AnimatedNavLink} from './animated-nav-link';
import {useState} from 'react';
import {storage,useProgress} from './progress';
import {accountWrite,sessionSnapshot,useSession} from './session';
import {Mascot} from './ui';
type Schedule=Record<string,{at:number;stage:number}>;
let guestSchedule:Schedule={};
export function readSchedule():Schedule{const s=sessionSnapshot();if(s.status!=='signed-in')return guestSchedule;return {...Object.fromEntries((s.profile?.progress??[]).filter(p=>p.completedAt).map(p=>[p.lessonId,{at:Date.parse(p.completedAt!),stage:0}])),...Object.fromEntries((s.profile?.reviews??[]).map(p=>[p.lessonId,{at:Date.parse(p.reviewedAt),stage:p.stage}]))}}
export function schedule(id:string){if(sessionSnapshot().status==='guest'&&!guestSchedule[id])guestSchedule={...guestSchedule,[id]:{at:Date.now(),stage:0}}}
export function dueReviews(){const s=readSchedule();return storage.read().completed.filter(id=>s[id]&&s[id].stage<3&&Date.now()-s[id].at>=[1,3,7][s[id].stage]*86400000)}
export async function reviewed(id:string){if(sessionSnapshot().status==='signed-in'){await accountWrite('/me/review',{lessonId:id});return}const old=guestSchedule[id]??{at:Date.now(),stage:0};guestSchedule={...guestSchedule,[id]:{at:Date.now(),stage:Math.min(3,old.stage+1)}}}
export function HomeExtras(){const session=useSession();const {progress}=useProgress();const due=dueReviews();const resume=resumeLesson(progress);const next=resume?.id;const [intro,setIntro]=useState(true);return <section className="panel keep-learning"><h2>Keep learning</h2>{intro&&session.status==='guest'&&<div><Mascot expression="happy"/><p>Welcome! Start with Containers and Kubernetes, then follow the map and practice in the sandbox.</p></div>}<p>{session.partial||session.status==='loading'?'Checking your review schedule…':due.length?`${due.length} topics ready to review`:'No reviews due yet. Come back after your next lesson.'}</p>{resume&&session.status!=='loading'&&session.status!=='error'&&<p><strong>{resume.title}</strong> · Step {resume.position+1}/{resume.total} — {resume.stepTitle}</p>}<div className="review-actions"><AnimatedNavLink className="review-action" href={next?`/learn/${next}`:'/learn'} arrow="→" onNavigate={()=>setIntro(false)}>{resume&&resume.position>0?'Resume learning':'Continue learning'}</AnimatedNavLink><AnimatedNavLink className="review-action" href="/review" arrow="→">Review topics</AnimatedNavLink><AnimatedNavLink className="review-action" href="/library" arrow="→">Knowledge library</AnimatedNavLink><AnimatedNavLink className="review-action" href="/challenges" arrow="→">Troubleshooting challenges</AnimatedNavLink></div></section>}
