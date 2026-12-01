import {Suspense} from 'react';
import Player from '../../../components/player';
import {lessons} from '@kube/shared';
import {notFound} from 'next/navigation';
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;if(!lessons.some(l=>l.id===id))notFound();return <Suspense fallback={<p>Loading lesson…</p>}><Player key={id} lessonId={id}/></Suspense>;}
