import type { Metadata } from "next";
import Link from "next/link";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "Our tutors" };

export default function TutorsPage() {
  return <EditorialPage eyebrow="Learn from thoughtful teachers" title={<>Guidance from people who <em>care.</em></>}><p className="editorial-lede">Tutor profiles will be published as educators are approved and add their first courses to the academy.</p><div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>Tutor directory is coming together</h2><p>Only approved teaching profiles will appear in this directory.</p></div></div><div className="about-cta"><div><span className="eyebrow">Tutor portal &amp; applications</span><h2>Teach with Masjid Academy.</h2><p>Approved tutors can log in to their teaching workspace, or new teachers can submit an application with CV.</p></div><div className="about-cta-actions"><Link className="button button-outline" href="/register?role=tutor">Apply as Tutor <span aria-hidden="true">↗</span></Link><Link className="button button-primary" href="/tutor/login">Tutor login <span aria-hidden="true">→</span></Link></div></div></EditorialPage>;
}
