import {describe,it,expect} from 'vitest';
import {advanceHistory,initialHistory,observe,observedChanges,workloadRevisions,identity} from '../../apps/web/src/components/spatial-lifecycle';
import {nodeAdapter} from './node';
import {endpointPods,type View} from './adapter';
const snapshot=(v:View[])=>observe(v.filter(r=>r.kind==='Pod'),v.filter(r=>r.kind==='Service').map(s=>({id:identity(s),name:s.namespace+'/'+s.name,targets:endpointPods(v,s).map(identity)})));
describe('Phase 7.4 observed lifecycle',()=>{
 it('deduplicates reordered snapshots and labels only observed changes',()=>{
  const p={kind:'Pod',namespace:'default',name:'a',uid:'a',status:'Pending',ready:false};
  const h=advanceHistory(initialHistory(),observe([p],[]),true);expect(advanceHistory(h,observe([p],[]),true)).toBe(h);
  const next=advanceHistory(h,observe([{...p,node:'worker-2',status:'Running',ready:true}],[]),true);expect(next.changes.map(c=>c.kind)).toEqual(['scheduled','status','ready']);
  expect(next.podChanges.get('uid:a')).toBe(1);
 });
 it('projects actual engine scaling, UID replacement, revision ownership, failure and endpoint changes',async()=>{
  const a=await nodeAdapter();try{
   const initial=await a.inspect();expect(workloadRevisions(initial,initial.filter(r=>r.kind==='Pod')).some(g=>g.name==='default/web')).toBe(true);
   expect((await a.execute('expose74','kubectl expose deployment web --port=80')).ok).toBe(true);
   expect((await a.execute('scale74','kubectl scale deployment web --replicas=3')).ok).toBe(true);
   const scaled=await a.advanceTime(12000);const pods=scaled.filter(r=>r.kind==='Pod'&&r.ready===true&&r.namespace==='default');expect(pods).toHaveLength(3);
   const events=observedChanges(snapshot(initial),snapshot(scaled));expect(events.some(c=>c.kind==='created')).toBe(true);expect(events.some(c=>c.kind==='routes')).toBe(true);
   const victim=pods[0];expect((await a.execute('delete74','kubectl delete pod '+victim.name)).ok).toBe(true);
   const recovered=await a.advanceTime(12000);const recovery=observedChanges(snapshot(scaled),snapshot(recovered));expect(recovery.some(c=>c.kind==='removed'&&c.id===identity(victim))).toBe(true);expect(recovery.some(c=>c.kind==='created')).toBe(true);
   expect((await a.execute('rollout74','kubectl rollout restart deployment/web')).ok).toBe(true);
   // Respect the adapter's 12-second per-call guard; preserve the 16-second rollout window.
   let rolled=await a.advanceTime(4000);
   for(let step=1;step<4;step++)rolled=await a.advanceTime(4000);
   const revisions=workloadRevisions(rolled,rolled.filter(r=>r.kind==='Pod')).find(g=>g.name==='default/web')!;expect(revisions.revisions.length).toBeGreaterThan(1);expect(revisions.revisions.reduce((n,r)=>n+r.total,0)).toBe(3);
   expect((await a.execute('missing74','kubectl run missing74 --image=nginx:kubesim-missing')).ok).toBe(true);
   const failing=await a.advanceTime(12000);const missing=failing.find(r=>r.kind==='Pod'&&r.name==='missing74')!;expect(['ErrImagePull','ImagePullBackOff']).toContain(missing.status);expect(missing.ready).not.toBe(true);
   expect(observedChanges(snapshot(rolled),snapshot(failing)).some(c=>c.id===identity(missing)&&c.text.includes(missing.status!))).toBe(true);
   const svc=failing.find(r=>r.kind==='Service'&&r.name==='web'&&r.namespace==='default')!;expect(endpointPods(failing,svc).some(p=>p.uid===missing.uid)).toBe(false);
  }finally{await a.dispose()}
 });
});
