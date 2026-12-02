import {parseDocument} from 'yaml';
import {z} from 'zod';
import pods from './lessons/pods.json';
import replicasets from './lessons/replicasets.json';
import deployments from './lessons/deployments.json';
import services from './lessons/services.json';
import config from './lessons/config.json';
import volumes from './lessons/volumes.json';
import namespaces from './lessons/namespaces.json';
import ingress from './lessons/ingress.json';
import expanded from './lessons/expanded.json';
import {labModels} from './labs';
const base=z.object({title:z.string().min(1)});
export const stepSchema=z.discriminatedUnion('type',[
 base.extend({type:z.literal('explain'),body:z.string(),diagram:z.boolean(),diagramText:z.string().optional()}),
 base.extend({type:z.literal('analogy'),body:z.string()}),
 base.extend({type:z.literal('quiz-mcq'),options:z.array(z.string()).min(2),answer:z.number().int().nonnegative(),feedback:z.string()}),
 base.extend({type:z.literal('quiz-match'),pairs:z.array(z.object({id:z.string(),left:z.string(),right:z.string()})).min(2)}),
 base.extend({type:z.literal('playground'),goal:z.enum(['scale','heal','service','config','volume','namespace','ingress']),manifest:z.string().optional()}),
 base.extend({type:z.literal('concept-lab'),mode:z.enum(['demo','guided','independent']),labId:z.string()}),
 base.extend({type:z.literal('fix-yaml'),starter:z.string(),hints:z.array(z.string()).min(1),solution:z.string()})
]);
export const lessonSchema=z.object({id:z.string(),title:z.string(),summary:z.string(),xp:z.number().int().positive(),steps:z.array(stepSchema)}).superRefine((lesson,ctx)=>{lesson.steps.forEach((s,i)=>{if(s.type==='quiz-mcq'&&s.answer>=s.options.length)ctx.addIssue({code:'custom',path:['steps',i,'answer'],message:'Answer outside options'});if(s.type==='quiz-match'&&new Set(s.pairs.map(p=>p.id)).size!==s.pairs.length)ctx.addIssue({code:'custom',path:['steps',i,'pairs'],message:'Duplicate pair ID'});});});
export type Lesson=z.infer<typeof lessonSchema>;
export type Step=z.infer<typeof stepSchema>;
export const lessonGroups=[{id:'foundations',title:'Foundations',description:'Start from zero',lessonIds:expanded.foundation.map(l=>l.id)},{id:'core',title:'Core Kubernetes',description:'Build and deploy workloads',lessonIds:[pods,replicasets,deployments,services,config,volumes,namespaces,ingress].map(l=>l.id)},{id:'intermediate',title:'Intermediate',description:'Operate workloads reliably',lessonIds:expanded.advanced.slice(0,7).map(l=>l.id)},{id:'advanced',title:'Advanced & production',description:'Security, operations and capstone',lessonIds:expanded.advanced.slice(7).map(l=>l.id)}];
const originalLessons=[...expanded.foundation,pods,replicasets,deployments,services,config,volumes,namespaces,ingress,...expanded.advanced];
export const lessons=z.array(lessonSchema).parse(originalLessons.map(l=>({...l,steps:[...l.steps,...(['demo','guided','independent'] as const).map(mode=>({type:'concept-lab',mode,labId:l.id,title:mode==='demo'?'Interactive demonstration: '+labModels[l.id].title:mode==='guided'?'Guided practical: '+labModels[l.id].title:'Independent practical assessment'}))]})));

export function checkManifest(source:string,solution:string){try{if(source.length>16384)return false;const a=parseDocument(source,{uniqueKeys:true}),b=parseDocument(solution);if(a.errors.length)return false;const normalize=(x:any):any=>Array.isArray(x)?x.map(normalize):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,normalize(x[k])])):x;return JSON.stringify(normalize(a.toJS({maxAliasCount:0})))===JSON.stringify(normalize(b.toJS({maxAliasCount:0})));}catch{return false}}

export function lessonUnlocked(id:string,completed:string[]){
 return completed.includes(id)||lessons.find(lesson=>!completed.includes(lesson.id))?.id===id;
}
