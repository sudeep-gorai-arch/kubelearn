import './globals.css';
import {Inter} from 'next/font/google';
import type {Metadata} from 'next';
import {Providers} from '../components/ui';
const inter=Inter({subsets:['latin'],variable:'--font-ui'});
export const metadata:Metadata={title:'KubeLearn — Learn Kubernetes',description:'Make Kubernetes click.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.classList.toggle('dark',(localStorage.getItem('theme')|| (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))==='dark')}catch{}`}}/></head><body className={inter.variable}><Providers>{children}<nav className="account-links"><a href="/login">Login</a><a href="/signup">Signup</a><a href="/profile">Profile</a><a href="/leaderboard">Leaderboard</a></nav></Providers></body></html>}
