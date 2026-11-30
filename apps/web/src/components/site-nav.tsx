'use client';
import Link from 'next/link';
import {motion,LayoutGroup,useReducedMotion} from 'framer-motion';
import {useState} from 'react';
import {usePathname} from 'next/navigation';
import {ThemeToggle} from './ui';
export function SiteNav(){
 const pathname=usePathname();const reduced=useReducedMotion();const [hovered,setHovered]=useState<string|null>(null);
 const links=[['/learn','Learn'],['/playground','Playground'],['/challenges','Challenges'],['/review','Review'],['/profile','Profile']];
 return <header className="site-nav"><div className="site-nav-inner"><Link href="/" className="brand" aria-label="KubeLearn home"><svg viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,2 56,14 62,40 45,61 19,61 2,40 8,14" fill="var(--teal)"/><circle cx="32" cy="32" r="17" stroke="var(--cream)" strokeWidth="4" fill="none"/>{Array.from({length:7},(_,i)=><path key={i} d="M32 26V10" stroke="var(--cream)" strokeWidth="4" strokeLinecap="round" transform={`rotate(${i*360/7} 32 32)`}/>)}<circle cx="32" cy="32" r="5" fill="var(--cream)"/></svg><span>KubeLearn<span className="brand-dot">.</span></span></Link><LayoutGroup id="site-nav-tabs"><nav aria-label="Main navigation" className="site-nav-links" onMouseLeave={()=>setHovered(null)}>{links.map(([href,label])=>{const active=pathname===href||pathname.startsWith(href+'/');return <Link key={href} href={href} data-nav-target={href} aria-current={active?'page':undefined} onMouseEnter={()=>setHovered(href)}>{active&&<motion.span className="nav-selected-pill" layoutId={reduced?undefined:'selected-tab'} transition={reduced?{duration:0}:{type:'spring',stiffness:440,damping:35}}/>}{hovered===href&&!active&&<motion.span className="nav-hover-pill" layoutId={reduced?undefined:'hover-tab'} transition={reduced?{duration:0}:{type:'spring',stiffness:450,damping:38}}/>}<span className="nav-tab-label">{label}</span></Link>})}</nav></LayoutGroup><div className="site-nav-actions"><ThemeToggle/><Link className="login-link" href="/login" aria-current={pathname==='/login'?'page':undefined}>Log in</Link></div></div></header>
}
