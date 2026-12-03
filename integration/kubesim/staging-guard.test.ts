import {describe,it,expect} from 'vitest';
import {assertStagingDatabase,assertLearningFlagPair} from './staging-guard';
const url='postgresql://test:test@127.0.0.1:5432/kubelearn_test?schema=kubelearn';
const local={KUBESIM_STAGING_CI:'true',DATABASE_URL:url};
describe('Phase 6.5 staging isolation and deployment preflight',()=>{
 it('permits only explicit disposable local database and aligned flags',()=>expect(()=>assertStagingDatabase(local)).not.toThrow());
 it.each([
  url.replace('127.0.0.1','db.example.invalid'),url.replace('127.0.0.1','localhost'),
  url.replace('kubelearn_test','production'),url.replace('schema=kubelearn','schema=public'),
  url.replace(':5432',':6543'),url.replace('test:test','admin:secret'),
  url+'&sslmode=require',url.replace('postgresql:','http:'),undefined
 ])('rejects non-staging connection %s',DATABASE_URL=>expect(()=>assertStagingDatabase({...local,DATABASE_URL})).toThrow());
 it('requires explicit opt-in',()=>expect(()=>assertStagingDatabase({...local,KUBESIM_STAGING_CI:'false'})).toThrow());
 it.each([
  {NEXT_PUBLIC_KUBESIM_LEARNING:'true'},
  {KUBESIM_LEARNING_ENABLED:'true'},
  {NEXT_PUBLIC_KUBESIM_REQUIRE_PRACTICAL_PROOF:'true',KUBESIM_REQUIRE_PRACTICAL_PROOF:'true'},
  {NEXT_PUBLIC_KUBESIM_LEARNING:'true',KUBESIM_LEARNING_ENABLED:'true',KUBESIM_REQUIRE_PRACTICAL_PROOF:'true'}
 ])('rejects mismatched final deployment configuration',env=>expect(()=>assertLearningFlagPair(env)).toThrow());
 it('permits matched enabled or disabled configuration',()=>{expect(()=>assertLearningFlagPair({})).not.toThrow();expect(()=>assertLearningFlagPair({NEXT_PUBLIC_KUBESIM_LEARNING:'true',KUBESIM_LEARNING_ENABLED:'true',NEXT_PUBLIC_KUBESIM_REQUIRE_PRACTICAL_PROOF:'true',KUBESIM_REQUIRE_PRACTICAL_PROOF:'true'})).not.toThrow()});
});
