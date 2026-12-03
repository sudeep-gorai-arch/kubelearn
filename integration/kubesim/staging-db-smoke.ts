import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {randomBytes,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {lessons,labModels,labAnswer} from '@kube/shared';
import {createDatabase} from '../../apps/api/src/db';
import {createApp} from '../../apps/api/src/app';
import {trainingPin,trainingNode} from './training';
import {practicalProofId,proofPrefix} from '../../apps/api/src/kubesim-grade';
import {assertStagingDatabase} from './staging-guard';
async function main(){
assertStagingDatabase();
const db=createDatabase(),secret=randomBytes(48).toString('hex');
const checks:string[]=[];
const check=(name:string)=>{checks.push(name);console.log('PHASE65_DB_ASSERT '+JSON.stringify({name,pass:true}))};
const app=()=>createApp(db,secret);
const createIdentity=async(label:string)=>{
 const u=await db.user.create({data:{email:label+'@example.invalid',name:label,timezone:'UTC'}});
 const refresh=randomBytes(32).toString('hex');const s=await db.session.create({data:{userId:u.id,hash:createHash('sha256').update(refresh).digest('hex'),expires:new Date(Date.now()+3600000)}});
 const token=jwt.sign({sid:s.id},secret,{subject:u.id,algorithm:'HS256',expiresIn:'1h'});
 return {id:u.id,sid:s.id,cookie:'access='+token,refresh:'refresh='+refresh};
};
const body=(kind:'lesson'|'challenge',id:string,operations:{command:string;yaml?:string}[])=>({kind,id,...trainingPin,operations});
const scale=body('lesson','pods:6',[{command:'kubectl scale deployment/web --replicas=3'}]);
const challenge=body('challenge','replicas',[{command:'kubectl scale deployment/web --replicas=1'}]);
const complete={lessonId:'pods',position:0,complete:true};
const post=(server:ReturnType<typeof createApp>,cookie:string,path:string,payload:unknown)=>request(server).post(path).set('Cookie',cookie).send(payload as object);
const proofCount=(userId:string)=>db.quizAttempt.count({where:{userId,quizId:{startsWith:proofPrefix}}});
try{
 process.env.KUBESIM_LEARNING_ENABLED='true';process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='true';
 const a=await createIdentity('staging-a'),b=await createIdentity('staging-b'),server=app();
 const pod=lessons.find(l=>l.id==='pods')!,prior=lessons.slice(0,lessons.indexOf(pod));
 // Synthetic prerequisites only; target quiz answers are validated by the real API.
 for(const u of [a,b])await db.progress.createMany({data:prior.map(l=>({userId:u.id,lessonId:l.id,position:0,completedAt:new Date(),xp:l.xp}))});
 const quizRows=pod.steps.flatMap<{id:number;answer:unknown}>((s,i)=>s.type==='quiz-mcq'?[{id:i,answer:s.answer}]:s.type==='quiz-match'?[{id:i,answer:Object.fromEntries(s.pairs.map((p,j)=>['d'+(s.pairs.length-1-j),p.id]))}]:s.type==='fix-yaml'?[{id:i,answer:s.solution}]:s.type==='concept-lab'&&s.mode==='independent'?[{id:i,answer:labAnswer(labModels[s.labId].task)}]:[]);
 for(const u of [a,b])for(const q of quizRows){const r=await post(server,u.cookie,'/quizzes/pods:'+q.id+'/submit',{answer:q.answer});assert.equal(r.status,200);assert.equal(r.body.correct,true)}
 assert.equal((await post(server,a.cookie,'/progress',complete)).status,409);check('strict missing proof denied with all quizzes passed');
 assert.equal((await request(server).post('/me/kubesim/verify').send(scale)).status,401);
 assert.equal((await post(server,a.cookie,'/me/kubesim/verify',{...scale,userId:b.id})).status,400);
 assert.equal((await post(server,a.cookie,'/me/kubesim/verify',{...scale,trainingVersion:'stale'})).status,400);
 assert.equal((await post(server,a.cookie,'/me/kubesim/verify',{...scale,operations:[{command:'kubectl get pods'}]})).status,400);
 assert.equal(await proofCount(a.id),0);check('anonymous forged stale and unsolved requests rejected');
 const duplicates=await Promise.all(Array.from({length:3},()=>post(server,a.cookie,'/me/kubesim/verify',scale)));
 assert(duplicates.every(r=>r.status===200&&r.body.correct===true));assert.equal(await proofCount(a.id),1);assert.equal(await proofCount(b.id),0);check('concurrent proof idempotence and account isolation');
 assert.equal((await post(server,a.cookie,'/progress',complete)).status,409);
 const engine=await trainingNode('lesson','pods:7');let name:string;
 try{name=(await engine.inspect()).find(r=>r.kind==='Pod')!.name}finally{await engine.dispose()}
 const heal=body('lesson','pods:7',[{command:'kubectl delete pod '+name}]);
 assert.equal((await post(server,a.cookie,'/me/kubesim/verify',heal)).status,200);
 assert.equal(await proofCount(a.id),2);assert.equal((await post(server,b.cookie,'/progress',complete)).status,409);check('all required proofs account-scoped');
 const awards=await Promise.all(Array.from({length:4},()=>post(server,a.cookie,'/progress',complete)));
 assert(awards.every(r=>r.status===200));assert.deepEqual(awards.map(r=>r.body.award).sort((x,y)=>x-y),[0,0,0,pod.xp]);
 const base=prior.reduce((n,l)=>n+l.xp,0);
 const profile=await request(server).get('/me').set('Cookie',a.cookie);assert.equal(profile.status,200);assert.equal(profile.body.xp,base+pod.xp);assert.equal(profile.body._count.attempts,quizRows.length);assert.equal(profile.body.correctAttempts,quizRows.length);
 const quiz=await request(server).get('/me/dashboard/quiz').set('Cookie',a.cookie);assert.equal(quiz.body._count.attempts,quizRows.length);
 const activity=await request(server).get('/me/activity').set('Cookie',a.cookie);assert.equal(activity.status,200);assert.equal(activity.body.cells.reduce((n:number,c:{count:number})=>n+c.count,0),prior.length+quizRows.length+1);
 check('real PostgreSQL XP exactly once and proof excluded from metrics');
 // Fresh app instance separates rate-limit windows for independent scenarios.
 const scores=app();const slow={...challenge,operations:[{command:'kubectl get pods'},{command:'kubectl get deployments'},{command:'kubectl get nodes'},...challenge.operations]};
 assert.equal((await post(scores,a.cookie,'/me/kubesim/verify',slow)).status,200);
 const best=await Promise.all([post(scores,a.cookie,'/me/kubesim/verify',challenge),post(scores,a.cookie,'/me/kubesim/verify',slow)]);
 assert(best.every(r=>r.status===200));assert.deepEqual(await db.challengeScore.findUnique({where:{userId_challengeId:{userId:a.id,challengeId:'replicas'}},select:{stars:true,commands:true,hints:true}}),{stars:3,commands:1,hints:0});assert.equal(await db.challengeScore.count({where:{userId:b.id}}),0);check('concurrent best score preserved');
 const hostile=await request(scores).post('/me/kubesim/verify').set('Cookie',a.cookie).set('Origin','https://invalid.example').send(challenge);assert.equal(hostile.status,403);
 const expired=jwt.sign({sid:a.sid},secret,{subject:a.id,algorithm:'HS256',expiresIn:-1});assert.equal((await post(scores,'access='+expired,'/me/kubesim/verify',challenge)).status,401);
 const impersonation=jwt.sign({sid:a.sid},secret,{subject:b.id,algorithm:'HS256',expiresIn:'1h'});assert.equal((await post(scores,'access='+impersonation,'/me/kubesim/verify',challenge)).status,401);check('origin expiry and session ownership rejected');
 // A valid JWT alone does not authorize a write if the persisted session expired.
 const sessionExpiry=await db.session.findUniqueOrThrow({where:{id:b.sid},select:{expires:true}});
 await db.session.update({where:{id:b.sid},data:{expires:new Date(Date.now()-1000)}});
 assert.equal((await post(scores,b.cookie,'/me/kubesim/verify',challenge)).status,401);
 await db.session.update({where:{id:b.sid},data:{expires:sessionExpiry.expires}});
 assert.equal((await post(scores,a.cookie,'/quizzes/'+encodeURIComponent(practicalProofId('pods:6'))+'/submit',{answer:1})).status,404);
 assert.equal(await proofCount(a.id),2);check('database session expiry and direct proof forgery rejected');
 assert.equal((await post(scores,a.cookie,'/me/kubesim/verify',{...challenge,operations:[{command:'x'.repeat(513)}]})).status,400);
 assert.equal((await post(scores,a.cookie,'/me/kubesim/verify',{...challenge,operations:Array.from({length:101},()=>({command:'kubectl get pods'}))})).status,400);
 assert.equal((await post(scores,a.cookie,'/me/kubesim/verify',{...challenge,operations:[{command:'kubectl apply -f -',yaml:'a: &anchor 1\nb: *anchor'}]})).status,400);
 assert.equal((await post(scores,a.cookie,'/me/kubesim/verify',{...challenge,operations:[{command:'kubectl apply -f -',yaml:'x'.repeat(34000)}]})).status,413);check('command operation YAML and body limits');
 // Rollback order: disable strict first; disable assessment, preserve rows and original scoring.
 process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='false';process.env.KUBESIM_LEARNING_ENABLED='false';
 const rollback=app();assert.equal((await post(rollback,a.cookie,'/me/kubesim/verify',challenge)).status,404);assert.equal((await post(rollback,b.cookie,'/progress',complete)).body.award,pod.xp);
 assert.equal(await proofCount(a.id),2);assert.equal(await db.challengeScore.count({where:{userId:a.id}}),1);check('default-off rollback preserves data and legacy completion');
 process.env.KUBESIM_LEARNING_ENABLED='true';process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='true';
 const lifecycle=app();const reset=await post(lifecycle,a.cookie,'/me/reset',{confirm:'RESET'});assert.equal(reset.status,200);assert.equal(await proofCount(a.id),0);assert.equal(await db.progress.count({where:{userId:a.id}}),0);assert.equal(await db.challengeScore.count({where:{userId:a.id}}),0);assert.equal((await request(lifecycle).get('/me').set('Cookie',a.cookie)).status,401);
 const newCookie=(reset.headers['set-cookie'] as unknown as string[]).find(c=>c.startsWith('access='))!.split(';')[0];
 assert.equal((await post(lifecycle,newCookie,'/me/kubesim/verify',scale)).status,200);assert.equal(await proofCount(a.id),1);
 assert.equal((await post(lifecycle,newCookie,'/me/delete',{confirm:'DELETE'})).status,200);assert.equal(await proofCount(a.id),0);assert.equal(await db.user.count({where:{id:a.id}}),0);assert.equal(await db.user.count({where:{id:b.id}}),1);assert.equal((await request(lifecycle).get('/me').set('Cookie',newCookie)).status,401);check('reset delete proof cascade and old session revocation');
 // Controlled race: hold the exact advisory lock in a separate transaction,
 // queue reset/delete first and then a replay from the old session. Observe
 // actual PostgreSQL lock waiters, not arbitrary sleeps or mock timing.
 for(const action of ['reset','delete'] as const){
  const identity=await createIdentity('race-'+action),race=app();
  let unlock!:()=>void,locked!:()=>void;
  const release=new Promise<void>(resolve=>{unlock=resolve}),acquired=new Promise<void>(resolve=>{locked=resolve});
  const hold=db.$transaction(async tx=>{await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'kubelearn-account:'+identity.id},0))`;locked();await release},{timeout:12000});
  await acquired;
  const waiters=async(count:number)=>{for(let i=0;i<100;i++){const rows=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND NOT granted`;if(Number(rows[0].count)>=count)return;await delay(20)}throw Error('Expected PostgreSQL advisory lock waiters: '+count)};
  let lifecycleRequest:Promise<request.Response>|undefined,gradeRequest:Promise<request.Response>|undefined;
  try{
   lifecycleRequest=post(race,identity.cookie,'/me/'+action,{confirm:action==='reset'?'RESET':'DELETE'}).then(r=>r);
   await waiters(1);
   gradeRequest=post(race,identity.cookie,'/me/kubesim/verify',scale).then(r=>r);
   await waiters(2);
  }finally{unlock();await hold}
  const [mutation,grade]=await Promise.all([lifecycleRequest!,gradeRequest!]);
  assert.equal(mutation.status,200);assert.equal(grade.status,401);assert.equal(await proofCount(identity.id),0);
  assert.equal(await db.user.count({where:{id:identity.id}}),action==='reset'?1:0);
  check('queued old-session grading rejected after '+action);
 }
 // Refresh races: real database lock waiters establish order. Both tokens are
 // synthetic and no credentials are printed. Guarded logout revokes only the
 // initially authenticated session family, including a rotated successor.
 for(const action of ['reset','logout','refresh'] as const){
  const identity=await createIdentity('refresh-race-'+action),race=app();
  const other=action==='logout'?await db.session.create({data:{userId:identity.id,hash:randomBytes(32).toString('hex'),expires:new Date(Date.now()+3600000)}}):null;
  let unlock!:()=>void,locked!:()=>void;
  const release=new Promise<void>(r=>{unlock=r}),acquired=new Promise<void>(r=>{locked=r});
  const hold=db.$transaction(async tx=>{await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'kubelearn-account:'+identity.id},0))`;locked();await release},{timeout:12000});
  await acquired;
  const waiters=async(n:number)=>{for(let i=0;i<100;i++){const rows=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND NOT granted`;if(Number(rows[0].count)>=n)return;await delay(20)}throw Error('Expected lock waiters '+n)};
  let first:Promise<request.Response>|undefined,second:Promise<request.Response>|undefined;
  try{
   if(action==='reset')first=post(race,identity.cookie,'/me/reset',{confirm:'RESET'}).then(r=>r);
   else first=post(race,identity.refresh,'/auth/refresh',{}).then(r=>r);
   await waiters(1);
   second=post(race,action==='logout'?identity.cookie+'; '+identity.refresh:identity.refresh,action==='logout'?'/auth/logout':'/auth/refresh',{}).then(r=>r);
   await waiters(2);
  }finally{unlock();await hold}
  const [one,two]=await Promise.all([first!,second!]);
  assert.equal(one.status,200);assert.equal(two.status,action==='logout'?200:401);
  const sessions=await db.session.count({where:{userId:identity.id}});assert.equal(sessions,1);
  assert.equal((await request(race).get('/me').set('Cookie',identity.cookie)).status,401);
  if(action==='logout'){const successor=(one.headers['set-cookie'] as unknown as string[]).find(c=>c.startsWith('access='))!.split(';')[0];assert.equal((await request(race).get('/me').set('Cookie',successor)).status,401);const independent='access='+jwt.sign({sid:other!.id},secret,{subject:identity.id,algorithm:'HS256',expiresIn:'1h'});assert.equal((await request(race).get('/me').set('Cookie',independent)).status,200)}
  check('refresh race '+action+' rejects replay or revokes successor');
 }
 // Session family compatibility: existing NULL root, two sequential rotations,
 // mixed live credentials rejected, stale original credentials cannot revoke successor.
 const family=await createIdentity('session-family'),familyApp=app();
 const otherRefresh=randomBytes(32).toString('hex'),other=await db.session.create({data:{userId:family.id,hash:createHash('sha256').update(otherRefresh).digest('hex'),expires:new Date(Date.now()+3600000)}});
 const otherCookie='access='+jwt.sign({sid:other.id},secret,{subject:family.id,algorithm:'HS256',expiresIn:'1h'});
 assert.equal((await post(familyApp,family.cookie+'; refresh='+otherRefresh,'/auth/logout',{})).status,400);
 const extract=(r:request.Response,name:string)=>(r.headers['set-cookie'] as unknown as string[]).find(c=>c.startsWith(name+'='))!.split(';')[0];
 const r1=await post(familyApp,family.refresh,'/auth/refresh',{});assert.equal(r1.status,200);
 const r2=await post(familyApp,extract(r1,'refresh'),'/auth/refresh',{});assert.equal(r2.status,200);
 const latest=extract(r2,'access');
 assert.equal((await post(familyApp,family.cookie+'; '+family.refresh,'/auth/logout',{})).status,200);
 assert.equal((await request(familyApp).get('/me').set('Cookie',latest)).status,200);
 assert.equal((await request(familyApp).get('/me').set('Cookie',otherCookie)).status,200);
 assert.equal((await post(familyApp,latest,'/auth/logout',{})).status,200);
 assert.equal((await request(familyApp).get('/me').set('Cookie',latest)).status,401);
 assert.equal((await request(familyApp).get('/me').set('Cookie',otherCookie)).status,200);
 assert.equal(await db.session.count({where:{userId:family.id}}),1);
 check('session scoped logout preserves independent device; stale and mixed credentials cannot revoke successor');
 // Mixed frontend/backend policy and proof version: no inference from position,
 // no current proof from stale records, completed learners remain exempt.
 const compat=app(),recovery=await createIdentity('proof-recovery');
 await db.progress.createMany({data:[...prior.map(l=>({userId:recovery.id,lessonId:l.id,position:0,completedAt:new Date(),xp:l.xp})),{userId:recovery.id,lessonId:'pods',position:8}]});
 for(const q of quizRows)assert.equal((await post(compat,recovery.cookie,'/quizzes/pods:'+q.id+'/submit',{answer:q.answer})).status,200);
 await db.quizAttempt.create({data:{userId:recovery.id,quizId:'kubesim-proof:stale:pods:6',correct:true}});
 const status=(c:string)=>request(compat).get('/me/kubesim/recovery/pods').set('Cookie',c);
 assert.equal((await request(compat).get('/me/kubesim/recovery/pods')).status,401);
 const missing=await status(recovery.cookie);assert.equal(missing.status,200);assert.deepEqual(missing.body.missing.map((p:{position:number})=>p.position),[6,7]);assert.equal(missing.body.trainingVersion,trainingPin.trainingVersion);
 assert.equal((await post(compat,recovery.cookie,'/progress',complete)).status,409);
 assert.equal((await post(compat,recovery.cookie,'/me/kubesim/verify',{...scale,trainingVersion:'stale'})).status,400);
 assert.equal((await post(compat,recovery.cookie,'/me/kubesim/verify',scale)).status,200);
 assert.deepEqual((await status(recovery.cookie)).body.missing.map((p:{position:number})=>p.position),[7]);
 assert.equal((await post(compat,recovery.cookie,'/me/kubesim/verify',heal)).status,200);
 assert.equal((await status(recovery.cookie)).body.missing.length,0);
 assert.equal((await db.progress.findUniqueOrThrow({where:{userId_lessonId:{userId:recovery.id,lessonId:'pods'}}})).position,8);
 assert.equal((await post(compat,recovery.cookie,'/progress',complete)).body.award,pod.xp);
 assert.equal((await post(compat,recovery.cookie,'/progress',complete)).body.award,0);
 assert.equal((await status(recovery.cookie)).body.completed,true);
 process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='false';process.env.KUBESIM_LEARNING_ENABLED='false';
 const off=await status(recovery.cookie);assert.equal(off.body.enabled,false);assert.equal(off.body.strict,false);
 assert.equal((await post(compat,recovery.cookie,'/me/kubesim/verify',scale)).status,404);
 process.env.KUBESIM_LEARNING_ENABLED='true';process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='true';
 check('mixed version stale proof denied, recovery preserves position and XP once, disabled server reports flags');
 // Small CI capacity probe, not production capacity. Same instance enforces existing 12/min IP gate.
 const perf=app(),start=performance.now(),rss0=process.memoryUsage().rss;
 const durations=await Promise.all(Array.from({length:10},async()=>{const at=performance.now();const r=await post(perf,b.cookie,'/me/kubesim/verify',challenge);assert.equal(r.status,200);return performance.now()-at}));
 const sorted=durations.sort((x,y)=>x-y),p95=sorted[Math.ceil(sorted.length*.95)-1],wall=performance.now()-start,rssDelta=Math.max(0,process.memoryUsage().rss-rss0);
 console.log('PHASE65_PERF '+JSON.stringify({concurrency:10,samples:sorted.map(Math.round),p95Ms:Math.round(p95),wallMs:Math.round(wall),rssDeltaBytes:rssDelta,budgets:{p95Ms:3000,wallMs:10000,rssDeltaBytes:134217728}}));
 assert(p95<=3000&&wall<=10000&&rssDelta<=134217728);check('ten concurrent replay requests within provisional CI budgets');
 for(let i=0;i<2;i++)assert.equal((await post(perf,b.cookie,'/me/kubesim/verify',challenge)).status,200);
 assert.equal((await post(perf,b.cookie,'/me/kubesim/verify',challenge)).status,429);check('replay request rate limit');
 console.log('PHASE65_DB '+JSON.stringify({pass:true,checks,postgres:true}));
}catch(e){console.error('PHASE65_DB '+JSON.stringify({pass:false,checks,error:String(e)}));throw e}finally{await db.$disconnect()}

}
void main().catch(error=>{console.error(error);process.exitCode=1});
