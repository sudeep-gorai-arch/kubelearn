'use client';
import {useEffect,useRef,useState} from 'react';
import {api} from './api';
import {storage} from './progress';
type GIS={initialize:(options:{client_id:string;nonce:string;callback:(response:{credential?:string})=>void;auto_select:boolean;ux_mode:'popup'})=>void;renderButton:(element:HTMLElement,options:{theme:'outline';size:'large';text:'continue_with';shape:'rectangular';width:number})=>void};
declare global {interface Window{google?:{accounts:{id:GIS}}}}
const clientId=process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
let scriptPromise:Promise<void>|undefined;
function loadGoogle(){if(window.google?.accounts.id)return Promise.resolve();if(!scriptPromise)scriptPromise=new Promise<void>((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>resolve();script.onerror=()=>{script.remove();scriptPromise=undefined;reject(Error('Google sign-in could not load'))};document.head.append(script)});return scriptPromise}
export function GoogleSignIn({onSuccess,onError}:{onSuccess:()=>void;onError:(message:string)=>void}){
 const target=useRef<HTMLDivElement>(null);const callbacks=useRef({onSuccess,onError});const [status,setStatus]=useState('');const [attempt,setAttempt]=useState(0);
 useEffect(()=>{callbacks.current={onSuccess,onError}},[onSuccess,onError]);
 useEffect(()=>{if(!clientId)return;let active=true;const node=target.current;
 void (async()=>{try{await loadGoogle();const {nonce}=await api<{nonce:string}>('/auth/google/nonce');if(!active||!node||!window.google?.accounts.id)return;const gis=window.google.accounts.id;gis.initialize({client_id:clientId,nonce,auto_select:false,ux_mode:'popup',callback:async({credential})=>{if(!active||!credential)return;setStatus('Signing in…');try{await api('/auth/google',{idToken:credential,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,guest:storage.read()});callbacks.current.onSuccess()}catch(e){callbacks.current.onError(e instanceof Error?e.message:'Google sign-in failed');setStatus('');setAttempt(n=>n+1)}}});node.replaceChildren();gis.renderButton(node,{theme:'outline',size:'large',text:'continue_with',shape:'rectangular',width:Math.min(360,Math.max(200,Math.floor(node.clientWidth)))});setStatus('')}catch{if(active)setStatus('Google sign-in is currently unavailable. Please try again.')}})();
 return()=>{active=false;node?.replaceChildren()};
 },[attempt]);
 if(!clientId)return <p role="alert">Google sign-in is currently unavailable.</p>;
 return <div className="google-signin"><div ref={target} className="google-signin-target"/>{status&&<p className="google-signin-status" role="status">{status}</p>}{status.includes('unavailable')&&<button className="outline-button" onClick={()=>{setStatus('');setAttempt(n=>n+1)}}>Try again</button>}</div>;
}
