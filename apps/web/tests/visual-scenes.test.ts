import { expect, it } from 'vitest';
import { lessons, demoCluster, workerIncident, execute } from '@kube/shared';
import { scenes } from '../src/components/visual/scenes';
import { sequenceFor } from '../src/components/visual/sequence';
it('covers every theory section with valid topology, references and examples', () => {
  expect(Object.keys(scenes).sort()).toEqual(lessons.map((l) => l.id).sort());
  for (const l of lessons) {
    const s = scenes[l.id],
      parts = l.steps.flatMap((p, i) =>
        p.type === 'analogy' || p.type === 'explain' ? [i] : [],
      );
    expect(s.chapters).toHaveLength(parts.length);
    expect(s.nodes.length).toBeGreaterThan(3);
    for (const pos of parts) {
      const seq = sequenceFor(l.id, pos);
      expect(seq.length).toBeGreaterThan(0);
      for (const { event, chapter } of seq) {
        expect(chapter.position).toBe(pos);
        expect(s.nodes[event.node]).toBeDefined();
        if (event.source !== null) expect(s.nodes[event.source]).toBeDefined();
      }
    }
    expect(s.command).toBeTruthy();
    expect(s.yaml).toBeTruthy();
  }
});
it('evicts a failed worker and recreates managed Pods on a healthy worker', () => {
  const old = demoCluster(),
    pod = old.objects.find((r) => r.kind === 'Pod')!;
  const failed = workerIncident(old, pod.node!, 'fail').state;
  expect(failed.objects.find((r) => r.name === pod.name)?.status).toBe(
    'Unknown',
  );
  const recovered = workerIncident(failed, pod.node!, 'evict').state;
  const replacement = recovered.objects.find((r) => r.kind === 'Pod')!;
  expect(replacement.name).not.toBe(pod.name);
  expect(replacement.node).not.toBe(pod.node);
  expect(replacement.status).toBe('Running');
  expect(execute(recovered, 'kubectl get pods').ok).toBe(true);
});

import { modelAsset,modelAssetUrl } from '../src/components/visual/model-art';
import { labModels } from '@kube/shared';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
it('uses a real spatial asset for every walkthrough and concept-lab model',()=>{
 const all=Object.entries(scenes).flatMap(([id,s])=>[...s.nodes,...labModels[id].flow.map((label,i)=>({label,shape:s.nodes[i].shape}))]);
 expect(Object.keys(scenes)).toHaveLength(28);
 for(const node of all){const url=modelAssetUrl(node);expect(url).toMatch(/^\/spatial\/.+\.svg$/);expect(existsSync(resolve(process.cwd(),'apps/web/public',url.slice(1)))).toBe(true);}
 expect(scenes.containers.nodes.map(modelAsset)).toEqual(['learning/terminal','learning/store','learning/container','learning/controller','rack','learning/container']);
 expect(modelAsset({label:'arbitrary-name',shape:'gateway',resourceKind:'Service'})).toBe('service');
 expect(modelAsset({label:'arbitrary-name',shape:'store',resourceKind:'PersistentVolumeClaim'})).toBe('claim');
});
