'use client';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
import {useSession} from './session';
let dismissed=false;
export function GuestWarning(){const session=useSession(),[open,setOpen]=useState(false),ref=useRef<HTMLDialogElement>(null),title=useId();
 useEffect(()=>{if(session.status==='guest'){let seen=dismissed;try{seen=seen||sessionStorage.getItem('kubelearn.guest.warning.v1')==='seen'}catch{}if(!seen)setOpen(true)}else setOpen(false)},[session.status]);
 useEffect(()=>{const d=ref.current;if(open&&!d?.open)d?.showModal();else if(!open&&d?.open)d.close()},[open]);
 function close(){dismissed=true;try{sessionStorage.setItem('kubelearn.guest.warning.v1','seen')}catch{}setOpen(false)}
 return <><dialog className="lab-help-dialog guest-warning" ref={ref} aria-labelledby={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}><div className="lab-help-content"><div className="lab-help-head"><span className="lab-kicker">GUEST MODE</span><button className="lab-icon-button" type="button" aria-label="Close warning" onClick={close}>×</button></div><div className="lab-help-symbol guest-symbol">!</div><h2 id={title}>Don&apos;t lose your progress.</h2><p>You&apos;re learning as a guest. Your lessons, XP, review history and challenge results are temporary and disappear when you refresh or leave this browser session.</p><p>Sign in with Google to save future progress to your account and continue on any device. Guest progress will not be transferred.</p><div className="lab-help-actions"><button type="button" className="outline-button" onClick={close}>Skip for now</button><Link href="/login" className="primary" onClick={close}>Sign in with Google →</Link></div></div></dialog>{session.status==='guest'&&<div className="guest-banner"><span>Guest mode · Progress is temporary.</span><Link href="/login">Sign in to save progress →</Link></div>}{session.status==='error'&&<p role="alert">Account status could not be verified. Reconnect before saving your progress.</p>}</>
}
