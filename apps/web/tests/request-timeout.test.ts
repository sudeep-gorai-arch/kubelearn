import {expect,it,vi} from 'vitest';
import {withRequestTimeout} from '../src/components/request-timeout';
it('aborts a hanging request with a bounded timeout',async()=>{
 vi.useFakeTimers();
 try{let signal!:AbortSignal;
 const p=withRequestTimeout(s=>{signal=s;return new Promise(()=>{})},100);
 const result=expect(p).rejects.toMatchObject({code:'REQUEST_TIMEOUT'});
 await vi.advanceTimersByTimeAsync(100);await result;expect(signal.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);
 }finally{vi.useRealTimers()}
});
it('clears timers on success and failure',async()=>{
 vi.useFakeTimers();try{
 expect(await withRequestTimeout(async()=>42)).toBe(42);
 await expect(withRequestTimeout(async()=>{throw Error('offline')})).rejects.toThrow('offline');
 expect(vi.getTimerCount()).toBe(0);
 }finally{vi.useRealTimers()}
});
