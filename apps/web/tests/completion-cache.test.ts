import {expect,it} from 'vitest';
import {applyConfirmedCompletion} from '../src/components/completion-cache';
import type {Profile} from '../src/components/session';
const profile:Profile={id:'test',email:'test@example.test',xp:100,level:2,optIn:false,badges:[],progress:[{lessonId:'architecture',position:0,completedAt:'2026-12-01T00:00:00Z',xp:100},{lessonId:'containers',position:8,completedAt:null,xp:0}]};
const now='2026-12-01T01:00:00Z';
it('updates the cached lesson and XP only after confirmation',()=>{
 const p=applyConfirmedCompletion(profile,'containers',100,100,now);
 expect(p.xp).toBe(200);expect(p.level).toBe(3);
 expect(p.progress.find(x=>x.lessonId==='containers')).toEqual({lessonId:'containers',position:0,completedAt:now,xp:100});
 expect(profile.xp).toBe(100);
});
it('does not duplicate XP or reset the original completion timestamp on replay',()=>{
 const p=applyConfirmedCompletion(profile,'architecture',100,0,now);
 expect(p.xp).toBe(100);expect(p.progress.find(x=>x.lessonId==='architecture')?.completedAt).toBe('2026-12-01T00:00:00Z');
});
it('handles a zero award when another device already completed the lesson',()=>{
 const p=applyConfirmedCompletion(profile,'containers',100,0,now);
 expect(p.xp).toBe(200);expect(p.progress.filter(x=>x.lessonId==='containers')).toHaveLength(1);
});
