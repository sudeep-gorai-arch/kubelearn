export interface Metadata {name:string;namespace?:string;uid?:string;resourceVersion?:string;creationTimestamp?:string;generation?:number;labels?:Record<string,string>;annotations?:Record<string,string>;ownerReferences?:{apiVersion:string;kind:string;name:string;uid:string;controller?:boolean;blockOwnerDeletion?:boolean}[]}
export interface ContainerSpec {name:string;image:string;imagePullPolicy?:'Always'|'IfNotPresent'|'Never';[field:string]:unknown}
export interface PodSpec {containers:ContainerSpec[];restartPolicy?:'Always'|'OnFailure'|'Never';nodeName?:string;nodeSelector?:Record<string,string>;tolerations?:Toleration[];schedulerName?:string;[field:string]:unknown}
export interface PodTemplate {metadata?:{labels?:Record<string,string>;[field:string]:unknown};spec:PodSpec}
export interface ReplicaWorkloadSpec {replicas?:number;selector:{matchLabels:Record<string,string>};template:PodTemplate;[field:string]:unknown}
export interface Resource {apiVersion:string;kind:string;metadata:Metadata;spec?:Record<string,unknown>;status?:Record<string,unknown>;[field:string]:unknown}
export interface CommandResult {exitCode:number;stdout:string;stderr:string;revision:string;virtualTime:number;unsupported?:boolean}
export interface ResourceEvent {type:'ADDED'|'MODIFIED'|'DELETED';revision:string;time:number;object:Resource}
export interface ControllerFailure {name:string;taskId:number;attempt:number;time:number;outcome:'retry'|'exhausted';reason:'HandlerError'|'RetryCapacity'|'ClockLimit';nextDue:number|null}
export interface ResourceDiscovery {apiVersion:string;kind:string;name:string;shortNames:string[];namespaced:boolean;verbs:string[]}
export interface NetworkSource {name:string;namespace?:string}
export interface DNSQuery {source:NetworkSource;host:string}
export interface VirtualRequest extends DNSQuery {port:number;protocol:'tcp'|'http'}
export type NetworkFailure='SourceNotRunning'|'DNSNotFound'|'NoEndpoints'|'ConnectionRefused'|'UnsupportedProtocol'|'UnsupportedBackend'|'PolicyDenied';
export type DNSResult={ok:true;fqdn:string;addresses:string[];headless:boolean}|{ok:false;reason:NetworkFailure};
export interface VirtualBackend {name:string;namespace:string;uid:string;ip:string;port:number}
export type VirtualConnectionResult={ok:true;backend:VirtualBackend;httpStatus?:200}|{ok:false;reason:NetworkFailure};
export interface IngressRequest {host:string;path:string}
export interface IngressMatch {name:string;namespace:string;uid:string;service:string;port:number;path?:string;pathType?:'Exact'|'Prefix'}
export type IngressResult={ok:true;httpStatus:200;backend:VirtualBackend;route:IngressMatch}|{ok:false;reason:NetworkFailure|'NoRoute'|'AmbiguousRoute'|'ServiceNotFound';httpStatus:404|502|503;route?:IngressMatch};
export interface AuthorizationQuery {verb:string;apiGroup:string;resource:string;namespace?:string;name?:string}
export interface AuthorizationResult {allowed:boolean;reason:'Allowed'|'Forbidden'}
export interface EngineSession {canI(query:AuthorizationQuery,as?:string):Promise<AuthorizationResult>;requestIngress(request:IngressRequest):Promise<IngressResult>;resolveDNS(query:DNSQuery):Promise<DNSResult>;connect(request:VirtualRequest):Promise<VirtualConnectionResult>;execute(command:string,requestId?:string,stdin?:string):Promise<CommandResult>;inspect():Promise<Resource[]>;discover():Promise<ResourceDiscovery[]>;events():Promise<ResourceEvent[]>;controllerFailures():Promise<ControllerFailure[]>;logs():Promise<string[]>;containerLogs(name:string,container?:string,previous?:boolean,namespace?:string):Promise<string>;subscribe(listener:(event:ResourceEvent)=>void):()=>void;topology():Topology;subscribeTopology(listener:(topology:Topology)=>void):()=>void;snapshot():Promise<unknown>;restore(snapshot:unknown):Promise<void>;advanceTime(ms:number):Promise<void>;reset():Promise<void>;dispose():Promise<void>}

export interface Topology {revision:string;nodes:{id:string;kind:string;name:string;namespace?:string;owners:string[]}[];edges:{from:string;to:string}[]}

export interface NodeResources {cpu:string;memory:string;pods:string}

export interface Taint {key:string;value?:string;effect:'NoSchedule'|'PreferNoSchedule'|'NoExecute'}
export interface Toleration {key?:string;value?:string;operator?:'Equal'|'Exists';effect?:''|'NoSchedule'|'PreferNoSchedule'|'NoExecute';tolerationSeconds?:number}

export interface RolloutRevision {revision:number;replicaSet:string;current:boolean}
