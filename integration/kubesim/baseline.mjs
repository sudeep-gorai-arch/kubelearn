// Public read-only endpoints only.
const urls=['https://kubelearn-web.vercel.app/','https://kubelearn-api-sg.onrender.com/health','https://kubelearn-api-sg.onrender.com/ready','https://kubelearn-web.vercel.app/api/kubelearn/ready'];
let failures=0;
for(const url of urls)for(let i=0;i<3;i++){
 const start=performance.now();
 try{const r=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:'error'});const headersMs=Math.round(performance.now()-start);let valid=r.ok;if(url.endsWith('/ready')||url.endsWith('/health')){const j=await r.json();valid=valid&&j.ok===true;if(url.endsWith('/ready'))valid=valid&&j.database==='up'}else await r.arrayBuffer();console.log('BASELINE '+JSON.stringify({url,sample:i+1,status:r.status,headersMs,totalMs:Math.round(performance.now()-start),valid}));if(!valid)failures++}catch(e){failures++;console.log('BASELINE '+JSON.stringify({url,sample:i+1,error:String(e)}))}
}
if(failures)process.exitCode=1;
