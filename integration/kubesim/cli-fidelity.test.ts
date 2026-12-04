import {describe,it,expect} from 'vitest';
import {nodeProvider,fixture} from './node';
import {WorkerProvider,type Port} from './worker';
describe('CLI fidelity engine and transport',()=>{
 it('formats descriptions and revision history and streams real changes',async()=>{
  const s=await nodeProvider();try{
   const pod=(await s.inspect()).find(x=>x.kind==='Pod')!;
   const desc=await s.execute('kubectl describe pod '+pod.metadata.name);
   expect(desc.exitCode).toBe(0);expect(desc.stdout).toMatch(/Containers:\n\s+nginx:\n\s+Image:/);
   expect(desc.stdout).not.toMatch(/Spec: \{|Status details: \{|Containers: \[/);
   expect((await s.execute('kubectl rollout history deploy/web')).stdout).toMatch(/^deployment\.apps\/web\nREVISION\s+CHANGE-CAUSE/);
   expect((await s.execute('kubectl rollout history deploy/web --revision=1')).stdout).toContain('nginx:1.27');
   const events:{type:string;stdout:string;revision:string}[]=[],w=s.watch('kubectl get pods --watch',e=>events.push(e));
   expect(w.initial).toContain(pod.metadata.name);
   expect((await s.execute('kubectl delete pod '+pod.metadata.name)).exitCode).toBe(0);await s.advanceTime(4000);
   const after=(await s.inspect()).find(x=>x.kind==='Pod')!;
   expect(after.metadata.name).not.toBe(pod.metadata.name);expect(after.metadata.uid).not.toBe(pod.metadata.uid);
   expect(events.some(e=>e.type==='DELETED'&&e.stdout.includes(pod.metadata.name))).toBe(true);
   expect(events.some(e=>e.type==='ADDED'&&e.stdout.includes(after.metadata.name))).toBe(true);
   const n=events.length;w.stop();await s.execute('kubectl delete pod '+after.metadata.name);expect(events).toHaveLength(n);
  }finally{await s.dispose()}
 });
 it('routes scoped streaming events without completing or corrupting an RPC',async()=>{
  const target=new EventTarget();let sent:unknown;const port:Port={postMessage:m=>{sent=m},addEventListener:(t,l)=>target.addEventListener(t,l),removeEventListener:(t,l)=>target.removeEventListener(t,l),terminate:()=>{}};
  const p=new WorkerProvider(port,1000),events:string[]=[];
  const reply=(result:unknown)=>target.dispatchEvent(new MessageEvent('message',{data:{id:(sent as {id:number}).id,result}}));
  const emit=(watchId:string)=>target.dispatchEvent(new MessageEvent('message',{data:{watchId,watchEvent:{type:'ADDED',stdout:'new-pod',revision:'10'}}}));
  try{
   const init=p.init(fixture());reply(true);await init;
   const start=p.startWatch('a','kubectl get pods -w',e=>events.push(e.stdout));reply({ok:true,initial:'NAME'});expect(await start).toMatchObject({ok:true});
   const inspect=p.inspect();emit('other');emit('a');reply([]);expect(await inspect).toEqual([]);expect(events).toEqual(['new-pod']);
   const stop=p.stopWatch('a');reply(true);await stop;emit('a');expect(events).toEqual(['new-pod']);
  }finally{await p.dispose()}
 });
});
