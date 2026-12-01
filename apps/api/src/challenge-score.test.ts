import {it,expect} from 'vitest';
import {verifiedScore} from './challenge-score';
import {demoManifest} from '@kube/shared';
const base={challengeId:'image',hints:0,commands:1};
it('requires a completed solution for a ranked score',()=>{
 expect(verifiedScore({...base,operations:[{command:'kubectl get pods'}]})).toBeNull();
 expect(verifiedScore({...base,operations:[{command:'kubectl apply -f -',yaml:demoManifest}]})).toEqual({...base,stars:3});
});
