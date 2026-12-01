import {PrismaClient} from './generated/prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {readFileSync} from 'node:fs';
import {X509Certificate} from 'node:crypto';
export function createDatabase(connectionString=process.env.DATABASE_URL){
 if(!connectionString)throw Error('DATABASE_URL is required');
 const url=new URL(connectionString);const schema=url.searchParams.get('schema')||'public';
 if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema))throw Error('Invalid database schema');
 url.searchParams.delete('schema');
 const supabase=url.hostname.endsWith('.pooler.supabase.com')||url.hostname.endsWith('.supabase.co');
 let ssl:{ca:string;rejectUnauthorized:true}|undefined;
 if(supabase){
  const ca=readFileSync(new URL('../certs/prod-ca-2021.crt',import.meta.url),'utf8');
  const cert=new X509Certificate(ca);if(!cert.ca||!cert.verify(cert.publicKey))throw Error('Invalid Supabase CA certificate');
  // pg connection-string SSL flags override the explicit TLS options.
  for(const key of ['sslmode','sslrootcert','sslcert','sslkey','ssl'])url.searchParams.delete(key);
  ssl={ca,rejectUnauthorized:true};
 }
 const adapter=new PrismaPg({connectionString:url.toString(),max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,query_timeout:10000,...(ssl?{ssl}:{})},{schema});
 return new PrismaClient({adapter});
}
