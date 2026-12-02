import {challenges,challengeState,execute,stars} from '@kube/shared';
import {z} from 'zod';

const operation=z.object({command:z.string().min(1).max(512),yaml:z.string().max(16384).optional()}).strict();
const submission=z.object({
 challengeId:z.string(),hints:z.number().int().nonnegative(),commands:z.number().int().positive(),
 operations:z.array(operation).min(1).max(100)
}).strict();

// Replay the submitted solution in the isolated, deterministic teaching engine.
export function verifiedScore(body:unknown){
 const {challengeId,hints,commands,operations}=submission.parse(body);
 const challenge=challenges.find(c=>c.id===challengeId);
 if(!challenge||hints>challenge.hints.length||commands!==operations.length)return null;
 let state=challengeState(challengeId);
 for(const [i,op] of operations.entries()){
  const result=execute(state,op.command,op.yaml);
  state=result.state;
  if(result.ok&&challenge.pass(state)){
   if(i!==operations.length-1)return null;
   return {challengeId,commands,hints,stars:stars(commands,hints)};
  }
 }
 return null;
}
