import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {request} from 'node:http';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import jwt from 'jsonwebtoken';
import {createDatabase} from '../../apps/api/src/db';
import {createApp} from '../../apps/api/src/app';
import {trainingPin} from './training';
import {assertStagingDatabase} from './staging-guard';
async function main(){
 assertStagingDatabase();if(process.env.KUBESIM_ACCOUNT_WRITE_GUARD!=='true')throw Error('Guard required');
 const db=createDatabase(),secret=randomBytes(48).toString('hex'),server=createApp(db,secret).listen(0,'127.0.0.1');
 try{
 await new Promise<void>((resolve,reject)=>{if(server.listening)resolve();else{server.once('listening',resolve);server.once('error',reject)}});
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('Local server address unavailable');
 const identities=await Promise.all(Array.from({length:10},async(_,i)=>{const user=await db.user.create({data:{email:'load-'+i+'@example.invalid',name:'Load '+i}});const session=await db.session.create({data:{userId:user.id,hash:randomBytes(32).toString('hex'),expires:new Date(Date.now()+3600000)}});return {id:user.id,ip:'127.0.0.'+(i+2),cookie:'access='+jwt.sign({sid:session.id},secret,{subject:user.id,algorithm:'HS256',expiresIn:'1h'})}}));
 const payload=JSON.stringify({kind:'challenge',id:'replicas',...trainingPin,operations:[...Array.from({length:11},()=>({command:'kubectl get pods'})),{command:'kubectl scale deployment/web --replicas=1'}]});
 const post=(u:typeof identities[number],data=payload)=>new Promise<{status:number;ms:number;body:string}>((resolve,reject)=>{const start=performance.now(),r=request({host:'127.0.0.1',port:addr.port,path:'/me/kubesim/verify',method:'POST',localAddress:u.ip,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data),Cookie:u.cookie}},res=>{let body='';res.setEncoding('utf8');res.on('data',s=>body+=s);res.on('end',()=>resolve({status:res.statusCode??0,ms:performance.now()-start,body}))});r.on('error',reject);r.setTimeout(10000,()=>r.destroy(Error('load request timeout')));r.end(data)});
 const times:number[]=[],baseline=process.memoryUsage().rss;let peak=baseline;
 const started=performance.now(),samples=[];
 // Ten real source addresses, not spoofed X-Forwarded-For. One request per
 // identity every six seconds, ten rounds, preserves 12/min IP/account gates.
 for(let round=0;round<10;round++){
  const at=performance.now(),responses=await Promise.all(identities.map(u=>post(u)));
  for(const r of responses){assert.equal(r.status,200);const b=JSON.parse(r.body);assert.equal(b.correct,true);assert.equal(b.score.commands,12);assert.equal(b.score.stars,1);times.push(r.ms)}
  peak=Math.max(peak,process.memoryUsage().rss);samples.push({round:round+1,rss:process.memoryUsage().rss,maximumMs:Math.round(Math.max(...responses.map(r=>r.ms)))});
  if(round<9)await delay(Math.max(0,6000-(performance.now()-at)));
 }
 const elapsed=performance.now()-started,sorted=[...times].sort((a,b)=>a-b),p95=sorted[Math.ceil(sorted.length*.95)-1],p99=sorted[Math.ceil(sorted.length*.99)-1],delta=Math.max(0,peak-baseline);
 assert.equal(times.length,100);assert(elapsed>=54000&&elapsed<=90000);assert(p95<=3000&&p99<=5000&&delta<=134217728);
 const scores=await db.challengeScore.findMany({where:{userId:{in:identities.map(u=>u.id)},challengeId:'replicas'}});assert.equal(scores.length,10);assert(scores.every(s=>s.commands===12&&s.stars===1&&s.hints===0));
 // Two additional requests through independent IPs with same identity reach
 // account quota, then a third must be blocked even though its IP is fresh.
 const target=identities[0];for(let i=0;i<2;i++)assert.equal((await post({...target,ip:'127.0.0.'+(30+i)})).status,200);
 assert.equal((await post({...target,ip:'127.0.0.32'})).status,429);
 console.log('PHASE65_LOAD '+JSON.stringify({pass:true,accounts:10,requests:times.length,rounds:10,operationsPerRequest:12,elapsedMs:Math.round(elapsed),p95Ms:Math.round(p95),p99Ms:Math.round(p99),peakRssDeltaBytes:delta,observations:samples,accountQuota:true,scoreRows:scores.length}));
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await db.$disconnect()}
}
void main().catch(e=>{console.error('PHASE65_LOAD_FAILURE',e);process.exitCode=1});
