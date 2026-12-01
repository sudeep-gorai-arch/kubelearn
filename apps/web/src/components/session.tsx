'use client';
import {useEffect,useSyncExternalStore} from 'react';
import {usePathname} from 'next/navigation';
import {createWriteQueue} from './write-queue';
import {api} from './api';
import {applyConfirmedCompletion} from './completion-cache';
import {loadDashboard,type DashboardSnapshot} from './dashboard-data';
export type LessonProgress={lessonId:string;position:number;completedAt:string|null;xp:number};
export type Score={challengeId:string;stars:number;commands:number;hints:number};
export type Profile={id:string;email:string;name?:string|null;picture?:string|null;xp:number;level:number;optIn:boolean;learningMode?:'guided'|'visual';progress:LessonProgress[];badges:{badgeId:string;badge:{title:string}}[];streak?:{count:number}|null;challengeScores?:Score[];reviews?:{lessonId:string;stage:number;reviewedAt:string}[];playground?:{commands:number;successful:number}|null;_count?:{attempts:number};correctAttempts?:number};
type Session={status:'loading'|'guest'|'signed-in'|'error';profile:Profile|null;dashboard?:DashboardSnapshot;partial?:boolean;refreshError?:boolean};
const initial:Session={status:'loading',profile:null};let current=initial;
const listeners=new Set<()=>void>();let fetching:Promise<void>|undefined;let fetchScope:'core'|'full'|undefined;let generation=0;let profileRevision=0;
function emit(next:Session){current=next;listeners.forEach(fn=>fn())}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
export function sessionSnapshot(){return current}
export function useSession(){return useSyncExternalStore(subscribe,sessionSnapshot,()=>initial)}
// Core reads still authenticate against the database. They omit practice,
 // badge and quiz-count queries, which learning routes do not need.
export function learningRoute(path:string){return path==='/learn'||path.startsWith('/learn/')||path==='/playground'||path==='/library'}
export function refreshSession(scope:'core'|'full'='full'):Promise<void>{
 if(fetching)return scope==='full'&&fetchScope==='core'?fetching.then(()=>refreshSession('full')):fetching;
 if(scope==='core'&&current.status==='signed-in'&&!current.partial)scope='full';
 const epoch=generation,revision=profileRevision;
 const valid=()=>epoch===generation&&revision===profileRevision;
 const progressive=scope==='full'&&typeof window!=='undefined'&&window.location.pathname.replace(/\/$/,'')==='/profile'&&(current.status!=='signed-in'||current.partial);
 fetchScope=scope;
 fetching=(async()=>{
  if(current.status==='error'&&valid())emit(initial);
  try{
   let profile:Profile;
   if(scope==='core'){
    try{
     const core=await api<Omit<Profile,'badges'>>('/me/dashboard/core');
     if(valid())emit({status:'signed-in',profile:{...core,badges:[]},partial:true});
     return;
    }catch(e){if((e as {status?:number})?.status!==404)throw e;profile=await api<Profile>('/me')}
   }else if(progressive){
    try{
     profile=await loadDashboard(api,dashboard=>{
      if(!valid())return;
      if(current.status==='signed-in'&&current.profile?.id!==dashboard.data.id){emit({status:'loading',profile:null,dashboard});return}
      if(current.status==='signed-in')emit({status:'signed-in',profile:dashboard.data,dashboard,partial:true});
      else emit({status:'loading',profile:null,dashboard});
     });
    }catch(e){
     if((e as {status?:number})?.status!==404)throw e;
     profile=await api<Profile>('/me');
    }
   }else profile=await api<Profile>('/me');
   if(valid())emit({status:'signed-in',profile});
  }catch(e){
   if(!valid())return;
   const message=e instanceof Error?e.message:'';
   if((e as {status?:number})?.status===401||message==='Sign in required'||message==='Refresh required'||message==='Refresh expired')emit({status:'guest',profile:null});
   else if(message==='Session changed')emit({status:'error',profile:null});
   else if(current.status!=='signed-in')emit({status:'error',profile:null,dashboard:current.dashboard});
   else emit({...current,refreshError:true});
  }finally{fetching=undefined;fetchScope=undefined}
 })().then(async()=>{
   // A successful write invalidates older reads. If it raced a full profile
   // load, reconcile again rather than leaving partially loaded cards stuck.
   if(scope==='full'&&epoch===generation&&revision!==profileRevision&&current.status==='signed-in')await refreshSession('full');
 });return fetching
}
export function SessionBootstrap(){
 const pathname=usePathname();
 useEffect(()=>{
  const scope=learningRoute(pathname)?'core':'full';
  // Keep a valid cached profile during same-session navigation.
  if(current.status==='loading'||current.status==='error'||(current.partial&&scope==='full'))void refreshSession(scope);
  const onFocus=()=>{void refreshSession(scope)};
  window.addEventListener('focus',onFocus);
  return()=>window.removeEventListener('focus',onFocus);
 },[pathname]);return null
}
const queue=createWriteQueue();
export function accountWrite<T=unknown>(path:string,body:unknown,refresh=true,onSaved?:(result:T)=>void,coalesceKey?:string):Promise<T>{const id=current.profile?.id,epoch=generation;if(current.status!=='signed-in'||!id)return Promise.reject(Error('Sign in required'));return queue.enqueue(async()=>{if(current.profile?.id!==id||epoch!==generation)throw Error('Session changed');const result=await api<T>(path,body);if(epoch!==generation||current.profile?.id!==id)throw Error('Session changed');onSaved?.(result);if(refresh&&epoch===generation)await refreshSession();return result},coalesceKey?epoch+':'+id+':'+coalesceKey:undefined)}
export function saveLearningMode(learningMode:'guided'|'visual'){
 return accountWrite<{learningMode:'guided'|'visual'}>('/me/learning-mode',{learningMode},false,result=>{
   const profile=current.profile;if(!profile)return;
   profileRevision++;emit({...current,profile:{...profile,learningMode:result.learningMode}});
 });
}
// A position-only write does not change XP, badges or quiz attempts.
export function saveAccountPosition(lessonId:string,position:number){
 return accountWrite<{award:number}>('/progress',{lessonId,position,complete:false},false,()=>{
   const profile=current.profile;if(!profile)return;
   const previous=profile.progress.find(p=>p.lessonId===lessonId);
   const updated:LessonProgress=previous?{...previous,position}:{lessonId,position,completedAt:null,xp:0};
   profileRevision++;
   emit({...current,profile:{...profile,progress:[...profile.progress.filter(p=>p.lessonId!==lessonId),updated]}});
 },'position:'+lessonId);
}
// Completion is authoritative only after /progress returns successfully.
// Reconcile the full profile (badges, streak, reviews and other devices) off the
// UI's critical path. Wait for a possibly stale in-flight read before refreshing.
export function finishAccountLesson(lessonId:string,xp:number){
 const id=current.profile?.id,epoch=generation;
 return accountWrite<{award:number}>('/progress',{lessonId,position:0,complete:true},false,result=>{
   const profile=current.profile;if(!profile)return;
   profileRevision++;
   emit({...current,profile:applyConfirmedCompletion(profile,lessonId,xp,result.award,new Date().toISOString())});
 }).then(result=>{
   void (async()=>{if(fetching)await fetching;if(epoch===generation&&current.profile?.id===id)await refreshSession()})();
   return result;
 });
}
export async function accountAction(action:'logout'|'reset'|'delete'){
 const id=current.profile?.id,epoch=generation;
 if(current.status!=='signed-in'||!id)throw Error('Sign in required');
 await queue.enqueue(async()=>{if(epoch!==generation||current.profile?.id!==id)throw Error('Session changed');await api(action==='logout'?'/auth/logout':'/me/'+action,action==='logout'?{}:{confirm:action==='reset'?'RESET':'DELETE'});
 generation++;emit(action==='reset'?{status:'loading',profile:null}:{status:'guest',profile:null});
 // Remove legacy browser-only activity, which is not safe to attribute to a particular account.
 for(const k of ['kubelearn.progress.v1','kubelearn.review.v1','kubelearn.challenges.scores.v1'])try{localStorage.removeItem(k)}catch{}
 window.location.assign(new URL(action==='reset'?'/profile':'/',window.location.origin).href);
 });
}
