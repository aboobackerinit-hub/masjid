import Link from "next/link";

export default function OfflinePage() {
  return <section className="section"><div className="shell status-panel"><span className="eyebrow">You’re offline</span><h1>Your learning space will be here.</h1><p>Reconnect to the internet to browse courses and sync your progress.</p><Link className="button button-primary" href="/">Try the home page <span aria-hidden="true">→</span></Link></div></section>;
}
