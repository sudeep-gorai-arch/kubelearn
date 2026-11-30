'use client';
import {lessons} from '@kube/shared';
import {AnimatedNavLink} from './animated-nav-link';
import {useEffect,useState} from 'react';
import {storage} from './progress';
import {Mascot} from './ui';
const key='kubelearn.review.v1';
type Schedule=Record<string,{at:number;stage:number}>;
export function readSchedule():Schedule{try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}}
export function schedule(id:string){try{const s=readSchedule();if(!s[id]){s[id]={at:Date.now(),stage:0};localStorage.setItem(key,JSON.stringify(s))}}catch{}}
export function dueReviews(){const s=readSchedule();return storage.read().completed.filter(id=>!s[id]||s[id].stage<3&&Date.now()-s[id].at>=[1,3,7][s[id].stage]*86400000)}
export function reviewed(id:string){try{const s=readSchedule();const old=s[id]??{at:Date.now(),stage:0};s[id]={at:old.at,stage:Math.min(3,old.stage+1)};localStorage.setItem(key,JSON.stringify(s))}catch{}}
export function HomeExtras(){const [due,setDue]=useState<string[]>([]);const [next,setNext]=useState<string|null>(null);const [intro,setIntro]=useState(false);useEffect(()=>{setDue(dueReviews());const progress=storage.read();setNext(lessons.find(l=>!progress.completed.includes(l.id))?.id??null);try{setIntro(!localStorage.getItem('kubelearn.onboarded'))}catch{}},[]);return <section className="panel keep-learning"><h2>Keep learning</h2>{intro&&<div><Mascot expression="happy"/><p>Welcome! Start with Containers and Kubernetes, then follow the map and practice in the sandbox.</p></div>}<p>{due.length?`${due.length} topics ready to review`:'No reviews due yet. Come back after your next lesson.'}</p><div className="review-actions"><AnimatedNavLink className="review-action" href={next?`/learn/${next}`:'/learn'} arrow="→" onNavigate={()=>{setIntro(false);try{localStorage.setItem('kubelearn.onboarded','yes')}catch{}}}>Continue learning</AnimatedNavLink><AnimatedNavLink className="review-action" href="/review" arrow="→">Review topics</AnimatedNavLink><AnimatedNavLink className="review-action" href="/challenges" arrow="→">Troubleshooting challenges</AnimatedNavLink></div></section>}
