function Wheel({small=false}:{small?:boolean}) {
  return <svg viewBox="0 0 280 280" className={small?'brand-wheel':'kube-wheel'} aria-hidden="true">
    <polygon points="140,10 242,59 267,170 197,259 83,259 13,170 38,59" fill="var(--navy)"/>
    <polygon points="140,24 230,67 252,165 190,245 90,245 28,165 50,67" fill="var(--teal)"/>
    <circle cx="140" cy="140" r="81" fill="none" stroke="var(--cream)" strokeWidth="14"/>
    {Array.from({length:7},(_,i)=><g key={i} transform={`rotate(${i*360/7} 140 140)`}><path d="M140 112V44" stroke="var(--cream)" strokeWidth="13" strokeLinecap="round"/><path d="M130 52H150" stroke="var(--cream)" strokeWidth="7" strokeLinecap="round"/></g>)}
    <circle cx="140" cy="140" r="29" fill="var(--cream)"/><circle cx="140" cy="140" r="13" fill="var(--navy)"/>
  </svg>;
}
export function HeroArt(){return <div className="hero-art" aria-hidden="true">
  <div className="hero-orbit orbit-outer"/><div className="hero-orbit orbit-inner"/>
  <div className="orbit-tile tile-top"><span>01</span><strong>CONTROL PLANE</strong><i/></div>
  <div className="orbit-tile tile-bottom"><span>02</span><strong>WORKER NODES</strong><i/></div>
  <div className="wheel-wrap"><Wheel/></div>
  <span className="hero-art-label">K8S / ORCHESTRATION</span>
  <span className="orbit-dot dot-one"/><span className="orbit-dot dot-two"/>
</div>}
