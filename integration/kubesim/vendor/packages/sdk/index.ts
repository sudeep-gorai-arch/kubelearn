import {executeCLI,CLIResourceNotFound,watchCLI} from './cli.js';
import {inputLimit} from './manifest.js';
import type {ResourceEvent,Topology,CommandResult,EngineSession,DNSQuery,VirtualRequest,IngressRequest,AuthorizationQuery} from '../contracts/index.js';
import type {Limits,Snapshot} from '../core/index.js';
import {Cluster,EngineError,snapshotChecksum,assertJson,discoverResources,resolveResource,validatePrincipal} from '../core/index.js';
type JournalEntry={command:string,stdin?:string,result:CommandResult};
export type SessionSnapshot={schema:1,cluster:Snapshot,requests:[string,JournalEntry][],checksum:string};
const snapshotLimit=20*1024*1024;
const exactKeys=(value:unknown,required:string[],optional:string[]=[]):boolean=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&required.every(k=>Object.hasOwn(value,k))&&Object.keys(value).every(k=>required.includes(k)||optional.includes(k));
export class Session implements EngineSession {
  #notifying=false;
  #disposed=false;
  #assertOpen(){if(this.#disposed)throw new EngineError('Conflict','session disposed')}
  #assertMutable(){this.#assertOpen();if(this.#notifying)throw new EngineError('Conflict','session mutation during observer callback')}
  #cluster:Cluster;
  #principal:string|undefined;
  #trusted(){this.#assertOpen();if(this.#principal!==undefined)throw new EngineError('Forbidden','trusted host operation')}
  #seed:number;
  #limits:Partial<Limits>;
  #listeners=new Set<(event:ResourceEvent)=>void>();
  #unsubscribe:(()=>void)|undefined;
  #logs:string[]=[];
  #requests=new Map<string,JournalEntry>();
  #topology=new Set<(topology:Topology)=>void>();
  #watches=new Set<()=>void>();
  #stopWatches(){for(const stop of [...this.#watches])stop()}
  // Trusted host only: restricted sessions cannot obtain raw event subscriptions.
  watch(command:string,notify:(event:{type:string;stdout:string;revision:string})=>void){
    this.#trusted();this.#assertMutable();if(typeof command!=='string'||command.length>4096||typeof notify!=='function'||this.#watches.size>=8)throw new EngineError('LimitExceeded','watch subscription');
    const stream=watchCLI(this.#cluster,command,event=>{this.#notifying=true;try{notify(event)}finally{this.#notifying=false}});
    const stop=()=>{stream.stop();this.#watches.delete(stop)};this.#watches.add(stop);return {initial:stream.initial,stop};
  }
  /** @param {number} seed @param {Partial<Limits>} limits */
  constructor(seed=1,limits:Partial<Limits>={},principal?:string,initialCluster?:Snapshot){this.#principal=principal===undefined?undefined:validatePrincipal(principal);this.#seed=seed;this.#cluster=initialCluster===undefined?new Cluster(seed,limits):Cluster.restore(initialCluster);this.#limits={...limits};if(initialCluster!==undefined){const state=this.#cluster.snapshot();this.#seed=state.seed;this.#limits={...state.limits}}this.#attach(this.#cluster)}
  /** @param {Cluster} c */
  #attach(c:Cluster){this.#stopWatches();this.#unsubscribe?.();this.#cluster=c;this.#unsubscribe=c.subscribe(e=>{this.#notifying=true;try{for(const fn of [...this.#listeners])try{fn(JSON.parse(JSON.stringify(e)))}catch{};if(this.#principal===undefined)this.#notifyTopology()}finally{this.#notifying=false}})}
  #notifyTopology(){const previous=this.#notifying;this.#notifying=true;try{for(const fn of [...this.#topology])try{fn(this.topology())}catch{}}finally{this.#notifying=previous}}
  /** @returns {Topology} */
  topology():Topology{this.#trusted();const nodes=this.#cluster.list().map(o=>({id:o.metadata.uid,kind:o.kind,name:o.metadata.name,namespace:o.metadata.namespace,owners:(o.metadata.ownerReferences??[]).map(r=>r.uid)}));const ids=new Set(nodes.map(n=>n.id));return {revision:this.#cluster.revision,nodes,edges:nodes.flatMap(n=>n.owners.filter(id=>ids.has(id)).map(id=>({from:id,to:n.id})))}}
  /** @param {(topology:Topology)=>void} fn */
  subscribeTopology(fn:(topology:Topology)=>void){this.#trusted();if(typeof fn!=='function'||this.#topology.size>=32)throw new EngineError('LimitExceeded','topology subscribers');this.#topology.add(fn);return ()=>this.#topology.delete(fn)}
  async discover(){this.#assertOpen();return discoverResources()}
  async inspect(){this.#trusted();return this.#cluster.list()}
  async events(){this.#trusted();return this.#cluster.events()}
  async controllerFailures(){this.#trusted();return this.#cluster.controllerFailures()}
  async logs(){this.#assertOpen();return [...this.#logs]}
  async requestIngress(request:IngressRequest){this.#trusted();return this.#cluster.requestIngress(request)}
  async resolveDNS(query:DNSQuery){this.#trusted();return this.#cluster.resolveDNS(query)}
  async connect(request:VirtualRequest){this.#trusted();return this.#cluster.connect(request)}
  async canI(query:AuthorizationQuery,as?:string){this.#assertOpen();if(as!==undefined&&this.#principal!==undefined)throw new EngineError('Forbidden','guest impersonation is not allowed');return this.#cluster.authorize(as===undefined?this.#principal:validatePrincipal(as),query)}
  async containerLogs(name:string,container?:string,previous=false,namespace='default'){this.#assertOpen();this.#cluster.requireAccess(this.#principal,'get','Pod',name,namespace,'log');return this.#cluster.containerLogs(name,container,previous,namespace)}
  /** @param {(event:ResourceEvent)=>void} fn */
  subscribe(fn:(event:ResourceEvent)=>void){this.#trusted();if(typeof fn!=='function')throw new EngineError('Invalid','subscriber');if(this.#listeners.size>=32)throw new EngineError('LimitExceeded','subscribers');this.#listeners.add(fn);return ()=>this.#listeners.delete(fn)}
  async snapshot():Promise<SessionSnapshot>{this.#trusted();this.#assertMutable();const body={schema:1 as const,cluster:this.#cluster.snapshot(),requests:[...this.#requests].map(([id,e])=>[id,{command:e.command,...(e.stdin===undefined?{}:{stdin:e.stdin}),result:{...e.result}}] as [string,JournalEntry])};const s={...body,checksum:snapshotChecksum(body)};if(new TextEncoder().encode(JSON.stringify(s)).length>snapshotLimit)throw new EngineError('LimitExceeded','session snapshot');return s}
  /** @param {unknown} s */
  async restore(s:unknown){
    this.#trusted();this.#assertMutable();
    assertJson(s,snapshotLimit);
    const envelope=s as SessionSnapshot;
    if(!exactKeys(envelope,['schema','cluster','requests','checksum'])||envelope.schema!==1||!Array.isArray(envelope.requests)||envelope.requests.length>128||new TextEncoder().encode(JSON.stringify(envelope)).length>snapshotLimit)throw new EngineError('Invalid','session snapshot');
    const {checksum,...body}=envelope;
    if(snapshotChecksum(body)!==checksum)throw new EngineError('Invalid','session snapshot checksum');
    const c=Cluster.restore(envelope.cluster),state=c.snapshot();
    const journal=new Map<string,JournalEntry>();
    for(const pair of envelope.requests){
      if(!Array.isArray(pair)||pair.length!==2)throw new EngineError('Invalid','request entry');
      const [id,e]=pair,r=e?.result;
      if(typeof id!=='string'||!id.length||id.length>128||journal.has(id)||!e||!exactKeys(e,['command','result'],['stdin'])||typeof e.command!=='string'||e.command.length>4096||(e.stdin!==undefined&&(typeof e.stdin!=='string'||new TextEncoder().encode(e.stdin).length>inputLimit))||!r||!exactKeys(r,['exitCode','stdout','stderr','revision','virtualTime','unsupported'])||![0,1].includes(r.exitCode)||typeof r.stdout!=='string'||typeof r.stderr!=='string'||r.stdout.length+r.stderr.length>65536||typeof r.revision!=='string'||!(/^[1-9]\d*$/.test(r.revision))||!Number.isSafeInteger(Number(r.revision))||Number(r.revision)>state.revision||!Number.isSafeInteger(r.virtualTime)||r.virtualTime<0||r.virtualTime>state.time||typeof r.unsupported!=='boolean')throw new EngineError('Invalid','request journal');
      journal.set(id,{command:e.command,...(e.stdin===undefined?{}:{stdin:e.stdin}),result:{exitCode:r.exitCode,stdout:r.stdout,stderr:r.stderr,revision:r.revision,virtualTime:r.virtualTime,unsupported:r.unsupported}})
    }
    this.#attach(c);this.#seed=state.seed;this.#limits={...state.limits};this.#logs=[];this.#requests=journal;this.#notifyTopology()
  }
  async dispose(){if(this.#disposed)return;this.#assertMutable();this.#stopWatches();this.#unsubscribe?.();this.#unsubscribe=undefined;this.#listeners.clear();this.#topology.clear();this.#requests.clear();this.#logs=[];this.#cluster=new Cluster();this.#disposed=true}
  async reset(){this.#trusted();this.#assertMutable();this.#attach(new Cluster(this.#seed,this.#limits));this.#logs=[];this.#requests.clear();this.#notifyTopology()}
  /** @param {number} ms */
  async advanceTime(ms:number){this.#trusted();this.#assertMutable();this.#cluster.advance(ms)}
  /** @param {string} command @param {string} [requestId] @returns {Promise<CommandResult>} */
  async execute(command:string,requestId?:string,stdin?:string):Promise<CommandResult>{
    this.#assertMutable();
    if(typeof command!=='string'||command.length>4096)throw new EngineError('LimitExceeded','command length');
    if(stdin!==undefined&&(typeof stdin!=='string'||new TextEncoder().encode(stdin).length>inputLimit))throw new EngineError('LimitExceeded','stdin length');
    if(requestId!==undefined){
      if(typeof requestId!=='string'||!requestId.length||requestId.length>128)throw new EngineError('Invalid','request ID');
      const prior=this.#requests.get(requestId);
      if(prior){if(this.#principal!==undefined&&prior.result.revision!==this.#cluster.revision)throw new EngineError('Conflict','guest request replay after state change');if(prior.command!==command||prior.stdin!==stdin)throw new EngineError('Conflict','request ID reused with different command');return {...prior.result}}
      if(this.#requests.size>=128)throw new EngineError('LimitExceeded','request journal full; reset session');
    }
    let stdout='',stderr='',exitCode=0,unsupported=false,secretOutput=false;
    try{const r=executeCLI(this.#cluster,command,stdin,this.#principal);stdout=r.stdout;exitCode=r.exitCode??0;secretOutput=r.secret}
    catch(e){exitCode=1;unsupported=e instanceof EngineError&&e.reason==='Unsupported';stderr=e instanceof CLIResourceNotFound?e.stderr:e instanceof EngineError?e.reason+': '+e.message:'Invalid input'}
    if(requestId!==undefined&&stdout.length+stderr.length>65536){stdout='';stderr='LimitExceeded: request result too large';exitCode=1;unsupported=false}
    const result={exitCode,stdout,stderr,revision:this.#cluster.revision,virtualTime:this.#cluster.virtualTime,unsupported};
    this.#logs.push(stdin!==undefined||/\b(?:secret|secrets)\b/.test(command)||secretOutput?'[Secret command output omitted]':(stderr||stdout).slice(0,4096));if(this.#logs.length>64)this.#logs.shift();if(requestId!==undefined)this.#requests.set(requestId,{command,...(stdin===undefined?{}:{stdin}),result:{...result}});return result
  }
}
