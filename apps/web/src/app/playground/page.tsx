import Link from 'next/link';
import {Playground} from '../../components/playground';
export default function Page(){return <main className="shell"><nav className="nav"><Link href="/learn">← Lesson map</Link><Link href="/">Home</Link></nav><h1>Cluster playground</h1><p>Experiment with Kubernetes commands in a safe simulated cluster.</p><Playground/></main>}
