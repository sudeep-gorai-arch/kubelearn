import {describe,expect,it} from 'vitest';
import {banksFor,layoutScene,slotSeat,deckRect,rackRect,podWidth,podHeight,type IsoNode} from '../../apps/web/src/components/spatial-geometry';
const node=(i:number,n:number):IsoNode=>({id:'node'+i,name:'worker-'+i,status:'Ready',capacity:110,slots:Array.from({length:n},(_,k)=>`uid:${i}:${k}`)});
const coords=(l:ReturnType<typeof layoutScene>)=>new Map(l.banks.flatMap(b=>b.seats.filter(s=>s.id).map(s=>[s.id!,[b.x+s.x,b.y+s.y]] as const)));
// Conservative diamond envelope based on approved deck and model SVG footprint geometry.
const inside=(x:number,y:number)=>Math.abs(x-(deckRect.x+150))/132+Math.abs(y-(deckRect.y+88))/64<=.96;
const diamond=(x:number,y:number,rx:number,ry:number)=>[[x-rx,y],[x+rx,y],[x,y-ry],[x,y+ry]].every(([a,b])=>inside(a,b));
describe('Phase 7.8 physical seating',()=>{
 it('uses two fixed base slots and three per extension bank',()=>{expect(banksFor(0)).toBe(1);expect(banksFor(2)).toBe(1);expect(banksFor(3)).toBe(2);expect(banksFor(110)).toBe(37);expect(slotSeat(0).bank).toBe(0);expect(slotSeat(109).bank).toBe(36)});
 it.each([1,2] as const)('seats all 220 pod footprints inside the original violet top face, columns %i',columns=>{const l=layoutScene([node(1,110),node(2,110)],[],columns);expect(l.banks.length).toBe(74);expect(coords(l).size).toBe(220);for(const b of l.banks){for(const seat of b.seats.filter(s=>s.id)){// Pod base contact plane: original SVG lower diamond centered near y=76.
  expect(diamond(seat.x,seat.y+podWidth*.76,podWidth*.4,podWidth*.2)).toBe(true);
  expect(seat.y).toBeGreaterThan(0);expect(seat.y+podHeight).toBeLessThan(244);
 }if(b.index===0){expect(diamond(rackRect.x+rackRect.width/2,rackRect.y+rackRect.width*90/120,rackRect.width*49/120,rackRect.width*24/120)).toBe(true)}}});
 it.each([1,2] as const)('preserves both workers and all surviving slots across expansion, columns %i',columns=>{const a=coords(layoutScene([node(1,2),node(2,2)],[],columns)),b=coords(layoutScene([node(1,110),node(2,64)],[],columns));for(const [id,p] of a)expect(b.get(id)).toEqual(p)});
 it('only draws routes to assigned targets, retains counts and caps dense canvas lines',()=>{const n=node(1,110),s={id:'svc',namespace:'default',name:'web',targets:[...n.slots.map(s=>s!), 'unassigned']};const l=layoutScene([n],[s],2);expect(l.routes.length).toBe(24);expect(l.totalRoutes).toBe(110);expect(l.routes.every(r=>n.slots.includes(r.targetId))).toBe(true);expect(l.servicePoints[0].x).toBe(350)});
 it('allows empty workers, no services and several service rows',()=>{const empty=layoutScene([],[],2);expect(empty.banks).toHaveLength(0);const l=layoutScene([node(1,0),node(2,0)],Array.from({length:5},(_,i)=>({id:'s'+i,name:'s'+i,namespace:'default',targets:[]})),2);expect(l.banks).toHaveLength(2);expect(l.routes).toHaveLength(0);expect(l.servicePoints[4].y+102).toBeLessThan(l.height)});
});
