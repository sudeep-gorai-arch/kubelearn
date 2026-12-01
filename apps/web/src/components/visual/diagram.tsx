import { useId } from 'react';
import type { Frame, Scene, Shape } from './scenes';

const palette = {
  terminal: ['#f4c398', '#c57955', '#84503d'],
  store: ['#a5d7d2', '#398b8a', '#286569'],
  control: ['#bfd4dc', '#577f92', '#36596c'],
  workload: ['#9cdbbf', '#469b83', '#306b62'],
  gateway: ['#f1ae95', '#bc6954', '#874c41'],
};

function Hardware({ shape }: { shape: Shape }) {
  const [top, left, right] = palette[shape];
  if (shape === 'store')
    return (
      <g>
        {[-2, -11, -20].map((y) => (
          <g key={y} transform={`translate(0 ${y})`}>
            <path
              d="M-26 -4a26 10 0 0 0 52 0v8a26 10 0 0 1-52 0Z"
              fill={left}
            />
            <ellipse cy="-4" rx="26" ry="10" fill={top} stroke={right} />
          </g>
        ))}
      </g>
    );
  if (shape === 'terminal')
    return (
      <g strokeLinejoin="round">
        <path d="m-29 6 34 15 25-13-34-15Z" fill={top} stroke={right} />
        <path
          d="m-22 1 32 14v-28l-32-14Z"
          fill={right}
          stroke={left}
          strokeWidth="3"
        />
        <path
          d="m-16-15 4 5-4 1m8 1 9 4"
          fill="none"
          stroke={top}
          strokeWidth="2"
        />
      </g>
    );
  const height = shape === 'control' ? 13 : 20;
  const box = (y: number, w: number) => (
    <g transform={`translate(0 ${y})`}>
      <path
        d={`M0 ${-w / 2}l${w} ${w / 2}L0 ${w / 2}l${-w} ${-w / 2}Z`}
        fill={top}
      />
      <path d={`M${-w} 0 0 ${w / 2}v${height}l${-w} ${-w / 2}Z`} fill={left} />
      <path
        d={`M0 ${w / 2} ${w} 0v${height}L0 ${w / 2 + height}Z`}
        fill={right}
      />
      <path
        d={`m${w - 12} 11 7 -3`}
        stroke={top}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>
  );
  return (
    <g>
      {box(-14, 29)}
      {shape === 'control' && box(-30, 25)}
      {shape === 'gateway' && (
        <path
          d="m-15-14 15-7 15 7m-7-1 7 1-2-5m-13 8-6-3"
          fill="none"
          stroke={right}
          strokeWidth="2.5"
        />
      )}
      {shape === 'workload' && (
        <path
          d="m-12-14 12-5 11 5-11 5Z"
          fill="none"
          stroke={right}
          strokeWidth="2"
        />
      )}
    </g>
  );
}

const points = [
  [76, 119],
  [223, 63],
  [370, 123],
];
export function Diagram({
  scene,
  index,
  fraction,
  reduced,
  inspected,
  inspect,
}: {
  scene: Scene;
  index: number;
  fraction: number;
  reduced: boolean;
  inspected: number | null;
  inspect: (n: number) => void;
}) {
  const id = useId().replace(/:/g, '');
  const flow = (from: number, to: number) => {
    const [x, y] = points[from],
      [u, v] = points[to];
    return `M${x} ${y} L${(x + u) / 2} ${(y + v) / 2} L${u} ${v}`;
  };
  const source = (i: number) => scene.sources?.[i - 1] ?? Math.max(0, i - 1);
  const from = points[source(index)],
    to = points[index];
  const travel = Math.min(1, fraction * 1.65);
  // Control messages and packets travel to the receiving component before it changes state.
  const x = from[0] + (to[0] - from[0]) * travel,
    y = from[1] + (to[1] - from[1]) * travel;
  function component(frame: Frame, i: number) {
    const active = i === index,
      [cx, cy] = points[i];
    const lifecycle = scene.flow === 'lifecycle';
    const materialize =
      active && lifecycle && !reduced ? Math.min(1, 0.65 + fraction) : 1;
    const lift =
      active && lifecycle && !reduced ? Math.max(0, 1 - fraction * 3) * 12 : 0;
    return (
      <g
        key={frame[0]}
        className="vis-node"
        transform={`translate(${cx} ${cy})`}
        role="button"
        tabIndex={0}
        aria-label={`Inspect ${frame[0]}`}
        aria-pressed={inspected === i}
        onClick={() => inspect(i)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inspect(i);
          }
        }}
      >
        <rect
          className="vis-hit"
          x="-63"
          y="-54"
          width="126"
          height="105"
          rx="14"
          fill="transparent"
        />
        <path
          d="M-47 0 0-20 47 0 0 21Z"
          className={active ? 'vis-base active' : 'vis-base'}
        />
        <path d="m-47 0 47 21 47-21v4L0 25-47 4Z" className="vis-base-edge" />
        <g
          opacity={lifecycle && i > index ? 0.42 : 1}
          transform={`translate(0 ${-4 - lift}) scale(${materialize})`}
        >
          <Hardware shape={frame[1]} />
        </g>
        {i <= index && (
          <g transform="translate(35 7)" aria-hidden="true">
            <circle r="5.5" fill="#28675a" />
            <path
              d="m-2.5 0 1.5 2 3.6-4"
              fill="none"
              stroke="#fff"
              strokeWidth="1.3"
            />
          </g>
        )}
        <text y="45" textAnchor="middle" className="vis-node-label">
          {frame[0]}
        </text>
      </g>
    );
  }
  return (
    <svg
      className="vis-diagram"
      viewBox="0 0 446 195"
      role="group"
      aria-label={scene.title}
    >
      <defs>
        <pattern id={id} width="34" height="16" patternUnits="userSpaceOnUse">
          <path d="M0 0 34 16m0-16L0 16" className="vis-grid" fill="none" />
        </pattern>
      </defs>
      <rect width="446" height="195" rx="12" fill={`url(#${id})`} />
      {[1, 2].map((i) => (
        <path
          key={i}
          d={flow(source(i), i)}
          className={i <= index ? 'vis-line reached' : 'vis-line'}
        />
      ))}
      {index > 0 && !reduced && travel < 1 && (
        <g transform={`translate(${x} ${y})`} className="vis-signal">
          {scene.flow === 'traffic' ? (
            <>
              <circle r="9" opacity=".2" />
              <circle r="4.5" />
            </>
          ) : (
            <path d="m0-5 8 4-8 5-8-5Z" />
          )}
        </g>
      )}
      {scene.frames.map(component)}
    </svg>
  );
}
