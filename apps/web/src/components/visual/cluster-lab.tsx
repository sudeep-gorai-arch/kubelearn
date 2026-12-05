'use client';
import { useMemo, useState } from 'react';
import {
  demoCluster,
  evaluateLab,
  execute,
  workerIncident,
  endpoints,
  type Resource,
  type Result,
} from '@kube/shared';
import { useReducedMotion } from 'framer-motion';
import { Diagram } from './diagram';
import type { SceneEvent, Shape } from './scenes';
const shape: Record<string, Shape> = {
  Node: 'node',
  Pod: 'pod',
  Deployment: 'control',
  ReplicaSet: 'control',
  Service: 'gateway',
  PersistentVolume: 'store',
  PersistentVolumeClaim: 'store',
};
const volume = (kind: string, quantity: number) =>
  JSON.stringify({
    apiVersion: 'v1',
    kind,
    metadata: { name: kind === 'PersistentVolume' ? 'disk' : 'data' },
    spec:
      kind === 'PersistentVolume'
        ? { capacity: { storage: quantity + 'Gi' } }
        : { resources: { requests: { storage: quantity + 'Gi' } } },
  });
function initial() {
  return execute(demoCluster(), 'kubectl expose deployment web --port=80')
    .state;
}
export function ClusterLab() {
  const [cluster, setCluster] = useState(initial),
    [selected, setSelected] = useState('Deployment/web'),
    [notice, setNotice] = useState('Select a resource to operate on it.'),
    [replicas, setReplicas] = useState(2);
  const [request, setRequest] = useState('256'),
    [limit, setLimit] = useState('512'),
    [cpu, setCpu] = useState('90');
  const [direction, setDirection] = useState('allow'),
    [incoming, setIncoming] = useState('allow'),
    [verb, setVerb] = useState('get,list');
  const [evicted, setEvicted] = useState(false),
    [packet, setPacket] = useState<{ pod: string; tick: number } | null>(null);
  const reduced = useReducedMotion();
  const [goal, setGoal] = useState('route'),
    [feedback, setFeedback] = useState('');
  const rows = useMemo(
      () => cluster.objects.filter((r) => r.kind !== 'Namespace'),
      [cluster],
    ),
    key = (r: Resource) => r.kind + '/' + r.name;
  const index = Math.max(
      0,
      rows.findIndex((r) => key(r) === selected),
    ),
    item = rows[index];
  const status = (r: Resource) =>
    r.kind === 'Service'
      ? endpoints(cluster, r).length + ' endpoints'
      : (r.status ??
        (r.spec.replicas != null
          ? r.spec.replicas + ' desired'
          : r.kind === 'Node'
            ? 'Ready'
            : 'Active'));
  const nodes = rows.map((r) => ({
    label: r.name,
    shape: shape[r.kind] ?? 'control',
    resourceKind: r.kind,
  }));
  // Resource names can coincide across kinds. Keep their kind visible in the diagram.
  nodes.forEach((n, i) => {
    if (rows.some((r, j) => j !== i && r.name === rows[i].name))
      n.label = rows[i].kind + ' ' + n.label;
  });
  const events: SceneEvent[] = rows.flatMap((r, i) => {
    const parents = rows.flatMap((p, j) =>
      r.owner === p.kind + '/' + p.namespace + '/' + p.name ||
      (r.kind === 'Pod' && r.node === p.name && p.kind === 'Node') ||
      (p.kind === 'Service' &&
        r.kind === 'Pod' &&
        endpoints(cluster, p).some((e) => e.name === r.name)) ||
      (r.kind === 'PersistentVolumeClaim' &&
        p.kind === 'PersistentVolume' &&
        r.spec.boundVolume === p.name)
        ? [j]
        : [],
    );
    return (parents.length ? parents : [null]).map((source) => ({
      node: i,
      source,
      status: status(r),
      body: r.kind,
      action:
        r.status === 'Unknown'
          ? 'fail'
          : source !== null && rows[source].kind === 'Service'
            ? 'traffic'
            : 'reconcile',
    }));
  });
  const packetEdge =
    packet &&
    events.find(
      (e) =>
        rows[e.node].name === packet.pod &&
        e.source !== null &&
        rows[e.source].kind === 'Service',
    );
  const active = packetEdge || events.find((e) => e.node === index)!;
  function apply(r: Result) {
    setPacket(null);
    setNotice(r.text);
    setFeedback('');
    if (r.ok) setCluster(r.state);
  }
  function run(command: string, yaml = '') {
    apply(execute(cluster, command, yaml));
  }
  function updateTemplate(
    tag?: string,
    resources?: { requests: { memory: string }; limits: { memory: string } },
  ) {
    const deployment = rows.find((r) => r.kind === 'Deployment')!,
      spec = structuredClone(deployment.spec);
    const container = spec.template.spec.containers[0];
    if (tag) container.image = tag;
    if (resources) container.resources = resources;
    run(
      'kubectl apply -f -',
      JSON.stringify({
        apiVersion: 'apps/v1',
        kind: 'Deployment',
        metadata: { name: 'web' },
        spec,
      }),
    );
  }
  function sendPacket() {
    const allowed = evaluateLab('network-policy', [
      direction,
      incoming,
    ]).healthy;
    if (!allowed || !ready.length) {
      setPacket(null);
      setNotice(
        allowed
          ? 'Connection failed: no ready endpoints.'
          : 'Connection blocked by the directional policy model.',
      );
      return;
    }
    const serial = (packet?.tick ?? 0) + 1,
      target = ready[(serial - 1) % ready.length];
    setPacket({ pod: target.name, tick: serial });
    setNotice('Test connection delivered to ' + target.name + '.');
  }
  const svc = rows.find((r) => r.kind === 'Service')!,
    pv = rows.find((r) => r.kind === 'PersistentVolumeClaim'),
    ready = endpoints(cluster, svc);
  function validate() {
    const ok =
      goal === 'route'
        ? ready.length === 3 &&
          svc.spec.selector.app === 'web' &&
          rows.find((r) => r.kind === 'Deployment')?.spec.replicas === 3
        : goal === 'storage'
          ? pv?.status === 'Bound'
          : goal === 'recovery'
            ? evicted &&
              rows.some((r) => r.kind === 'Node' && r.status === 'NotReady') &&
              ready.length > 0 &&
              rows
                .filter((r) => r.kind === 'Pod' && r.owner)
                .every(
                  (p) =>
                    p.status === 'Running' &&
                    rows.find((n) => n.kind === 'Node' && n.name === p.node)
                      ?.status !== 'NotReady',
                )
            : ready.length > 0 &&
              ready.every((p) => p.spec.containers[0].image === 'nginx:1.26');
    setFeedback(
      ok
        ? 'Objective met in this cluster.'
        : 'The current resource state does not satisfy this objective yet.',
    );
  }
  return (
    <section className="vis-sandbox">
      <header>
        <h3>Cluster sandbox</h3>
        <p>
          In-memory teaching simulator. Each action advances one reconciliation
          tick. Worker eviction time and rolling updates are compressed.
        </p>
      </header>
      <label>
        Practice objective{' '}
        <select
          value={goal}
          onChange={(e) => {
            setGoal(e.target.value);
            setFeedback('');
          }}
        >
          <option value="route">Route to three ready replicas</option>
          <option value="recovery">
            Keep managed Pods running after a worker fails
          </option>
          <option value="rollout">Serve only nginx:1.26 replicas</option>
          <option value="storage">Bind a 2 Gi storage claim</option>
        </select>
      </label>
      <Diagram
        title="Simulated cluster resources"
        nodes={nodes}
        events={events}
        active={active}
        fraction={1}
        reduced={Boolean(reduced)}
        pulse={packetEdge ? packet?.tick : undefined}
        selected={index}
        inspect={(i) => setSelected(key(rows[i]))}
        states={Object.fromEntries(rows.map((r, i) => [i, status(r)]))}
      />
      <label>
        Inspect resource{' '}
        <select value={key(item)} onChange={(e) => setSelected(e.target.value)}>
          {rows.map((r) => (
            <option key={key(r)}>{key(r)}</option>
          ))}
        </select>
      </label>
      <div className="vis-operations">
        <strong>
          {key(item)} · {status(item)}
        </strong>
        {item.kind === 'Deployment' && (
          <>
            <label>
              Replicas{' '}
              <select
                value={replicas}
                onChange={(e) => setReplicas(Number(e.target.value))}
              >
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button
              onClick={() =>
                run('kubectl scale deployment web --replicas=' + replicas)
              }
            >
              Scale Deployment
            </button>
            <button onClick={() => updateTemplate('nginx:1.26')}>
              Roll out v1.26
            </button>
            <button onClick={() => updateTemplate('bad-image')}>
              Introduce image failure
            </button>
            <button onClick={() => run('kubectl rollout undo deployment/web')}>
              Roll back
            </button>
            <button
              onClick={() => run('kubectl rollout status deployment/web')}
            >
              Advance rollout
            </button>
            <details>
              <summary>Resources and autoscaling</summary>
              <p>
                Model a 384 Mi worker slot and a 320 Mi working set. The
                comparison here illustrates scheduling and OOM risk; the
                slot-based cluster scheduler does not measure memory.
              </p>
              <label>
                Memory request (Mi)
                <select
                  value={request}
                  onChange={(e) => setRequest(e.target.value)}
                >
                  {[128, 256, 512].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Memory limit (Mi)
                <select
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                >
                  {[128, 256, 512].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <p>{evaluateLab('resources', [request, limit]).message}</p>
              <button
                disabled={Number(request) > Number(limit)}
                onClick={() =>
                  updateTemplate(undefined, {
                    requests: { memory: request + 'Mi' },
                    limits: { memory: limit + 'Mi' },
                  })
                }
              >
                Apply memory settings
              </button>
              <label>
                Observed CPU utilization (%)
                <select value={cpu} onChange={(e) => setCpu(e.target.value)}>
                  {[30, 60, 90, 120].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <p>
                Single HPA evaluation. Target 60%, min 1, max 4. Assumes
                complete metrics; stabilization is omitted.
              </p>
              <button
                disabled={item.spec.replicas === 0}
                onClick={() =>
                  run(
                    'kubectl scale deployment web --replicas=' +
                      Math.max(
                        1,
                        Math.min(
                          4,
                          Math.ceil((item.spec.replicas * Number(cpu)) / 60),
                        ),
                      ),
                  )
                }
              >
                Apply HPA decision
              </button>
            </details>
          </>
        )}
        {item.kind === 'Node' && (
          <>
            <button
              onClick={() =>
                apply(
                  workerIncident(
                    cluster,
                    item.name,
                    item.status === 'NotReady' ? 'restore' : 'fail',
                  ),
                )
              }
            >
              {item.status === 'NotReady' ? 'Restore worker' : 'Fail worker'}
            </button>
            {item.status === 'NotReady' && (
              <button
                onClick={() => {
                  setEvicted(
                    (old) =>
                      old ||
                      rows.some(
                        (r) =>
                          r.kind === 'Pod' && r.owner && r.node === item.name,
                      ),
                  );
                  apply(workerIncident(cluster, item.name, 'evict'));
                }}
              >
                Advance eviction and recovery
              </button>
            )}
          </>
        )}
        {item.kind === 'Pod' && (
          <>
            <span>
              Worker {item.node ?? 'unassigned'} ·{' '}
              {item.spec.containers[0].image}
            </span>
            <button onClick={() => run('kubectl delete pod ' + item.name)}>
              Delete Pod
            </button>
            <button onClick={() => run('kubectl describe pod ' + item.name)}>
              Inspect Pod specification
            </button>
          </>
        )}
        {item.kind === 'Service' && (
          <>
            {['web', 'batch'].map((label) => (
              <button
                key={label}
                onClick={() =>
                  run(
                    'kubectl apply -f -',
                    JSON.stringify({
                      apiVersion: 'v1',
                      kind: 'Service',
                      metadata: { name: 'web' },
                      spec: { selector: { app: label }, ports: [{ port: 80 }] },
                    }),
                  )
                }
              >
                Select app={label}
              </button>
            ))}
            <span>
              Ready endpoints: {ready.map((p) => p.name).join(', ') || 'none'}
            </span>
          </>
        )}
      </div>
      {item.kind === 'Service' && (
        <details open>
          <summary>Traffic policy</summary>
          <p>
            Simplified, isolated client and server. Both directions must allow
            traffic; Service endpoint discovery is independent of policy.
          </p>
          <label>
            Client egress
            <select
              value={direction}
              onChange={(e) => {
                setPacket(null);
                setDirection(e.target.value);
              }}
            >
              <option>allow</option>
              <option>deny</option>
            </select>
          </label>
          <label>
            Server ingress
            <select
              value={incoming}
              onChange={(e) => {
                setPacket(null);
                setIncoming(e.target.value);
              }}
            >
              <option>allow</option>
              <option>deny</option>
            </select>
          </label>
          <button className="vis-button" onClick={sendPacket}>
            Send test packet
          </button>
        </details>
      )}
      {item.kind === 'Pod' && (
        <details>
          <summary>Service account permissions</summary>
          <p>
            Model one namespaced RoleBinding for a learner identity. Test
            whether its role permits deleting this Pod.
          </p>
          <label>
            Role verbs
            <select value={verb} onChange={(e) => setVerb(e.target.value)}>
              <option>get,list</option>
              <option>get,list,delete</option>
            </select>
          </label>
          <button
            className="vis-button"
            onClick={() => {
              if (verb.split(',').includes('delete'))
                run('kubectl delete pod ' + item.name);
              else
                setNotice(
                  'Forbidden: this RoleBinding does not grant delete on Pods.',
                );
            }}
          >
            Delete as service account
          </button>
        </details>
      )}
      <div className="vis-operations">
        <button
          onClick={() =>
            run(
              'kubectl apply -f -',
              JSON.stringify({
                apiVersion: 'v1',
                kind: 'Pod',
                metadata: {
                  name: 'standalone-' + cluster.tick,
                  labels: { app: 'batch' },
                },
                spec: { containers: [{ name: 'batch', image: 'nginx:1.27' }] },
              }),
            )
          }
        >
          Create standalone Pod
        </button>
        <button
          onClick={() =>
            run('kubectl apply -f -', volume('PersistentVolumeClaim', 2))
          }
        >
          Request 2 Gi
        </button>
        <button
          onClick={() =>
            run('kubectl apply -f -', volume('PersistentVolume', 2))
          }
        >
          Provision 2 Gi
        </button>
        <button onClick={validate}>Verify</button>
        <button
          onClick={() => {
            setCluster(initial());
            setPacket(null);
            setEvicted(false);
            setDirection('allow');
            setIncoming('allow');
            setVerb('get,list');
            setRequest('256');
            setLimit('512');
            setCpu('90');
            setReplicas(2);
            setSelected('Deployment/web');
            setNotice('Sandbox reset.');
            setFeedback('');
          }}
        >
          Reset sandbox
        </button>
      </div>
      <pre role="status">{notice}</pre>
      {feedback && <p role="status">{feedback}</p>}
    </section>
  );
}
