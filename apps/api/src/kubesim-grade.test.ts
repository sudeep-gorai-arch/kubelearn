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
