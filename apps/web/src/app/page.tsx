'use client';
import Link from 'next/link';
import {lessons} from '@kube/shared';
import {useEffect,useRef} from 'react';
import {AnimatedNavLink} from '../components/animated-nav-link';
import {HomeExtras} from '../components/review';
import {Cluster} from '../components/cluster';

const features=[
  {number:'01',title:'Learn the fundamentals',body:'From Pods and Deployments to networking and storage. Follow guided lessons from basics to advanced Kubernetes at your own pace.',href:'/learn',action:'Explore lessons',icon:'book'},
  {number:'02',title:'Practice in a cluster',body:'Run kubectl commands, edit YAML and watch your simulated cluster react in real time.',href:'/playground',action:'Open playground',icon:'terminal'},
  {number:'03',title:'Solve real scenarios',body:'Build troubleshooting confidence with hands-on challenges, then revisit topics with spaced review.',href:'/challenges',action:'Try challenges',icon:'layers'},
] as const;

function Wheel({small=false}:{small?:boolean}) {
  return <svg viewBox="0 0 280 280" className={small?'brand-wheel':'kube-wheel'} aria-hidden="true">
    <polygon points="140,10 242,59 267,170 197,259 83,259 13,170 38,59" fill="var(--navy)"/>
    <polygon points="140,24 230,67 252,165 190,245 90,245 28,165 50,67" fill="var(--teal)"/>
    <circle cx="140" cy="140" r="81" fill="none" stroke="var(--cream)" strokeWidth="14"/>
    {Array.from({length:7},(_,i)=><g key={i} transform={`rotate(${i*360/7} 140 140)`}><path d="M140 112V44" stroke="var(--cream)" strokeWidth="13" strokeLinecap="round"/><path d="M130 52H150" stroke="var(--cream)" strokeWidth="7" strokeLinecap="round"/></g>)}
    <circle cx="140" cy="140" r="29" fill="var(--cream)"/><circle cx="140" cy="140" r="13" fill="var(--navy)"/>
  </svg>;
}
function HeroArt(){return <div className="hero-art" aria-hidden="true">
  <div className="hero-orbit orbit-outer"/><div className="hero-orbit orbit-inner"/>
  <div className="orbit-tile tile-top"><span>01</span><strong>CONTROL PLANE</strong><i/></div>
  <div className="orbit-tile tile-bottom"><span>02</span><strong>WORKER NODES</strong><i/></div>
  <div className="wheel-wrap"><Wheel/></div>
  <span className="hero-art-label">K8S / ORCHESTRATION</span>
  <span className="orbit-dot dot-one"/><span className="orbit-dot dot-two"/>
</div>}
function FeatureIcon({kind}:{kind:'book'|'terminal'|'layers'}){return <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind==='book'?<><path d="M16 7c-4-3-8-3-12-2v20c4-1 8-1 12 2 4-3 8-3 12-2V5c-4-1-8-1-12 2Z"/><path d="M16 7v20"/></>:kind==='terminal'?<><rect x="3" y="5" width="26" height="22" rx="4"/><path d="m8 12 5 4-5 4m9 0h7"/></>:<><path d="m16 3 13 8-13 8-13-8 13-8Zm-13 14 13 8 13-8M3 23l13 8 13-8"/></>}</svg>}
export default function Home(){const featureGrid=useRef<HTMLDivElement>(null);useEffect(()=>{const grid=featureGrid.current;if(!grid||!('IntersectionObserver' in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const cards=Array.from(grid.querySelectorAll<HTMLElement>('.home-feature'));const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('feature-entered');observer.unobserve(entry.target)}}},{threshold:.18});for(const card of cards)observer.observe(card);return()=>observer.disconnect()},[]);return <main className="shell home">
  <section className="hero home-hero" aria-labelledby="hero-heading">
    <div className="hero-copy"><p className="hero-eyebrow"><span/> THE CLOUD NATIVE LEARNING LAB</p><h1 id="hero-heading">Make<br className="hero-break"/> Kubernetes<br className="hero-break"/> <em>click.</em></h1><p className="hero-description">Learn the way engineers do. Explore real concepts, run simulated kubectl commands and build cloud-native confidence — one lesson at a time.</p><div className="hero-actions"><AnimatedNavLink className="primary hero-primary" href="/learn">Start learning</AnimatedNavLink><AnimatedNavLink className="outline-button hero-secondary" href="/playground" arrow="→">Try the playground</AnimatedNavLink></div><p className="hero-note">Free to explore · No cluster setup needed</p></div>
    <HeroArt/>
  </section>
  <section className="home-stats" aria-label="Learning overview"><div><strong>{lessons.length}</strong><span>Guided lessons</span></div><div><strong>08</strong><span>Hands-on challenges</span></div><div><strong>01</strong><span>Interactive sandbox</span></div></section>
  <section className="features home-features" id="features"><div className="section-intro"><div><p className="section-kicker">01 / THE LEARNING EXPERIENCE</p><h2>Big concepts.<br/>Small steps.</h2></div><p>Build your skills through visual explanations, guided practice and a safe Kubernetes simulator.</p></div><div className="home-feature-grid" ref={featureGrid}>{features.map(f=><article className="home-feature panel" key={f.href}><div className="feature-top"><FeatureIcon kind={f.icon}/><span>{f.number}</span></div><h3>{f.title}</h3><p>{f.body}</p><AnimatedNavLink href={f.href} className="feature-link">{f.action}</AnimatedNavLink></article>)}</div></section>
  <section className="home-lab"><div><p className="section-kicker">02 / INTERACTIVE SANDBOX</p><h2>See how a cluster works.</h2><p>Explore control planes, worker nodes and Pods. Experiment without touching a production environment.</p><AnimatedNavLink href="/playground" className="primary inline-cta" arrow="→">Launch sandbox</AnimatedNavLink></div><div className="lab-art"><Cluster/></div></section>
  <section className="home-review"><HomeExtras/></section>
  <footer className="home-footer"><Link href="/" className="brand"><Wheel small/>KubeLearn<span className="brand-dot">.</span></Link><span>Built for curious engineers.</span><Link href="/review">Review topics ↗</Link></footer>
</main>}
