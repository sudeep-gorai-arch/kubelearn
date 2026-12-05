import type {CommandResult,Resource} from './vendor/packages/contracts/index.js';
import type {Snapshot} from './vendor/packages/core/index.js';
import {Adapter,type WatchEvent,type WatchStart} from './adapter.js';
import {fixture} from './node.js';
export interface Port {postMessage(message:unknown):void;addEventListener(type:'message'|'error'|'messageerror',listener:EventListener):void;removeEventListener(type:'message'|'error'|'messageerror',listener:EventListener):void;terminate():void}
export class WorkerProvider {
 #watches=new Map<string,(event:WatchEvent)=>void>();
 #id=0;#closed=false;#pending?:{id:number;resolve:(v:unknown)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>};
 #message:EventListener=(event)=>{const m=(event as MessageEvent).data,p=this.#pending;if(m&&typeof m.watchId==='string'&&typeof m.watchEvent?.stdout==='string'&&typeof m.watchEvent?.revision==='string'&&['ADDED','MODIFIED','DELETED'].includes(m.watchEvent?.type)){try{this.#watches.get(m.watchId)?.(m.watchEvent)}catch{}return}if(!p||!m||m.id!==p.id)return;this.#pending=undefined;clearTimeout(p.timer);if(typeof m.error==='string')p.reject(Error(m.error));else if(Object.hasOwn(m,'result'))p.resolve(m.result);else p.reject(Error('Malformed Worker response'))};
 #error:EventListener=()=>this.#stop('Worker transport failed');
  #abort=()=>this.#stop('Worker session ended');
 constructor(private port:Port,private timeout=30000,private signal?:AbortSignal){if(signal?.aborted){port.terminate();throw Error('Worker session ended')}signal?.addEventListener('abort',this.#abort,{once:true});for(const type of ['message','error','messageerror'] as const)port.addEventListener(type,type==='message'?this.#message:this.#error)}
 #stop(reason:string){if(this.#closed)return;this.#closed=true;this.#watches.clear();this.signal?.removeEventListener('abort',this.#abort);const p=this.#pending;this.#pending=undefined;if(p){clearTimeout(p.timer);p.reject(Error(reason))}for(const type of ['message','error','messageerror'] as const)this.port.removeEventListener(type,type==='message'?this.#message:this.#error);this.port.terminate()}
 #call<T>(method:string,args:unknown[]=[],extra:Record<string,unknown>={}):Promise<T>{
  if(this.#closed||this.#pending)return Promise.reject(Error('Worker unavailable or busy'));
  return new Promise<T>((resolve,reject)=>{const id=++this.#id;const timer=setTimeout(()=>this.#stop('Worker timeout; outcome unknown'),this.timeout);this.#pending={id,resolve:v=>resolve(v as T),reject,timer};try{this.port.postMessage({id,method,args,...extra})}catch{this.#stop('Worker send failed')}})
 }
 async init(initialCluster:Snapshot){await this.#call('init',[],{seed:555,initialCluster})}
 execute(command:string,id?:string,stdin?:string){return this.#call<CommandResult>('execute',[command,id,stdin])}
 async startWatch(id:string,command:string,notify:(event:WatchEvent)=>void){if(this.#watches.has(id)||this.#watches.size>=8)throw Error('Invalid watch ID');this.#watches.set(id,notify);try{const result=await this.#call<WatchStart>('watchStart',[id,command]);if(!result.ok)this.#watches.delete(id);return result}catch(e){this.#watches.delete(id);throw e}}
 async stopWatch(id:string){await this.#call('watchStop',[id]);this.#watches.delete(id)}
 resolveDNS(query:import('./vendor/packages/contracts/index.js').DNSQuery){return this.#call<import('./vendor/packages/contracts/index.js').DNSResult>('resolveDNS',[query])}
 connect(request:import('./vendor/packages/contracts/index.js').VirtualRequest){return this.#call<import('./vendor/packages/contracts/index.js').VirtualConnectionResult>('connect',[request])}
 inspect(){return this.#call<Resource[]>('inspect')}
 requestIngress(request:import('./vendor/packages/contracts/index.js').IngressRequest){return this.#call<import('./vendor/packages/contracts/index.js').IngressResult>('requestIngress',[request])}
 advanceTime(ms:number){return this.#call<void>('advanceTime',[ms])}
 snapshot(){return this.#call<unknown>('snapshot')}
 async restore(s:unknown){await this.#call<void>('restore',[s]);this.#watches.clear()}
 async dispose(){this.#stop('Worker disposed')}
}
export const createWorkerPort=():Port=>new Worker(new URL('./vendor/packages/worker/index.ts',import.meta.url),{type:'module'});
export async function workerAdapter(makePort:()=>Port=createWorkerPort,timeout=30000,signal?:AbortSignal,initialCluster:Snapshot=fixture()){
 const factory=async()=>{const p=new WorkerProvider(makePort(),timeout,signal);try{await p.init(initialCluster);return p}catch(e){await p.dispose();throw e}};
 return new Adapter(await factory(),factory);
}
