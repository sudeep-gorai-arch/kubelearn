import Link from 'next/link';
import './globals.css';
import {Inter} from 'next/font/google';
import type {Metadata} from 'next';
import {SiteNav} from '../components/site-nav';
import {Providers} from '../components/ui';
import {ConnectionHeartbeat} from '../components/connection-heartbeat';
const inter=Inter({subsets:['latin'],variable:'--font-ui'});
export const metadata:Metadata={title:'KubeLearn — Learn Kubernetes',description:'Make Kubernetes click.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.classList.toggle('dark',(localStorage.getItem('theme')|| (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark')}catch{}`}}/></head><body className={inter.variable}><Providers><a className="skip-link" href="#page-content">Skip to main content</a><SiteNav/><div id="page-content" tabIndex={-1}>{children}</div><nav className="account-links" aria-label="Footer navigation"><div className="footer-link-row"><Link href="/profile">Profile</Link><Link href="/leaderboard">Leaderboard</Link><Link href="/library">Knowledge library</Link></div><a className="footer-credit" href="https://www.linkedin.com/in/sudeep-gorai-38150b228/" target="_blank" rel="noopener noreferrer">Designed by Sudeep Gorai <span aria-hidden="true">🔗</span></a></nav><div hidden><ConnectionHeartbeat/></div></Providers></body></html>}
