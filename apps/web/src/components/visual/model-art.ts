import type { DiagramNode, Shape } from './scenes';

// Models share the original Playground material system. They remain conceptual,
// not claims about what the pinned simulation engine implements.
export type ModelAsset = 'control'|'rack'|'pod'|'service'|'config'|'secret'|'namespace'|'claim'|'volume'|'ingress'|'learning/terminal'|'learning/container'|'learning/store'|'learning/controller'|'learning/workload'|'learning/gateway'|'learning/document'|'learning/shield';
const byKind: Readonly<Record<string, ModelAsset>> = {
 Node:'rack',Pod:'pod',Service:'service',ConfigMap:'config',Secret:'secret',Namespace:'namespace',
 PersistentVolumeClaim:'claim',PersistentVolume:'volume',Ingress:'ingress',
 Deployment:'learning/workload',ReplicaSet:'learning/controller',StatefulSet:'learning/controller',DaemonSet:'learning/controller',
 Job:'learning/controller',CronJob:'learning/controller',EndpointSlice:'learning/gateway',NetworkPolicy:'learning/shield',
 ServiceAccount:'learning/shield',Role:'learning/shield',RoleBinding:'learning/shield',StorageClass:'learning/controller',
};
const byShape: Record<Shape,ModelAsset> = {
 terminal:'learning/terminal',store:'learning/store',control:'learning/controller',workload:'learning/workload',
 gateway:'learning/gateway',pod:'pod',container:'learning/container',node:'rack',
};
export function modelAsset(node: DiagramNode): ModelAsset {
 if(node.resourceKind && byKind[node.resourceKind])return byKind[node.resourceKind];
 const label=node.label;
 if (/^(?:API server|Control plane|API endpoint)$/i.test(label))return 'control';
 if (/^Secret$/i.test(label))return 'secret';
 if (/^ConfigMap$/i.test(label))return 'config';
 if (/^Namespace$/i.test(label))return 'namespace';
 if (/^(?:Claim|PVC|Persistent volume claim)$/i.test(label))return 'claim';
 if (/^(?:Volume|CSI volume)(?:\s+db-0)?$/i.test(label)||/^Volume mount$/i.test(label))return 'volume';
 if (/^(?:Ingress controller|Ingress)$/i.test(label))return 'ingress';
 if (/^(?:Service|Service VIP|Service backend|Headless Service|Service selector)$/i.test(label))return 'service';
 if (node.shape==='pod')return 'pod';
 if (/^(?:Deployment|Workload|Bounded replicas)$/i.test(label))return 'learning/workload';
 if (/^(?:Pod spec|YAML|Mounted file|Job status|Events|Image digest|Base config|Manifest|Overlay|Diff|CRD|Custom resource|Status|Observed resource|Rendered output)$/i.test(label))return 'learning/document';
 if (/^(?:Quota|ResourceQuota|LimitRange|Readiness|Admission|Security context|ServiceAccount|Service account|RoleBinding|Role binding|Role|Access review|Egress policy|Ingress rule|Taint filter|Cordon|API authorization|Connection)$/i.test(label))return 'learning/shield';
 if (/^(?:EndpointSlice|DNS record|DNS lookup|Node proxy|Node dataplane|Load balancer|Network plugin|Eviction API|Ready endpoints|Service endpoints|Endpoint|Endpoints|Healthy endpoints)$/i.test(label))return 'learning/gateway';
 return byShape[node.shape];
}
export function modelAssetUrl(node: DiagramNode): string {
 return '/spatial/'+modelAsset(node)+'.svg';
}
