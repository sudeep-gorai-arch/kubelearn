'use client';
import {motion} from 'framer-motion';
import {useSyncExternalStore} from 'react';
const query='(prefers-reduced-motion: reduce)';
function watchMotion(notify:()=>void){
 const media=window.matchMedia(query);
 media.addEventListener('change',notify);
 return ()=>media.removeEventListener('change',notify);
}
const prefersReduced=()=>window.matchMedia(query).matches;
const staticDiagram=()=>true;
export function Cluster(){const reduced=useSyncExternalStore(watchMotion,prefersReduced,staticDiagram);const nodes=[{x:30,y:150},{x:270,y:150},{x:150,y:280}];return <svg viewBox="0 0 420 380" role="img" aria-label="Kubernetes control plane connected to three worker nodes containing pods"><defs><linearGradient id="node" x2="1" y2="1"><stop stopColor="#2A9D8F"/><stop offset="1" stopColor="#2A9D8F"/></linearGradient></defs>{nodes.map((n,i)=>{const d=`M210 90 Q${n.x+60} 105 ${n.x+60} ${n.y}`;return <g key={i}><path d={d} fill="none" stroke="#2a9d8f" strokeDasharray="5 7" strokeWidth="2"/>{!reduced&&<circle r="4" fill="#2a9d8f"><animateMotion dur={`${3+i}s`} repeatCount="indefinite" path={d}/></circle>}</g>})}<rect x="142" y="25" width="136" height="65" rx="18" fill="#264653"/><text x="210" y="64" textAnchor="middle" fill="#F4EDE4" fontSize="13">Control plane</text>{nodes.map((n,i)=><motion.g key={i} animate={reduced?{}:{y:[0,-5,0]}} transition={{duration:4+i,repeat:Infinity}}><rect x={n.x} y={n.y} width="120" height="75" rx="16" fill="rgb(var(--panel))" stroke="#2a9d8f" strokeWidth="2"/><text x={n.x+60} y={n.y+19} textAnchor="middle" fill="currentColor" fontSize="11">Worker {i+1}</text>{[0,1,2].map(j=><motion.rect key={j} x={n.x+12+j*34} y={n.y+30} width="27" height="29" rx="7" fill="url(#node)" animate={reduced?{}:{y:[0,-3,0]}} transition={{duration:2+j,repeat:Infinity}}/>)}</motion.g>)}</svg>}
