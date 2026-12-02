import {afterEach,expect,it,vi} from 'vitest';
vi.mock('../src/components/session',()=>({sessionSnapshot:()=>({status:'guest'}),useSession:vi.fn()}));
import {dueReviews,readSchedule,reviewed} from '../src/components/review-schedule';
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});
it('restores pending guest reviews in due-date order without an in-memory lesson history',async()=>{
 const now=Date.UTC(2026,11,2),day=86400000;
 vi.useFakeTimers();vi.setSystemTime(now);
 let saved=JSON.stringify({containers:{at:now-2*day,stage:0},architecture:{at:now-6*day,stage:1},pods:{at:now-6*day,stage:2}});
 vi.stubGlobal('localStorage',{getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value}});
 expect(dueReviews()).toEqual(['architecture','containers']);
 await reviewed('architecture');
 expect(readSchedule().architecture).toEqual({stage:2,at:now});
 expect(dueReviews()).toEqual(['containers']);
 vi.setSystemTime(now+7*day);
 expect(dueReviews()).toEqual(['containers','pods','architecture']);
});
