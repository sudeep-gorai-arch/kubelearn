import {verifiedScore} from './challenge-score';
import {trainingPin} from '../../../integration/kubesim/training';
import {trainingEnabled,verifyTraining,proofPrefix,practicalProofId,requirePracticalProof,requiredPracticalProofs} from './kubesim-grade';
import {OAuth2Client} from 'google-auth-library';
import express,{type Request,type Response,type NextFunction} from 'express';
import helmet from 'helmet';import cors from 'cors';import rateLimit from 'express-rate-limit';import pino from 'pino-http';import cookies from 'cookie-parser';import bcrypt from 'bcryptjs';import jwt from 'jsonwebtoken';import {randomBytes,createHash} from 'node:crypto';import {PrismaClient,Prisma} from './generated/prisma/client';import {z} from 'zod';import swagger from 'swagger-ui-express';import {lessons,lessonUnlocked,activityCalendar,dayOffset} from '@kube/shared';import {day,streak,level,quiz,publicLesson,validateYaml} from './logic';
export const origins=(process.env.CORS_ORIGINS||'http://localhost:3000').split(',');
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');const secure=process.env.NODE_ENV==='production';const cookie={httpOnly:true,secure,sameSite:'lax' as const,path:'/'};const err=(status:number,message:string)=>Object.assign(new Error(message),{status});
const credentials=z.object({email:z.string().email().max(254).transform(x=>x.toLowerCase()),password:z.string().min(10).max(72).refine(x=>Buffer.byteLength(x)<=72),timezone:z.string().max(80).refine(x=>{try{day(new Date(),x);return true}catch{return false}}).default('UTC'),guest:z.object({positions:z.record(z.string(),z.number().int().min(0).max(100)),completed:z.array(z.string()).max(lessons.length)}).optional()}).strict();
export function createApp(db:PrismaClient,secret:string){if(secret.length<32)throw Error('JWT_SECRET must have at least 32 characters');const app=express();app.disable('x-powered-by');app.use((_req,res,next)=>{res.set('Cache-Control','no-store');next()});app.use(helmet(),cors({origin:(o,cb)=>cb(null,!o||origins.includes(o)),credentials:true}),pino({redact:['req.headers.cookie','req.headers.authorization','res.headers.set-cookie']}),rateLimit({windowMs:60000,limit:120}),express.json({limit:'32kb'}),cookies());app.use((req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin&&!origins.includes(req.headers.origin))return next(err(403,'Origin denied'));next()});
const auth=async(req:Request,client:Prisma.TransactionClient=db)=>{let p:{sub:string;sid?:string};try{p=jwt.verify(req.cookies.access,secret,{algorithms:['HS256']}) as {sub:string;sid?:string}}catch{throw err(401,'Sign in required')}if(!p.sid||!await client.session.findFirst({where:{id:p.sid,userId:p.sub,expires:{gt:new Date()}}}))throw err(401,'Sign in required');return p.sub};
// Optional deployment gate, exercised against real PostgreSQL in Phase 6.5.
// One transaction-scoped lock per account, shared across API instances. Recheck
// the original credential AFTER acquiring it; never hold it during engine replay.
const guarded=()=>process.env.KUBESIM_ACCOUNT_WRITE_GUARD==='true';
const lockAccount=(tx:Prisma.TransactionClient,userId:string)=>tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'kubelearn-account:'+userId},0))`;
async function accountWrite<T>(q:Request,userId:string,fn:(tx:Prisma.TransactionClient)=>Promise<T>,transactional=true):Promise<T>{
 if(!guarded())return transactional?db.$transaction(fn):fn(db);
 return db.$transaction(async tx=>{await lockAccount(tx,userId);if(await auth(q,tx)!==userId)throw err(401,'Sign in required');return fn(tx)},{maxWait:5000,timeout:10000});
}
async function mintSession(userId:string,client:Prisma.TransactionClient=db,familyId?:string){const refresh=randomBytes(32).toString('hex');const session=await client.session.create({data:{userId,hash:hash(refresh),expires:new Date(Date.now()+30*86400000),...(familyId?{familyId}:{})}});return {access:jwt.sign({sid:session.id},secret,{subject:userId,expiresIn:'15m',algorithm:'HS256'}),refresh}}
function attachSession(res:Response,tokens:Awaited<ReturnType<typeof mintSession>>){res.cookie('access',tokens.access,{...cookie,maxAge:900000});res.cookie('refresh',tokens.refresh,{...cookie,maxAge:30*86400000})}
async function issue(res:Response,userId:string){attachSession(res,await mintSession(userId))}
async function issueExisting(res:Response,userId:string){if(!guarded()){await issue(res,userId);return}const tokens=await db.$transaction(async tx=>{await lockAccount(tx,userId);if(!await tx.user.findUnique({where:{id:userId},select:{id:true}}))throw err(401,'Sign in required');return mintSession(userId,tx)},{maxWait:5000,timeout:10000});attachSession(res,tokens)}
app.get('/health',(_q,r)=>r.json({ok:true}));
// A cached, single-flight, read-only readiness check. Keep /health independent of Postgres.
let checkedAt=0,ready=false;let checking:Promise<boolean>|undefined;
function databaseReady(){if(checking)return checking;if(Date.now()-checkedAt<15000)return Promise.resolve(ready);checking=(async()=>{try{await db.$queryRaw`SELECT 1`;ready=true}catch{ready=false}finally{checkedAt=Date.now();checking=undefined}return ready})();return checking}
app.get('/ready',async(_q,r)=>{let timer:ReturnType<typeof setTimeout>|undefined;try{const ok=await Promise.race([databaseReady(),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),7000)})]);r.status(ok?200:503).json({ok,backend:'up',database:ok?'up':'unavailable'})}finally{if(timer)clearTimeout(timer)}});
app.get('/lessons',(_q,r)=>r.json(lessons.map(({steps,...l})=>({...l,stepCount:steps.length}))));app.get('/lessons/:id',(q,r)=>{const l=lessons.find(l=>l.id===q.params.id);if(!l)throw err(404,'Lesson not found');r.json(publicLesson(l))});
const authLimit=rateLimit({windowMs:60000,limit:10});app.post('/auth/signup',authLimit,async(q,r)=>{const b=credentials.parse(q.body);const user=await db.user.create({data:{email:b.email,password:await bcrypt.hash(b.password,12),timezone:b.timezone}});await issue(r,user.id);r.status(201).json({id:user.id})});app.post('/auth/login',authLimit,async(q,r)=>{const b=credentials.parse(q.body);const u=await db.user.findUnique({where:{email:b.email}});if(!u||!u.password||!await bcrypt.compare(b.password,u.password))throw err(401,'Invalid credentials');await issueExisting(r,u.id);r.json({id:u.id})});app.post('/auth/refresh',authLimit,async(q,r)=>{z.object({}).strict().parse(q.body);const token=q.cookies.refresh;if(typeof token!=='string')throw err(401,'Refresh required');const s=await db.session.findFirst({where:{hash:hash(token),expires:{gt:new Date()}}});if(!s)throw err(401,'Refresh expired');if(guarded()){const tokens=await db.$transaction(async tx=>{await lockAccount(tx,s.userId);const deleted=await tx.session.deleteMany({where:{id:s.id,userId:s.userId,hash:hash(token),expires:{gt:new Date()}}});if(!deleted.count)throw err(401,'Refresh already used');return mintSession(s.userId,tx,s.familyId??s.id)},{maxWait:5000,timeout:10000});attachSession(r,tokens)}else{const deleted=await db.session.deleteMany({where:{id:s.id}});if(!deleted.count)throw err(401,'Refresh already used');await issue(r,s.userId)}r.json({ok:true})});app.post('/auth/logout',async(q,r)=>{z.object({}).strict().parse(q.body);
 if(guarded()){
  // Authorize only a live credential, capture its session family before the
  // account lock, then revoke that family (including a queued refresh successor).
  // A stale credential first presented after rotation is not authority to revoke.
  const identities=new Map<string,{userId:string;familyId:string}>();
  const remember=(s:{id:string;userId:string;familyId:string|null})=>{const familyId=s.familyId??s.id;identities.set(JSON.stringify([s.userId,familyId]),{userId:s.userId,familyId})};
  let access:{sub:string;sid?:string}|undefined;
  try{access=jwt.verify(q.cookies.access,secret,{algorithms:['HS256']}) as {sub:string;sid?:string}}catch{}
  if(access?.sid){const s=await db.session.findFirst({where:{id:access.sid,userId:access.sub,expires:{gt:new Date()}},select:{id:true,userId:true,familyId:true}});if(s)remember(s)}
  if(typeof q.cookies.refresh==='string'){const s=await db.session.findFirst({where:{hash:hash(q.cookies.refresh),expires:{gt:new Date()}},select:{id:true,userId:true,familyId:true}});if(s)remember(s)}
  if(identities.size>1)throw err(400,'Conflicting session credentials');
  for(const {userId,familyId} of identities.values())await db.$transaction(async tx=>{await lockAccount(tx,userId);await tx.session.deleteMany({where:{userId,OR:[{id:familyId},{familyId}]}})},{maxWait:5000,timeout:10000});
 }else{
  if(typeof q.cookies.refresh==='string')await db.session.deleteMany({where:{hash:hash(q.cookies.refresh)}});
  try{const p=jwt.verify(q.cookies.access,secret,{algorithms:['HS256']}) as {sid?:string;sub:string};if(p.sid)await db.session.deleteMany({where:{id:p.sid,userId:p.sub}})}catch{}
 }
 r.clearCookie('access',cookie).clearCookie('refresh',cookie).json({ok:true})});

// Google Identity Services: verify audience, issuer, signature, expiration and one-use nonce.
const googleClientId=process.env.GOOGLE_CLIENT_ID;
const googleClient=new OAuth2Client(googleClientId);
const nonceCookie={...cookie,maxAge:5*60*1000};
const nonceGuard=()=>process.env.KUBESIM_OAUTH_NONCE_GUARD==='true';
app.get('/auth/google/nonce',authLimit,async(_q,r)=>{
 if(!googleClientId)throw err(503,'Google sign-in unavailable');
 const nonce=randomBytes(32).toString('hex');
 if(nonceGuard()){
  const now=new Date();
  await db.$transaction(async tx=>{
   await tx.oAuthNonce.deleteMany({where:{expires:{lte:now}}});
   await tx.oAuthNonce.create({data:{hash:hash(nonce),expires:new Date(now.getTime()+300000)}});
  });
 }
 r.cookie('google_nonce',jwt.sign({nonce,purpose:'google-login'},secret,{expiresIn:'5m',algorithm:'HS256'}),nonceCookie);r.json({nonce})
});
app.post('/auth/google',authLimit,async(q,r)=>{
 if(!googleClientId)throw err(503,'Google sign-in unavailable');
 if(secure&&!origins.includes(q.headers.origin||''))throw err(403,'Origin denied');
 const b=credentials.pick({timezone:true,guest:true}).extend({idToken:z.string().min(1).max(10000)}).strict().parse(q.body);
 let nonce:string;
 try{const p=jwt.verify(q.cookies.google_nonce,secret,{algorithms:['HS256']}) as {nonce?:string;purpose?:string};if(p.purpose!=='google-login'||typeof p.nonce!=='string')throw Error();nonce=p.nonce}catch{throw err(401,'Sign-in expired. Reload and try again.')}
 r.clearCookie('google_nonce',cookie);
 let payload;
 try{payload=(await googleClient.verifyIdToken({idToken:b.idToken,audience:googleClientId})).getPayload()}catch{throw err(401,'Invalid Google credential')}
 if(!payload?.sub||!payload.email||!payload.email_verified||(payload as {nonce?:string}).nonce!==nonce)throw err(401,'Invalid Google credential');
 // Atomic consume across API processes. A valid signed cookie is not sufficient:
 // exactly one request can delete the unexpired matching nonce row.
 if(nonceGuard()){
  const consumed=await db.oAuthNonce.deleteMany({where:{hash:hash(nonce),expires:{gt:new Date()}}});
  if(consumed.count!==1)throw err(401,'Sign-in expired. Reload and try again.')
 }
 // Google's subject is the stable identity. Never auto-link by email.
 const email=z.string().email().max(254).parse(payload.email.toLowerCase());
 const name=[payload.name,[payload.given_name,payload.family_name].filter(Boolean).join(' ')].find(v=>typeof v==='string'&&v.trim())?.trim().slice(0,150)??null;let picture:string|null=null;try{const url=new URL(payload.picture??'');if(url.protocol==='https:'&&url.hostname.endsWith('.googleusercontent.com')&&url.href.length<=2048)picture=url.href}catch{}
 let user=await db.user.findUnique({where:{googleId:payload.sub}});
 if(!user){if(await db.user.findUnique({where:{email}}))throw err(409,'This email already has an account. Sign in with your existing method.');
 user=await db.user.create({data:{email,googleId:payload.sub,timezone:b.timezone,name,picture}});}
 else if(guarded()){const id=user.id;const tokens=await db.$transaction(async tx=>{await lockAccount(tx,id);if(!await tx.user.findUnique({where:{id},select:{id:true}}))throw err(401,'Account no longer exists');await tx.user.update({where:{id},data:{...(name?{name}:{}),...(picture?{picture}:{})}});return mintSession(id,tx)},{maxWait:5000,timeout:10000});attachSession(r,tokens);r.json({id});return}
 else user=await db.user.update({where:{id:user.id},data:{...(name?{name}:{}),...(picture?{picture}:{})}});
 await issueExisting(r,user.id);r.json({id:user.id});
});

// Learning tools are scoped to the authenticated account and loaded on demand.
app.get('/me/library',async(q,r)=>{const userId=await auth(q);const rows=await db.learningBookmark.findMany({where:{userId},select:{lessonId:true}});r.json({id:userId,bookmarks:rows.map(x=>x.lessonId)})});
app.post('/me/library/bookmark',async(q,r)=>{const userId=await auth(q);const b=z.object({lessonId:z.string(),saved:z.boolean()}).strict().parse(q.body);if(!lessons.some(l=>l.id===b.lessonId))throw err(400,'Unknown lesson');await accountWrite(q,userId,async tx=>{if(b.saved)await tx.learningBookmark.upsert({where:{userId_lessonId:{userId,lessonId:b.lessonId}},create:{userId,lessonId:b.lessonId},update:{}});else await tx.learningBookmark.deleteMany({where:{userId,lessonId:b.lessonId}})},false);r.json({lessonId:b.lessonId,saved:b.saved})});
app.post('/me/weekly-goal',async(q,r)=>{const userId=await auth(q);const b=z.object({days:z.number().int().min(1).max(7)}).strict().parse(q.body);await accountWrite(q,userId,tx=>tx.user.update({where:{id:userId},data:{weeklyGoal:b.days}}),false);r.json({days:b.days})});
app.get('/me/activity',async(q,r)=>{const userId=await auth(q);const user=await db.user.findUniqueOrThrow({where:{id:userId},select:{timezone:true,weeklyGoal:true}});const today=day(new Date(),user.timezone);const since=new Date(dayOffset(today,-85)+'T00:00:00Z');const schema=process.env.DATABASE_URL?new URL(process.env.DATABASE_URL).searchParams.get('schema')||'public':'public';if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema))throw Error('Invalid database schema');const attempts=Prisma.raw('"'+schema+'"."QuizAttempt"'),progress=Prisma.raw('"'+schema+'"."Progress"');const rows=await db.$queryRaw<{day:string;count:bigint}[]>`
 SELECT to_char(("at" AT TIME ZONE 'UTC') AT TIME ZONE ${user.timezone},'YYYY-MM-DD') AS day, COUNT(*) AS count
 FROM (SELECT "createdAt" AS "at" FROM ${attempts} WHERE "userId"=${userId} AND "createdAt">=${since} AND "quizId" NOT LIKE ${proofPrefix+'%'}
 UNION ALL SELECT "completedAt" AS "at" FROM ${progress} WHERE "userId"=${userId} AND "completedAt">=${since}) AS activity
 GROUP BY 1
 `;
 r.json({id:userId,today,timezone:user.timezone,goal:user.weeklyGoal,...activityCalendar(today,rows.map(x=>({day:x.day,count:Number(x.count)})))})
});
// Dashboard requests return only the fields for their authenticated user.
// Keep /me intact for existing clients and account refreshes.
app.get('/me/dashboard/core',async(q,r)=>{const id=await auth(q);const u=await db.user.findUniqueOrThrow({where:{id},select:{id:true,email:true,name:true,picture:true,timezone:true,optIn:true,learningMode:true,progress:true,streak:true}});const xp=u.progress.reduce((n,p)=>n+p.xp,0);r.json({...u,xp,level:level(xp)})});
app.get('/me/dashboard/practice',async(q,r)=>{const id=await auth(q);const u=await db.user.findUniqueOrThrow({where:{id},select:{id:true,challengeScores:true,reviews:true,playground:true}});r.json(u)});
app.get('/me/dashboard/badges',async(q,r)=>{const id=await auth(q);const u=await db.user.findUniqueOrThrow({where:{id},select:{id:true,badges:{include:{badge:true}}}});r.json(u)});
app.get('/me/dashboard/quiz',async(q,r)=>{const id=await auth(q);const groups=await db.quizAttempt.groupBy({by:['correct'],where:{userId:id,NOT:{quizId:{startsWith:proofPrefix}}},_count:{_all:true}});const attempts=groups.reduce((n,g)=>n+g._count._all,0);const correctAttempts=groups.find(g=>g.correct)?._count._all??0;r.json({id,_count:{attempts},correctAttempts})});
app.get('/me',async(q,r)=>{const userId=await auth(q);const [u,correctAttempts]=await Promise.all([db.user.findUniqueOrThrow({where:{id:userId},select:{id:true,email:true,name:true,picture:true,timezone:true,optIn:true,learningMode:true,progress:true,badges:{include:{badge:true}},streak:true,challengeScores:true,reviews:true,playground:true,_count:{select:{attempts:{where:{NOT:{quizId:{startsWith:proofPrefix}}}}}}}}),db.quizAttempt.count({where:{userId,correct:true,NOT:{quizId:{startsWith:proofPrefix}}}})]);const xp=u.progress.reduce((n,p)=>n+p.xp,0);r.json({...u,xp,level:level(xp),correctAttempts})});app.post('/me/learning-mode',async(q,r)=>{const userId=await auth(q);const data=z.object({learningMode:z.enum(['guided','visual'])}).strict().parse(q.body);await accountWrite(q,userId,tx=>tx.user.update({where:{id:userId},data}),false);r.json(data)});app.post('/me/settings',async(q,r)=>{const b=z.object({optIn:z.boolean()}).strict().parse(q.body);const userId=await auth(q);await accountWrite(q,userId,tx=>tx.user.update({where:{id:userId},data:b}),false);r.json(b)});
app.post('/quizzes/:id/submit',async(q,r)=>{if(q.params.id.startsWith(proofPrefix))throw err(404,'Quiz not found');const b=z.object({answer:z.union([z.number().int(),z.string().max(16384),z.record(z.string(),z.string().max(80))])}).strict().parse(q.body);const correct=quiz(q.params.id,b.answer);if(correct===null)throw err(404,'Quiz not found');const userId=await auth(q);await accountWrite(q,userId,tx=>tx.quizAttempt.create({data:{userId,quizId:q.params.id,correct}}),false);r.json({correct})});
app.post('/progress',async(q,r)=>{const userId=await auth(q);const b=z.object({lessonId:z.string(),position:z.number().int().min(0),complete:z.boolean().default(false)}).strict().parse(q.body);const l=lessons.find(x=>x.id===b.lessonId&&x.steps.length);if(!l||b.position>=l.steps.length)throw err(400,'Invalid lesson position');if(!b.complete){const p=await accountWrite(q,userId,tx=>tx.progress.upsert({where:{userId_lessonId:{userId,lessonId:l.id}},create:{userId,lessonId:l.id,position:b.position},update:{position:b.position},select:{position:true}}),false);r.json({position:p.position,award:0});return}const result=await accountWrite(q,userId,async tx=>{const u=await tx.user.findUniqueOrThrow({where:{id:userId}});if(b.complete){const completed=await tx.progress.findMany({where:{userId,completedAt:{not:null}},select:{lessonId:true}});if(!lessonUnlocked(l.id,completed.map(p=>p.lessonId)))throw err(409,'Complete the previous milestones first');const required=l.steps.flatMap((s,i)=>(['quiz-mcq','quiz-match','fix-yaml'].includes(s.type)||s.type==='concept-lab'&&s.mode==='independent')?[`${l.id}:${i}`]:[]);const passed=await tx.quizAttempt.findMany({where:{userId,correct:true,quizId:{in:required}},distinct:['quizId']});if(passed.length!==required.length)throw err(409,'Complete all quizzes first');if(requirePracticalProof()&&!completed.some(p=>p.lessonId===l.id)){const proofs=requiredPracticalProofs(l.id);if(proofs.length){const confirmed=await tx.quizAttempt.findMany({where:{userId,correct:true,quizId:{in:proofs}},distinct:['quizId']});if(confirmed.length!==proofs.length)throw err(409,'Verify the missing KubeSim practical exercises before finishing. Reload to the current learning version and use practical proof recovery.')}}}const p=await tx.progress.upsert({where:{userId_lessonId:{userId,lessonId:l.id}},create:{userId,lessonId:l.id,position:b.position},update:{position:b.position}});let award=0;if(b.complete){const changed=await tx.progress.updateMany({where:{userId,lessonId:l.id,completedAt:null},data:{completedAt:new Date(),xp:l.xp}});award=changed.count?l.xp:0;if(!award)return {position:p.position,award};const today=day(new Date(),u.timezone);const old=await tx.streak.findUnique({where:{userId}});const count=streak(old?.lastDay,old?.count??0,today);await tx.streak.upsert({where:{userId},create:{userId,lastDay:today,count},update:{lastDay:today,count}});for(const [badgeId,title] of [['first-pod','Pod Pioneer'],...(count>=3?[['three-days','Three-day streak']]:[])]){await tx.badge.upsert({where:{id:badgeId},create:{id:badgeId,title},update:{}});await tx.userBadge.upsert({where:{userId_badgeId:{userId,badgeId}},create:{userId,badgeId},update:{}})}}return {position:p.position,award}});r.json(result)});

// Personal activity is scoped exclusively to the authenticated user.
app.post('/me/challenge',async(q,r)=>{
 const userId=await auth(q);
 const score=verifiedScore(q.body);
 if(!score)throw err(400,'Submit a completed challenge attempt');
 const {challengeId,stars,commands}=score;
 await accountWrite(q,userId,async tx=>{
  await tx.challengeScore.createMany({data:[{userId,...score}],skipDuplicates:true});
  await tx.challengeScore.updateMany({
   where:{userId,challengeId,OR:[{stars:{lt:stars}},{stars,commands:{gt:commands}}]},data:score
  });
 });
 r.json({ok:true});
});
// Separate default-off endpoint; legacy scores and progress remain backwards compatible.
// Read-only, account-scoped recovery status. Never infer a proof from position,
 // old version, guest activity or a client-supplied user ID.
app.get('/me/kubesim/recovery/:lessonId',async(q,r)=>{
 const userId=await auth(q),lesson=lessons.find(l=>l.id===q.params.lessonId);
 if(!lesson)throw err(404,'Lesson not found');
 const enabled=trainingEnabled(),strict=requirePracticalProof();
 if(!enabled||!strict){r.json({...trainingPin,enabled,strict,completed:false,missing:[]});return}
 const row=await db.progress.findUnique({where:{userId_lessonId:{userId,lessonId:lesson.id}},select:{completedAt:true}});
 if(row?.completedAt){r.json({...trainingPin,enabled,strict,completed:true,missing:[]});return}
 const ids=requiredPracticalProofs(lesson.id),rows=await db.quizAttempt.findMany({where:{userId,correct:true,quizId:{in:ids}},distinct:['quizId'],select:{quizId:true}});
 const confirmed=new Set(rows.map(p=>p.quizId));
 const missing=lesson.steps.flatMap((step,position)=>step.type==='playground'&&ids.includes(practicalProofId(lesson.id+':'+position))&&!confirmed.has(practicalProofId(lesson.id+':'+position))?[{id:lesson.id+':'+position,position,title:step.title}]:[]);
 r.json({...trainingPin,enabled,strict,completed:false,missing});
});
const trainingLimit=rateLimit({windowMs:60000,limit:12});
const trainingAccountLimit=rateLimit({windowMs:60000,limit:12,keyGenerator:(_q,r)=>String(r.locals.trainingUser)});
app.post('/me/kubesim/verify',trainingLimit,async(q,r,next)=>{r.locals.trainingUser=await auth(q);if(!trainingEnabled())throw err(404,'KubeSim assessment unavailable');next()},(q,r,next)=>guarded()?trainingAccountLimit(q,r,next):next(),async(q,r)=>{
 const userId=String(r.locals.trainingUser);
 const result=await verifyTraining(q.body);if(!result)throw err(400,'Submit a completed supported exercise');
 if(result.score){const score=result.score,{challengeId,stars,commands}=score;await accountWrite(q,userId,async tx=>{
  await tx.challengeScore.createMany({data:[{userId,...score}],skipDuplicates:true});
  await tx.challengeScore.updateMany({where:{userId,challengeId,OR:[{stars:{lt:stars}},{stars,commands:{gt:commands}}]},data:score});
 })}
 if(q.body.kind==='lesson'){const quizId=practicalProofId(q.body.id);await accountWrite(q,userId,tx=>tx.quizAttempt.createMany({data:[{id:hash(JSON.stringify([userId,quizId])),userId,quizId,correct:true}],skipDuplicates:true}),false)}
 r.json(result);
});
app.post('/me/review',async(q,r)=>{const userId=await auth(q);const b=z.object({lessonId:z.string()}).strict().parse(q.body);await accountWrite(q,userId,async tx=>{const p=await tx.progress.findUnique({where:{userId_lessonId:{userId,lessonId:b.lessonId}}});if(!p?.completedAt)throw err(409,'Complete the lesson first');const old=await tx.reviewSchedule.findUnique({where:{userId_lessonId:{userId,lessonId:b.lessonId}}});const stage=old?.stage??0;const at=old?.reviewedAt??p.completedAt!;if(stage>=3||Date.now()-at.getTime()<[1,3,7][stage]*86400000)throw err(409,'Review is not due yet');await tx.reviewSchedule.upsert({where:{userId_lessonId:{userId,lessonId:b.lessonId}},create:{userId,lessonId:b.lessonId,stage:1},update:{stage:stage+1,reviewedAt:new Date()}})});r.json({ok:true})});
app.post('/me/playground',async(q,r)=>{const userId=await auth(q);const b=z.object({ok:z.boolean()}).strict().parse(q.body);await accountWrite(q,userId,tx=>tx.playgroundStats.upsert({where:{userId},create:{userId,commands:1,successful:b.ok?1:0},update:{commands:{increment:1},successful:{increment:b.ok?1:0}}}),false);r.json({ok:true})});
app.post('/me/reset',authLimit,async(q,r)=>{const userId=await auth(q);z.object({confirm:z.literal('RESET')}).strict().parse(q.body);const tokens=await accountWrite(q,userId,async tx=>{await tx.progress.deleteMany({where:{userId}});await tx.quizAttempt.deleteMany({where:{userId}});await tx.userBadge.deleteMany({where:{userId}});await tx.streak.deleteMany({where:{userId}});await tx.challengeScore.deleteMany({where:{userId}});await tx.reviewSchedule.deleteMany({where:{userId}});await tx.playgroundStats.deleteMany({where:{userId}});await tx.session.deleteMany({where:{userId}});return guarded()?mintSession(userId,tx):undefined});if(tokens)attachSession(r,tokens);else await issue(r,userId);r.json({ok:true})});
app.post('/me/delete',authLimit,async(q,r)=>{const userId=await auth(q);z.object({confirm:z.literal('DELETE')}).strict().parse(q.body);await accountWrite(q,userId,tx=>tx.user.delete({where:{id:userId}}),false);r.clearCookie('access',cookie).clearCookie('refresh',cookie).json({ok:true})});

app.post('/yaml/validate',(q,r)=>{const b=z.object({yaml:z.string().max(16384)}).strict().parse(q.body);const errors=validateYaml(b.yaml);r.json({valid:!errors.length,errors})});app.get('/leaderboard',async(_q,r)=>{const since=new Date();since.setUTCHours(0,0,0,0);since.setUTCDate(since.getUTCDate()-(since.getUTCDay()+6)%7);const rows=await db.progress.groupBy({by:['userId'],where:{completedAt:{gte:since},user:{optIn:true}},_sum:{xp:true},orderBy:{_sum:{xp:'desc'}},take:50});r.json(rows.map((x,i)=>({rank:i+1,name:'Learner '+hash(x.userId+since.toISOString()).slice(0,6),xp:x._sum.xp})))});
const paths=Object.fromEntries(['/health','/lessons','/lessons/{id}','/me','/leaderboard','/progress','/quizzes/{id}/submit','/yaml/validate','/auth/signup','/auth/login','/auth/google','/auth/refresh','/auth/logout','/me/learning-mode','/me/settings','/me/challenge','/me/review','/me/playground','/me/reset','/me/delete'].map(path=>[path,{[['/health','/lessons','/lessons/{id}','/me','/leaderboard'].includes(path)?'get':'post']:{responses:{200:{description:'Success'},400:{description:'Invalid request'},401:{description:'Unauthorized'}}}}]));app.use('/docs',swagger.serve,swagger.setup({openapi:'3.0.3',info:{title:'KubeLearn API',version:'0.4.0'},paths}));app.use((_q,_r,next)=>next(err(404,'Not found')));app.use((e:any,_q:Request,r:Response,_n:NextFunction)=>{const status=e instanceof z.ZodError?400:e.code==='P2002'?409:e.status||500;if(status===401&&!_q.cookies?.refresh)r.set('X-KubeLearn-Session','guest');r.status(status).json({error:status===500?'Internal server error':e instanceof z.ZodError?'Invalid request':e.message})});return app}
