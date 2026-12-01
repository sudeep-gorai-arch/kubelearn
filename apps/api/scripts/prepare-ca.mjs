// Fetch the provider's public root CA over authenticated HTTPS at build time.
import {mkdir,writeFile} from 'node:fs/promises';
import {X509Certificate} from 'node:crypto';
const url=process.env.DATABASE_URL?new URL(process.env.DATABASE_URL):null;
if(!url||!(url.hostname.endsWith('.pooler.supabase.com')||url.hostname.endsWith('.supabase.co')))process.exit(0);
const response=await fetch('https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt',{signal:AbortSignal.timeout(15000),redirect:'error'});
if(!response.ok)throw Error('Supabase CA download failed');
const pem=await response.text(),cert=new X509Certificate(pem);
if(!cert.ca||!cert.verify(cert.publicKey)||!cert.subject.includes('CN=Supabase Root 2021 CA')||Date.parse(cert.validTo)<=Date.now())throw Error('Unexpected Supabase root certificate');
const dir=new URL('../certs/',import.meta.url);await mkdir(dir,{recursive:true});await writeFile(new URL('prod-ca-2021.crt',dir),pem);
console.log('Supabase root CA prepared; certificate and hostname verification remain enabled.');
