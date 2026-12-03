import assert from 'node:assert/strict';
import {createDatabase} from '../../apps/api/src/db';
import {assertStagingDatabase} from './staging-guard';
import {practicalProofId} from '../../apps/api/src/kubesim-grade';
async function main(){
assertStagingDatabase();const db=createDatabase();try{
 const u=await db.user.findUniqueOrThrow({where:{email:'staging-browser@example.invalid'}});
 const rows=await db.quizAttempt.findMany({where:{userId:u.id,quizId:{in:[practicalProofId('pods:6'),practicalProofId('pods:7')]},correct:true}});
 assert.equal(rows.length,2);
 const s=await db.challengeScore.findUniqueOrThrow({where:{userId_challengeId:{userId:u.id,challengeId:'replicas'}}});assert.equal(s.stars,3);assert.equal(s.commands,1);assert.equal(s.hints,0);
 const recovery=await db.user.findUniqueOrThrow({where:{email:'staging-recovery@example.invalid'}});
 const recovered=await db.quizAttempt.count({where:{userId:recovery.id,quizId:{in:[practicalProofId('pods:6'),practicalProofId('pods:7')]},correct:true}});
 assert.equal(recovered,2);const position=await db.progress.findUniqueOrThrow({where:{userId_lessonId:{userId:recovery.id,lessonId:'pods'}}});assert.equal(position.position,8);assert.equal(position.xp,0);assert.equal(position.completedAt,null);
 console.log('PHASE65_BROWSER_DB '+JSON.stringify({pass:true,proofs:rows.length,score:s.stars,commands:s.commands,recovered,position:position.position}));
}finally{await db.$disconnect()}

}
void main().catch(error=>{console.error(error);process.exitCode=1});
