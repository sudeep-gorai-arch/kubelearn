import {describe,it,expect} from 'vitest';
import {validateHostedStaging,type StagingManifest} from './hosted-staging-preflight';
const manifest:StagingManifest={environment:'staging',branch:'integration/kubesim-phase6',frontendProject:'kubelearn-staging-web',backendService:'kubelearn-staging-api',databaseProject:'kubelearn-staging-db',frontendOrigin:'https://web.staging.example.invalid',backendOrigin:'https://api.staging.example.invalid',databaseHost:'db.staging.example.invalid',approvedDatabaseHost:'db.staging.example.invalid',productionDatabaseHost:'db.production.example.invalid',googleOrigin:'https://web.staging.example.invalid',googleClientSeparate:true,flags:{NEXT_PUBLIC_KUBESIM_LEARNING:'true',KUBESIM_LEARNING_ENABLED:'true',KUBESIM_ACCOUNT_WRITE_GUARD:'true',KUBESIM_OAUTH_NONCE_GUARD:'true'}};
describe('Hosted staging manifest safety preflight',()=>{
 it('accepts only separate intended staging resources with matched security flags',()=>expect(validateHostedStaging(manifest).environment).toBe('staging'));
 it('compares approved database hosts by DNS name',()=>{
  expect(validateHostedStaging({...manifest,approvedDatabaseHost:manifest.databaseHost.toUpperCase()+'.'}).environment).toBe('staging');
 });
 it('rejects the production database even when its recorded DNS spelling differs',()=>{
  expect(()=>validateHostedStaging({...manifest,productionDatabaseHost:manifest.databaseHost.toUpperCase()+'.'})).toThrow();
 });
 it('rejects a production HTTPS origin with an absolute DNS name',()=>{
  expect(()=>validateHostedStaging({...manifest,backendOrigin:'https://kubelearn-api-sg.onrender.com.'})).toThrow();
 });
 it.each([ {backendOrigin:manifest.frontendOrigin+'.'}, {branch:'main'}, {environment:'production'}, {frontendProject:'kubelearn-web'}, {backendOrigin:'https://kubelearn-api-sg.onrender.com'}, {frontendOrigin:'https://kubelearn-web.vercel.app'}, {databaseHost:'db.production.example.invalid'}, {approvedDatabaseHost:'db.other.example.invalid'}, {googleOrigin:'https://other.example.invalid'}, {googleClientSeparate:false}, {frontendOrigin:'http://web.staging.example.invalid'}, {backendOrigin:'https://user:pass@api.staging.example.invalid'}, {flags:{NEXT_PUBLIC_KUBESIM_LEARNING:'true'}}, {flags:{NEXT_PUBLIC_KUBESIM_LEARNING:'true',KUBESIM_LEARNING_ENABLED:'true'}} ])('rejects unsafe manifest %j',patch=>expect(()=>validateHostedStaging({...manifest,...patch})).toThrow());
});
