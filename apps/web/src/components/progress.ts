'use client';
import {useSyncExternalStore,useState} from 'react';
import {lessons} from '@kube/shared';
import {accountWrite,sessionSnapshot,useSession} from './session';
export type Progress={completed:string[];positions:Record<string,number>};
const empty:Progress={completed:[],positions:{}};
let guest=empty;const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
function guestSnapshot(){return guest}
export function profileProgress():Progress{const s=sessionSnapshot();if(s.status!=='signed-in')return guest;const rows=s.profile?.progress??[];return {completed:rows.filter(p=>p.completedAt&&lessons.some(l=>l.id===p.lessonId)).map(p=>p.lessonId),positions:Object.fromEntries(rows.filter(p=>lessons.some(l=>l.id===p.lessonId)).map(p=>[p.lessonId,p.position]))}}
export const storage={read:profileProgress,write(value:Progress){guest=value;listeners.forEach(fn=>fn());return true}};
export const xpOf=(p:Progress)=>lessons.filter(l=>p.completed.includes(l.id)).reduce((n,l)=>n+l.xp,0);
export function useProgress(){const session=useSession(),temporary=useSyncExternalStore(subscribe,guestSnapshot,()=>empty),[warning,setWarning]=useState(false);const progress=session.status==='signed-in'?profileProgress():temporary;const ready=session.status==='guest'||session.status==='signed-in'||session.status==='error';
 async function save(next:Progress){setWarning(false);if(session.status!=='signed-in'){if(session.status==='loading'||session.status==='error'){setWarning(true);return false}storage.write(next);return true}
 const old=profileProgress();const ids=new Set([...Object.keys(next.positions),...next.completed]);try{for(const lessonId of ids){const position=next.positions[lessonId]??0,complete=next.completed.includes(lessonId)&&!old.completed.includes(lessonId);if(complete||position!==(old.positions[lessonId]??0))await accountWrite('/progress',{lessonId,position,complete});}return true}catch{setWarning(true);return false}}
 return {progress,ready,warning,save}}
