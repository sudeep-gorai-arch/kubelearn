import {PrismaClient} from './generated/prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
export function createDatabase(connectionString=process.env.DATABASE_URL){
 if(!connectionString)throw Error('DATABASE_URL is required');
 const url=new URL(connectionString);const schema=url.searchParams.get('schema')||'public';
 if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema))throw Error('Invalid database schema');
 url.searchParams.delete('schema');
 const adapter=new PrismaPg({connectionString:url.toString(),max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:10000},{schema});
 return new PrismaClient({adapter});
}
