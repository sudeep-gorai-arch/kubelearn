// Offline review of intended hosted staging configuration. Does not contact any
// host, read deployment secrets, or make deployment changes.
export type StagingManifest={
 environment:string;branch:string;frontendProject:string;backendService:string;databaseProject:string;
 frontendOrigin:string;backendOrigin:string;databaseHost:string;approvedDatabaseHost:string;
 googleOrigin:string;googleClientSeparate:boolean;productionDatabaseHost:string;flags:Record<string,string|undefined>;
};
const prodNames=new Set(['kubelearn','kubelearn-web','kubelearn-api','kubelearn-api-sg']);
const prodHosts=new Set(['kubelearn-web.vercel.app','kubelearn-api.onrender.com','kubelearn-api-sg.onrender.com']);
const dnsName=(host:string)=>host.toLowerCase().replace(/\.$/,'');
const httpsOrigin=(v:string)=>{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port||prodHosts.has(dnsName(u.hostname)))throw Error('Invalid isolated HTTPS origin');return u.origin};
export function validateHostedStaging(m:StagingManifest){
 if(m.environment!=='staging'||m.branch!=='integration/kubesim-phase6')throw Error('Wrong environment or branch');
 const names=[m.frontendProject,m.backendService,m.databaseProject];
 if(new Set(names).size!==3||names.some(n=>prodNames.has(n)||!/^kubelearn-staging-[a-z0-9-]+$/.test(n)))throw Error('Dedicated staging resource names required');
 const frontend=httpsOrigin(m.frontendOrigin),backend=httpsOrigin(m.backendOrigin);
 if(dnsName(new URL(frontend).hostname)===dnsName(new URL(backend).hostname)||httpsOrigin(m.googleOrigin)!==frontend||!m.googleClientSeparate)throw Error('Separate staging OAuth origin/client required');
 const database=dnsName(m.databaseHost),production=dnsName(m.productionDatabaseHost);
 const hostPattern=/^([a-z0-9-]+\.)+[a-z0-9-]+$/;
 if(!hostPattern.test(database)||!hostPattern.test(production)||database===production||database!==dnsName(m.approvedDatabaseHost))throw Error('Approved separate database host required');
 const enabled=(key:string)=>m.flags[key]==='true';
 if(enabled('NEXT_PUBLIC_KUBESIM_LEARNING')!==enabled('KUBESIM_LEARNING_ENABLED')||enabled('NEXT_PUBLIC_KUBESIM_REQUIRE_PRACTICAL_PROOF')!==enabled('KUBESIM_REQUIRE_PRACTICAL_PROOF')||enabled('KUBESIM_REQUIRE_PRACTICAL_PROOF')&&!enabled('KUBESIM_LEARNING_ENABLED'))throw Error('Mismatched learning flags');
 if(enabled('KUBESIM_LEARNING_ENABLED')&&(!enabled('KUBESIM_ACCOUNT_WRITE_GUARD')||!enabled('KUBESIM_OAUTH_NONCE_GUARD')))throw Error('Security guards required for staging activation');
 return {frontend,backend,environment:'staging',branch:m.branch};
}
