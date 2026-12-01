import { lessons } from '@kube/shared';
import { scenes } from './scenes';
export function sequenceFor(lessonId: string, position?: number) {
  const lesson = lessons.find((l) => l.id === lessonId)!,
    scene = scenes[lessonId];
  const chapters = lesson.steps.flatMap((step, position) =>
    step.type === 'explain' || step.type === 'analogy'
      ? [{ step, position }]
      : [],
  );
  return scene.chapters.flatMap((indices, c) =>
    position === undefined || chapters[c].position === position
      ? indices.map((index) => ({
          event: scene.events[index],
          chapter: chapters[c],
        }))
      : [],
  );
}
