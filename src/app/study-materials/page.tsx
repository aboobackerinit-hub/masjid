import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Study materials" };

export default function StudyMaterialsPage() {
  return <section className="section"><div className="shell"><div className="page-intro"><span className="eyebrow">A library to return to</span><h1>Study materials for <em>your journey.</em></h1><p>Find supporting resources to revisit key ideas and deepen your learning.</p></div><div className="empty-catalog resource-empty"><div className="empty-symbol" aria-hidden="true">▤</div><div><h2>Resource library is being prepared</h2><p>PDF materials will appear here once private file storage and access controls are connected.</p></div><Link className="button button-outline" href="/courses">Explore courses <span aria-hidden="true">→</span></Link></div></div></section>;
}
