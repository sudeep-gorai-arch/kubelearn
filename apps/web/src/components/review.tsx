'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {storage} from './progress';
import {Mascot} from './ui';
const key='kubelearn.review.v1';
type Schedule=Record<string,{at:number;stage:number}>;
export function readSchedule():Schedule{try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}}
export function schedule(id:string){try{const s=readSchedule();if(!s[id]){s[id]={at:Date.now(),stage:0};localStorage.setItem(key,JSON.stringify(s))}}catch{}}
export function dueReviews(){const s=readSchedule();return storage.read().completed.filter(id=>!s[id]||s[id].stage<3&&Date.now()-s[id].at>=[1,3,7][s[id].stage]*86400000)}
export function reviewed(id:string){try{const s=readSchedule();const old=s[id]??{at:Date.now(),stage:0};s[id]={at:old.at,stage:Math.min(3,old.stage+1)};localStorage.setItem(key,JSON.stringify(s))}catch{}}
export function HomeExtras(){const [due,setDue]=useState<string[]>([]);const [intro,setIntro]=useState(false);const [sound,setSound]=useState(false);useEffect(()=>{setDue(dueReviews());try{setIntro(!localStorage.getItem('kubelearn.onboarded'));setSound(localStorage.getItem('kubelearn.sound')==='on')}catch{}},[]);return <section className="panel keep-learning"><h2>Keep learning</h2>{intro&&<div><Mascot expression="happy"/><p>Welcome! Start with Pods, then follow the map and practice in the sandbox.</p><button className="review-action" onClick={()=>{setIntro(false);try{localStorage.setItem('kubelearn.onboarded','yes')}catch{}}}>Let&apos;s go</button></div>}<p>{due.length?`${due.length} topics ready to review`:'No reviews due yet. Come back after your next lesson.'}</p><div className="review-actions"><Link className="review-action" href="/review">Review topics →</Link><Link className="review-action" href="/challenges">Troubleshooting challenges →</Link></div><label><input type="checkbox" checked={sound} onChange={e=>{setSound(e.target.checked);try{localStorage.setItem('kubelearn.sound',e.target.checked?'on':'off')}catch{}}}/> Sound effects</label></section>}
