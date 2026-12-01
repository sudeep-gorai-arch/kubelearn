import {expect,it,vi} from 'vitest';
import {loadDashboard} from '../src/components/dashboard-data';
import type {Profile} from '../src/components/session';
const core={id:'a',email:'test@example.test',optIn:false,xp:100,level:2,progress:[]};
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r});return {resolve,promise}}
it('publishes identity and independently completed sections without waiting for the slowest one',async()=>{
 const quiz=deferred<unknown>(),practice=deferred<unknown>(),badges=deferred<unknown>();
 const responses:Record<string,Promise<unknown>>={core:Promise.resolve(core),quiz:quiz.promise,practice:practice.promise,badges:badges.promise};
 const fetcher=async<T>(path:string)=>await responses[path.split('/').at(-1)!] as T;
 const publish=vi.fn();const task=loadDashboard(fetcher,publish);
 await vi.waitFor(()=>expect(publish).toHaveBeenCalledTimes(1));
 expect(publish.mock.calls[0][0].loaded).toEqual({core:true,practice:false,badges:false,quiz:false});
 quiz.resolve({id:'a',_count:{attempts:4},correctAttempts:3});
 await vi.waitFor(()=>expect(publish.mock.calls.at(-1)?.[0].loaded.quiz).toBe(true));
 expect(publish.mock.calls.at(-1)?.[0].loaded.practice).toBe(false);
 badges.resolve({id:'a',badges:[]});practice.resolve({id:'a',challengeScores:[],reviews:[],playground:null});
 const profile:Profile=await task;
 expect(profile.correctAttempts).toBe(3);expect(publish.mock.calls.at(-1)?.[0].loaded).toEqual({core:true,practice:true,badges:true,quiz:true});
});
it('never merges a section belonging to another authenticated user',async()=>{
 const publish=vi.fn();
 const fetcher=async<T>(path:string)=>(path.endsWith('/core')?core:path.endsWith('/quiz')?{id:'b',correctAttempts:99}:{id:'a'}) as T;
 await expect(loadDashboard(fetcher,publish)).rejects.toThrow('Session changed');
 expect(publish.mock.calls.every(([v])=>v.data.id==='a'&&v.data.correctAttempts!==99)).toBe(true);
});
it('does not fetch any other section when identity fails',async()=>{
 const fetcher=vi.fn(async()=>{throw Error('offline')});const publish=vi.fn();
 await expect(loadDashboard(fetcher,publish)).rejects.toThrow('offline');
 expect(fetcher).toHaveBeenCalledTimes(1);expect(publish).not.toHaveBeenCalled();
});
