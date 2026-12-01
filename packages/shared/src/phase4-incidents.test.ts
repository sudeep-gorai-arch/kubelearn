import {describe,it,expect} from 'vitest';
import {challenges,challengeState} from './challenges';
import {execute} from './simulator';
describe('compound incidents',()=>{
 for(const id of ['compound-web','compound-config']){
  it(id+' starts unresolved and accepts a complete repair',()=>{
   const c=challenges.find(x=>x.id===id)!;
   const initial=challengeState(id);
   expect(c.pass(initial)).toBe(false);
   const yaml=c.broken.replace('bad-image','nginx:1.27').replace('app: wrong','app: web').replaceAll('81','80').replace('replicas: 0','replicas: 1').replace('key: missing','key: mode');
   const result=execute(initial,'kubectl apply -f -',yaml);
   expect(result.ok).toBe(true);
   expect(c.pass(result.state)).toBe(true);
  });
 }
 it('rejects image-only repair of web outage',()=>{
  const c=challenges.find(x=>x.id==='compound-web')!;
  const result=execute(challengeState(c.id),'kubectl apply -f -',c.broken.replace('bad-image','nginx:1.27'));
  expect(result.ok).toBe(true);
  expect(c.pass(result.state)).toBe(false);
 });
 it('rejects capacity-only repair of configuration outage',()=>{
  const c=challenges.find(x=>x.id==='compound-config')!;
  const result=execute(challengeState(c.id),'kubectl scale deployment web --replicas=1');
  expect(result.ok).toBe(true);
  expect(c.pass(result.state)).toBe(false);
 });
});
