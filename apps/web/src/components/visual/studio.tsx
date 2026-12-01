'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Diagram } from './diagram';
import { scenes } from './scenes';
import './visual.css';

const frameMs = 4800;
const tutorialKey = 'kubelearn.visual.tutorial.v1';
let dismissed = false;

export default function Studio({ lessonId }: { lessonId: string }) {
  const scene = scenes[lessonId];
  const [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1);
  const [selected, select] = useState<number | null>(null),
    [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion(),
    section = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const help = useRef<HTMLButtonElement>(null),
    title = useId();
  const duration = scene.frames.length * frameMs,
    index = Math.min(scene.frames.length - 1, Math.floor(time / frameMs));
  const inspected = scene.frames[selected ?? index];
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
      if (dismissed) { window.clearInterval(timer); return; }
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
    setTime(Math.max(0, Math.min(i, scene.frames.length - 1)) * frameMs);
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
        <button className="vis-button" onClick={openHelp} ref={help}>
          Help
        </button>
      </header>
      <div className="vis-stage">
        <Diagram
          scene={scene}
          index={index}
          fraction={Math.min(1, (time - index * frameMs) / frameMs)}
          reduced={Boolean(reduced)}
          inspected={selected}
          inspect={(i) => {
            setPlaying(false);
            select(i);
          }}
        />
        <div className="vis-readout">
          <span>
            {selected === null ? 'Step ' + (index + 1) + ' / 3' : 'Inspecting'}
          </span>
          <strong>{inspected[0]}</strong>
          <code>{inspected[2]}</code>
        </div>
      </div>
      <p className="vis-caption" aria-live={playing ? 'off' : 'polite'}>
        {inspected[3]}
      </p>
      <div className="vis-steps" aria-label="Scene steps">
        {scene.frames.map((f, i) => (
          <button
            key={f[0]}
            aria-current={i === index ? 'step' : undefined}
            onClick={() => move(i)}
          >
            <span>{i + 1}</span>
            {f[0]}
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
          disabled={index === 2}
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
        <button
          onClick={() => void fullscreen()}
          aria-pressed={expanded || fallback}
        >
          {expanded || fallback ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="vis-help"
        onClose={closeHelp}
      >
        <div className="modal-content">
          <h2 id={title}>Explore a visual lesson</h2>
          <p>
            Press Play to follow the sequence, or choose a numbered step. Select
            a component to pause and inspect its role.
          </p>
          <p>
            Use the speed control to set the pace. Complete the lesson’s quizzes
            and practicals to earn its XP once across both modes.
          </p>
          <form method="dialog">
            <button className="primary">Got it</button>
          </form>
        </div>
      </dialog>
    </section>
  );
}
