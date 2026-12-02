import {it,expect} from 'vitest';
import {challengeState,challenges,demoCluster,execute} from './index';
it('reads the simulated hostname and logs of a running pod',()=>{
 const state=demoCluster(),pod=state.objects.find(r=>r.kind==='Pod')!;
 expect(execute(state,'kubectl exec '+pod.name+' -- hostname').text).toBe(pod.name);
 expect(execute(state,'kubectl logs '+pod.name).ok).toBe(true);
 expect(execute(state,'kubectl get ingresses').ok).toBe(true);
});
for(const c of challenges)it('resolves '+c.title+' after diagnosis and repair',()=>{
 const start=challengeState(c.id);
 expect(c.pass(start)).toBe(false);
 const diagnosis=execute(start,'kubectl get pods -A');
 expect(diagnosis.ok).toBe(true);
 const yaml=c.broken.replace('bad-image','nginx:1.27').replace('image: crash','image: nginx:1.27')
  .replace('app: wrong','app: web').replaceAll('81','80').replace('replicas: 0','replicas: 1')
  .replace('key: missing','key: mode').replace('namespace: staging','namespace: default');
 const result=execute(diagnosis.state,'kubectl apply -f -',yaml);
 expect(result.ok).toBe(true);
 expect(c.pass(result.state)).toBe(true);
});
