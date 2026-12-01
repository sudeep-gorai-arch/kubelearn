'use client';

import { useState, useSyncExternalStore } from 'react';
import { accountWrite, useSession } from '../session';
import './visual.css';
type Mode = 'guided' | 'visual';
const key = 'kubelearn.guest.learningMode';
const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify);
  window.addEventListener(key, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(key, notify);
  };
};
function guestMode(): Mode {
  try {
    return localStorage.getItem(key) === 'visual' ? 'visual' : 'guided';
  } catch {
    return 'guided';
  }
}
export function useLearningMode(explicit?: string | null) {
  const session = useSession(),
    guest = useSyncExternalStore(subscribe, guestMode, () => 'guided' as Mode);
  return (
    (explicit === 'visual' || explicit === 'guided'
      ? explicit
      : session.status === 'signed-in'
        ? session.profile?.learningMode
        : session.status === 'guest'
          ? guest
          : 'guided') === 'visual'
  );
}
export function ModeSwitch({
  path,
  visual,
}: {
  path: string;
  visual: boolean;
}) {
  const session = useSession(),
    [error, setError] = useState(false);
  async function remember(mode: Mode) {
    setError(false);
    try {
      if (session.status === 'signed-in')
        await accountWrite('/me/learning-mode', { learningMode: mode });
      else if (session.status === 'guest') {
        localStorage.setItem(key, mode);
        window.dispatchEvent(new Event(key));
      } else setError(true);
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <nav className="vis-switch" aria-label="Learning mode">
        {(['guided', 'visual'] as const).map((mode) => (
          <a
            key={mode}
            href={path + '?mode=' + mode}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              // This changes only the presentation. Keep the current lesson and its exercise mounted.
              window.history.pushState(null, '', path + '?mode=' + mode);
              void remember(mode);
            }}
            aria-current={visual === (mode === 'visual') ? 'page' : undefined}
          >
            {mode === 'guided' ? 'Guided Learn' : 'Visual Learn'}
          </a>
        ))}
      </nav>
      {error && (
        <p role="alert">
          This view is open. Choose the mode again to retry saving your
          preference.
        </p>
      )}
    </>
  );
}
