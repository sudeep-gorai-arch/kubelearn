import Link from 'next/link';
import './visual.css';

export function ModeSwitch({
  path,
  visual,
}: {
  path: string;
  visual: boolean;
}) {
  return (
    <nav className="vis-switch" aria-label="Learning mode">
      <Link
        href={path}
        scroll={false}
        aria-current={visual ? undefined : 'page'}
      >
        Guided Learn
      </Link>
      <Link
        href={path + '?mode=visual'}
        scroll={false}
        aria-current={visual ? 'page' : undefined}
      >
        Visual Learn
      </Link>
    </nav>
  );
}
