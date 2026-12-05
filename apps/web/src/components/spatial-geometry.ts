/** Fixed model-space layout. Only viewport/zoom and resource structure affect coordinates. */
export const bankWidth=320, bankHeight=244, firstBankY=158;
export const deckRect={x:10,y:40,width:300,height:195};
export const rackRect={x:122,y:29,width:76,height:76*118/120};
export const podWidth=70, podHeight=podWidth*98/100;
export type IsoNode={id:string;name:string;status:string;capacity:number;slots:ReadonlyArray<string|null>};
export type IsoService={id:string;name:string;namespace:string;targets:readonly string[]};
export type Bank={node:IsoNode;index:number;x:number;y:number;seats:{id:string|null;slot:number;x:number;y:number}[]};
export type Point={x:number;y:number};
export const banksFor=(slots:number)=>1+Math.ceil(Math.max(0,slots-2)/3);
export const slotSeat=(slot:number)=>slot<2?{bank:0,x:slot===0?86:234,y:132-podWidth*.89}:{bank:1+Math.floor((slot-2)/3),x:75+85*((slot-2)%3),y:132-podWidth*.89};
export function layoutScene(nodes:readonly IsoNode[],services:readonly IsoService[],columns:1|2){
 const width=columns===2?700:350,step=width/columns;
 const baseRows=Math.max(1,Math.ceil(nodes.length/columns));
 const maxBanks=Math.max(1,...nodes.map(n=>banksFor(n.slots.length)));
 // Reserve the initial row for every worker. Expansion never moves existing worker/slot anchors.
 const banks:Bank[]=[];const points=new Map<string,Point>();
 nodes.forEach((node,i)=>{const x=(i%columns)*step+(step-bankWidth)/2;
  for(let b=0;b<banksFor(node.slots.length);b++){
   const y=firstBankY+(Math.floor(i/columns)+b*baseRows)*bankHeight;
   const start=b===0?0:2+(b-1)*3,end=start+(b===0?2:3);
   const seats=Array.from({length:end-start},(_,k)=>{const slot=start+k,id=node.slots[slot]??null,p=slotSeat(slot);if(id)points.set(id,{x:x+p.x,y:y+p.y+podHeight*.88});return{id,slot,x:p.x,y:p.y}});
   banks.push({node,index:b,x,y,seats});
  }
 });
 const bottom=firstBankY+baseRows*maxBanks*bankHeight;
 const serviceColumns=columns===2?3:1;
 const servicePoints=services.map((service,i)=>({service,x:(i%serviceColumns+.5)*width/Math.min(serviceColumns,services.length-Math.floor(i/serviceColumns)*serviceColumns),y:bottom+14+Math.floor(i/serviceColumns)*106}));
 const height=services.length?bottom+Math.ceil(services.length/serviceColumns)*106+24:bottom+8;
 const controls=banks.filter(b=>b.index===0).map(b=>({id:b.node.id,d:b.y===firstBankY?`M ${width/2} 132 V 146 H ${b.x+160} V ${b.y+3}`:`M ${width/2} 132 V 146 H 9 V ${b.y-8} H ${b.x+160} V ${b.y+3}`}));
 const routes:{key:string;serviceId:string;targetId:string;d:string;index:number}[]=[];
 let totalRoutes=0;
 servicePoints.forEach(({service,x,y})=>{let rendered=0;for(const id of service.targets){const p=points.get(id);if(!p)continue;totalRoutes++;if(rendered>=24||routes.length>=96)continue;routes.push({key:JSON.stringify([service.id,id]),serviceId:service.id,targetId:id,index:rendered++,d:`M ${x} ${y+8} C ${x} ${y-24} ${p.x} ${p.y+44} ${p.x} ${p.y}`})}});
 return{width,height,banks,controls,servicePoints,routes,totalRoutes};
}
export type IsoLayout=ReturnType<typeof layoutScene>;
