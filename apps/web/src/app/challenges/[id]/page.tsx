import {challenges} from '@kube/shared';
import {notFound} from 'next/navigation';
import {ChallengeWorkspace} from '../challenge-view';
export function generateStaticParams(){return challenges.map(c=>({id:c.id}))}
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!challenges.some(c=>c.id===id))notFound();
 return <ChallengeWorkspace key={id} id={id}/>;
}
