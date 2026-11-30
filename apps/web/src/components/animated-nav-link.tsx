'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,type MouseEvent,type ReactNode} from 'react';

const NS='http://www.w3.org/2000/svg';
let cancelFlight:(()=>void)|undefined;
function createFlight(start:{x:number;y:number},end:{x:number;y:number}){
 const dx=end.x-start.x,dy=end.y-start.y,distance=Math.hypot(dx,dy);
 const ux=distance>1?dx/distance:0,uy=distance>1?dy/distance:-1;
 const nx=-uy,ny=ux;
 // Small variations make each flight feel hand-drawn, rather than replaying a fixed circle.
 const phase=(Math.random()-.5)*.8,loopStart=.19+Math.random()*.07,loopEnd=.72+Math.random()*.08;
 const radius=Math.min(52,distance*(.135+Math.random()*.035));
 const wave=Math.min(38,distance*(.085+Math.random()*.035));
 const preferred=Math.random()<.5?-1:1;
 function sample(side:number,size:number){
  return Array.from({length:65},(_,i)=>{
   const t=i/64;
   const q=Math.max(0,Math.min(1,(t-loopStart)/(loopEnd-loopStart)));
   const theta=2*Math.PI*q*q*(3-2*q);
   const envelope=Math.sin(Math.PI*t);
   // An asymmetric curl drifts forward along an S-shaped baseline.
   const along=distance*t+size*radius*Math.sin(theta)*(1+.13*Math.sin(theta));
   const across=side*size*(wave*envelope*Math.sin(2.5*Math.PI*t+phase)+radius*(1-Math.cos(theta))*(.88+.12*Math.sin(theta)));
   return {x:start.x+ux*along+nx*across,y:start.y+uy*along+ny*across};
  });
 }
 const penalty=(points:{x:number;y:number}[])=>points.slice(1,-1).reduce((sum,p)=>sum+Math.max(0,24-p.x)+Math.max(0,p.x-window.innerWidth+24)+Math.max(0,24-p.y)+Math.max(0,p.y-window.innerHeight+24),0);
 let points=sample(preferred,1),best=penalty(points);
 for(const size of [1,.8,.6,.4])for(const side of [preferred,-preferred]){
  const candidate=sample(side,size),score=penalty(candidate)+(1-size)*12;
  if(score<best){points=candidate;best=score}
 }
 // Interpolate the sampled curve with continuous tangents.
 const xy=(p:{x:number;y:number})=>p.x.toFixed(2)+' '+p.y.toFixed(2);
 let d='M '+xy(points[0]);
 for(let i=0;i<points.length-1;i++){
  const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],e=points[Math.min(points.length-1,i+2)];
  const control1={x:b.x+(c.x-a.x)/6,y:b.y+(c.y-a.y)/6};
  const control2={x:c.x-(e.x-b.x)/6,y:c.y-(e.y-b.y)/6};
  d+=' C '+xy(control1)+' '+xy(control2)+' '+xy(c);
 }
 const overlay=document.createElementNS(NS,'svg');overlay.classList.add('nav-plane-overlay');overlay.setAttribute('aria-hidden','true');overlay.setAttribute('viewBox',`0 0 ${window.innerWidth} ${window.innerHeight}`);
 const route=document.createElementNS(NS,'path');route.setAttribute('d',d);route.setAttribute('fill','none');route.setAttribute('stroke','none');
 const trail=document.createElementNS(NS,'polyline');trail.setAttribute('class','nav-plane-trail');
 const plane=document.createElementNS(NS,'g');plane.setAttribute('class','nav-paper-plane');
 // The pointed right-facing plane uses folded faces for a dimensional appearance.
 const faces=[['-22,-15 23,0 -22,15 -10,0','#E76F51'],['-22,-15 23,0 -10,0','#F7A18B'],['-10,0 23,0 -17,9 -13,3','#B54B37'],['-10,0 23,0 -22,15','#E76F51']];
 for(const [points,fill] of faces){const face=document.createElementNS(NS,'polygon');face.setAttribute('points',points);face.setAttribute('fill',fill);plane.appendChild(face)}
 overlay.append(route,trail,plane);document.body.appendChild(overlay);
 return {overlay,route,trail,plane,distance}
}
export function AnimatedNavLink({href,className,children,arrow='↗',onNavigate}:{href:string;className?:string;children:ReactNode;arrow?:string;onNavigate?:()=>void}){
 const router=useRouter();const cleanup=useRef<(()=>void)|undefined>(undefined);
 useEffect(()=>()=>cleanup.current?.(),[]);
 function handleClick(e:MouseEvent<HTMLAnchorElement>){
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  onNavigate?.();
  const source=e.currentTarget,icon=source.querySelector<HTMLElement>('.nav-launch-arrow');
  const section='/'+href.split('/')[1];const candidate=Array.from(document.querySelectorAll<HTMLElement>('[data-nav-target]')).find(el=>el.dataset.navTarget===section);
  if(!icon||!candidate||window.matchMedia('(prefers-reduced-motion: reduce)').matches||e.detail===0)return;
  const target:HTMLElement=candidate;
  const a=icon.getBoundingClientRect(),b=target.getBoundingClientRect(),nav=target.closest('nav')?.getBoundingClientRect();
  if(!nav||b.left<nav.left||b.right>nav.right||b.bottom<0||b.top>window.innerHeight||a.width===0)return;
  e.preventDefault();cancelFlight?.();
  let cancelled=false,frame=0,flash:Animation|undefined,overlay:SVGSVGElement|undefined;
  const clear=()=>{cancelled=true;cancelAnimationFrame(frame);flash?.cancel();overlay?.remove();source.classList.remove('nav-launching');target.classList.remove('nav-incoming');if(cancelFlight===clear)cancelFlight=undefined;cleanup.current=undefined;window.removeEventListener('resize',finish);window.removeEventListener('scroll',finish,true)};
  const finish=()=>{if(cancelled)return;clear();router.push(href)};
  cancelFlight=clear;cleanup.current=clear;
  try{
   const start={x:a.left+a.width/2,y:a.top+a.height/2},end={x:b.left+b.width/2,y:b.top+b.height/2};
   const visual=createFlight(start,end);overlay=visual.overlay;
   const {route,trail,plane}=visual,length=route.getTotalLength(),duration=visual.distance>450?420:330,windup=90;
   if(length<=0){finish();return}
   source.classList.add('nav-launching');
   window.addEventListener('resize',finish);window.addEventListener('scroll',finish,true);
   let origin:number|undefined;
   const samples=Array.from({length:121},(_,i)=>{const p=route.getPointAtLength(length*i/120);return p.x.toFixed(1)+','+p.y.toFixed(1)});
   function tick(now:number){
    if(cancelled)return;try{if(origin===undefined)origin=now;
    const elapsed=now-origin;
    if(elapsed<windup){const t=elapsed/windup,first=route.getPointAtLength(Math.min(length,5)),angle=Math.atan2(first.y-start.y,first.x-start.x)*180/Math.PI;plane.setAttribute('transform',`translate(${start.x-9*Math.sin(Math.PI*t)} ${start.y+5*Math.sin(Math.PI*t)}) rotate(${angle}) scale(${.72+.13*t})`);frame=requestAnimationFrame(tick);return}
    const t=Math.min(1,(elapsed-windup)/duration),progress=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
    const pos=route.getPointAtLength(progress*length),ahead=route.getPointAtLength(Math.min(length,progress*length+2)),behind=route.getPointAtLength(Math.max(0,progress*length-2));
    const angle=Math.atan2(ahead.y-behind.y,ahead.x-behind.x)*180/Math.PI;
    const scale=.85+.23*Math.sin(Math.PI*t)-.28*Math.pow(t,6);
    plane.setAttribute('transform',`translate(${pos.x} ${pos.y}) rotate(${angle}) scale(${scale})`);
    const count=Math.floor(progress*120);trail.setAttribute('points',[...samples.slice(0,count+1),pos.x.toFixed(1)+','+pos.y.toFixed(1)].join(' '));
    if(t<1){frame=requestAnimationFrame(tick);return}
    overlay?.remove();target.classList.add('nav-incoming');
    if(typeof target.animate!=='function'){finish();return}
    flash=target.animate([{transform:'scale(1)'},{transform:'scale(1.08)'},{transform:'scale(1)'}],{duration:80,easing:'ease-out'});
    void flash.finished.then(finish).catch(()=>{if(!cancelled)finish()});
   }catch{finish()}}
   frame=requestAnimationFrame(tick);
  }catch{finish()}
 }
 return <Link href={href} className={className} onClick={handleClick}>{children} <span className="nav-launch-arrow" aria-hidden="true">{arrow}</span></Link>
}
