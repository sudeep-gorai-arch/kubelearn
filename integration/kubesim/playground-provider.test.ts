import {describe,it,expect} from 'vitest';
import {workerFlag,workerHelp,recoverableInputError,slotCapacity,displayResources,workerStorage} from '../../apps/web/src/components/playground-provider';
import {nodeAdapter} from './node';
import {WorkerProvider,type Port} from './worker';
describe('Phase 6.3 playground provider policy',()=>{
 it.each([undefined,'false','1',true,'TRUE'])('defaults off for %s',flag=>expect(workerFlag(true,flag)).toBe(false));
 it('explicit flag enables standalone only',()=>{expect(workerFlag(true,'true')).toBe(true);expect(workerFlag(false,'true')).toBe(false)});
 it('unsupported commands give alternatives without mutation',()=>{expect(workerHelp('kubectl get pods -A')).toContain('-n NAMESPACE');expect(workerHelp('kubectl expose deployment web --port=80')).toContain('Web Service YAML');expect(workerHelp('kubectl get pods')).toBe('')});
 it('keeps expected manifest errors recoverable and transport uncertain',()=>{expect(recoverableInputError(Error('Invalid YAML: duplicate'))).toBe(true);expect(recoverableInputError(Error('Uncertain operation outcome'))).toBe(false)});
 it('projects actual node capacity and storage binding',async()=>{const a=await nodeAdapter();try{const view=displayResources(await a.inspect());expect(slotCapacity(view.find(r=>r.kind==='Node')!)).toBe(110);expect((await a.execute('storage','kubectl apply -f -',workerStorage)).ok).toBe(true);const s=await a.advanceTime(12000);expect(s.find(r=>r.kind==='PersistentVolumeClaim'&&r.name==='training-claim')?.status).toBe('Bound')}finally{await a.dispose()}});
 it('abort terminates Worker and rejects pending RPC, no replay',async()=>{const controller=new AbortController(),target=new EventTarget();let stops=0;const port:Port={postMessage:()=>{},addEventListener:(t,l)=>target.addEventListener(t,l),removeEventListener:(t,l)=>target.removeEventListener(t,l),terminate:()=>{stops++}};const p=new WorkerProvider(port,1000,controller.signal);const r=p.inspect();const fail=expect(r).rejects.toThrow('session ended');controller.abort();await fail;await p.dispose();expect(stops).toBe(1);await expect(p.inspect()).rejects.toThrow('unavailable')});
});
