import {expect,it} from 'vitest';
import {resumeLesson,activityCalendar,dayOffset,lessons} from './index';
it('resumes the first unfinished lesson at its saved step',()=>{
 const r=resumeLesson({completed:['containers'],positions:{architecture:2}});
 expect(r?.id).toBe('architecture');expect(r?.position).toBe(2);expect(r?.stepTitle).toBe(lessons[1].steps[2].title);
});
it('handles invalid positions and completed curriculum',()=>{
 expect(resumeLesson({completed:[],positions:{containers:999}})?.position).toBe(lessons[0].steps.length-1);
 expect(resumeLesson({completed:lessons.map(l=>l.id),positions:{}})).toBeNull();
});
it('counts active days rather than attempts toward a Monday-based weekly goal',()=>{
 const a=activityCalendar('2026-12-02',[{day:'2026-11-29',count:8},{day:'2026-11-30',count:1},{day:'2026-12-02',count:6}]);
 expect(a.cells).toHaveLength(84);expect(a.activeDays).toBe(3);expect(a.weekDays).toBe(2);
 expect(dayOffset('2026-01-01',-1)).toBe('2025-12-31');
});
