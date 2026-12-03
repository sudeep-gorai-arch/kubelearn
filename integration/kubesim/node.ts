import {Cluster,learningNodeStatus} from './vendor/packages/core/index.js';
import {Session} from './vendor/packages/sdk/index.js';
import {Adapter} from './adapter.js';
export function fixture(){
 const c=new Cluster(555,{objects:120});
 for(const name of ['worker-1','worker-2']){
  const node=c.create({apiVersion:'v1',kind:'Node',metadata:{name}});
  c.updateStatus('Node',name,learningNodeStatus(),node.metadata.resourceVersion);
 }
 c.create({apiVersion:'apps/v1',kind:'Deployment',metadata:{name:'web'},spec:{replicas:1,selector:{matchLabels:{app:'web'}},template:{metadata:{labels:{app:'web'}},spec:{containers:[{name:'nginx',image:'nginx:1.27'}]}}}});
 c.advance(4000);return c.snapshot();
}
export async function nodeProvider(){return new Session(555,{},undefined,fixture())}
export async function nodeAdapter(){return new Adapter(await nodeProvider(),nodeProvider)}
