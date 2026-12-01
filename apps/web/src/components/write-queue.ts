// Serialize authenticated writes. Only adjacent, not-yet-started position
// saves for the same account and lesson may be replaced by a newer position.
// Quiz attempts, completion, settings and account actions are FIFO barriers.
type Job={key?:string;run:()=>Promise<unknown>;waiters:{resolve:(value:unknown)=>void;reject:(reason:unknown)=>void}[]};
export function createWriteQueue(){
 const pending:Job[]=[];let running=false;
 async function drain(){
  if(running)return;running=true;
  try{while(pending.length){
   const job=pending.shift()!;
   try{const value=await job.run();for(const w of job.waiters)w.resolve(value)}
   catch(error){for(const w of job.waiters)w.reject(error)}
  }}finally{running=false}
 }
 function enqueue<T>(run:()=>Promise<T>,key?:string):Promise<T>{
  return new Promise<T>((resolve,reject)=>{
   const waiter={resolve:(value:unknown)=>resolve(value as T),reject};
   const last=pending[pending.length-1];
   if(key&&last?.key===key){last.run=run;last.waiters.push(waiter)}
   else pending.push({key,run,waiters:[waiter]});
   void drain();
  });
 }
 return {enqueue};
}
