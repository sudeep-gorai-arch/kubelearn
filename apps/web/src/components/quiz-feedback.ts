// Show the browser's teaching feedback before waiting for the account write.
// Only the authoritative confirmation can unlock a signed-in lesson step.
export async function submitQuizFeedback(local:boolean,handlers:{
 showLocal:(correct:boolean)=>void;
 persist?:()=>Promise<boolean>;
 confirm:(correct:boolean)=>void;
}):Promise<void>{
 handlers.showLocal(local);
 const verified=handlers.persist?await handlers.persist():local;
 handlers.confirm(verified);
}
