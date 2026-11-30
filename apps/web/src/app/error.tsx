'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="shell"><h1>Something went wrong</h1><p>Your adventure can continue. Try loading this page again.</p><button onClick={reset}>Try again</button> <a href="/">Return home</a></main>}
