export type PositionSyncStatus='idle'|'saving'|'saved'|'failed';
// Account writes are serialized by session.tsx. The latest requested position
// supersedes earlier positions; an old response must not overwrite its status.
export function createPositionSync(){
 let revision=0;
 return {async save(position:number,persist:()=>Promise<boolean>,publish:(status:PositionSyncStatus)=>void){
   const token=++revision;
   publish('saving');
   let ok=false;
   try{ok=await persist()}catch{}
   if(token===revision)publish(ok?'saved':'failed');
   return {position,ok};
 }};
}
