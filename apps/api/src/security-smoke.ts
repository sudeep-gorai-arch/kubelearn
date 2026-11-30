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
 assert.equal((await a.post('/progress').send({lessonId:'containers',position:1})).status,200);
 assert.equal((await a.post('/me/playground').send({ok:true})).status,200);
 assert.equal((await a.post('/me/challenge').send({challengeId:'image',commands:2,hints:0})).status,200);
 assert.equal((await a.get('/me')).body.playground.commands,1);
 assert.equal((await b.get('/me')).body.progress.length,0);
 assert.equal((await a.post('/me/delete').send({confirm:'wrong'})).status,400);
 assert.equal((await a.post('/me/reset').send({confirm:'RESET'})).status,200);
 const reset=await a.get('/me');assert.equal(reset.status,200);assert.equal(reset.body.progress.length,0);assert.equal(reset.body.playground,null);assert.equal(reset.body.challengeScores.length,0);
 assert.equal((await a.post('/me/delete').send({confirm:'DELETE'})).status,200);
 assert.equal((await a.get('/me')).status,401);
 assert.equal(await db.user.count({where:{id}}),0);
 assert.equal(await db.user.count({where:{id:other}}),1);
 assert.equal((await b.post('/auth/logout').send({})).status,200);
 assert.equal((await b.get('/me')).status,401);
 console.log('SECURITY_DB_SMOKE_PASS: migrations, schema-scoped connection, account isolation, session revocation, reset and deletion');
}finally{await db.$disconnect()}
