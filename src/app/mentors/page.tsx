import type { Metadata } from "next";
import Link from "next/link";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "Our mentors" };

export default function MentorsPage() {
  return <EditorialPage eyebrow="Guidance along the way" title={<>A little guidance can help you <em>go far.</em></>}><p className="editorial-lede">Mentors support students with personal learning goals, feedback, and regular check-ins. Approved mentors can sign in to see assigned learners and manage sessions.</p><div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>Mentor matching</h2><p>Student assignments are managed by the academy team and appear in each mentor’s workspace.</p></div></div><div className="about-cta"><div><span className="eyebrow">Mentor portal &amp; applications</span><h2>Guide learners with care.</h2><p>Approved mentors can log in to manage sessions, or new mentors can submit an application with CV.</p></div><div className="about-cta-actions"><Link className="button button-outline" href="/register?role=mentor">Apply as Mentor <span aria-hidden="true">↗</span></Link><Link className="button button-primary" href="/mentor/login">Mentor login <span aria-hidden="true">→</span></Link></div></div></EditorialPage>;
}
