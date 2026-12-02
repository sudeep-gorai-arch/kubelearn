import {lessons} from '@kube/shared';
import {accountWrite,sessionSnapshot} from './session';
type Schedule=Record<string,{at:number;stage:number}>;
let guestSchedule:Schedule={};
const scheduleKey='kubelearn.guest.reviews.v1';
function loadGuestSchedule():Schedule{try{const raw=localStorage.getItem(scheduleKey);if(!raw)return guestSchedule;const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return guestSchedule;return Object.fromEntries(Object.entries(parsed).filter(([id,v])=>{const x=v as {at?:number;stage?:number}|null;return /^[a-z0-9-]+$/.test(id)&&x&&typeof x.at==='number'&&Number.isFinite(x.at)&&Number.isInteger(x.stage)&&x.stage!>=0&&x.stage!<=3})) as Schedule}catch{return guestSchedule}}
function saveGuestSchedule(next:Schedule){guestSchedule=next;try{localStorage.setItem(scheduleKey,JSON.stringify(next))}catch{}}
export function readSchedule():Schedule{const s=sessionSnapshot();if(s.status!=='signed-in')return loadGuestSchedule();return {...Object.fromEntries((s.profile?.progress??[]).filter(p=>p.completedAt).map(p=>[p.lessonId,{at:Date.parse(p.completedAt!),stage:0}])),...Object.fromEntries((s.profile?.reviews??[]).map(p=>[p.lessonId,{at:Date.parse(p.reviewedAt),stage:p.stage}]))}}
export function schedule(id:string){if(sessionSnapshot().status==='guest'){const current=loadGuestSchedule();if(!current[id])saveGuestSchedule({...current,[id]:{at:Date.now(),stage:0}})}}
export function dueReviews(){const s=readSchedule();const now=Date.now(),dueAt=(id:string)=>s[id].at+[1,3,7][s[id].stage]*86400000;return lessons.map(l=>l.id).filter(id=>s[id]&&s[id].stage<3&&now>=dueAt(id)).sort((a,b)=>dueAt(a)-dueAt(b))}
export async function reviewed(id:string){if(sessionSnapshot().status==='signed-in'){await accountWrite('/me/review',{lessonId:id});return}const current=loadGuestSchedule(),old=current[id]??{at:Date.now(),stage:0};saveGuestSchedule({...current,[id]:{at:Date.now(),stage:Math.min(3,old.stage+1)}})}
