import { expect, it } from 'vitest';
import { lessons } from '@kube/shared';
import { scenes } from '../src/components/visual/scenes';

it('provides a distinct, inspectable visual sequence for each curriculum module', () => {
  expect(Object.keys(scenes).sort()).toEqual(lessons.map((l) => l.id).sort());
  expect(new Set(Object.values(scenes).map((s) => s.title)).size).toBe(
    lessons.length,
  );
  for (const scene of Object.values(scenes)) {
    expect(new Set(scene.frames.map((f) => f[0])).size).toBe(3);
    for (const [name, , state, description] of scene.frames) {
      expect(name.length).toBeGreaterThan(0);
      expect(state.length).toBeGreaterThan(0);
      expect(description.length).toBeGreaterThan(30);
    }
  }
});
