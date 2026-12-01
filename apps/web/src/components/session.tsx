'use client';
import {useEffect,useSyncExternalStore} from 'react';
import {api} from './api';
import {applyConfirmedCompletion} from './completion-cache';
import {loadDashboard,type DashboardSnapshot} from './dashboard-data';
export type LessonProgress={lessonId:string;position:number;completedAt:string|null;xp:number};
export type Score={challengeId:string;stars:number;commands:number;hints:number};
export type Profile={id:string;email:string;name?:string|null;picture?:string|null;xp:number;level:number;optIn:boolean;learningMode?:'guided'|'visual';progress:LessonProgress[];badges:{badgeId:string;badge:{title:string}}[];streak?:{count:number}|null;challengeScores?:Score[];reviews?:{lessonId:string;stage:number;reviewedAt:string}[];playground?:{commands:number;successful:number}|null;_count?:{attempts:number};correctAttempts?:number};
type Session={status:'loading'|'guest'|'signed-in'|'error';profile:Profile|null;dashboard?:DashboardSnapshot};
const initial:Session={status:'loading',profile:null};let current=initial;
const listeners=new Set<()=>void>();let fetching:Promise<void>|undefined;let generation=0;let profileRevision=0;
function emit(next:Session){current=next;listeners.forEach(fn=>fn())}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
export function sessionSnapshot(){return current}
export function useSession(){return useSyncExternalStore(subscribe,sessionSnapshot,()=>initial)}
export function refreshSession(){
 if(fetching)return fetching;
 const epoch=generation,revision=profileRevision;
 const valid=()=>epoch===generation&&revision===profileRevision;
 // Only a cold profile load needs progressive sections. A cached signed-in
 // profile stays visible while the usual full refresh runs.
 const progressive=typeof window!=='undefined'&&window.location.pathname.replace(/\/$/,'')==='/profile'&&current.status!=='signed-in';
 fetching=(async()=>{
  if(progressive&&current.status==='error'&&valid())emit(initial);
  try{
   let profile:Profile;
   if(progressive){
    try{
     profile=await loadDashboard(api,dashboard=>{if(valid())emit({status:'loading',profile:null,dashboard})});
    }catch(e){
     // Older backend deployments don't have sectional endpoints yet.
     if((e as {status?:number})?.status!==404)throw e;
     if(valid())emit(initial);
     profile=await api<Profile>('/me');
    }
   }else profile=await api<Profile>('/me');
   if(valid())emit({status:'signed-in',profile});
  }catch(e){
   if(!valid())return;
   const message=e instanceof Error?e.message:'';
   if((e as {status?:number})?.status===401||message==='Sign in required'||message==='Refresh required'||message==='Refresh expired')emit({status:'guest',profile:null});
   else if(current.status!=='signed-in')emit({status:'error',profile:null,dashboard:message==='Session changed'?undefined:current.dashboard});
  }finally{fetching=undefined}
 })();return fetching
}
export function SessionBootstrap(){useEffect(()=>{void refreshSession();const onFocus=()=>{void refreshSession()};window.addEventListener('focus',onFocus);return()=>window.removeEventListener('focus',onFocus)},[]);return null}
let queue:Promise<unknown>=Promise.resolve();
export function accountWrite<T=unknown>(path:string,body:unknown,refresh=true,onSaved?:(result:T)=>void):Promise<T>{const id=current.profile?.id,epoch=generation;if(current.status!=='signed-in'||!id)return Promise.reject(Error('Sign in required'));const work=queue.catch(()=>{}).then(async()=>{if(current.profile?.id!==id||epoch!==generation)throw Error('Session changed');const result=await api<T>(path,body);if(epoch!==generation||current.profile?.id!==id)throw Error('Session changed');onSaved?.(result);if(refresh&&epoch===generation)await refreshSession();return result});queue=work;return work}
// A position-only write does not change XP, badges or quiz attempts.
export function saveAccountPosition(lessonId:string,position:number){
 return accountWrite<{award:number}>('/progress',{lessonId,position,complete:false},false,()=>{
   const profile=current.profile;if(!profile)return;
   const previous=profile.progress.find(p=>p.lessonId===lessonId);
   const updated:LessonProgress=previous?{...previous,position}:{lessonId,position,completedAt:null,xp:0};
   profileRevision++;
   emit({status:'signed-in',profile:{...profile,progress:[...profile.progress.filter(p=>p.lessonId!==lessonId),updated]}});
 });
}
// Completion is authoritative only after /progress returns successfully.
// Reconcile the full profile (badges, streak, reviews and other devices) off the
// UI's critical path. Wait for a possibly stale in-flight read before refreshing.
export function finishAccountLesson(lessonId:string,xp:number){
 const id=current.profile?.id,epoch=generation;
 return accountWrite<{award:number}>('/progress',{lessonId,position:0,complete:true},false,result=>{
   const profile=current.profile;if(!profile)return;
   profileRevision++;
   emit({status:'signed-in',profile:applyConfirmedCompletion(profile,lessonId,xp,result.award,new Date().toISOString())});
 }).then(result=>{
   void (async()=>{if(fetching)await fetching;if(epoch===generation&&current.profile?.id===id)await refreshSession()})();
   return result;
 });
}
export async function accountAction(action:'logout'|'reset'|'delete'){
 await queue.catch(()=>{});await api(action==='logout'?'/auth/logout':'/me/'+action,action==='logout'?{}:{confirm:action==='reset'?'RESET':'DELETE'});
 generation++;emit(action==='reset'?{status:'loading',profile:null}:{status:'guest',profile:null});
 // Remove legacy browser-only activity, which is not safe to attribute to a particular account.
 for(const k of ['kubelearn.progress.v1','kubelearn.review.v1','kubelearn.challenges.scores.v1'])try{localStorage.removeItem(k)}catch{}
 window.location.assign(new URL(action==='reset'?'/profile':'/',window.location.origin).href);
}
