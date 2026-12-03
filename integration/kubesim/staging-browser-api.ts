import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import jwt from 'jsonwebtoken';
import {lessons} from '@kube/shared';
import {createApp} from '../../apps/api/src/app';
import {createDatabase} from '../../apps/api/src/db';
import {assertStagingDatabase} from './staging-guard';
async function main(){
assertStagingDatabase();
const db=createDatabase(),secret=randomBytes(48).toString('hex');
const user=await db.user.create({data:{email:'staging-browser@example.invalid',name:'Staging browser',timezone:'UTC'}});
const session=await db.session.create({data:{userId:user.id,hash:randomBytes(32).toString('hex'),expires:new Date(Date.now()+3600000)}});
await db.progress.createMany({data:[...lessons.slice(0,lessons.findIndex(l=>l.id==='pods')).map(l=>({userId:user.id,lessonId:l.id,position:0,completedAt:new Date(),xp:l.xp})),{userId:user.id,lessonId:'pods',position:6}]});
writeFileSync('/tmp/kubesim-phase64-token',jwt.sign({sid:session.id},secret,{subject:user.id,algorithm:'HS256',expiresIn:'1h'}),{mode:0o600});
const server=createApp(db,secret).listen(4000,'127.0.0.1');
process.once('SIGTERM',()=>server.close(()=>void db.$disconnect()));

}
void main().catch(error=>{console.error(error);process.exitCode=1});
