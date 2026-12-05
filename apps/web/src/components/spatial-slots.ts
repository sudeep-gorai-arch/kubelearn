/** Pure layout projection. No simulator commands or state mutations. */
export type SlotResource={kind:string;namespace:string;name:string;uid?:string;node?:string};
export type Slots=ReadonlyArray<string|null>;
/** Keep survivors in the same cell, fill vacant cells with new lifetimes, trim only empty tail. */
export function reconcileSlots(previous:Slots, incoming:readonly string[]):Slots {
 const remaining=new Set(incoming);
 const next=previous.map(id=>id!==null&&remaining.delete(id)?id:null);
 let hole=0;
 for(const id of remaining){while(hole<next.length&&next[hole]!==null)hole++;if(hole===next.length)next.push(id);else next[hole]=id;hole++}
 while(next.length&&next[next.length-1]===null)next.pop();
 return next.length===previous.length&&next.every((id,i)=>id===previous[i])?previous:next;
}
export function groupPods<T extends SlotResource>(nodes:readonly SlotResource[],pods:readonly T[]){
 const assigned=new Map(nodes.map(n=>[n.name,[] as T[]]));const pending:T[]=[];
 for(const p of pods){const list=p.node?assigned.get(p.node):undefined;if(list)list.push(p);else pending.push(p)}
 return {assigned,pending};
}
