// Hard fail before creating a connection; this harness never uses hosted databases.
export function assertStagingDatabase(){
 const url=new URL(process.env.DATABASE_URL??'');
 if(url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.port!=='5432'||url.pathname!=='/kubelearn_test'||url.searchParams.get('schema')!=='kubelearn'||url.username!=='test'||url.password!=='test'||process.env.KUBESIM_STAGING_CI!=='true')throw Error('Requires disposable loopback staging PostgreSQL');
}
