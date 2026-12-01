'use client';
import { useState } from 'react';
import { labModels, type LabOutcome } from '@kube/shared';
import { Diagram } from './diagram';
import { scenes } from './scenes';
export function ModelDiagram({
  id,
  outcome,
  values,
  update,
  disabled,
  guided,
}: {
  id: string;
  outcome: LabOutcome;
  values: string[];
  update: (i: number, value: string) => void;
  disabled: boolean;
  guided: boolean;
}) {
  const m = labModels[id],
    s = scenes[id],
    [focused, setFocused] = useState(0);
  const nodes = m.flow.map((label, i) => ({ label, shape: s.nodes[i].shape }));
  const events = nodes.map((_, i) => ({
    node: i,
    source: i ? i - 1 : null,
    status: outcome.values[i],
    body: m.concept,
    action: !outcome.healthy && i === nodes.length - 1 ? 'fail' : 'reconcile',
  }));
  return (
    <div className="vis-model">
      <Diagram
        title={m.title + ' simulation'}
        nodes={nodes}
        events={events}
        active={events[focused]}
        fraction={1}
        reduced
        selected={focused}
        inspect={setFocused}
        states={Object.fromEntries(outcome.values.entries())}
      />
      <div className="concept-controls">
        {m.controls.map((c, i) => (
          <label key={c.label}>
            <span>{c.label}</span>
            <select
              value={values[i]}
              disabled={disabled}
              onFocus={() => setFocused(i)}
              onChange={(e) => {
                setFocused(i);
                update(i, e.target.value);
              }}
            >
              {c.values.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            {guided && <small>Try: {m.guide[i]}</small>}
          </label>
        ))}
      </div>
      <p className="vis-model-status">
        <strong>{m.flow[focused]}</strong> · {outcome.values[focused]} —{' '}
        {outcome.message}
      </p>
    </div>
  );
}
