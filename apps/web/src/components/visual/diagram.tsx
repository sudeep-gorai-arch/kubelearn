import { useId, useState, useRef } from 'react';
import type { DiagramNode, SceneEvent, Shape } from './scenes';

const palette = {
  node: ['#b9d3e5', '#527394', '#344c6c'],
  pod: ['#99dac7', '#3d8c76', '#285b51'],
  container: ['#f6cb89', '#bd8b44', '#795625'],
  terminal: ['#f4c398', '#c57955', '#84503d'],
  store: ['#a5d7d2', '#398b8a', '#286569'],
  control: ['#bfd4dc', '#577f92', '#36596c'],
  workload: ['#9cdbbf', '#469b83', '#306b62'],
  gateway: ['#f1ae95', '#bc6954', '#874c41'],
};

function Hardware({ shape }: { shape: Shape }) {
  const [top, left, right] = palette[shape];
  if (shape === 'node')
    return (
      <g>
        <path d="m-35-14 33-16 36 17-32 16Z" fill={top} />
        <path d="m-35-14 37 17v27l-37-17Z" fill={left} />
        <path d="m2 3 32-16v27L2 30Z" fill={right} />
        {[0, 7, 14].map((y) => (
          <path
            key={y}
            d={`m-29 ${y - 6} 22 10`}
            stroke={top}
            strokeWidth="2"
          />
        ))}
      </g>
    );
  if (shape === 'pod')
    return (
      <g>
        <path
          d="m-26-12 25-13 28 13v24L0 27-26 13Z"
          fill={left}
          stroke={right}
        />
        <path d="m-26-12 25 13 28-13-27-13Z" fill={top} />
        <path d="m0 1 27-13v24L0 27Z" fill={right} />
        <path d="m-15-12 14-7 15 7-15 7Z" fill={left} />
      </g>
    );
  if (shape === 'container')
    return (
      <g>
        <path d="m-30-10 18-10 42 18-18 10Z" fill={top} />
        <path d="m-30-10 42 18v15l-42-18Z" fill={left} />
        <path d="m12 8 18-10v16L12 23Z" fill={right} />
        {[-22, -13, -4, 5].map((x, i) => (
          <path
            key={x}
            d={`M${x} ${i * 4 - 4}v9`}
            stroke={right}
            strokeWidth="2"
          />
        ))}
      </g>
    );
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

type Props = {
  title: string;
  nodes: DiagramNode[];
  events: SceneEvent[];
  active: SceneEvent;
  fraction: number;
  reduced: boolean;
  selected: number | null;
  inspect: (n: number) => void;
  states: Record<number, string>;
  pulse?: number;
};
const colors: Record<string, string> = {
  traffic: '#247f8b',
  create: '#2a8971',
  recover: '#307852',
  fail: '#b94e3f',
  scale: '#7863a1',
  schedule: '#89713a',
  bind: '#397e91',
};
export function Diagram({
  title,
  nodes,
  events,
  active,
  fraction,
  reduced,
  selected,
  inspect,
  states,
  pulse,
}: Props) {
  const id = useId().replace(/:/g, ''),
    svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1),
    [offset, setOffset] = useState([0, 0]);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
      null,
    ),
    moved = useRef(false);
  const cols = nodes.length < 5 ? 2 : 3,
    width = cols * 157 + 10,
    height = 94 + Math.ceil(nodes.length / cols) * 108;
  function point(i: number) {
    const row = Math.floor(i / cols),
      c = row % 2 ? cols - 1 - (i % cols) : i % cols;
    return [82 + c * 157, 75 + row * 108 + (c % 2) * 26];
  }
  const vw = width / zoom,
    vh = height / zoom;
  function bound(n: number, limit: number) {
    return Math.min(limit, Math.max(-limit, n));
  }
  function pan(dx: number, dy: number) {
    setOffset(([x, y]) => [
      bound(x + dx, width * 0.6),
      bound(y + dy, height * 0.6),
    ]);
  }
  function reset() {
    setZoom(1);
    setOffset([0, 0]);
  }
  const edges = Array.from(
    new Map(
      events
        .filter((e) => e.source !== null && e.source !== e.node)
        .map((e) => [e.source + '-' + e.node, e]),
    ).values(),
  );
  const dest = point(active.node),
    src = point(active.source ?? active.node),
    t = Math.min(1, fraction * 1.45);
  const color = colors[active.action] ?? '#527987';
  return (
    <div className="vis-canvas">
      <div className="vis-camera" aria-label="Diagram viewport">
        <button
          title="Zoom out"
          aria-label="Zoom out"
          disabled={zoom <= 0.75}
          onClick={() => setZoom((v) => Math.max(0.75, v - 0.25))}
        >
          −
        </button>
        <output>{Math.round(zoom * 100)}%</output>
        <button
          title="Zoom in"
          aria-label="Zoom in"
          disabled={zoom >= 3}
          onClick={() => setZoom((v) => Math.min(3, v + 0.25))}
        >
          +
        </button>
        <button onClick={reset}>Fit diagram</button>
      </div>
      <svg
        ref={svg}
        className="vis-diagram"
        viewBox={`${(width - vw) / 2 + offset[0]} ${(height - vh) / 2 + offset[1]} ${vw} ${vh}`}
        role="group"
        aria-label={title}
        tabIndex={0}
        onKeyDown={(e) => {
          const delta: Record<string, number[]> = {
            ArrowLeft: [-32, 0],
            ArrowRight: [32, 0],
            ArrowUp: [0, -32],
            ArrowDown: [0, 32],
          };
          if (delta[e.key]) {
            e.preventDefault();
            pan(delta[e.key][0], delta[e.key][1]);
          } else if (e.key === 'Home') reset();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            ox: offset[0],
            oy: offset[1],
          };
          moved.current = false;
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) > 5) {
            moved.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            const scale = 1 / (svg.current?.getScreenCTM()?.a || 1);
            setOffset([
              bound(d.ox - dx * scale, width * 0.6),
              bound(d.oy - dy * scale, height * 0.6),
            ]);
          }
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <defs>
          <pattern id={id} width="38" height="18" patternUnits="userSpaceOnUse">
            <path d="M0 0 38 18m0-18L0 18" className="vis-grid" fill="none" />
          </pattern>
        </defs>
        <rect
          x={-width}
          y={-height}
          width={width * 3}
          height={height * 3}
          fill={`url(#${id})`}
        />
        {edges.map((e) => {
          const [x, y] = point(e.source!),
            [u, v] = point(e.node);
          const on = e.source === active.source && e.node === active.node;
          return (
            <path
              key={e.source + '-' + e.node}
              d={`M${x} ${y}L${u} ${v}`}
              className={'vis-line' + (on ? ' reached' : '')}
              style={on ? { stroke: color } : undefined}
            />
          );
        })}
        {pulse !== undefined && !reduced && active.source !== null && (
          <circle key={pulse} fill={color} r="5">
            <animateMotion
              dur="1.2s"
              path={`M${src[0]} ${src[1]} L${dest[0]} ${dest[1]}`}
              fill="freeze"
            />
          </circle>
        )}
        {active.source !== null && !reduced && t < 1 && (
          <g
            transform={`translate(${src[0] + (dest[0] - src[0]) * t} ${src[1] + (dest[1] - src[1]) * t})`}
            fill={color}
          >
            {active.action === 'traffic' ? (
              <circle r="6" />
            ) : (
              <path d="m0-6 8 5-8 6-8-6Z" />
            )}
          </g>
        )}
        {nodes.map((n, i) => {
          const [x, y] = point(i),
            on = i === active.node;
          const reveal =
            !reduced &&
            on &&
            ['recover', 'create', 'scale'].includes(active.action)
              ? 0.76 + 0.24 * t
              : 1;
          return (
            <g
              key={n.label}
              className="vis-node"
              role="button"
              tabIndex={0}
              aria-label={'Inspect ' + n.label}
              aria-pressed={selected === i}
              transform={`translate(${x} ${y})`}
              onClick={() => {
                if (!moved.current) inspect(i);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  inspect(i);
                }
              }}
            >
              <title>
                {n.label} · {states[i] ?? n.shape} · Inspect component
              </title>
              <rect
                className="vis-hit"
                x="-67"
                y="-49"
                width="134"
                height="117"
                rx="12"
                fill="transparent"
              />
              <path
                d="M-45 4 0-17 45 4 0 25Z"
                className={'vis-base' + (on ? ' active' : '')}
                style={on ? { stroke: color } : undefined}
              />
              <path
                d="m-45 4 45 21 45-21v4L0 30-45 8Z"
                className="vis-base-edge"
              />
              <g transform={`translate(0 -4) scale(${reveal})`}>
                <Hardware shape={n.shape} />
              </g>
              <text y="45" textAnchor="middle" className="vis-node-label">
                {n.label}
              </text>
              <text y="61" textAnchor="middle" className="vis-node-status">
                {states[i] ?? '·'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
