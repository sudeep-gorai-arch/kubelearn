import {describe,it,expect} from 'vitest';
import {storageBindings,ingressRoutes,resourceCards,resourceId} from '../../apps/web/src/components/spatial-resources';
import {workerStorage} from '../../apps/web/src/components/playground-provider';
import {nodeAdapter} from './node';
import {endpointPods} from './adapter';
const ingress='apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata: {name: phase75-route}\nspec:\n  ingressClassName: kubesim\n  rules:\n  - host: training.example\n    http:\n      paths:\n      - path: /\n        pathType: Prefix\n        backend:\n          service:\n            name: web\n            port: {number: 80}\n';
describe('Phase 7.5 observed infrastructure',()=>{
 it('reads actual PVC/PV identity and Ingress backend references from the engine',async()=>{const a=await nodeAdapter();try{
  expect((await a.execute('storage75','kubectl apply -f -',workerStorage)).ok).toBe(true);
  expect((await a.execute('expose75','kubectl expose deployment web --port=80')).ok).toBe(true);
  expect((await a.execute('ingress75','kubectl apply -f -',ingress)).ok).toBe(true);
  expect((await a.execute('config75','kubectl create configmap phase75-config --from-literal=mode=training')).ok).toBe(true);
  const secret='apiVersion: v1\nkind: Secret\nmetadata: {name: phase75-secret}\ntype: Opaque\ndata: {token: c2VjcmV0dGVzdA==}';
  expect((await a.execute('secret75','kubectl apply -f -',secret)).ok).toBe(true);
  const state=await a.advanceTime(12000);
  const binding=storageBindings(state).find(b=>b.claim.name==='training-claim')!;
  expect(binding.state).toBe('Bound');expect(binding.volume?.name).toBe('training-disk');
  const ing=state.find(r=>r.kind==='Ingress'&&r.name==='phase75-route')!;
  const svc=state.find(r=>r.kind==='Service'&&r.name==='web'&&r.namespace==='default')!;
  const counts=new Map([[resourceId(svc),endpointPods(state,svc).length]]);
  const routes=ingressRoutes(ing,state,counts);expect(routes).toHaveLength(1);expect(routes[0]).toMatchObject({state:'Configured',service:{id:resourceId(svc)},readyTargets:1});
  expect(ingressRoutes(ing,state.filter(r=>r.uid!==svc.uid),counts)[0].state).toBe('Missing Service');
  const cards=resourceCards(state);expect(cards.some(c=>c.kind==='ConfigMap'&&c.name==='phase75-config')).toBe(true);expect(cards.some(c=>c.kind==='Secret'&&c.name==='phase75-secret')).toBe(true);expect(JSON.stringify(cards)).not.toContain('c2VjcmV0dGVzdA==');
 }finally{await a.dispose()}});
});
