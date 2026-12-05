'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Diagram } from './diagram';
import { scenes } from './scenes';
import { sequenceFor } from './sequence';
import { EngineWalkthrough } from './engine-walkthrough';
import { hasEngineWalkthrough } from '../../../../../integration/kubesim/walkthrough';
import { ConceptLab } from '../concept-lab';
import { ClusterLab } from './cluster-lab';
import dynamic from 'next/dynamic';
const EnginePlayground = dynamic(() => import('../playground').then(m => m.Playground), {
  loading: () => <p role="status">Loading KubeSim workspace…</p>,
});
const engineSandboxAvailable = process.env.NEXT_PUBLIC_KUBESIM_PLAYGROUND === 'true';
import { useMemo } from 'react';
import './visual.css';

const frameMs = 4800;
const tutorialKey = 'kubelearn.visual.tutorial.v2';
let dismissed = false;

export default function Studio({
  lessonId,
  position,
  memory,
}: {
  lessonId: string;
  position?: number;
  memory?: Map<string, number>;
}) {
  const scene = scenes[lessonId];
  const sequence = useMemo(
    () => sequenceFor(lessonId, position),
    [lessonId, position],
  );
  const slot = lessonId + '.' + (position ?? 'preview');
  const [tab, setTab] = useState<'walkthrough' | 'practice' | 'sandbox'>(
    'walkthrough',
  );
  const [independent, setIndependent] = useState(false);
  const [conceptSandbox, setConceptSandbox] = useState(false);
  const [visited, setVisited] = useState({ practice: false, sandbox: false });
  const [time, setTime] = useState(() => memory?.get(slot) ?? 0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1);
  const [selected, select] = useState<number | null>(null),
    [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion(),
    section = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const help = useRef<HTMLButtonElement>(null),
    title = useId();
  const duration = sequence.length * frameMs,
    index = Math.min(sequence.length - 1, Math.floor(time / frameMs));
  const event = sequence[index].event,
    chapter = sequence[index].chapter.step;
  const fullLength = scene.chapters.reduce((n, chapter) => n + chapter.length, 0);
  const engineFrame = sequence[index].frameIndex;
  const states: Record<number, string> = {};
  sequence.slice(0, index + 1).forEach((s) => {
    states[s.event.node] = s.event.status;
  });
  const inspected =
    selected === null
      ? event
      : (sequence
          .slice(0, index + 1)
          .reverse()
          .find((s) => s.event.node === selected)?.event ??
        scene.events.find((e) => e.node === selected)!);
  useEffect(() => {
    memory?.set(slot, time);
  }, [time, memory, slot]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      raf = 0;
    const tick = (now: number) => {
      const elapsed = now - last;
      if (elapsed >= 40) {
        last = now;
        setTime((t) => Math.min(duration, t + elapsed * speed));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hide = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [playing, speed, duration]);
  const finished = time >= duration;
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(() => setPlaying(false), 0);
    return () => clearTimeout(timer);
  }, [finished]);
  useEffect(() => {
    let seen = dismissed;
    try {
      seen ||= localStorage.getItem(tutorialKey) === 'seen';
    } catch {}
    if (seen) return;
    // Defer to the existing guest notice if it is already open.
    const timer = window.setInterval(() => {
      if (dismissed) {
        window.clearInterval(timer);
        return;
      }
      if (document.querySelector('dialog[open]')) return;
      setPlaying(false);
      dialog.current?.showModal();
      window.clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const sync = () => setExpanded(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  function move(i: number) {
    setPlaying(false);
    select(null);
    setTime(Math.max(0, Math.min(i, sequence.length - 1)) * frameMs);
  }
  function play() {
    if (finished) setTime(0);
    select(null);
    setPlaying(!playing || finished);
  }
  function openHelp() {
    setPlaying(false);
    dialog.current?.showModal();
  }
  function closeHelp() {
    dismissed = true;
    try {
      localStorage.setItem(tutorialKey, 'seen');
    } catch {}
    help.current?.focus();
  }
  const [fallback, setFallback] = useState(false);
  // The fallback uses the page section itself so playback and keyboard focus survive the transition.
  async function fullscreen() {
    if (fallback) {
      setFallback(false);
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    try {
      if (!section.current?.requestFullscreen) throw Error();
      await section.current.requestFullscreen();
    } catch {
      setFallback(true);
    }
  }
  useEffect(() => {
    if (!fallback) return;
    const previous = document.activeElement as HTMLElement | null;
    const el = section.current;
    function key(e: KeyboardEvent) {
      if (dialog.current?.open) return;
      if (e.key === 'Escape') setFallback(false);
      if (e.key === 'Tab' && el) {
        const items = Array.from(
          el.querySelectorAll<HTMLElement>(
            'button:enabled,select,[tabindex="0"]',
          ),
        ).filter((x) => x.getClientRects().length);
        if (e.shiftKey && document.activeElement === items[0]) {
          e.preventDefault();
          items.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
          e.preventDefault();
          items[0]?.focus();
        }
      }
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [fallback]);
  return (
    <section
      ref={section}
      className={'vis-studio' + (fallback ? ' vis-expanded' : '')}
      aria-label="Visual lesson player"
      role={fallback ? 'dialog' : undefined}
      aria-modal={fallback || undefined}
    >
      <header className="vis-head">
        <div>
          <span className="section-kicker">Visual Learn</span>
          <h2>{scene.title}</h2>
        </div>
        <div className="vis-camera">
          {' '}
          <button
            onClick={() => void fullscreen()}
            aria-pressed={expanded || fallback}
          >
            {expanded || fallback ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
          <button className="vis-button" onClick={openHelp} ref={help}>
            Help
          </button>
        </div>
      </header>
      <nav className="vis-tabs" aria-label="Visual workspace">
        {(['walkthrough', 'practice', 'sandbox'] as const).map((v, i) => (
          <button
            key={v}
            aria-pressed={tab === v}
            onClick={() => {
              setPlaying(false);
              if (v !== 'walkthrough')
                setVisited((prev) => ({ ...prev, [v]: true }));
              setTab(v);
            }}
          >
            {['Walkthrough', 'Module practice', 'Cluster sandbox'][i]}
          </button>
        ))}
      </nav>
      {visited.practice && (
        <div hidden={tab !== 'practice'}>
          <label>
            Exercise{' '}
            <select
              value={independent ? 'independent' : 'guided'}
              onChange={(e) => setIndependent(e.target.value === 'independent')}
            >
              <option value="guided">Guided scenario</option>
              <option value="independent">Independent objective</option>
            </select>
          </label>
          <p>Practice locally. Earn lesson XP through the assessed lesson.</p>
          <ConceptLab
            key={String(independent)}
            visual
            practiceOnly
            active={tab === 'practice'}
            quizId=""
            onPass={() => {}}
            step={{
              title: scene.title,
              type: 'concept-lab',
              labId: lessonId,
              mode: independent ? 'independent' : 'guided',
            }}
          />
        </div>
      )}
      <div hidden={tab !== 'sandbox'}>
        {visited.sandbox && <>
          {engineSandboxAvailable && <button type="button" aria-pressed={conceptSandbox} onClick={() => setConceptSandbox(v => !v)}>
            {conceptSandbox ? 'Open KubeSim cluster' : 'Explore focused concept controls'}
          </button>}
          {engineSandboxAvailable && <div hidden={conceptSandbox}><EnginePlayground standalone learningSandbox visible={tab === 'sandbox' && !conceptSandbox}/></div>}
          {(!engineSandboxAvailable || conceptSandbox) && <ClusterLab />}
        </>}
      </div>
      <div hidden={tab !== 'walkthrough'}>
        <div className="vis-spread">
          <div className="vis-stage">
            <Diagram
              title={scene.title}
              nodes={scene.nodes}
              events={scene.events}
              active={event}
              states={states}
              fraction={Math.min(1, (time - index * frameMs) / frameMs)}
              reduced={Boolean(reduced)}
              selected={selected}
              inspect={(i) => {
                setPlaying(false);
                select((chosen) => (chosen === i ? null : i));
              }}
            />
            <div className="vis-readout">
              <span>
                {selected === null
                  ? 'Step ' + (index + 1) + ' / ' + sequence.length
                  : 'Inspecting'}
              </span>
              <strong>{scene.nodes[inspected.node].label}</strong>
              <code>{inspected.status}</code>
            </div>
          </div>
          <aside className="vis-theory">
            <span className="section-kicker">
              {selected === null ? 'Theory' : 'Component inspector'}
            </span>
            <h3>
              {selected === null
                ? chapter.title
                : scene.nodes[inspected.node].label}
            </h3>
            <p className="vis-caption" aria-live={playing ? 'off' : 'polite'}>
              {inspected.body}
            </p>
            <details>
              <summary>Read theory section</summary>
              <p>{chapter.body}</p>
            </details>
            <details>
              <summary>Command and YAML</summary>
              <pre>{scene.command}</pre>
              <small>Manifest excerpt</small>
              <pre>{scene.yaml}</pre>
            </details>
          </aside>
        </div>
        <label className="vis-timeline">
          Playback timeline
          <input
            type="range"
            min={0}
            max={duration}
            step={80}
            value={time}
            aria-valuetext={'Step ' + (index + 1) + ' of ' + sequence.length}
            onChange={(e) => {
              setPlaying(false);
              select(null);
              setTime(Number(e.target.value));
            }}
          />
        </label>
        <div className="vis-steps" aria-label="Scene steps">
          {sequence.map((stage, i) => (
            <button
              key={i}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => move(i)}
            >
              <span>{i + 1}</span>
              {scene.nodes[stage.event.node].label}
            </button>
          ))}
        </div>
        <div className="vis-controls" aria-label="Playback controls">
          <button className="vis-play" onClick={play}>
            {playing && !finished ? 'Pause' : 'Play'}
          </button>
          <button
            onClick={() => {
              setTime(0);
              select(null);
              setPlaying(true);
            }}
          >
            Replay
          </button>
          <button
            disabled={index === 0}
            onClick={() => move(index - 1)}
            aria-label="Previous scene step"
          >
            ←
          </button>
          <button
            disabled={index === sequence.length - 1}
            onClick={() => move(index + 1)}
            aria-label="Next scene step"
          >
            →
          </button>
          <label>
            Speed{' '}
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.5, 1, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        </div>
        {tab === 'walkthrough' && lessonId === 'stateful-daemon' && (
          <p role="note">Concept illustration: StatefulSet and DaemonSet controllers are not supported by the pinned KubeSim engine. No live controller execution is claimed.</p>
        )}
        {tab === 'walkthrough' && lessonId === 'operators-gitops' && (
          <p role="note">Concept illustration: CRDs, custom controllers and GitOps synchronization are not supported by the pinned KubeSim engine. No live operator execution is claimed.</p>
        )}
        {hasEngineWalkthrough(lessonId) && engineFrame >= 0 && (
          <details className="vis-engine-evidence"><summary>Inspect simulated cluster state</summary><EngineWalkthrough key={lessonId} lessonId={lessonId} frameIndex={engineFrame} sequenceLength={fullLength} visible={tab === 'walkthrough'}/></details>
        )}
      </div>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="lab-help-dialog vis-help"
        onClose={closeHelp}
        onCancel={(e) => { e.preventDefault(); dialog.current?.close(); }}
        onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      >
        <div className="lab-help-content">
          <div className="lab-help-head">
            <span className="lab-kicker">VISUAL LEARN QUICK START</span>
            <button type="button" className="lab-icon-button" aria-label="Close visual guide" onClick={() => dialog.current?.close()}>×</button>
          </div>
          <div className="lab-help-symbol" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="14" rx="3"/><path d="m10 7 5 3-5 3zM8 21h8m-4-4v4"/></svg>
          </div>
          <h2 id={title}>Explore a visual lesson</h2>
          <p>
            Play or scrub the timeline to follow the theory. Drag the diagram or
            focus it and use arrow keys to pan. Zoom in to inspect a resource.
            Select a component to pause and inspect its role.
          </p>
          <p>
            Try the module objective or run commands in the KubeSim cluster sandbox.
            Focused concept controls remain available for concepts outside the engine. Complete the lesson’s quizzes and practicals to
            earn its XP once across both modes.
          </p>
          <div className="lab-help-actions">
            <button type="button" className="outline-button" onClick={() => dialog.current?.close()}>Skip for now</button>
            <button type="button" className="primary" onClick={() => dialog.current?.close()}>Start exploring →</button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
