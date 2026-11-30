'use client';
import {useState} from 'react';
import type {Profile} from './session';
export function Avatar({profile}:{profile:Pick<Profile,'name'|'email'|'picture'>}){const [failed,setFailed]=useState(false);const initials=(profile.name||profile.email.split('@')[0]).split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('');return <span className="account-avatar">{profile.picture&&!failed?/* eslint-disable-next-line @next/next/no-img-element */<img src={profile.picture} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span aria-hidden="true">{initials||'K'}</span>}</span>}
