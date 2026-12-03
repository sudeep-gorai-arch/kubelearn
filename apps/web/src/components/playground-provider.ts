import type {Resource} from '@kube/shared';
import type {View} from '../../../../integration/kubesim/adapter';
export type DisplayResource=Omit<Resource,'kind'>&{kind:string;uid?:string;ready?:boolean;capacity?:Record<string,unknown>;data?:unknown;endpoints?:unknown[];boundVolume?:string};
// Canonical UID distinguishes different lifetimes of the same Kubernetes name.
export const resourceIdentity=(r:{kind:string;namespace:string;name:string;uid?:string})=>r.uid?'uid:'+r.uid:r.kind+'/'+r.namespace+'/'+r.name;
export const slotCapacity=(r:DisplayResource)=>Number(r.capacity?.pods??r.spec.capacity)||0;
export const displayResources=(v:View[]):DisplayResource[]=>v.map(r=>({...r,spec:{...r.spec}}));
export const workerFlag=(standalone:boolean,flag:unknown)=>standalone&&flag==='true';
export const workerHelp=(command:string)=>/\s(?:-A|--all-namespaces)(?:\s|$)/.test(command)?'Use kubectl get RESOURCE -n NAMESPACE in KubeSim, or start a new legacy session for all-namespace listing.':/^kubectl expose(?:\s|$)/.test(command)?'Load the Web Service YAML template, then Apply YAML. The expose shortcut is not supported by this engine.':'';
export const recoverableInputError=(e:unknown)=>/^(Invalid operation|Invalid YAML:|Manifest |Aliases, anchors|Unsafe manifest key|Unsupported manifest value|Converted manifest exceeds)/.test(e instanceof Error?e.message:'');
export const workerStorage='apiVersion: v1\nkind: PersistentVolume\nmetadata:\n  name: training-disk\nspec:\n  capacity:\n    storage: 2Gi\n  accessModes: [ReadWriteOnce]\n  storageClassName: ""\n  hostPath:\n    path: /simulation/training-disk\n---\napiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: training-claim\nspec:\n  accessModes: [ReadWriteOnce]\n  storageClassName: ""\n  resources:\n    requests:\n      storage: 1Gi\n';
