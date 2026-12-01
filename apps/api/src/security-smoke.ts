import {demoManifest} from '@kube/shared';
// Runs only against the disposable PostgreSQL service in security CI.
import assert from 'node:assert/strict';
import request from 'supertest';
import {createDatabase} from './db';
import {createApp} from './app';
const url=new URL(process.env.DATABASE_URL??'');
if(url.hostname!=='127.0.0.1'||url.pathname!=='/kubelearn_test'||url.searchParams.get('schema')!=='kubelearn')throw Error('Security smoke test requires the isolated local test database');
const db=createDatabase();const app=createApp(db,'test-secret-'.repeat(4));
const a=request.agent(app),b=request.agent(app);
const account=(email:string)=>({email,password:'local-only-test-password',timezone:'UTC'});
try{
 const first=await a.post('/auth/signup').send(account('first@example.test'));assert.equal(first.status,201);
 const second=await b.post('/auth/signup').send(account('second@example.test'));assert.equal(second.status,201);
 const id=first.body.id,other=second.body.id;
 const profile=await a.get('/me');assert.equal(profile.status,200);assert.equal(profile.body.id,id);
 assert.equal(profile.body.learningMode,'guided');
 assert.equal((await a.post('/me/learning-mode').send({learningMode:'other'})).status,400);
 assert.equal((await request(app).post('/me/learning-mode').send({learningMode:'visual'})).status,401);
 assert.equal((await a.post('/me/learning-mode').send({learningMode:'visual'})).status,200);
 assert.equal((await b.get('/me')).body.learningMode,'guided');
 assert.equal((await a.get('/me')).body.learningMode,'visual');
 assert.equal((await a.post('/progress').send({lessonId:'containers',position:0,complete:true})).status,409);
 for(const [step,answer] of [[3,1],[4,0],[5,2],[8,{'0':'nginx:1.26','1':'3'}]] as const){
   const checked=await a.post('/quizzes/containers:'+step+'/submit').send({answer});assert.equal(checked.body.correct,true);
 }
 const awards=await Promise.all([0,1].map(()=>a.post('/progress').send({lessonId:'containers',position:0,complete:true})));
 assert.deepEqual(awards.map(r=>r.body.award).sort((x,y)=>x-y),[0,100]);
 assert.equal((await a.get('/me')).body.xp,100);
 // Compare the independently loaded sections to the established full profile.
 const full=(await a.get('/me')).body;
 for(const section of ['core','practice','badges','quiz']){
   const part=await a.get('/me/dashboard/'+section);assert.equal(part.status,200);assert.equal(part.body.id,id);assert.equal(part.headers['cache-control'],'no-store');
   for(const [key,value] of Object.entries(part.body))assert.deepEqual(value,full[key]);
   assert.equal((await b.get('/me/dashboard/'+section)).body.id,other);
   assert.equal((await request(app).get('/me/dashboard/'+section)).status,401);
 }

 const activity=await a.get('/me/activity');assert.equal(activity.status,200);assert.equal(activity.body.id,id);assert.equal(activity.body.cells.length,84);assert.equal(activity.body.cells.reduce((n:number,c:{count:number})=>n+c.count,0),5);assert.equal(activity.body.goal,5);
 assert.equal((await b.get('/me/activity')).body.activeDays,0);
 assert.equal((await a.post('/me/weekly-goal').send({days:8})).status,400);
 assert.equal((await a.post('/me/weekly-goal').send({days:3})).status,200);
 assert.equal((await a.get('/me/activity')).body.goal,3);assert.equal((await b.get('/me/activity')).body.goal,5);
 assert.equal((await a.post('/me/library/bookmark').send({lessonId:'missing',saved:true})).status,400);
 for(let i=0;i<2;i++)assert.equal((await a.post('/me/library/bookmark').send({lessonId:'pods',saved:true})).status,200);
 assert.deepEqual((await a.get('/me/library')).body.bookmarks,['pods']);assert.deepEqual((await b.get('/me/library')).body.bookmarks,[]);
 assert.equal((await a.post('/me/library/bookmark').send({lessonId:'pods',saved:false})).status,200);
 assert.deepEqual((await a.get('/me/library')).body.bookmarks,[]);
 assert.equal((await a.post('/me/library/bookmark').send({lessonId:'containers',saved:true})).status,200);
 await db.progress.update({where:{userId_lessonId:{userId:id,lessonId:'containers'}},data:{completedAt:new Date(Date.now()-2*86400000)}});
 for(const [stage,days] of [1,3,7].entries()){
  if(stage>0)await db.reviewSchedule.update({where:{userId_lessonId:{userId:id,lessonId:'containers'}},data:{reviewedAt:new Date(Date.now()-days*86400000-1000)}});
  assert.equal((await a.post('/me/review').send({lessonId:'containers'})).status,200);
  assert.equal((await a.get('/me')).body.reviews[0].stage,stage+1);
  assert.equal((await a.post('/me/review').send({lessonId:'containers'})).status,409);
 }
 const position=await a.post('/progress').send({lessonId:'containers',position:1});assert.equal(position.status,200);assert.deepEqual(position.body,{position:1,award:0});
 assert.equal((await a.get('/me')).body.xp,100);assert.equal((await a.get('/me')).body.progress.find((p:{lessonId:string})=>p.lessonId==='containers').position,1);
 assert.equal((await a.post('/progress').send({lessonId:'containers',position:999})).status,400);
 assert.equal((await a.post('/me/playground').send({ok:true})).status,200);
 const operations=[{command:'kubectl get pods'},{command:'kubectl apply -f -',yaml:demoManifest}];
 assert.equal((await a.post('/me/challenge').send({challengeId:'image',commands:2,hints:0,operations})).status,200);
 assert.equal((await a.get('/me')).body.challengeScores[0].stars,3);
 assert.equal((await b.get('/me')).body.challengeScores.length,0);
 assert.equal((await a.get('/me')).body.playground.commands,1);
 assert.equal((await b.get('/me')).body.progress.length,0);
 assert.equal((await a.post('/me/delete').send({confirm:'wrong'})).status,400);
 assert.equal((await a.post('/me/reset').send({confirm:'RESET'})).status,200);
 const reset=await a.get('/me');assert.equal(reset.status,200);assert.equal(reset.body.progress.length,0);assert.equal(reset.body.playground,null);assert.equal(reset.body.challengeScores.length,0);
 assert.equal((await a.get('/me/activity')).body.activeDays,0);assert.deepEqual((await a.get('/me/library')).body.bookmarks,['containers']);assert.equal((await a.get('/me/activity')).body.goal,3);
 assert.equal((await a.post('/me/delete').send({confirm:'DELETE'})).status,200);assert.equal(await db.learningBookmark.count({where:{userId:id}}),0);
 assert.equal((await a.get('/me')).status,401);
 assert.equal(await db.user.count({where:{id}}),0);
 assert.equal(await db.user.count({where:{id:other}}),1);
 assert.equal((await b.post('/auth/logout').send({})).status,200);
 assert.equal((await b.get('/me')).status,401);
 console.log('SECURITY_DB_SMOKE_PASS: migrations, schema-scoped connection, account isolation, session revocation, reset and deletion');
}finally{await db.$disconnect()}
