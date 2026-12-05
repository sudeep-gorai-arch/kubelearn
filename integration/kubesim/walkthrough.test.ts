import {describe,it,expect} from 'vitest';
import {nodeAdapter} from './node.js';
import {captureWalkthrough,walkthroughLength,walkthroughModules} from './walkthrough.js';
import {endpointPods} from './adapter.js';
import {sequenceFor} from '../../apps/web/src/components/visual/sequence';
import {lessons} from '@kube/shared';

describe('engine-backed visual walkthroughs',()=>{
 it('preserves absolute frame identities for every curriculum chapter',()=>{
  for(const lesson of lessons){
   const all=sequenceFor(lesson.id);
   expect(all.map(f=>f.frameIndex)).toEqual(all.map((_,i)=>i));
   for(const [position,step] of lesson.steps.entries()){
    if(step.type!=='explain'&&step.type!=='analogy')continue;
    const filtered=sequenceFor(lesson.id,position);
    expect(filtered).toEqual(all.filter(f=>f.chapter.position===position));
    expect(filtered.length).toBeGreaterThan(0);
   }
  }
 });
 for(const id of walkthroughModules){
  it(id+' matches the authored sequence and captures deterministic state',async()=>{
   expect(walkthroughLength(id)).toBe(sequenceFor(id).length);
   const a=await nodeAdapter(),b=await nodeAdapter();
   try{
    const first=await captureWalkthrough(a,id),second=await captureWalkthrough(b,id);
    expect(first).toEqual(second);
    expect(first).toHaveLength(walkthroughLength(id));
    expect(first.every(frame=>frame.state.some(r=>r.kind==='Node'))).toBe(true);
    if(id==='architecture')expect(first.at(-1)?.state.some(r=>r.kind==='Pod'&&r.name==='lesson-demo'&&r.node&&r.ready)).toBe(true);
    if(id==='pods'){
     const web=(state:typeof first[number]['state'])=>state.filter(r=>r.kind==='Pod'&&r.labels.app==='web'&&r.owner);
     const original=web(first[4].state)[0];
     expect(original?.uid).toBeTruthy();
     const replacement=web(first[6].state);
     expect(replacement.some(p=>p.uid!==original.uid&&p.ready)).toBe(true);
     expect(replacement.some(p=>p.uid===original.uid)).toBe(false);
    }
    if(id==='replicasets'){
     const final=first.at(-1)!.state,rs=final.find(r=>r.kind==='ReplicaSet'&&r.name==='lesson-rs');
     expect(rs?.spec.replicas).toBe(2);
     expect(final.filter(p=>p.kind==='Pod'&&p.owner===rs?.key&&p.ready===true)).toHaveLength(2);
    }
    if(id==='deployments'){
     const image=(state:typeof first[number]['state'])=>{const deployment=state.find(r=>r.kind==='Deployment'&&r.name==='web');return JSON.stringify(deployment?.spec.template)};
     expect(image(first[0].state)).toContain('nginx:1.28');
     expect(image(first.at(-1)!.state)).toContain('nginx:1.27');
    }
    if(id==='config'){
     expect(first.at(-1)!.state.find(r=>r.kind==='ConfigMap'&&r.name==='settings')?.data).toMatchObject({mode:'prod'});
     expect(first.at(-1)!.state.some(r=>r.kind==='Secret'&&r.name==='lesson-credential')).toBe(true);
    }
    if(id==='volumes'){
     const claim=(state:typeof first[number]['state'])=>state.find(r=>r.kind==='PersistentVolumeClaim'&&r.name==='walkthrough-claim');
     expect(claim(first[1].state)?.status).toBe('Bound');
     expect(claim(first[1].state)?.boundVolume).toBe('walkthrough-pv');
     expect(claim(first[4].state)?.uid).toBe(claim(first[1].state)?.uid);
     const old=first[2].state.find(r=>r.kind==='Pod'&&r.name==='storage-demo');
     const replacement=first[4].state.find(r=>r.kind==='Pod'&&r.name==='storage-demo');
     expect(old?.uid).toBeTruthy();expect(replacement?.uid).toBeTruthy();
     expect(replacement?.uid).not.toBe(old?.uid);
    }
    if(id==='namespaces'){
     const final=first.at(-1)!.state;
     expect(final.filter(r=>r.kind==='Deployment'&&r.name==='web').map(r=>r.namespace).sort()).toEqual(['default','training']);
     expect(final.some(r=>r.kind==='Pod'&&r.namespace==='training'&&r.ready)).toBe(true);
    }
    if(id==='ingress'){
     expect(JSON.parse(first[2].output)).toMatchObject({ok:true,httpStatus:200});
     expect(JSON.parse(first[5].output)).toMatchObject({ok:false,httpStatus:404});
     expect(JSON.parse(first[7].output)).toMatchObject({ok:true,httpStatus:200});
    }
    if(id==='labels'){
     const final=first.at(-1)!.state,svc=final.find(r=>r.kind==='Service'&&r.name==='web')!;
     expect(final.some(p=>p.kind==='Pod'&&p.name==='lesson-batch'&&p.ready)).toBe(true);
     expect(endpointPods(final,svc).length).toBeGreaterThan(0);
     expect(endpointPods(final,svc).every(p=>p.labels.app==='web')).toBe(true);
    }
    if(id==='probes'){
     const old=first[2].state.find(p=>p.kind==='Pod'&&p.name==='lesson-demo');
     const replacement=first[5].state.find(p=>p.kind==='Pod'&&p.name==='lesson-demo');
     expect(old?.ready).toBe(true);expect(replacement?.ready).toBe(true);expect(replacement?.uid).not.toBe(old?.uid);
    }
    if(id==='jobs'){
     const final=first.at(-1)!.state,job=final.find(r=>r.kind==='Job'&&r.name==='lesson-job');
     expect(job?.spec.completions).toBe(3);
     expect(final.filter(p=>p.kind==='Pod'&&p.owner===job?.key&&p.status==='Succeeded')).toHaveLength(3);
     expect(first.at(-1)?.output).toMatch(/3\/3/);
    }
    if(id==='resources'){
     const final=first.at(-1)!.state;
     expect(final.some(p=>p.kind==='Pod'&&p.name==='lesson-small'&&p.ready&&p.node)).toBe(true);
     const oversized=final.find(p=>p.kind==='Pod'&&p.name==='lesson-oversized');
     expect(oversized).toBeDefined();expect(oversized?.node).toBeFalsy();expect(oversized?.ready).not.toBe(true);
    }
    if(id==='scheduling'){
     const final=first.at(-1)!.state;
     expect(final.find(r=>r.kind==='Node'&&r.name==='worker-2')?.spec.unschedulable).toBe(true);
     expect(final.find(r=>r.kind==='Pod'&&r.name==='lesson-selected')?.node).toBe('worker-2');
     expect(final.find(r=>r.kind==='Pod'&&r.name==='lesson-pending')).toBeDefined();
     expect(final.find(r=>r.kind==='Pod'&&r.name==='lesson-pending')?.node).toBeFalsy();
    }
    if(id==='dns-network'){
     expect(JSON.parse(first[2].output)).toMatchObject({ok:true,fqdn:'web.default.svc.cluster.local'});
     expect(JSON.parse(first[3].output)).toMatchObject({ok:true,httpStatus:200});
     expect(JSON.parse(first[6].output)).toMatchObject({ok:false,reason:'ConnectionRefused'});
     expect(JSON.parse(first[7].output)).toMatchObject({ok:true});
    }
    if(id==='network-policy'){
     expect(JSON.parse(first[3].output)).toMatchObject({ok:true});
     expect(JSON.parse(first[5].output)).toMatchObject({ok:false,reason:'PolicyDenied'});
     expect(JSON.parse(first[6].output)).toMatchObject({ok:true});
    }
    if(id==='containers')expect(first.at(-1)!.state.some(r=>r.kind==='Pod'&&r.name==='lesson-demo'&&r.ready)).toBe(true);
    if(id==='kubectl'||id==='helm-kustomize'){
     const name=id==='kubectl'?'lesson-cli':'lesson-render',previewIndex=id==='kubectl'?4:5;
     const replicas=(i:number)=>first[i].state.find(r=>r.kind==='Deployment'&&r.name===name)?.spec.replicas;
     expect(replicas(previewIndex)).toBe(1);expect(first[previewIndex].output).toContain('Active cluster unchanged.');
     expect(replicas(first.length-1)).toBe(3);
    }
    if(id==='rbac'){
     expect(first[2].output.trim()).toBe('yes');expect(first[3].output.trim()).toBe('no');
     expect(first[4].output.trim()).toBe('no');expect(first[5].output.trim()).toBe('yes');expect(first[6].output.trim()).toBe('no');
    }
    if(id==='security'){
     expect(first[4].output.trim()).toBe('no');expect(first[5].output.trim()).toBe('yes');
     expect(first[3].state.some(r=>r.kind==='Secret'&&r.name==='lesson-private')).toBe(true);
    }
    if(id==='autoscaling'){
     const final=first.at(-1)!.state;
     expect(final.find(r=>r.kind==='Deployment'&&r.name==='web')?.spec.replicas).toBe(4);
     expect(final.filter(p=>p.kind==='Pod'&&p.labels.app==='web'&&p.ready)).toHaveLength(4);
    }
    if(id==='storage-advanced'){
     const final=first.at(-1)!.state;
     expect(final.find(r=>r.kind==='PersistentVolumeClaim'&&r.name==='walkthrough-claim')?.boundVolume).toBe('walkthrough-pv');
     expect(final.some(r=>r.kind==='StorageClass'&&r.name==='lesson-static')).toBe(true);
    }
    if(id==='troubleshooting'){
     expect(first[0].state.some(p=>p.kind==='Pod'&&['ErrImagePull','ImagePullBackOff'].includes(p.status??''))).toBe(true);
     const final=first.at(-1)!.state,svc=final.find(r=>r.kind==='Service'&&r.name==='web')!;
     expect(endpointPods(final,svc).some(p=>p.ready)).toBe(true);
     expect(JSON.stringify(final.find(r=>r.kind==='Deployment'&&r.name==='web')?.spec.template)).toContain('nginx:1.27');
    }
    if(id==='cluster-admin'){
     const original=first[0].state.find(r=>r.kind==='Pod'&&r.labels.app==='web'&&r.ready)!;
     const replacement=first[4].state.find(r=>r.kind==='Pod'&&r.labels.app==='web'&&r.ready)!;
     expect(replacement?.uid).toBeTruthy();expect(replacement.uid).not.toBe(original.uid);expect(replacement.node).not.toBe(original.node);
     expect(first.at(-1)!.state.find(r=>r.kind==='Node'&&r.name===original.node)?.spec.unschedulable).toBe(false);
    }
    if(id==='capstone'){
     expect(JSON.parse(first[4].output)).toMatchObject({ok:false,reason:'NoEndpoints'});
     expect(JSON.parse(first[7].output)).toMatchObject({ok:true,httpStatus:200});expect(JSON.parse(first[8].output)).toMatchObject({ok:true});
    }
    if(id==='services'){
     const state=first.at(-1)!.state,service=state.find(r=>r.kind==='Service'&&r.name==='web');
     expect(service).toBeDefined();
     expect(endpointPods(state,service!).some(p=>p.ready===true)).toBe(true);
    }
   }finally{await a.dispose();await b.dispose()}
  });
 }
 it('stops cancelled playback without running remaining operations',async()=>{
  const a=await nodeAdapter(),controller=new AbortController();
  try{controller.abort();await expect(captureWalkthrough(a,'pods',controller.signal)).rejects.toThrow('cancelled')}
  finally{await a.dispose()}
 });
});
