import {Session} from '../sdk/index.js';
let session:Session|undefined;
let guestLocked=false;
type Request={id:string|number,method:string,args?:unknown[],seed?:number,limits?:Partial<import('../core/index.js').Limits>;principal?:string;initialCluster?:import('../core/index.js').Snapshot};
self.onmessage=async({data})=>{
  let id:string|number|null=null;
  try{
    const m=data as Request;
    if(!m||typeof m!=='object'||!((typeof m.id==='string'&&m.id.length>0&&m.id.length<=128)||(typeof m.id==='number'&&Number.isSafeInteger(m.id)))||typeof m.method!=='string')throw Error('invalid request');
    id=m.id;
    if(m.args!==undefined&&!Array.isArray(m.args))throw Error('invalid arguments');
    const args=m.args??[];
    if(m.method==='init'){
      if(guestLocked)throw Error('Forbidden: restricted Worker cannot be reinitialized');
      if(args.length)throw Error('invalid arguments');
      const next=new Session(m.seed,m.limits,m.principal,m.initialCluster);if(m.principal!==undefined)guestLocked=true;await session?.dispose();session=next;
      if(m.principal===undefined){session.subscribe(event=>self.postMessage({event}));session.subscribeTopology(topology=>self.postMessage({topology}));}
      self.postMessage({id,result:true});return
    }
    if(!session)throw Error('session not initialized');
    let result:unknown;
    switch(m.method){
      case 'execute':
        if(args.length<1||args.length>3||typeof args[0]!=='string'||(args[1]!==undefined&&typeof args[1]!=='string')||(args[2]!==undefined&&typeof args[2]!=='string'))throw Error('invalid command arguments');
        result=await session.execute(args[0],args[1],args[2]);break;
      case 'canI':
        if(args.length<1||args.length>2||args[1]!==undefined&&typeof args[1]!=='string')throw Error('invalid authorization arguments');result=await session.canI(args[0] as import('../contracts/index.js').AuthorizationQuery,args[1]);break;
      case 'requestIngress':
        if(args.length!==1)throw Error('invalid Ingress arguments');result=await session.requestIngress(args[0] as import('../contracts/index.js').IngressRequest);break;
      case 'resolveDNS':
        if(args.length!==1)throw Error('invalid DNS arguments');result=await session.resolveDNS(args[0] as import('../contracts/index.js').DNSQuery);break;
      case 'connect':
        if(args.length!==1)throw Error('invalid connection arguments');result=await session.connect(args[0] as import('../contracts/index.js').VirtualRequest);break;
      case 'containerLogs':
        if(args.length<1||args.length>4||typeof args[0]!=='string'||(args[1]!==undefined&&typeof args[1]!=='string')||(args[2]!==undefined&&typeof args[2]!=='boolean')||(args[3]!==undefined&&typeof args[3]!=='string'))throw Error('invalid log arguments');
        result=await session.containerLogs(args[0],args[1],args[2],args[3]);break;
      case 'restore':
        if(args.length!==1)throw Error('invalid arguments');result=await session.restore(args[0]);break;
      case 'advanceTime':
        if(args.length!==1||typeof args[0]!=='number')throw Error('invalid duration');result=await session.advanceTime(args[0]);break;
      default:
        if(args.length)throw Error('invalid arguments');
        switch(m.method){
          case 'discover':result=await session.discover();break;
          case 'inspect':result=await session.inspect();break;
          case 'events':result=await session.events();break;
          case 'controllerFailures':result=await session.controllerFailures();break;
          case 'logs':result=await session.logs();break;
          case 'snapshot':result=await session.snapshot();break;
          case 'dispose':await session.dispose();session=undefined;result=true;break;
          case 'reset':result=await session.reset();break;
          case 'topology':result=session.topology();break;
          default:throw Error('invalid method')
        }
    }
    self.postMessage({id,result})
  }catch(e){self.postMessage({id,error:e instanceof Error?e.message:'invalid request'})}
};
