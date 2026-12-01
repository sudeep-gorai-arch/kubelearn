'use client';
import {useEffect,useState} from 'react';
import {apiBase} from './api';
type Status='checking'|'ready'|'degraded'|'offline';
export function ConnectionHeartbeat(){
 const [status,setStatus]=useState<Status>('checking');
 useEffect(()=>{
  const base=process.env.NEXT_PUBLIC_API_URL?'/api/kubelearn':apiBase;
  let stopped=false,active:AbortController|undefined,last=0;
  async function check(){
   if(stopped||document.visibilityState!=='visible'||!navigator.onLine||!base||active||Date.now()-last<55000)return;
   last=Date.now();const controller=new AbortController();active=controller;
   const timeout=setTimeout(()=>controller.abort(),25000);
   try{
    const response=await fetch(base+'/ready',{cache:'no-store',credentials:'omit',signal:controller.signal});
    const data=await response.json();
    if(!stopped&&!controller.signal.aborted)setStatus(response.ok&&data.database==='up'?'ready':data.backend==='up'?'degraded':'offline');
   }catch{if(!stopped&&document.visibilityState==='visible')setStatus('offline')}
   finally{clearTimeout(timeout);if(active===controller)active=undefined}
  }
  const resume=()=>{if(document.visibilityState==='visible')void check();else active?.abort()};
  const online=()=>{last=0;void check()};
  const offline=()=>{active?.abort();setStatus('offline')};
  void check();const interval=setInterval(()=>void check(),60000);
  document.addEventListener('visibilitychange',resume);window.addEventListener('online',online);window.addEventListener('offline',offline);
  return()=>{stopped=true;clearInterval(interval);active?.abort();document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',online);window.removeEventListener('offline',offline)};
 },[]);
 return <span className="connection-heartbeat" data-state={status} role="status"><i aria-hidden="true"/>{status==='ready'?'Backend & database online':status==='degraded'?'Database temporarily unavailable':status==='offline'?'Connection waking up or unavailable':'Checking service connection…'}</span>
}
