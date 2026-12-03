import {z} from 'zod';
import {replay,trainingPin,learningFlag} from '../../../integration/kubesim/training';
const operation=z.object({command:z.string().min(1).max(512),yaml:z.string().max(16384).optional()}).strict();
const submission=z.object({kind:z.enum(['lesson','challenge']),id:z.string().min(1).max(80),engineCommit:z.literal(trainingPin.engineCommit),trainingVersion:z.literal(trainingPin.trainingVersion),operations:z.array(operation).min(1).max(100)}).strict();
export const trainingEnabled=()=>learningFlag(process.env.KUBESIM_LEARNING_ENABLED);
export async function verifyTraining(body:unknown){const b=submission.parse(body);return replay(b.kind,b.id,b.operations)}
