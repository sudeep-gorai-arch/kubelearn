import {expect,it,vi} from 'vitest';
import {createPositionSync} from '../src/components/position-sync';
it('starts saving immediately without waiting for persistence',async()=>{
 const sync=createPositionSync(),publish=vi.fn();
 let resolve!:(ok:boolean)=>void;
 const save=sync.save(2,()=>new Promise(r=>{resolve=r}),publish);
 expect(publish.mock.calls).toEqual([['saving']]);
 resolve(true);await save;
 expect(publish.mock.calls).toEqual([['saving'],['saved']]);
});
it('ignores an earlier success or failure while the latest position is pending',async()=>{
 const sync=createPositionSync(),publish=vi.fn();
 let first!:(ok:boolean)=>void,second!:(ok:boolean)=>void;
 const a=sync.save(1,()=>new Promise(r=>{first=r}),publish);
 const b=sync.save(2,()=>new Promise(r=>{second=r}),publish);
 first(false);await a;
 expect(publish.mock.calls).toEqual([['saving'],['saving']]);
 second(true);await b;
 expect(publish.mock.calls.at(-1)).toEqual(['saved']);
});
it('reports the latest failure and supports retrying the same position',async()=>{
 const sync=createPositionSync(),publish=vi.fn();
 await sync.save(3,async()=>{throw Error('offline')},publish);
 expect(publish.mock.calls.at(-1)).toEqual(['failed']);
 await sync.save(3,async()=>true,publish);
 expect(publish.mock.calls.at(-1)).toEqual(['saved']);
});
