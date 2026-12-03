// CI-only local API. Real Express app/auth/replay; in-memory DB doubles, no production credentials.
import {createApp} from '../../apps/api/src/app';
import type {PrismaClient} from '../../apps/api/src/generated/prisma/client';
import {lessons} from '@kube/shared';
import jwt from 'jsonwebtoken';
import {writeFileSync} from 'node:fs';
const secret='phase64-local-fixture-secret-'.repeat(2);
const prior=lessons.slice(0,lessons.findIndex(l=>l.id==='pods')).map(l=>({lessonId:l.id,position:0,completedAt:'2026-01-01T00:00:00Z',xp:l.xp}));
const progress=[...prior,{lessonId:'pods',position:6,completedAt:null,xp:0}];
const proofs=new Map<string,unknown>(),scores=new Map<string,{challengeId:string;commands:number;hints:number;stars:number}>();
const profile=()=>({id:'ci-user',email:'ci@example.invalid',name:'CI learner',picture:null,timezone:'UTC',optIn:false,learningMode:'guided',progress,badges:[],streak:null,challengeScores:[...scores.values()],reviews:[],playground:null,_count:{attempts:0}});
const db={
 session:{findFirst:async({where}:{where:{id:string;userId:string}})=>where.id==='ci-session'&&where.userId==='ci-user'?{id:'ci-session'}:null},
 user:{findUniqueOrThrow:async()=>profile()},
 quizAttempt:{count:async()=>0,createMany:async({data}:{data:{id:string;userId:string}[]})=>{for(const r of data){if(r.userId!=='ci-user')throw Error('wrong user');proofs.set(r.id,r)}return {count:1}}},
 progress:{upsert:async({where,update}:{where:{userId_lessonId:{userId:string;lessonId:string}};update:{position:number}})=>{const p=progress.find(x=>x.lessonId===where.userId_lessonId.lessonId);if(!p||where.userId_lessonId.userId!=='ci-user')throw Error('wrong progress');p.position=update.position;return {position:p.position}}},
 challengeScore:{createMany:async({data}:{data:{userId:string;challengeId:string;stars:number;commands:number;hints:number}[]})=>{for(const row of data){if(row.userId!=='ci-user')throw Error('wrong user');const {userId,...score}=row;if(!scores.has(score.challengeId))scores.set(score.challengeId,score)}return {count:1}},updateMany:async()=>({count:0})},
 $transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn(db)
};
writeFileSync('/tmp/kubesim-phase64-token',jwt.sign({sid:'ci-session'},secret,{subject:'ci-user',algorithm:'HS256',expiresIn:'1h'}),{mode:0o600});
createApp(db as unknown as PrismaClient,secret).listen(4000,'127.0.0.1');
