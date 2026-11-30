'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {ThemeToggle} from './ui';
export function SiteNav(){
 const pathname=usePathname();
 const links=[['/learn','Learn'],['/playground','Playground'],['/challenges','Challenges'],['/review','Review'],['/profile','Profile']];
 return <header className="site-nav"><div className="site-nav-inner"><Link href="/" className="brand" aria-label="KubeLearn home"><svg viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,2 56,14 62,40 45,61 19,61 2,40 8,14" fill="var(--teal)"/><circle cx="32" cy="32" r="17" stroke="var(--cream)" strokeWidth="4" fill="none"/>{Array.from({length:7},(_,i)=><path key={i} d="M32 26V10" stroke="var(--cream)" strokeWidth="4" strokeLinecap="round" transform={`rotate(${i*360/7} 32 32)`}/>)}<circle cx="32" cy="32" r="5" fill="var(--cream)"/></svg><span>KubeLearn<span className="brand-dot">.</span></span></Link><nav aria-label="Main navigation" className="site-nav-links">{links.map(([href,label])=><Link key={href} href={href} aria-current={pathname===href||pathname.startsWith(href+'/')?'page':undefined}>{label}</Link>)}</nav><div className="site-nav-actions"><ThemeToggle/><Link className="login-link" href="/login">Log in</Link></div></div></header>
}
