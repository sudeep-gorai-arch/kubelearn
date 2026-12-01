'use client';
import Link from 'next/link';
import { useState } from 'react';
import { lessons, lessonGroups } from '@kube/shared';
import Studio from './studio';

export default function Catalog({
  current,
  completed,
}: {
  current: number;
  completed: string[];
}) {
  const [chosen, setChosen] = useState<string>();
  const lesson =
    lessons.find((l) => l.id === chosen) ?? lessons[Math.max(current, 0)];
  const done = completed.includes(lesson.id),
    available = done || lesson.id === lessons[current]?.id;
  return (
    <section className="vis-catalog" aria-label="Visual curriculum">
      <div className="vis-choose">
        <label htmlFor="visual-module">Explore a module</label>
        <select
          id="visual-module"
          value={lesson.id}
          onChange={(e) => setChosen(e.target.value)}
        >
          {lessonGroups.map((group) => (
            <optgroup label={group.title} key={group.id}>
              {group.lessonIds.map((id) => {
                const i = lessons.findIndex((l) => l.id === id);
                return (
                  <option value={id} key={id}>
                    {i + 1}. {lessons[i].title}
                    {completed.includes(id) ? ' · Completed' : ''}
                  </option>
                );
              })}
            </optgroup>
          ))}
        </select>
      </div>
      <Studio key={lesson.id} lessonId={lesson.id} />
      <div className="vis-entry">
        <div>
          <h3>{lesson.title}</h3>
          <p>{lesson.summary}</p>
        </div>
        {available ? (
          <Link
            className="primary"
            href={'/learn/' + lesson.id + '?mode=visual'}
          >
            {done ? 'Revisit lesson' : 'Open lesson'} →
          </Link>
        ) : (
          <p>Complete the previous milestones to unlock this practical.</p>
        )}
      </div>
    </section>
  );
}
