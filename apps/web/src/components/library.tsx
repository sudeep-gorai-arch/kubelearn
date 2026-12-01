'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {lessonGroups} from '@kube/shared';
import {api} from './api';
import {accountWrite,useSession,sessionSnapshot} from './session';
import {libraryEntries,searchLibrary,manifestTemplates} from './library-data';
import {Diagram} from './visual/diagram';
import {scenes} from './visual/scenes';
import './visual/visual.css';
function CopyCode({code}:{code:string}){const [message,setMessage]=useState('');return <div className="library-code"><button type="button" className="outline-button" onClick={async()=>{try{await navigator.clipboard.writeText(code);setMessage('Copied')}catch{setMessage('Copy manually from the text below.')}}}>{message==='Copied'?'Copied ✓':'Copy'}</button><pre><code>{code}</code></pre>{message&&<small role="status">{message}</small>}</div>}
function ReferenceDiagram({id}:{id:string}){const scene=scenes[id],[selected,setSelected]=useState<number|null>(null);return <div className="vis-studio"><Diagram title={scene.title} nodes={scene.nodes} events={scene.events} active={scene.events[0]} fraction={1} reduced={true} selected={selected} inspect={setSelected} states={{}}/>{selected!==null&&<p>{scene.nodes[selected]?.label}</p>}</div>}
let guestBookmarks:string[]=[];
function rememberGuestBookmarks(ids:string[]){guestBookmarks=ids;return ids}
export function Library(){
 const session=useSession(),id=session.profile?.id;
 const [query,setQuery]=useState(''),[group,setGroup]=useState('all'),[tab,setTab]=useState<'topics'|'templates'>('topics'),[savedOnly,setSavedOnly]=useState(false),[open,setOpen]=useState<string|null>(null);
 const [accountBookmarks,setAccountBookmarks]=useState<{id:string;ids:string[]}|null>(null),[guestIds,setGuestIds]=useState(()=>guestBookmarks),[error,setError]=useState(''),[retry,setRetry]=useState(0),[busy,setBusy]=useState<string|null>(null);
 const signed=session.status==='signed-in'&&!!id;
 const loaded=session.status==='guest'||signed&&accountBookmarks?.id===id;
 const bookmarks=session.status==='guest'?guestIds:signed&&accountBookmarks&&accountBookmarks.id===id?accountBookmarks.ids:[];
 useEffect(()=>{
  let active=true;
  if(session.status==='signed-in'&&id)void api<{id:string;bookmarks:string[]}>('/me/library').then(data=>{if(active&&data.id===id){setAccountBookmarks({id,ids:data.bookmarks});setError('')}}).catch(()=>{if(active)setError('Could not load bookmarks. Retry to reconnect.')});
  return()=>{active=false};
 },[session.status,id,retry]);
 async function toggle(lessonId:string){
  if(!loaded||busy)return;const saved=!bookmarks.includes(lessonId);setBusy(lessonId);setError('');
  try{
   if(session.status==='signed-in'&&id){
    await accountWrite('/me/library/bookmark',{lessonId,saved},false);
    if(sessionSnapshot().profile?.id===id)setAccountBookmarks(old=>old&&old.id===id?{id,ids:saved?[...old.ids.filter(x=>x!==lessonId),lessonId]:old.ids.filter(x=>x!==lessonId)}:old);
   }else if(session.status==='guest'){
    setGuestIds(rememberGuestBookmarks(saved?[...guestIds.filter(x=>x!==lessonId),lessonId]:guestIds.filter(x=>x!==lessonId)));
   }
  }catch{setError('Bookmark could not be saved. Try again.')}finally{setBusy(null)}
 }
 const visible=searchLibrary(query,group,savedOnly,bookmarks);
 const shownTemplates=manifestTemplates.filter(t=>[t.title,t.description,t.yaml].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
 return <main className="shell sim lab-workspace library-page">
  <header className="lab-header"><div><span className="lab-kicker">KUBERNETES KNOWLEDGE BASE</span><h1 className="lab-title">Knowledge library<span>.</span></h1><p>Search concepts, revision notes, commands, visual diagrams and YAML examples without leaving KubeLearn.</p></div><div className="lab-header-actions"><Link className="primary" href="/review">Practice revision →</Link></div></header>
  <section className="lab-panel library-filters"><label className="lab-label">Search the library<input type="search" placeholder="e.g. readiness, RBAC, persistent storage" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="lab-filters" aria-label="Library view"><button aria-pressed={tab==='topics'} onClick={()=>setTab('topics')}>Topics · {libraryEntries.length}</button><button aria-pressed={tab==='templates'} onClick={()=>setTab('templates')}>YAML templates · {manifestTemplates.length}</button></div>{tab==='topics'&&<div className="library-filter-row"><label className="lab-label">Course stage<select value={group} onChange={e=>setGroup(e.target.value)}><option value="all">All stages</option>{lessonGroups.map(g=><option value={g.id} key={g.id}>{g.title}</option>)}</select></label><button className="outline-button" aria-pressed={savedOnly} disabled={!loaded} onClick={()=>setSavedOnly(v=>!v)}>{savedOnly?'★ Bookmarked only':'☆ All topics'}</button></div>}<small className="lab-note">{session.status==='guest'?'Guest bookmarks last for this session only. Sign in for synced bookmarks.':loaded?'Bookmarks sync to your account.':'Loading bookmark status…'}</small>{error&&<p role="alert">{error} <button onClick={()=>{setError('');setRetry(v=>v+1)}}>Retry</button></p>}</section>
  {tab==='topics'?<><div className="library-result-label" role="status">{visible.length} topics found</div><div className="library-grid">{visible.map(e=><article className="lab-panel library-card" key={e.id} id={'topic-'+e.id}><div className="library-card-head"><span className="lab-kicker">{e.groupTitle}</span><button aria-label={(bookmarks.includes(e.id)?'Remove bookmark: ':'Bookmark: ')+e.title} aria-pressed={bookmarks.includes(e.id)} disabled={!loaded||!!busy} className="outline-button library-bookmark" onClick={()=>void toggle(e.id)}>{bookmarks.includes(e.id)?'★':'☆'}</button></div><h2>{e.title}</h2><p>{e.summary}</p><div className="library-tags">{e.components.slice(0,3).map(c=><span key={c}>{c}</span>)}</div><button className="outline-button" aria-expanded={open===e.id} onClick={()=>setOpen(open===e.id?null:e.id)}>{open===e.id?'Close reference −':'Open reference +'}</button>{open===e.id&&<div className="library-details">{e.notes.map(n=><section key={n.title}><h3>{n.title}</h3><p>{n.body}</p></section>)}<h3>Architecture reference</h3><ReferenceDiagram id={e.id}/><h3>Command reference</h3><CopyCode code={e.command}/><h3>YAML field example</h3><p className="lab-note">A fragment for learning; not a complete manifest.</p><CopyCode code={e.snippet}/><p className="lab-note">Run real-cluster commands only against a disposable test cluster. Some commands and resources are not supported by the browser simulator.</p><Link href={'/review?topic='+e.id} className="primary">Practice this topic →</Link></div>}</article>)}</div>{!visible.length&&<section className="lab-panel"><h2>No matching topics</h2><p>Try another keyword or clear your filters.</p><button onClick={()=>{setQuery('');setGroup('all');setSavedOnly(false)}}>Clear filters</button></section>}</>:<><p className="lab-note">Complete starter manifests for disposable training clusters. Review and adapt names, namespaces, storage and resource requirements before applying.</p><div className="library-grid">{shownTemplates.map(t=><article className="lab-panel" key={t.title}><h2>{t.title}</h2><p>{t.description}</p><CopyCode code={t.yaml}/></article>)}</div>{!shownTemplates.length&&<section className="lab-panel"><p>No matching templates.</p></section>}</>}
 </main>
}
