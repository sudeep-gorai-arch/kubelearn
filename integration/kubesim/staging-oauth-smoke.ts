import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import request from 'supertest';
import {OAuth2Client} from 'google-auth-library';
import {createApp} from '../../apps/api/src/app';
import {createDatabase} from '../../apps/api/src/db';
import {assertStagingDatabase} from './staging-guard';
async function main(){
 assertStagingDatabase();if(process.env.KUBESIM_OAUTH_NONCE_GUARD!=='true')throw Error('Nonce guard required');
 const db=createDatabase(),secret=randomBytes(48).toString('hex'),checks:string[]=[];
 const original=OAuth2Client.prototype.verifyIdToken,oldClient=process.env.GOOGLE_CLIENT_ID;
 process.env.GOOGLE_CLIENT_ID='synthetic-ci-client.invalid';
 // Test double exists only in this isolated script; production verification code
 // remains the Google library, with no HTTP or environment bypass.
 const payloads=new Map<string,Record<string,unknown>>();
 OAuth2Client.prototype.verifyIdToken=(async(options:{idToken:string;audience:string})=>{
  assert.equal(options.audience,'synthetic-ci-client.invalid');const payload=payloads.get(options.idToken);
  if(!payload)throw Error('Synthetic invalid provider signature');
  return {getPayload:()=>payload}
 }) as unknown as typeof original;
 const check=(name:string)=>{checks.push(name);console.log('PHASE65_OAUTH_ASSERT '+JSON.stringify({name,pass:true}))};
 const create=()=>createApp(db,secret);
 const issue=async(app:ReturnType<typeof createApp>)=>{const r=await request(app).get('/auth/google/nonce');assert.equal(r.status,200);const nonce=r.body.nonce as string;assert.match(nonce,/^[a-f0-9]{64}$/);const cookie=(r.headers['set-cookie'] as unknown as string[]).find(x=>x.startsWith('google_nonce='))!.split(';')[0];return {nonce,cookie}};
 const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
 const provider=(nonce:string,subject='oauth-ci-subject',email='oauth-ci@example.invalid',verified=true)=>{const key=randomBytes(16).toString('hex');payloads.set(key,{sub:subject,email,email_verified:verified,nonce,name:'Synthetic OAuth'});return key};
 const login=(app:ReturnType<typeof createApp>,cookie:string,idToken:string)=>request(app).post('/auth/google').set('Cookie',cookie).set('Origin','http://127.0.0.1:3000').send({idToken,timezone:'UTC'});
 try{
  const first=create(),second=create(),n=await issue(first),key=provider(n.nonce);
  assert.equal(await db.oAuthNonce.count({where:{hash:digest(n.nonce)}}),1);
  assert.equal(await db.oAuthNonce.count({where:{hash:n.nonce}}),0);
  check('nonce digest only persisted');
  assert.equal((await login(first,n.cookie,'invalid-provider-token')).status,401);
  assert.equal((await login(first,n.cookie,provider('incorrect-nonce'))).status,401);
  assert.equal((await login(first,n.cookie,provider(n.nonce,'oauth-ci-subject','oauth-ci@example.invalid',false))).status,401);
  assert.equal(await db.oAuthNonce.count({where:{hash:digest(n.nonce)}}),1);check('invalid signature nonce mismatch and unverified email do not authorize');
  const race=await Promise.all([login(first,n.cookie,key),login(second,n.cookie,key)]);
  assert.deepEqual(race.map(r=>r.status).sort((a,b)=>a-b),[200,401]);const winner=race.find(r=>r.status===200)!;
  assert.equal(await db.user.count({where:{googleId:'oauth-ci-subject'}}),1);
  assert.equal(await db.session.count({where:{userId:winner.body.id}}),1);
  assert.equal(await db.oAuthNonce.count({where:{hash:digest(n.nonce)}}),0);
  assert.equal((await login(second,n.cookie,key)).status,401);check('cross-instance concurrent and sequential nonce replay denied');
  const old=await issue(second);await db.oAuthNonce.update({where:{hash:digest(old.nonce)},data:{expires:new Date(Date.now()-1000)}});
  assert.equal((await login(second,old.cookie,provider(old.nonce))).status,401);
  const fresh=await issue(second);assert.equal(await db.oAuthNonce.count({where:{hash:digest(old.nonce)}}),0);
  const again=await login(second,fresh.cookie,provider(fresh.nonce));assert.equal(again.status,200);assert.equal(again.body.id,winner.body.id);
  check('expired nonce rejected cleaned and fresh existing-user login accepted');
  const collision=await issue(create());const denied=await login(create(),collision.cookie,provider(collision.nonce,'different-subject','oauth-ci@example.invalid'));
  assert.equal(denied.status,409);assert.equal(await db.user.count({where:{email:'oauth-ci@example.invalid'}}),1);check('email collision not auto-linked');
  const roles=await db.$queryRaw<{anon:boolean;authenticated:boolean}[]>`SELECT has_table_privilege('anon','kubelearn."OAuthNonce"','SELECT,INSERT,UPDATE,DELETE') AS anon,has_table_privilege('authenticated','kubelearn."OAuthNonce"','SELECT,INSERT,UPDATE,DELETE') AS authenticated`;
  assert.deepEqual(roles,[{anon:false,authenticated:false}]);check('public API roles denied nonce table privileges');
  console.log('PHASE65_OAUTH '+JSON.stringify({pass:true,checks,provider:'synthetic verifier',postgres:true}));
 }catch(e){console.error('PHASE65_OAUTH '+JSON.stringify({pass:false,checks,error:String(e)}));throw e}
 finally{OAuth2Client.prototype.verifyIdToken=original;if(oldClient===undefined)delete process.env.GOOGLE_CLIENT_ID;else process.env.GOOGLE_CLIENT_ID=oldClient;await db.$disconnect()}
}
void main().catch(e=>{console.error(e);process.exitCode=1});
