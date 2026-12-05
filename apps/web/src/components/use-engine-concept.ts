'use client';
import {useEffect,useState} from 'react';
import {hasEngineConcept} from '../../../../integration/kubesim/concept-scope';
import type {EngineConceptResult} from '../../../../integration/kubesim/concept-simulation';

type State={key:string;result?:EngineConceptResult;error?:string};
export function useEngineConcept(id:string,values:string[],active=true){
 const supported=hasEngineConcept(id),key=JSON.stringify([id,values]);
 const [state,setState]=useState<State|null>(null),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!active||!hasEngineConcept(id))return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   void (async()=>{
    const [m,w]=await Promise.all([import('../../../../integration/kubesim/concept-simulation'),import('../../../../integration/kubesim/worker')]);
    if(controller.signal.aborted)return;
    const adapter=await w.workerAdapter(undefined,15000,controller.signal,m.conceptFixture(id));
    try{
     const result=await m.evaluateEngineConcept(adapter,id,values,controller.signal);
     if(!controller.signal.aborted)setState({key,result});
    }finally{await adapter.dispose()}
   })().catch(e=>{if(!controller.signal.aborted)setState({key,error:e instanceof Error?e.message:String(e)})});
  },150);
  return()=>{clearTimeout(timer);controller.abort()};
 },[id,values,key,retry,active]);
 const current=state?.key===key?state:null;
 return {supported,result:current?.result,error:current?.error,retry:()=>{setState(null);setRetry(n=>n+1)}};
}
