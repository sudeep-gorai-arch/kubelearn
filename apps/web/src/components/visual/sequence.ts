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
  // Assign absolute identities before chapter filtering.
  let frameIndex = 0;
  return scene.chapters.flatMap((indices, c) =>
    indices.map((index) => ({
      event: scene.events[index],
      chapter: chapters[c],
      frameIndex: frameIndex++,
    })),
  ).filter(frame => position === undefined || frame.chapter.position === position);
}
