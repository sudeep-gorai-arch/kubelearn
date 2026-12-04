import {describe,it,expect} from 'vitest';
import {parse} from 'yaml';
import {nodeAdapter} from './node';
describe('native KubeSim terminal formatting',()=>{
 it('returns native text, structured output and correct resource changes',async()=>{
  const a=await nodeAdapter();try{
   const cmd=(id:string,command:string)=>a.execute(id,command);
   const get=await cmd('get','kubectl get pods');expect(get.ok).toBe(true);expect(get.text).toMatch(/^NAME\s+READY\s+STATUS\s+RESTARTS\s+AGE\n/);
   expect(get.text).not.toContain('apiVersion');expect(get.results[0].stdout).toBe(get.text);
   const pod=get.state.find(x=>x.kind==='Pod')!;
   expect(get.text).toContain(pod.name);
   expect((await cmd('wide','kubectl get pods -o wide')).text).toMatch(/AGE\s+IP\s+NODE/);
   expect((await cmd('all','kubectl get pods -A')).text).toMatch(/^NAMESPACE\s+NAME/);
   expect((await cmd('noheaders','kubectl get pods --no-headers')).text).toMatch(/^web-/);
   expect((await cmd('name','kubectl get pods -o name')).text.trim()).toBe('pod/'+pod.name);
   const json=await cmd('json','kubectl get pods -o json'),yaml=await cmd('yaml','kubectl get pods -o yaml');
   expect(JSON.parse(json.text)).toMatchObject({kind:'List',items:[{metadata:{name:pod.name}}]});
   expect(parse(yaml.text)).toEqual(JSON.parse(json.text));
   expect((await cmd('ns','kubectl create namespace demo')).text).toBe('namespace/demo created\n');
   expect((await cmd('expose','kubectl expose deployment web --port=80')).text).toBe('service/web exposed\n');
   expect((await cmd('delete','kubectl delete pod '+pod.name)).text).toBe('pod "'+pod.name+'" deleted\n');
   const after=await a.advanceTime(12000);expect(after.some(x=>x.kind==='Pod'&&x.ready&&x.uid!==pod.uid&&x.name!==pod.name)).toBe(true);
   const denied=await cmd('denied','kubectl get secrets -A --as=guest');expect(denied.ok).toBe(false);expect(denied.text).toContain('Forbidden');
   const watch=await cmd('watch','kubectl get pods -w');expect(watch.ok).toBe(false);expect(watch.results[0].unsupported).toBe(true);
  }finally{await a.dispose()}
 });
});
