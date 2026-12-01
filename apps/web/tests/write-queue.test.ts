import {expect,it,vi} from 'vitest';
import {createWriteQueue} from '../src/components/write-queue';
function deferred(){let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r});return {resolve,promise}}
it('coalesces pending positions but never the in-flight request',async()=>{
 const q=createWriteQueue(),hold=deferred(),calls:number[]=[];
 const a=q.enqueue(async()=>{calls.push(1);await hold.promise;return 1},'position:a');
 const b=q.enqueue(async()=>{calls.push(2);return 2},'position:a');
 const c=q.enqueue(async()=>{calls.push(3);return 3},'position:a');
 expect(calls).toEqual([1]);hold.resolve();
 expect(await Promise.all([a,b,c])).toEqual([1,3,3]);expect(calls).toEqual([1,3]);
});
it('keeps quiz, completion and other account writes as ordering barriers',async()=>{
 const q=createWriteQueue(),hold=deferred(),calls:string[]=[];
 const a=q.enqueue(async()=>{await hold.promise;calls.push('first')},'a');
 const b=q.enqueue(async()=>{calls.push('position')},'a');
 const c=q.enqueue(async()=>{calls.push('quiz')});
 const d=q.enqueue(async()=>{calls.push('last')},'a');
 hold.resolve();await Promise.all([a,b,c,d]);expect(calls).toEqual(['first','position','quiz','last']);
});
it('continues after failure and rejects every coalesced waiter',async()=>{
 const q=createWriteQueue(),hold=deferred();const a=q.enqueue(()=>hold.promise);
 const b=q.enqueue(async()=>1,'a');const c=q.enqueue(async()=>{throw Error('offline')},'a');
 const errors=Promise.allSettled([b,c]);const after=q.enqueue(async()=>9);
 hold.resolve();await a;expect((await errors).map(r=>r.status)).toEqual(['rejected','rejected']);expect(await after).toBe(9);
});
