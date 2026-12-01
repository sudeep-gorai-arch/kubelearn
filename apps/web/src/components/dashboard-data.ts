import type {Profile} from './session';
export type DashboardSection='core'|'practice'|'badges'|'quiz';
export type DashboardLoaded=Record<DashboardSection,boolean>;
export type DashboardSnapshot={data:Profile;loaded:DashboardLoaded};
export const noDashboardSections:DashboardLoaded={core:false,practice:false,badges:false,quiz:false};
export const allDashboardSections:DashboardLoaded={core:true,practice:true,badges:true,quiz:true};
type Core=Pick<Profile,'id'|'email'|'name'|'picture'|'optIn'|'learningMode'|'progress'|'xp'|'level'|'streak'>;
type Practice=Pick<Profile,'id'|'challengeScores'|'reviews'|'playground'>;
type Badges=Pick<Profile,'id'|'badges'>;
type Quiz=Pick<Profile,'id'|'_count'|'correctAttempts'>;
type Fetcher=<T>(path:string)=>Promise<T>;
// Establish identity first, then load the independent cards concurrently.
export async function loadDashboard(fetcher:Fetcher,publish:(snapshot:DashboardSnapshot)=>void):Promise<Profile>{
 const core=await fetcher<Core>('/me/dashboard/core');
 let data:Profile={...core,badges:[]};
 let loaded:DashboardLoaded={...noDashboardSections,core:true};
 publish({data,loaded});
 function accept(section:DashboardSection,part:Partial<Profile>&{id:string}){
   if(part.id!==core.id)throw Error('Session changed');
   data={...data,...part};
   loaded={...loaded,[section]:true};
   publish({data,loaded});
 }
 const results=await Promise.allSettled([
   fetcher<Practice>('/me/dashboard/practice').then(part=>accept('practice',part)),
   fetcher<Badges>('/me/dashboard/badges').then(part=>accept('badges',part)),
   fetcher<Quiz>('/me/dashboard/quiz').then(part=>accept('quiz',part)),
 ]);
 const failure=results.find(r=>r.status==='rejected'&&((r.reason as {status?:number})?.status===401||(r.reason instanceof Error&&r.reason.message==='Session changed')))??results.find(r=>r.status==='rejected');
 if(failure?.status==='rejected')throw failure.reason;
 return data;
}
