import {describe,it,expect} from 'vitest';
import {demoCluster,execute,workerIncident,endpoints} from './simulator';
import {challengeState,challenges} from './challenges';

describe('interactive playground upgrade',()=>{
 it('creates namespaces and deployments with managed replicas',()=>{
  const ns=execute(demoCluster(),'kubectl create namespace training');
  expect(ns.ok).toBe(true);
  const result=execute(ns.state,'kubectl create deployment demo --image=nginx:1.27 -n training');
  expect(result.ok).toBe(true);
  expect(result.state.objects.some(r=>r.kind==='Pod'&&r.namespace==='training'&&r.status==='Running')).toBe(true);
 });
 it('creates standalone pods and rejects duplicates without mutation',()=>{
  const result=execute(demoCluster(),'kubectl run debug --image=nginx:1.27');
  expect(result.ok).toBe(true);
  expect(result.state.objects.find(r=>r.name==='debug'&&r.kind==='Pod')?.owner).toBeUndefined();
  const duplicate=execute(result.state,'kubectl run debug --image=nginx:1.27');
  expect(duplicate.ok).toBe(false);
  expect(duplicate.state).toEqual(result.state);
 });
 it('rejects unknown namespaces and missing images',()=>{
  const s=demoCluster();
  expect(execute(s,'kubectl run debug --image=nginx -n missing').ok).toBe(false);
  expect(execute(s,'kubectl create deployment demo').ok).toBe(false);
 });
 it('recovers a failed worker',()=>{
  const failed=workerIncident(demoCluster(),'worker-1','fail');
  expect(failed.state.objects.some(r=>r.kind==='Pod'&&r.status==='Unknown')).toBe(true);
  const restored=workerIncident(failed.state,'worker-1','restore');
  expect(restored.state.objects.some(r=>r.kind==='Pod'&&r.status==='Running')).toBe(true);
 });
 it('starts selector scenario broken and recovers on apply',()=>{
  const s=challengeState('selector');
  const challenge=challenges.find(c=>c.id==='selector')!;
  expect(challenge.pass(s)).toBe(false);
  const result=execute(s,'kubectl apply -f -',challenge.broken.replace('app: wrong','app: web'));
  expect(result.ok).toBe(true);
  expect(challenge.pass(result.state)).toBe(true);
  expect(endpoints(result.state,result.state.objects.find(r=>r.kind==='Service')!).length).toBeGreaterThan(0);
 });
});
