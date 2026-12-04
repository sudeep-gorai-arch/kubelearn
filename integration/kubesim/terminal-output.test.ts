import {describe,it,expect} from 'vitest';
import {nodeAdapter} from './node.js';
import {terminalPlan,terminalText} from './terminal-output.js';
import {parse} from 'yaml';

describe('kubectl terminal presentation',()=>{
 it('prints native Pod columns, virtual age, names, JSON and YAML',async()=>{
  const a=await nodeAdapter();try{
   const get=await a.execute('get','kubectl get pods');
   const pod=get.state.find(x=>x.kind==='Pod')!;
   expect(get.text).toMatch(/^NAME\s+READY\s+STATUS\s+RESTARTS\s+AGE\n/);
   expect(get.text).toContain(pod.name);expect(get.text).not.toContain('apiVersion');
   expect(get.text).toMatch(/1\/1\s+Running\s+0\s+4s/);
   const wide=await a.execute('wide','kubectl get pods -o wide');
   expect(wide.text).toMatch(/AGE\s+IP\s+NODE\s+NOMINATED NODE\s+READINESS GATES/);
   expect(wide.text).toContain('worker-1');
   const noHeader=await a.execute('noHeader','kubectl get po --no-headers');
   expect(noHeader.text).toMatch(/^web-/);
   const named=await a.execute('name','kubectl get pods -o name');
   expect(named.text.trim()).toBe('pod/'+pod.name);
   const json=await a.execute('json','kubectl get pods -o json');
   expect(JSON.parse(json.text)).toMatchObject({apiVersion:'v1',kind:'List',items:[{metadata:{name:pod.name}}]});
   const yaml=await a.execute('yaml','kubectl get pods -o yaml');
   expect(parse(yaml.text)).toEqual(JSON.parse(json.text));
   const single=await a.execute('single','kubectl get pod/'+pod.name+' -o yaml');
   expect(parse(single.text)).toMatchObject({kind:'Pod',metadata:{name:pod.name}});
   expect((await a.execute('empty','kubectl get pods -l app=absent')).text).toBe('No resources found in default namespace.\n');
   expect((await a.execute('deployment','kubectl get deploy')).text).toMatch(/^NAME\s+READY\s+UP-TO-DATE\s+AVAILABLE\s+AGE/);
   expect((await a.execute('nodes','kubectl get nodes')).text).toMatch(/^NAME\s+STATUS\s+ROLES\s+AGE\s+VERSION/);
   const discovery=await a.execute('api','kubectl api-resources');expect(discovery.text).toMatch(/^NAME\s+SHORTNAMES\s+APIVERSION\s+NAMESPACED\s+KIND/);
   expect((await a.execute('namespace','kubectl create namespace demo')).text).toBe('namespace/demo created\n');
   expect((await a.execute('delete','kubectl delete pod '+pod.name)).text).toBe('pod "'+pod.name+'" deleted\n');
   const healed=await a.advanceTime(12000);expect(healed.some(x=>x.kind==='Pod'&&x.ready&&x.uid!==pod.uid)).toBe(true);
  }finally{await a.dispose()}
 });
 it('keeps errors and unsupported commands native and avoids altering quoted selectors or impersonation',async()=>{
  const a=await nodeAdapter();try{
   const bad=await a.execute('bad','kubectl get pods -A');expect(bad.ok).toBe(false);expect(bad.text).toContain('Unsupported');
   const missing=await a.execute('missing','kubectl get pod missing -o yaml');expect(missing.ok).toBe(false);expect(missing.text).toContain('NotFound');
   const ignored=await a.execute('ignored','kubectl get pod missing --ignore-not-found -o yaml');expect(ignored.ok).toBe(true);expect(ignored.text).toBe('');
   const invalid=await a.execute('invalid','kubectl get pods -n --no-headers default');expect(invalid.ok).toBe(false);
   expect(terminalPlan('kubectl get pods -l "app=web" --as=student -o wide').command).toBe('kubectl get pods -l "app=web" --as=student -o json');
   expect(terminalPlan('kubectl get pods | cat').command).toBe('kubectl get pods | cat');
   expect(terminalPlan('kubectl get pods -o wide -o yaml').command).toBe('kubectl get pods -o wide -o yaml');
  }finally{await a.dispose()}
 });
 it('does not leak Secret values in default columns or mask failed commands',()=>{
  const raw={exitCode:0,stdout:JSON.stringify([{kind:'Secret',apiVersion:'v1',metadata:{name:'secret'},type:'Opaque',data:{password:'sensitive'}}]),stderr:'',revision:'1',virtualTime:0};
  const p=terminalPlan('kubectl get secrets');expect(terminalText(p,raw)).toContain('Opaque');expect(terminalText(p,raw)).not.toContain('sensitive');
  expect(terminalText(p,{...raw,exitCode:1,stdout:'',stderr:'Forbidden'})).toBe('Forbidden');
 });
});
