'use client';
import {api} from './api';
import {useEffect,useState} from 'react';
import {lessons} from '@kube/shared';
export type Progress={completed:string[];positions:Record<string,number>};
const empty=():Progress=>({completed:[],positions:{}});
export interface ProgressStore {read():Progress;write(value:Progress):boolean}
export const storage:ProgressStore={read(){try{const p=JSON.parse(localStorage.getItem('kubelearn.progress.v1')||'null');if(!p||!Array.isArray(p.completed)||!p.positions||typeof p.positions!=='object')return empty();return {completed:[...new Set<string>(p.completed.filter((id:unknown)=>lessons.some(l=>l.id===id&&l.steps.length)))],positions:Object.fromEntries(lessons.map(l=>[l.id,Number.isInteger(p.positions[l.id])?Math.max(0,Math.min(l.steps.length-1,p.positions[l.id])):0]))}}catch{return empty()}},write(value){try{localStorage.setItem('kubelearn.progress.v1',JSON.stringify(value));return true}catch{return false}}};
export const xpOf=(p:Progress)=>lessons.filter(l=>p.completed.includes(l.id)).reduce((n,l)=>n+l.xp,0);
export function useProgress(){const [progress,setProgress]=useState(empty);const [ready,setReady]=useState(false);const [warning,setWarning]=useState(false);useEffect(()=>{setProgress(storage.read());setReady(true)},[]);function save(next:Progress){setProgress(next);setWarning(!storage.write(next));void api('/me').then(()=>Promise.all(Object.entries(next.positions).filter(([id])=>lessons.some(l=>l.id===id&&l.steps.length)).map(([lessonId,position])=>api('/progress',{lessonId,position,complete:next.completed.includes(lessonId)})))).catch(e=>{if(!(e instanceof TypeError)&&e.message!=='Sign in required')setWarning(true)})}return {progress,ready,warning,save}}
