'use client';
import {useEffect,useLayoutEffect,useRef} from 'react';
import {AnimatedNavLink} from '../components/animated-nav-link';
import {HomeExtras} from '../components/review';
import {Cluster} from '../components/cluster';
import {HeroArt} from '../components/hero-art';

const features=[
  {number:'01',title:'Learn the fundamentals',body:'28 guided and visual lessons covering cluster architecture, Pods, workloads, networking, configuration and persistent storage.',href:'/learn',action:'Explore lessons',icon:'book'},
  {number:'02',title:'Practice in a cluster',body:'Execute kubectl commands and apply YAML in a KubeSim-powered cluster. Visualize scheduling, scaling, rollouts and self-healing in real time.',href:'/playground',action:'Open playground',icon:'terminal'},
  {number:'03',title:'Solve real scenarios',body:'Diagnose CrashLoopBackOff, ImagePullBackOff, failed rollouts and Service misconfigurations. Reinforce your skills with hands-on challenges and spaced review.',href:'/challenges',action:'Try challenges',icon:'layers'},
] as const;

function FeatureIcon({kind}:{kind:'book'|'terminal'|'layers'}){return <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind==='book'?<><path d="M16 7c-4-3-8-3-12-2v20c4-1 8-1 12 2 4-3 8-3 12-2V5c-4-1-8-1-12 2Z"/><path d="M16 7v20"/></>:kind==='terminal'?<><rect x="3" y="5" width="26" height="22" rx="4"/><path d="m8 12 5 4-5 4m9 0h7"/></>:<><path d="m16 3 13 8-13 8-13-8 13-8Zm-13 14 13 8 13-8M3 23l13 8 13-8"/></>}</svg>}
export default function Home(){const featureGrid=useRef<HTMLDivElement>(null),homeRef=useRef<HTMLElement>(null);
 // Measure the actual sticky header, including wrapped navigation and session changes.
 useLayoutEffect(()=>{const main=homeRef.current,nav=document.querySelector<HTMLElement>('.site-nav');if(!main||!nav)return;const measure=()=>main.style.setProperty('--home-nav-height',nav.getBoundingClientRect().height+'px');measure();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;observer?.observe(nav);window.addEventListener('resize',measure);return()=>{observer?.disconnect();window.removeEventListener('resize',measure)}},[]);
 useEffect(()=>{const grid=featureGrid.current;if(!grid||!('IntersectionObserver' in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const cards=Array.from(grid.querySelectorAll<HTMLElement>('.home-feature'));const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('feature-entered');observer.unobserve(entry.target)}}},{threshold:.18});for(const card of cards)observer.observe(card);return()=>observer.disconnect()},[]);return <main className="shell home" ref={homeRef}>
  <section className="hero home-hero" aria-labelledby="hero-heading">
    <div className="hero-copy"><p className="hero-eyebrow"><span/> THE CLOUD NATIVE LEARNING LAB</p><h1 id="hero-heading">Make<br className="hero-break"/> Kubernetes<br className="hero-break"/> <em>click.</em></h1><p className="hero-description">Learn the way engineers do. Explore real concepts, run simulated kubectl commands and build cloud-native confidence — one lesson at a time.</p><div className="hero-actions"><AnimatedNavLink className="primary hero-primary" href="/learn">Start learning</AnimatedNavLink><AnimatedNavLink className="outline-button hero-secondary" href="/playground" arrow="→">Try the playground</AnimatedNavLink></div></div>
    <HeroArt/>
  </section>
  <section className="features home-features" id="features"><div className="section-intro"><div><h2>Big concepts.<br/>Small steps.</h2></div></div><div className="home-feature-grid" ref={featureGrid}>{features.map(f=><article className="home-feature panel" key={f.href}><div className="feature-top"><FeatureIcon kind={f.icon}/><span>{f.number}</span></div><h3>{f.title}</h3><p>{f.body}</p><AnimatedNavLink href={f.href} className="feature-link">{f.action}</AnimatedNavLink></article>)}</div></section>
  <section className="home-lab"><div className="home-lab-copy"><h2>See how a cluster works.</h2><div className="home-lab-description"><p>Explore control planes, worker nodes and Pods.</p><p>Experiment without touching a production environment.</p></div><AnimatedNavLink href="/playground" className="primary inline-cta" arrow="→">Launch sandbox</AnimatedNavLink></div><div className="lab-art"><Cluster/></div></section>
  <section className="home-review"><HomeExtras/></section>
</main>}
