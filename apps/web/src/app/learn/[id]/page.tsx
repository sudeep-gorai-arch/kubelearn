import Player from '../../../components/player';
import {lessons} from '@kube/shared';
import {notFound} from 'next/navigation';
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{mode?:string}>}){const {id}=await params;if(!lessons.some(l=>l.id===id))notFound();return <Player key={id} lessonId={id} visual={(await searchParams).mode==='visual'}/>;}
