'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,type MouseEvent,type ReactNode} from 'react';

const NS='http://www.w3.org/2000/svg';
let cancelFlight:(()=>void)|undefined;
function createFlight(start:{x:number;y:number},end:{x:number;y:number}){
 const dx=end.x-start.x,dy=end.y-start.y,distance=Math.hypot(dx,dy);
 const ux=distance>1?dx/distance:0,uy=distance>1?dy/distance:-1;
 let nx=-uy,ny=ux;
 const cx=start.x+dx*.48,cy=start.y+dy*.48;
 const room=(x:number,y:number)=>Math.min(x,window.innerWidth-x,y,window.innerHeight-y);
 const radius=Math.max(16,Math.min(50,distance*.14,Math.max(16,room(cx,cy)/2.5)));
 if(room(cx+nx*radius*2,cy+ny*radius*2)<room(cx-nx*radius*2,cy-ny*radius*2)){nx=-nx;ny=-ny}
 const point=(u:number,v:number)=>`${(start.x+ux*u+nx*v).toFixed(2)} ${(start.y+uy*u+ny*v).toFixed(2)}`;
 const at=distance*.48,r=radius,k=r*.55228475;
 // Four cubic curves make a full loop with a continuous forward tangent.
 const d=`M ${point(0,0)} C ${point(distance*.16,-r*.3)} ${point(at-r,0)} ${point(at,0)}
 C ${point(at+k,0)} ${point(at+r,r-k)} ${point(at+r,r)}
 C ${point(at+r,r+k)} ${point(at+k,2*r)} ${point(at,2*r)}
 C ${point(at-k,2*r)} ${point(at-r,r+k)} ${point(at-r,r)}
 C ${point(at-r,r-k)} ${point(at-k,0)} ${point(at,0)}
 C ${point(at+distance*.14,0)} ${point(distance*.85,-r*.6)} ${point(distance,0)}`;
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
    if(elapsed<windup){const t=elapsed/windup,angle=Math.atan2(end.y-start.y,end.x-start.x)*180/Math.PI;plane.setAttribute('transform',`translate(${start.x-9*Math.sin(t*Math.PI/2)} ${start.y+5*Math.sin(t*Math.PI/2)}) rotate(${angle}) scale(${.72+.13*t})`);frame=requestAnimationFrame(tick);return}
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
