'use client';
import {useEffect,useRef} from 'react';
import {useReducedMotion} from 'framer-motion';
import {animateIndicator,animateRoute} from './spatial-animation';
/** One short highlight per observed update; hidden/reduced-motion views consume, never replay it. */
export function SpatialIndicator({token,visible,className}:{token:number;visible:boolean;className:string}){
 const el=useRef<HTMLSpanElement>(null),seen=useRef(token),reduced=useReducedMotion();
 useEffect(()=>{if(token===seen.current)return;seen.current=token;
  if(!token||!visible||reduced||window.matchMedia('(prefers-reduced-motion: reduce)').matches||!el.current||typeof el.current.animate!=='function')return;
  const a=animateIndicator(el.current);return()=>a?.cancel();
 },[token,visible,reduced]);
 return <span ref={el} className={className} data-spatial-indicator aria-hidden="true"/>;
}
/** Explicit educational trace. The moving dot stays inside its own fixed-width line. */
export function RouteTrace({token,visible,className}:{token:number;visible:boolean;className:string}){
 const el=useRef<HTMLSpanElement>(null),seen=useRef(token),reduced=useReducedMotion();
 useEffect(()=>{if(token===seen.current)return;seen.current=token;
  if(!token||!visible||reduced||window.matchMedia('(prefers-reduced-motion: reduce)').matches||!el.current||typeof el.current.animate!=='function')return;
  const a=animateRoute(el.current);return()=>a?.cancel();
 },[token,visible,reduced]);
 return <span className={className} aria-hidden="true"><span ref={el} data-spatial-route-dot/></span>;
}
