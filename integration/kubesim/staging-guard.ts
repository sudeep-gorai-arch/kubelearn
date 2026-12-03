// Hard fail before creating a connection; this harness never uses hosted databases.
export function assertStagingDatabase(env:Record<string,string|undefined>=process.env){
 const url=new URL(env.DATABASE_URL??'');
 if(url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.port!=='5432'||url.pathname!=='/kubelearn_test'||url.searchParams.get('schema')!=='kubelearn'||url.username!=='test'||url.password!=='test'||env.KUBESIM_STAGING_CI!=='true')throw Error('Requires disposable loopback staging PostgreSQL');
 if(url.searchParams.size!==1)throw Error('Unexpected staging database options');
 assertLearningFlagPair(env);
}

// Validate a prospective deployment's paired flag configuration; does not mutate runtime or deploy.
export function assertLearningFlagPair(env:Record<string,string|undefined>){
 const enabled=(key:string)=>env[key]==='true';
 const client=enabled('NEXT_PUBLIC_KUBESIM_LEARNING'),server=enabled('KUBESIM_LEARNING_ENABLED');
 const clientStrict=enabled('NEXT_PUBLIC_KUBESIM_REQUIRE_PRACTICAL_PROOF'),serverStrict=enabled('KUBESIM_REQUIRE_PRACTICAL_PROOF');
 if(client!==server||clientStrict!==serverStrict||clientStrict&&!client)throw Error('Inconsistent KubeSim learning flags');
}
