import type { ReactNode } from "react";

export function EditorialPage({ eyebrow, title, children, className = "" }: { eyebrow: string; title: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`editorial-page section ${className}`}><div className="shell editorial-shell"><div className="page-intro"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1></div><div className="editorial-content">{children}</div></div></section>;
}
