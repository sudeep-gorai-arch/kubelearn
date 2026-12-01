// Each frame describes one causal step, its component, and the state visible there.
export type Shape = 'terminal' | 'store' | 'control' | 'workload' | 'gateway';
export type Frame = [
  component: string,
  shape: Shape,
  state: string,
  explanation: string,
];
export type Scene = {
  title: string;
  flow: 'traffic' | 'lifecycle' | 'operation';
  sources?: [0, 0 | 1];
  frames: [Frame, Frame, Frame];
};

export const scenes: Record<string, Scene> = {
  containers: {
    title: 'From image to running process',
    flow: 'lifecycle',
    frames: [
      [
        'Build host',
        'terminal',
        'Image built',
        'The build packages the app and its dependencies into immutable image layers.',
      ],
      [
        'Registry',
        'store',
        'Layers stored',
        'The registry holds the image by digest. A tag gives the runtime a convenient name to pull.',
      ],
      [
        'Runtime',
        'workload',
        'Running',
        'On the worker, the runtime unpacks the image, creates an isolated container and starts its entrypoint.',
      ],
    ],
  },
  architecture: {
    title: 'Place a Pod on a worker',
    flow: 'operation',
    frames: [
      [
        'API server',
        'gateway',
        'Accepted',
        'The API server admits the Pod and persists the desired state in etcd.',
      ],
      [
        'Scheduler',
        'control',
        'Bound',
        'The scheduler watches for unassigned Pods and records a binding to a suitable node.',
      ],
      [
        'Kubelet',
        'workload',
        'Started',
        'The kubelet on that node sees the binding and asks its runtime to start the containers.',
      ],
    ],
  },
  kubectl: {
    title: 'Apply a manifest',
    flow: 'operation',
    frames: [
      [
        'kubectl',
        'terminal',
        'Apply',
        'kubectl reads the YAML and sends an authenticated request to the cluster.',
      ],
      [
        'API server',
        'gateway',
        'Validated',
        'The API checks permissions and validates the resource before storing the intended configuration.',
      ],
      [
        'Controller',
        'control',
        'Reconciling',
        'A controller observes the saved Deployment and starts bringing the workload into line with its spec.',
      ],
    ],
  },
  pods: {
    title: 'Bring a Pod to life',
    flow: 'lifecycle',
    frames: [
      [
        'Pod spec',
        'terminal',
        'Pending',
        'The spec describes the containers and volumes that must run together.',
      ],
      [
        'Worker',
        'control',
        'Assigned',
        'After scheduling, the kubelet prepares volumes and the Pod network sandbox on the selected node.',
      ],
      [
        'Pod',
        'workload',
        'Running',
        'The containers start on the same node and share one network namespace. A readiness check can still be pending.',
      ],
    ],
  },
  replicasets: {
    title: 'Replace a missing replica',
    flow: 'lifecycle',
    frames: [
      [
        'Pod set',
        'workload',
        '1 of 2',
        'A Pod disappears. The remaining matching Pod leaves the set one replica short.',
      ],
      [
        'ReplicaSet',
        'control',
        'Create one',
        'The controller compares the matching Pods with spec.replicas and requests one replacement.',
      ],
      [
        'New Pod',
        'workload',
        '2 of 2',
        'A worker starts the new Pod. The desired count is restored once the replacement exists.',
      ],
    ],
  },
  deployments: {
    title: 'Roll out a new image',
    flow: 'lifecycle',
    frames: [
      [
        'Deployment',
        'control',
        'Revision 2',
        'Changing the image in the Pod template starts a new revision.',
      ],
      [
        'New ReplicaSet',
        'control',
        'Scale up',
        'The controller scales the new ReplicaSet within the rollout surge and availability limits.',
      ],
      [
        'New Pods',
        'workload',
        'Ready',
        'As replacements become available, the Deployment scales down the old ReplicaSet.',
      ],
    ],
  },
  services: {
    title: 'Follow a Service connection',
    flow: 'traffic',
    frames: [
      [
        'Client Pod',
        'workload',
        'Connect',
        'The client opens a connection to the Service address and port.',
      ],
      [
        'Service VIP',
        'gateway',
        'Forward',
        'Cluster networking uses the Service rules and its ready endpoints to select a backend.',
      ],
      [
        'Backend Pod',
        'workload',
        'Receive',
        'The chosen Pod receives the traffic on targetPort. Other connections may select a different endpoint.',
      ],
    ],
  },
  config: {
    title: 'Inject a configuration value',
    flow: 'operation',
    frames: [
      [
        'ConfigMap',
        'store',
        'mode: prod',
        'The ConfigMap stores the non-secret setting under the key mode.',
      ],
      [
        'Pod spec',
        'terminal',
        'Reference',
        'An environment entry refers to this ConfigMap and key in the same namespace.',
      ],
      [
        'Container',
        'workload',
        'MODE=prod',
        'At startup the kubelet supplies the value. Changing the ConfigMap later requires a new container to refresh this environment variable.',
      ],
    ],
  },
  volumes: {
    title: 'Mount persistent storage',
    flow: 'operation',
    frames: [
      [
        'Claim',
        'terminal',
        'Request 2 Gi',
        'A PersistentVolumeClaim requests capacity and access modes for the application.',
      ],
      [
        'Volume',
        'store',
        'Bound',
        'A suitable PersistentVolume binds to the claim and represents its backing storage.',
      ],
      [
        'Pod',
        'workload',
        'Mounted',
        'The kubelet mounts the claimed volume into the container. Data can outlive a replacement Pod.',
      ],
    ],
  },
  namespaces: {
    title: 'Address a namespaced workload',
    flow: 'operation',
    frames: [
      [
        'kubectl',
        'terminal',
        '-n training',
        'The namespace flag selects training for the Deployment request.',
      ],
      [
        'API server',
        'gateway',
        'Scope checked',
        'The API checks access in training and stores the namespaced object.',
      ],
      [
        'Deployment',
        'workload',
        'training/web',
        'The Deployment named web can coexist with another web in default. Namespaces alone do not isolate network traffic.',
      ],
    ],
  },
  ingress: {
    title: 'Route an external request',
    flow: 'traffic',
    frames: [
      [
        'Browser',
        'terminal',
        'GET /web',
        'The browser sends a request with a hostname and path to the ingress address.',
      ],
      [
        'Ingress controller',
        'gateway',
        'Rule matched',
        'The controller matches the host and path and selects the Service backend configured in the Ingress.',
      ],
      [
        'Backend Pod',
        'workload',
        'HTTP 200',
        'A ready endpoint for that Service handles the request. An unmatched path may reach the default backend.',
      ],
    ],
  },
  labels: {
    title: 'Discover matching endpoints',
    flow: 'operation',
    frames: [
      [
        'Pod labels',
        'workload',
        'app=web',
        'The web Pods advertise a key-value label in their metadata.',
      ],
      [
        'Service selector',
        'gateway',
        'app=web',
        'The Service selector identifies matching Pods within its namespace.',
      ],
      [
        'EndpointSlice',
        'store',
        'Ready address',
        'The EndpointSlice controller records matching endpoints and their readiness for traffic routing.',
      ],
    ],
  },
  probes: {
    title: 'Admit traffic after startup',
    flow: 'lifecycle',
    frames: [
      [
        'Container',
        'workload',
        'Starting',
        'The process is running but still loading its data. Its startup probe has not passed.',
      ],
      [
        'Kubelet',
        'control',
        'Check ready',
        'Once startup succeeds, readiness and liveness probes take effect. A failed readiness check keeps the container running.',
      ],
      [
        'Endpoint',
        'gateway',
        'Ready',
        'When readiness succeeds, the endpoint becomes eligible for ordinary Service traffic.',
      ],
    ],
  },
  jobs: {
    title: 'Finish a batch of work',
    flow: 'lifecycle',
    frames: [
      [
        'Job',
        'control',
        '3 completions',
        'This Job needs three successful completions and permits two active Pods at a time.',
      ],
      [
        'Task Pods',
        'workload',
        '2 active',
        'The Job controller launches the first two tasks. As slots open, it starts the remaining work.',
      ],
      [
        'Job status',
        'terminal',
        'Complete',
        'After three successful completions the Job records success. Failed attempts may be retried within the backoff limit.',
      ],
    ],
  },
  'stateful-daemon': {
    title: 'Give each replica a stable identity',
    flow: 'lifecycle',
    frames: [
      [
        'StatefulSet',
        'control',
        'db replicas',
        'A StatefulSet assigns each replica an ordinal, unlike a DaemonSet that places a Pod on each eligible node.',
      ],
      [
        'Pod db-0',
        'workload',
        'Ordinal 0',
        'If db-0 is replaced, its successor reuses that identity and its associated claim.',
      ],
      [
        'Volume db-0',
        'store',
        'Reattached',
        'A volume claim template gives this ordinal persistent storage independent of any one Pod instance.',
      ],
    ],
  },
  resources: {
    title: 'Fit a workload onto a node',
    flow: 'operation',
    frames: [
      [
        'Pod spec',
        'terminal',
        '256 Mi request',
        'This Pod requests 256 Mi of memory and sets a 512 Mi limit.',
      ],
      [
        'Scheduler',
        'control',
        '384 Mi free',
        'The scheduler accounts for requests. A node with 384 Mi of unreserved allocatable memory can fit this request.',
      ],
      [
        'Container',
        'workload',
        '320 Mi used',
        'The process can use more than its request. Exceeding the memory limit can trigger an OOM kill.',
      ],
    ],
  },
  scheduling: {
    title: 'Choose an eligible node',
    flow: 'operation',
    frames: [
      [
        'Pod spec',
        'terminal',
        'pool=batch',
        'The Pod selects the batch pool and tolerates its dedicated taint.',
      ],
      [
        'Scheduler',
        'control',
        'Filter + score',
        'The scheduler filters by constraints and available resources, then scores the eligible nodes.',
      ],
      [
        'Batch node',
        'workload',
        'Bound',
        'The winning node receives the Pod binding. A toleration permits placement but does not force it.',
      ],
    ],
  },
  'dns-network': {
    title: 'Resolve a Service before connecting',
    flow: 'traffic',
    sources: [0, 0],
    frames: [
      [
        'Client Pod',
        'workload',
        'DNS query',
        'The client resolves web.training using its cluster DNS search configuration.',
      ],
      [
        'CoreDNS',
        'control',
        'VIP returned',
        'For this ClusterIP Service, DNS returns its virtual IP to the client.',
      ],
      [
        'Service VIP',
        'gateway',
        'New connection',
        'The client opens a separate connection to the VIP. Cluster networking then forwards it to an eligible endpoint.',
      ],
    ],
  },
  'network-policy': {
    title: 'Check both ends of a flow',
    flow: 'traffic',
    frames: [
      [
        'Client Pod',
        'workload',
        'TCP 8080',
        'The client attempts a TCP connection to the API Pod on port 8080.',
      ],
      [
        'Egress policy',
        'gateway',
        'Outbound allowed',
        'For an egress-isolated client, a matching rule must allow this destination and port.',
      ],
      [
        'API Pod',
        'workload',
        'Ingress allowed',
        'The ingress-isolated API Pod also needs a matching inbound rule. With both rules and an enforcing network plugin, the flow is allowed.',
      ],
    ],
  },
  rbac: {
    title: 'Authorize a read in training',
    flow: 'operation',
    frames: [
      [
        'ServiceAccount',
        'terminal',
        'List Pods',
        'The workload authenticates as its service account and asks to list Pods in training.',
      ],
      [
        'RoleBinding',
        'control',
        'Subject matched',
        'A RoleBinding in training links this identity to a Role granting list on Pods.',
      ],
      [
        'API server',
        'gateway',
        'Allowed',
        'RBAC authorizes this request. Deleting Pods would require a separate matching permission.',
      ],
    ],
  },
  security: {
    title: 'Start a restricted workload',
    flow: 'lifecycle',
    frames: [
      [
        'Pod spec',
        'terminal',
        'Non-root',
        'The security context requires a non-root user and disables privilege escalation.',
      ],
      [
        'Admission',
        'gateway',
        'Policy check',
        'Where restricted policy is enforced, admission checks the full Pod security settings before persistence.',
      ],
      [
        'Runtime',
        'workload',
        'Constrained',
        'The runtime applies the admitted security context when it starts the process.',
      ],
    ],
  },
  autoscaling: {
    title: 'Scale from two replicas to four',
    flow: 'operation',
    frames: [
      [
        'Metrics API',
        'store',
        '90% CPU',
        'Two replicas each average 90% CPU utilization relative to their CPU requests.',
      ],
      [
        'HPA',
        'control',
        'Target 50%',
        'With complete metrics and no limiting behavior, ceil(2 × 90 / 50) gives four desired replicas.',
      ],
      [
        'Deployment',
        'workload',
        '4 desired',
        'The HPA updates the scale target. The Deployment and ReplicaSet then reconcile the additional Pods.',
      ],
    ],
  },
  'storage-advanced': {
    title: 'Provision in the right zone',
    flow: 'operation',
    frames: [
      [
        'PVC',
        'terminal',
        'Pending',
        'The claim selects a StorageClass configured with WaitForFirstConsumer.',
      ],
      [
        'Scheduler',
        'control',
        'Zone chosen',
        'A consuming Pod gives the scheduler enough information to choose a compatible node and topology.',
      ],
      [
        'CSI volume',
        'store',
        'Provisioned',
        'The provisioner creates storage in a compatible zone so the volume can bind and mount on that node.',
      ],
    ],
  },
  troubleshooting: {
    title: 'Recover from an image pull error',
    flow: 'lifecycle',
    frames: [
      [
        'Pod',
        'workload',
        'Pull backoff',
        'The container cannot start because the image reference points to a missing tag.',
      ],
      [
        'Events',
        'terminal',
        'Inspect tag',
        'The Pod events reveal the failed image pull. Check the image name and tag in the workload template.',
      ],
      [
        'Deployment',
        'control',
        'Corrected',
        'Update the template to a valid image. The replacement Pod can pull it, start and pass readiness checks.',
      ],
    ],
  },
  'helm-kustomize': {
    title: 'Render the production replica count',
    flow: 'operation',
    frames: [
      [
        'Base config',
        'store',
        'replicas: 1',
        'The shared workload definition starts with a single replica.',
      ],
      [
        'Renderer',
        'terminal',
        'Override: 3',
        'A Kustomize overlay patches the base. In Helm, a chart template can read a corresponding values override.',
      ],
      [
        'Manifest',
        'terminal',
        'replicas: 3',
        'Inspect the final Deployment before applying it. The API server receives ordinary Kubernetes resources.',
      ],
    ],
  },
  'cluster-admin': {
    title: 'Make room for node maintenance',
    flow: 'operation',
    frames: [
      [
        'Worker node',
        'workload',
        'Cordoned',
        'Cordon marks the node unschedulable for ordinary new Pods. Existing Pods keep running.',
      ],
      [
        'Eviction API',
        'gateway',
        'Budget checked',
        'Drain requests eligible evictions. A PodDisruptionBudget can delay a voluntary eviction.',
      ],
      [
        'Other worker',
        'workload',
        'Replacement',
        'The workload controller replaces an evicted replica. The scheduler can place it on another eligible node with capacity.',
      ],
    ],
  },
  'operators-gitops': {
    title: 'Reconcile declared state',
    flow: 'operation',
    frames: [
      [
        'Git repository',
        'store',
        'Commit: 3',
        'A reviewed change declares three instances in the desired configuration.',
      ],
      [
        'GitOps agent',
        'control',
        'Synced',
        'The agent observes the commit and applies the declared custom resource to the cluster.',
      ],
      [
        'Operator',
        'control',
        'Converged',
        'The operator watches the resource and reconciles its managed workloads toward three instances.',
      ],
    ],
  },
  capstone: {
    title: 'Restore a broken Service route',
    flow: 'traffic',
    frames: [
      [
        'Client',
        'terminal',
        'Connect',
        'The client resolves the web Service, but a connection cannot yet reach a healthy backend.',
      ],
      [
        'Service',
        'gateway',
        'Fix selector',
        'Compare the selector with the ready Pods. Correct the mismatched label to populate the Service endpoints.',
      ],
      [
        'Web Pod',
        'workload',
        'Request served',
        'A new connection can reach a ready web Pod. Verify both endpoint discovery and application response.',
      ],
    ],
  },
};
