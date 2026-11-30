'use client';
import Link from 'next/link';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="shell"><h1>Something went wrong</h1><p>Your adventure can continue. Try loading this page again.</p><button onClick={reset}>Try again</button> <Link href="/">Return home</Link></main>}
