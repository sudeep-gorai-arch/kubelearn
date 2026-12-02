'use client';
import {resumeLesson} from '@kube/shared';
import {AnimatedNavLink} from './animated-nav-link';
import {useState} from 'react';
import {useProgress} from './progress';
import {useSession} from './session';
import {Mascot} from './ui';
import {dueReviews} from './review-schedule';
export {dueReviews,reviewed,schedule} from './review-schedule';
export function HomeExtras(){const session=useSession();const {progress}=useProgress();const due=dueReviews();const resume=resumeLesson(progress);const next=resume?.id;const [intro,setIntro]=useState(true);return <section className="panel keep-learning"><h2>Keep learning</h2>{intro&&session.status==='guest'&&<div><Mascot expression="happy"/><p>Welcome! Start with Containers and Kubernetes, then follow the map and practice in the sandbox.</p></div>}<p>{session.partial||session.status==='loading'?'Checking your review schedule…':due.length?`${due.length} topics ready to review`:'No reviews due yet. Come back after your next lesson.'}</p>{resume&&session.status!=='loading'&&session.status!=='error'&&<p><strong>{resume.title}</strong> · Step {resume.position+1}/{resume.total} — {resume.stepTitle}</p>}<div className="review-actions"><AnimatedNavLink className="review-action" href={next?`/learn/${next}`:'/learn'} arrow="→" onNavigate={()=>setIntro(false)}>{resume&&resume.position>0?'Resume learning':'Continue learning'}</AnimatedNavLink><AnimatedNavLink className="review-action" href="/review" arrow="→">Review topics</AnimatedNavLink><AnimatedNavLink className="review-action" href="/library" arrow="→">Knowledge library</AnimatedNavLink><AnimatedNavLink className="review-action" href="/challenges" arrow="→">Troubleshooting challenges</AnimatedNavLink></div></section>}
