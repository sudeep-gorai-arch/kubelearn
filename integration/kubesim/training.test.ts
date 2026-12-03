import {describe,it,expect} from 'vitest';
import {lessons,challenges,demoManifest} from '@kube/shared';
import {curriculumInventory,exercise,lessonIds,challengeIds,trainingNode,objective,replay,trainingStep,trainingPin} from './training';
import {verifyTraining} from '../../apps/api/src/kubesim-grade';
const service='apiVersion: v1\nkind: Service\nmetadata: {name: web}\nspec: {selector: {app: web}, ports: [{port: 80, targetPort: 80}]}';
const solutions:Record<string,{command:string;yaml?:string}[]>={
 'pods:6':[{command:'kubectl scale deployment/web --replicas=3'}],
 image:[{command:'kubectl apply -f -',yaml:demoManifest}],
 selector:[{command:'kubectl apply -f -',yaml:service}],
 port:[{command:'kubectl apply -f -',yaml:service}],
 replicas:[{command:'kubectl scale deployment/web --replicas=1'}],
 namespace:[{command:'kubectl apply -f -',yaml:demoManifest}],
 rollout:[{command:'kubectl rollout undo deployment/web'}],
 'compound-web':[{command:'kubectl apply -f -',yaml:demoManifest+'\n---\n'+service}]
};
describe('Phase 6.4 curriculum and replay',()=>{
 it('inventories every stable curriculum ID and step without changing grading',()=>{const x=curriculumInventory();expect(x).toHaveLength(28);expect(x.flatMap(l=>l.labs)).toHaveLength(84);expect(x.flatMap(l=>l.practical)).toHaveLength(9);expect(x.flatMap(l=>l.practical.map(p=>p.id)).sort()).toEqual([...lessonIds].sort());expect(challenges).toHaveLength(10);expect(challenges.filter(c=>!challengeIds.some(id=>id===c.id)).map(c=>c.id).sort()).toEqual(['compound-config','config','crash']);expect(lessons.reduce((n,l)=>n+l.steps.length,0)).toBe(274)});
 it.each(lessonIds)('solves actual practical %s',async id=>{const a=await trainingNode('lesson',id);try{const initial=await a.inspect();expect(objective('lesson',id,initial,initial)).toBe(false);const ops=id==='pods:7'?[{command:'kubectl delete pod '+initial.find(p=>p.kind==='Pod')!.name}]:solutions[id]??[{command:'kubectl apply -f -',yaml:exercise('lesson',id).manifest}];expect(await replay('lesson',id,ops)).toMatchObject({correct:true,commands:1})}finally{await a.dispose()}});
 it.each(challengeIds)('server replays supported incident %s',async id=>{const a=await trainingNode('challenge',id);try{const initial=await a.inspect();expect(objective('challenge',id,initial,initial)).toBe(false);expect(await replay('challenge',id,[{command:'kubectl get pods'}])).toBeNull();expect(await replay('challenge',id,solutions[id])).toMatchObject({correct:true,score:{challengeId:id,commands:1,hints:0,stars:3}})}finally{await a.dispose()}});
 it('rejects forged score, state, hints and mismatched engine pin',async()=>{const body={kind:'challenge',id:'replicas',...trainingPin,operations:solutions.replicas};await expect(verifyTraining({...body,score:3})).rejects.toThrow();await expect(verifyTraining({...body,hints:0})).rejects.toThrow();await expect(verifyTraining({...body,engineCommit:'wrong'})).rejects.toThrow();expect(await verifyTraining(body)).toMatchObject({correct:true})});
 it('rejects unsupported exercise, incomplete solution, trailing operations and unsafe manifest',async()=>{expect(await replay('challenge','config',solutions.image)).toBeNull();expect(await replay('challenge','compound-web',solutions.image)).toBeNull();expect(await replay('challenge','replicas',[...solutions.replicas,{command:'kubectl get pods'}])).toBeNull();expect(await replay('lesson','config:6',[{command:'kubectl apply -f -',yaml:'a: &x 1\nb: *x'}])).toBeNull()});
 it('client step and server replay use identical fixture and clock',async()=>{const a=await trainingNode('challenge','replicas');try{const initial=await a.inspect(),r=await trainingStep(a,solutions.replicas[0],0);expect(objective('challenge','replicas',r.state,initial)).toBe(true);expect(await replay('challenge','replicas',solutions.replicas)).toMatchObject({correct:true})}finally{await a.dispose()}});
});
