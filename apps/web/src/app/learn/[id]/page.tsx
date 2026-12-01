import {Suspense} from 'react';
import Player from '../../../components/player';
import {lessons} from '@kube/shared';
import {LessonSkeleton} from '../../../components/route-skeletons';
export function generateStaticParams(){return lessons.map(l=>({id:l.id}))}
import {notFound} from 'next/navigation';
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;if(!lessons.some(l=>l.id===id))notFound();return <Suspense fallback={<LessonSkeleton/>}><Player key={id} lessonId={id}/></Suspense>;}
