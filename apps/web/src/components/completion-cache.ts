import type {Profile,LessonProgress} from './session';
// This runs after a successful, authenticated server completion only. The
// server's award is used for the celebration; the cached row reflects that
// the lesson is complete even when the server awarded zero on a replay.
// The full server profile subsequently replaces this provisional snapshot.
export function applyConfirmedCompletion(profile:Profile,lessonId:string,lessonXP:number,award:number,now:string):Profile{
 const existing=profile.progress.find(p=>p.lessonId===lessonId);
 const row:LessonProgress={lessonId,position:0,completedAt:existing?.completedAt??now,xp:existing?.completedAt?existing.xp:lessonXP};
 const progress=[...profile.progress.filter(p=>p.lessonId!==lessonId),row];
 // A zero award may mean another device completed the lesson. Reflect its
 // known completed row rather than adding XP twice.
 const xp=progress.reduce((total,p)=>total+p.xp,0);
 return {...profile,progress,xp,level:Math.floor(Math.max(0,xp)/100)+1};
}
