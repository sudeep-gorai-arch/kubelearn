import {describe,it,expect} from 'vitest';
import {labModels,lessons} from '@kube/shared';
import {Adapter} from './adapter.js';
import {Session} from './vendor/packages/sdk/index.js';
import {conceptFixture,evaluateEngineConcept} from './concept-simulation.js';
import {engineConceptIds,hasEngineConcept} from './concept-scope.js';
import type {EngineConceptId} from './concept-scope.js';

async function attempt(id:EngineConceptId,values:string[]){
 const factory=async()=>new Session(555,{},undefined,conceptFixture(id));
 const adapter=new Adapter(await factory(),factory);
 try{return await evaluateEngineConcept(adapter,id,values)}finally{await adapter.dispose()}
}
describe('Phase 8.5 concept controls',()=>{
 it('covers every authored occurrence of migrated lab IDs without altering the inventory',()=>{
  const labs=lessons.flatMap(l=>l.steps.filter(s=>s.type==='concept-lab'));
  expect(labs).toHaveLength(84);
  expect(labs.filter(s=>s.type==='concept-lab'&&hasEngineConcept(s.labId))).toHaveLength(45);
 });
 for(const id of engineConceptIds){
  it(id+' handles every authored control combination deterministically',async()=>{
   const model=labModels[id];
   for(const a of model.controls[0].values)for(const b of model.controls[1].values){
    const r=await attempt(id,[a,b]);
    expect(r.outcome.engine).toBe('cluster');expect(r.outcome.values).toHaveLength(model.flow.length);
    expect(r.state.some(s=>s.kind==='Node')).toBe(true);expect(r.outcome.events.length).toBeGreaterThan(0);
   }
   const first=await attempt(id,model.task),second=await attempt(id,model.task);
   expect(first).toEqual(second);
  },60000);
 }
 it('matches actual good/bad endpoint outcomes',async()=>{
  expect((await attempt('services',['wrong','80'])).outcome.healthy).toBe(false);
  expect((await attempt('services',['web','8080'])).outcome.healthy).toBe(true);
  expect((await attempt('network-policy',['allow-api','deny'])).outcome.healthy).toBe(false);
  expect((await attempt('network-policy',['allow-api','allow-api'])).outcome.healthy).toBe(true);
 });
 it('observes real scheduling and binding failures',async()=>{
  expect((await attempt('scheduling',['dedicated','none'])).outcome.healthy).toBe(false);
  expect((await attempt('scheduling',['dedicated','dedicated'])).outcome.healthy).toBe(true);
  expect((await attempt('volumes',['1','3'])).outcome.healthy).toBe(false);
  expect((await attempt('volumes',['4','3'])).outcome.healthy).toBe(true);
 });
 it('rejects unrecognized controls',async()=>{await expect(attempt('pods',['unknown','3'])).rejects.toThrow('Invalid concept controls')});
});
