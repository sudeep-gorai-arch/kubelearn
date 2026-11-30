'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {lessons} from '@kube/shared';
import {dueReviews,reviewed} from '../../components/review';
import {Quiz} from '../../components/quizzes';
export default function Page(){const [due,setDue]=useState<string[]>([]);const [ready,setReady]=useState(false);const [index,setIndex]=useState(0);useEffect(()=>{setDue(dueReviews());setReady(true)},[]);const lesson=lessons.find(l=>l.id===due[0]);const quizzes=lesson?.steps.filter(s=>s.type==='quiz-mcq'||s.type==='quiz-match')??[];const step=quizzes[index];return <main className="shell learning"><Link href="/">← Home</Link><h1>Review</h1>{!ready?<p role="status">Loading reviews…</p>:!lesson||!step?<p>No reviews due. Great work!</p>:<section className="panel"><h2>{lesson.title}: {step.title}</h2><Quiz key={lesson.id+index} step={step} onPass={()=>{if(index+1===quizzes.length){reviewed(lesson.id);setDue(due.slice(1));setIndex(0)}else setIndex(index+1)}}/></section>}</main>}
