// Abort both the network operation and response body read. A timed-out
// mutation is NOT automatically repeated: its server outcome may be unknown.
export const REQUEST_TIMEOUT_MS=20000;
export async function withRequestTimeout<T>(run:(signal:AbortSignal)=>Promise<T>,ms=REQUEST_TIMEOUT_MS):Promise<T>{
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([
  run(controller.signal),
  new Promise<never>((_,reject)=>{timer=setTimeout(()=>{
   reject(Object.assign(Error('Request timed out. Check your connection before retrying.'),{code:'REQUEST_TIMEOUT'}));
   controller.abort();
  },ms)})
 ])}finally{if(timer!==undefined)clearTimeout(timer)}
}
