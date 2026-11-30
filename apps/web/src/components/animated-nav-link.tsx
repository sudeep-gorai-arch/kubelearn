'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,type MouseEvent,type ReactNode} from 'react';

let cancelFlight:(()=>void)|undefined;
export function AnimatedNavLink({href,className,children,arrow='↗',onNavigate}:{href:string;className?:string;children:ReactNode;arrow?:string;onNavigate?:()=>void}){
 const router=useRouter();const cleanup=useRef<(()=>void)|undefined>(undefined);
 useEffect(()=>()=>cleanup.current?.(),[]);
 function handleClick(e:MouseEvent<HTMLAnchorElement>){
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  onNavigate?.();
  const source=e.currentTarget;const icon=source.querySelector<HTMLElement>('.nav-launch-arrow');
  const section='/'+href.split('/')[1];const target=Array.from(document.querySelectorAll<HTMLElement>('[data-nav-target]')).find(el=>el.dataset.navTarget===section);
  if(!icon||!target||!icon.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches||e.detail===0)return;
  const a=icon.getBoundingClientRect(),b=target.getBoundingClientRect(),nav=target.closest('nav')?.getBoundingClientRect();
  if(!nav||b.left<nav.left||b.right>nav.right||b.bottom<0||b.top>window.innerHeight||a.width===0)return;
  e.preventDefault();cancelFlight?.();
  const spark=document.createElement('span');spark.className='nav-flight-arrow';spark.setAttribute('aria-hidden','true');spark.textContent='➜';
  const x=a.left+a.width/2,y=a.top+a.height/2,dx=b.left+b.width/2-x,dy=b.top+b.height/2-y;
  spark.style.left=x+'px';spark.style.top=y+'px';document.body.appendChild(spark);
  source.classList.add('nav-launching');target.classList.add('nav-incoming');
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  let cancelled=false;let flight:Animation|undefined;let flash:Animation|undefined;
  const clear=()=>{cancelled=true;flight?.cancel();flash?.cancel();spark.remove();source.classList.remove('nav-launching');target.classList.remove('nav-incoming');if(cancelFlight===clear)cancelFlight=undefined;cleanup.current=undefined};
  cancelFlight=clear;cleanup.current=clear;
  try{
   flight=spark.animate([
    {transform:'translate(-50%,-50%) rotate(0deg) scale(.75)',opacity:1,offset:0},
    {transform:'translate(calc(-50% - 12px),calc(-50% + 5px)) rotate('+angle+'deg) scale(.85)',opacity:1,offset:.22},
    {transform:'translate(calc(-50% + '+(dx*.52)+'px),calc(-50% + '+(dy*.52-22)+'px)) rotate('+angle+'deg) scale(1.15)',opacity:1,offset:.62},
    {transform:'translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px)) rotate('+angle+'deg) scale(.55)',opacity:.2,offset:1}
   ],{duration:470,easing:'cubic-bezier(.45,.05,.25,1)',fill:'forwards'});
   void flight.finished.then(()=>{if(cancelled)return;spark.remove();flash=target.animate([{transform:'scale(1)'},{transform:'scale(1.07)'},{transform:'scale(1)'}],{duration:150,easing:'ease-out'});return flash.finished}).then(()=>{if(cancelled)return;clear();router.push(href)}).catch(()=>{if(!cancelled){clear();router.push(href)}});
  }catch{clear();router.push(href)}
 }
 return <Link href={href} className={className} onClick={handleClick}>{children} <span className="nav-launch-arrow" aria-hidden="true">{arrow}</span></Link>
}
