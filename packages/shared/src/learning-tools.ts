import {lessons} from './lesson';
export type ResumeProgress={completed:readonly string[];positions:Record<string,number>};
export function resumeLesson(progress:ResumeProgress){
 const lesson=lessons.find(l=>!progress.completed.includes(l.id));
 if(!lesson)return null;
 const saved=progress.positions[lesson.id];
 const position=Number.isInteger(saved)?Math.max(0,Math.min(saved,lesson.steps.length-1)):0;
 return {id:lesson.id,title:lesson.title,position,total:lesson.steps.length,stepTitle:lesson.steps[position].title};
}
export function dayOffset(date:string,days:number){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export function activityCalendar(today:string,rows:ReadonlyArray<{day:string;count:number}>){
 const byDay=new Map(rows.map(r=>[r.day,r.count]));
 const cells=Array.from({length:84},(_,i)=>{const day=dayOffset(today,i-83);return {day,count:byDay.get(day)??0}});
 const monday=dayOffset(today,-((new Date(today+'T00:00:00Z').getUTCDay()+6)%7));
 return {cells,activeDays:cells.filter(c=>c.count>0).length,weekDays:cells.filter(c=>c.day>=monday&&c.count>0).length};
}
