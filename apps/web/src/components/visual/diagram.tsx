import { useId, useState, useRef } from 'react';
import type { DiagramNode, SceneEvent } from './scenes';

import { modelAsset, modelAssetUrl } from './model-art';

function Hardware({ node }: { node: DiagramNode }) {
  return <image href={modelAssetUrl(node)} data-model-asset={modelAsset(node)} x={-52} y={-51} width={104} height={90} preserveAspectRatio="xMidYMax meet" aria-hidden="true" />;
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
    height = 94 + Math.ceil(nodes.length / cols) * 128;
  function point(i: number) {
    const row = Math.floor(i / cols),
      c = row % 2 ? cols - 1 - (i % cols) : i % cols;
    return [82 + c * 157, 75 + row * 128 + (c % 2) * 26];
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
                y="-55"
                width="134"
                height="128"
                rx="12"
                fill="transparent"
              />
              {on && <ellipse cx="0" cy="31" rx="46" ry="11" className="vis-model-active" style={{stroke:color}} />}
              <g transform={`translate(0 ${39*(1-reveal)}) scale(${reveal})`}>
                <Hardware node={n} />
              </g>
              <text y="53" textAnchor="middle" className="vis-node-label">
                {n.label}
              </text>
              <text y="69" textAnchor="middle" className="vis-node-status">
                {states[i] ?? '·'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
