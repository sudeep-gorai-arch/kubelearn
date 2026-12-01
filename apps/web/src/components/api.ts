import {withRequestTimeout} from './request-timeout';
export const apiBase=process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') || (process.env.NODE_ENV==='production'?'':'http://localhost:4000');
const httpBase=process.env.NEXT_PUBLIC_API_URL?'/api/kubelearn':apiBase;
let refreshing:Promise<boolean>|undefined;
async function send<T>(path:string,body?:unknown):Promise<T>{
 return withRequestTimeout(async signal=>{
  const opts:RequestInit={cache:'no-store',credentials:'include',signal,...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})};
  const r=await fetch(httpBase+path,opts);
  if(!r.ok){let message='Request failed';try{message=(await r.json()).error||message}catch{}throw Object.assign(Error(message),{status:r.status,guest:r.headers.get('X-KubeLearn-Session')==='guest'})}
  return r.json() as Promise<T>;
 });
}
export async function api<T=unknown>(path:string,body?:unknown,retry=true):Promise<T>{
 if(!httpBase)throw new TypeError('Backend unavailable');
 try{return await send<T>(path,body)}
 catch(error){
  if((error as {status?:number})?.status!==401||(error as {guest?:boolean}).guest||!retry||path.startsWith('/auth/'))throw error;
  refreshing??=send<{ok:boolean}>('/auth/refresh',{}).then(r=>r.ok).finally(()=>{refreshing=undefined});
  if(await refreshing)return send<T>(path,body);
  throw error;
 }
}
