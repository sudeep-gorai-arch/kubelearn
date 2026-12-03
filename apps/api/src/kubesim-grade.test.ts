import {it,expect,vi} from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from './app';
import type {PrismaClient} from './generated/prisma/client';
import {trainingPin} from '../../../integration/kubesim/training';
it('authenticated opt-in grading saves only server-replayed best score',async()=>{
 const secret='test-secret-'.repeat(4),token=jwt.sign({sid:'s'},secret,{subject:'u',algorithm:'HS256'}),cookie='access='+token;
 const createMany=vi.fn(async()=>({count:1})),updateMany=vi.fn(async()=>({count:1}));
 const db={session:{findFirst:async()=>({id:'s'})},$transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn({challengeScore:{createMany,updateMany}})} as unknown as PrismaClient;
 const app=createApp(db,secret),body={kind:'challenge',id:'replicas',...trainingPin,operations:[{command:'kubectl scale deployment/web --replicas=1'}]};
 const old=process.env.KUBESIM_LEARNING_ENABLED;
 try{process.env.KUBESIM_LEARNING_ENABLED='false';expect((await request(app).post('/me/kubesim/verify').set('Cookie',cookie).send(body)).status).toBe(404);process.env.KUBESIM_LEARNING_ENABLED='true';
 expect((await request(app).post('/me/kubesim/verify').send(body)).status).toBe(401);
 expect((await request(app).post('/me/kubesim/verify').set('Cookie',cookie).send({...body,operations:[{command:'kubectl get pods'}]})).status).toBe(400);
 expect(createMany).not.toHaveBeenCalled();
 const r=await request(app).post('/me/kubesim/verify').set('Cookie',cookie).send(body);expect(r.status).toBe(200);expect(r.body.score).toEqual({challengeId:'replicas',commands:1,hints:0,stars:3});expect(createMany).toHaveBeenCalledWith({data:[{userId:'u',...r.body.score}],skipDuplicates:true});expect(updateMany).toHaveBeenCalledTimes(1);
 }finally{if(old===undefined)delete process.env.KUBESIM_LEARNING_ENABLED;else process.env.KUBESIM_LEARNING_ENABLED=old}
});

import {practicalProofId,requiredPracticalProofs} from './kubesim-grade';
import {lessons} from '@kube/shared';
it('practical proof is authenticated, durable/idempotent and cannot be submitted as a quiz',async()=>{
 const secret='test-secret-'.repeat(4),cookie='access='+jwt.sign({sid:'s'},secret,{subject:'u',algorithm:'HS256'});
 const rows=new Map<string,unknown>();
 const createMany=vi.fn(async({data}:{data:{id:string}[]})=>{for(const row of data)rows.set(row.id,row);return {count:1}});
 const db={session:{findFirst:async()=>({id:'s'})},quizAttempt:{createMany}} as unknown as PrismaClient;
 const app=createApp(db,secret),body={kind:'lesson',id:'pods:6',...trainingPin,operations:[{command:'kubectl scale deployment/web --replicas=3'}]};
 const old=process.env.KUBESIM_LEARNING_ENABLED;
 try{process.env.KUBESIM_LEARNING_ENABLED='true';
 expect((await request(app).post('/me/kubesim/verify').set('Cookie',cookie).send({...body,operations:[{command:'kubectl get pods'}]})).status).toBe(400);
 expect(rows.size).toBe(0);
 for(let i=0;i<2;i++)expect((await request(app).post('/me/kubesim/verify').set('Cookie',cookie).send(body)).status).toBe(200);
 expect(rows.size).toBe(1);expect([...rows.values()][0]).toMatchObject({userId:'u',quizId:practicalProofId('pods:6'),correct:true});
 expect((await request(app).post('/quizzes/'+encodeURIComponent(practicalProofId('pods:6'))+'/submit').set('Cookie',cookie).send({answer:1})).status).toBe(404);
 }finally{if(old===undefined)delete process.env.KUBESIM_LEARNING_ENABLED;else process.env.KUBESIM_LEARNING_ENABLED=old}
});
it('strict completion rejects missing proof, retains previous completion and default-off behavior',async()=>{
 const secret='test-secret-'.repeat(4),cookie='access='+jwt.sign({sid:'s'},secret,{subject:'u',algorithm:'HS256'});
 let completed=false,proofs:string[]=[];
 const rows=lessons.slice(0,lessons.findIndex(l=>l.id==='pods')).map(l=>({lessonId:l.id}));
 const tx={user:{findUniqueOrThrow:async()=>({timezone:'UTC'})},progress:{findMany:async()=>completed?[...rows,{lessonId:'pods'}]:rows,upsert:async()=>({position:0}),updateMany:async()=>({count:0})},quizAttempt:{findMany:async({where}:{where:{quizId:{in:string[]}}})=>where.quizId.in.filter(id=>!id.startsWith('kubesim-proof:')||proofs.includes(id)).map(quizId=>({quizId}))}};
 const db={session:{findFirst:async()=>({id:'s'})},$transaction:async(fn:(x:unknown)=>Promise<unknown>)=>fn(tx)} as unknown as PrismaClient;
 const app=createApp(db,secret),send=()=>request(app).post('/progress').set('Cookie',cookie).send({lessonId:'pods',position:0,complete:true});
 const old=process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF;
 try{process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='true';expect((await send()).status).toBe(409);proofs=[practicalProofId('pods:6')];expect((await send()).status).toBe(409);proofs=requiredPracticalProofs('pods');expect((await send()).status).toBe(200);proofs=[];completed=true;expect((await send()).status).toBe(200);completed=false;process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF='false';expect((await send()).status).toBe(200)}
 finally{if(old===undefined)delete process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF;else process.env.KUBESIM_REQUIRE_PRACTICAL_PROOF=old}
});
