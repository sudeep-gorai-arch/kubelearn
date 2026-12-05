import {describe,it,expect} from 'vitest';
import {groupPods,reconcileSlots} from '../../apps/web/src/components/spatial-slots';
import {resourceIdentity,displayResources} from '../../apps/web/src/components/playground-provider';
import {nodeAdapter} from './node';
import {endpointPods} from './adapter';

describe('spatial topology projection',()=>{
 it('keeps survivor slots and returns identical layout on reordered/idle snapshots',()=>{
  const initial=reconcileSlots([],['a','b','c']);expect(reconcileSlots(initial,['c','b','a'])).toBe(initial);
  const deleted=reconcileSlots(initial,['a','c']);expect(deleted).toEqual(['a',null,'c']);
  expect(reconcileSlots(deleted,['c','replacement','a'])).toEqual(['a','replacement','c']);
 });
 it('uses real node assignment, including missing or unscheduled nodes',()=>{
  const r=(name:string,node?:string)=>({kind:'Pod',namespace:'default',name,node});
  const p=[r('a','worker-1'),r('b','worker-2'),r('c'),r('d','missing')];
  const g=groupPods([r('worker-1'),r('worker-2')],p);expect(g.assigned.get('worker-1')).toEqual([p[0]]);expect(g.assigned.get('worker-2')).toEqual([p[1]]);expect(g.pending).toEqual(p.slice(2));
 });
 it('observes real engine assignment, scale, self-healing and ready EndpointSlice targets',async()=>{
  const a=await nodeAdapter();try{
   const first=await a.inspect();expect(first.some(r=>r.kind==='Node')).toBe(true);
   expect((await a.execute('svc','kubectl expose deployment web --port=80')).ok).toBe(true);
   expect((await a.execute('scale','kubectl scale deployment web --replicas=3')).ok).toBe(true);
   const scaled=await a.advanceTime(12000);const pods=scaled.filter(r=>r.kind==='Pod'&&r.namespace==='default'&&r.ready===true);expect(pods).toHaveLength(3);
   const groups=groupPods(scaled.filter(r=>r.kind==='Node'),pods);expect(groups.pending).toHaveLength(0);expect([...groups.assigned.values()].flat()).toHaveLength(3);
   const service=scaled.find(r=>r.kind==='Service'&&r.namespace==='default'&&r.name==='web')!;expect(endpointPods(scaled,service)).toHaveLength(3);
   const victim=pods[0];const before=pods.map(resourceIdentity);expect((await a.execute('delete','kubectl delete pod '+victim.name)).ok).toBe(true);
   const recovered=await a.advanceTime(12000);const after=recovered.filter(r=>r.kind==='Pod'&&r.namespace==='default'&&r.ready===true).map(resourceIdentity);
   expect(after).toHaveLength(3);expect(after).not.toContain(resourceIdentity(victim));expect(before.slice(1).every(id=>after.includes(id))).toBe(true);
   const projected=displayResources(recovered);expect(projected.filter(r=>r.kind==='Pod'&&r.ready===true&&r.namespace==='default').map(resourceIdentity)).toEqual(after);
   expect(endpointPods(recovered,recovered.find(r=>resourceIdentity(r)===resourceIdentity(service))!)).toHaveLength(3);
  }finally{await a.dispose()}
 });
});
