'use client';
import {useSyncExternalStore,useState} from 'react';
import {lessons,type Lesson} from '@kube/shared';
import {accountWrite,finishAccountLesson,saveAccountPosition,sessionSnapshot,useSession} from './session';
export type Progress={completed:string[];positions:Record<string,number>};
const empty:Progress={completed:[],positions:{}};
let guest=empty;const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
function guestSnapshot(){return guest}
export function profileProgress():Progress{const s=sessionSnapshot();if(s.status!=='signed-in')return guest;const rows=s.profile?.progress??[];return {completed:rows.filter(p=>p.completedAt&&lessons.some(l=>l.id===p.lessonId)).map(p=>p.lessonId),positions:Object.fromEntries(rows.filter(p=>lessons.some(l=>l.id===p.lessonId)).map(p=>[p.lessonId,p.position]))}}
export const storage={read:profileProgress,write(value:Progress){guest=value;listeners.forEach(fn=>fn());return true}};
export const xpOf=(p:Progress)=>lessons.filter(l=>p.completed.includes(l.id)).reduce((n,l)=>n+l.xp,0);
export function useProgress(){const session=useSession(),temporary=useSyncExternalStore(subscribe,guestSnapshot,()=>empty),[warning,setWarning]=useState(false);const progress=session.status==='signed-in'?profileProgress():temporary;const ready=session.status==='guest'||session.status==='signed-in'||session.status==='error';
 async function savePosition(lesson:Lesson,position:number):Promise<boolean>{
   if(session.status==='guest'){
     const old=guestSnapshot();storage.write({...old,positions:{...old.positions,[lesson.id]:position}});return true;
   }
   if(session.status==='signed-in'){
     try{await saveAccountPosition(lesson.id,position);return true}catch{return false}
   }
   return false;
 }
 async function saveLesson(lesson:Lesson,position:number,complete=false):Promise<{award:number}|false>{
   setWarning(false);
   if(session.status==='guest'){
     const old=guestSnapshot(), first=complete&&!old.completed.includes(lesson.id);
     storage.write({completed:first?[...old.completed,lesson.id]:old.completed,positions:{...old.positions,[lesson.id]:position}});
     return {award:first?lesson.xp:0};
   }
   if(session.status==='signed-in'){
     try{return complete?await finishAccountLesson(lesson.id,lesson.xp):await accountWrite<{award:number}>('/progress',{lessonId:lesson.id,position,complete})}catch{}
   }
   setWarning(true);return false;
 }
 return {progress,ready,warning,saveLesson,savePosition,canSave:session.status==='signed-in'||session.status==='guest'}}
