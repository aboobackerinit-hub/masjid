import type { Metadata } from "next";
import Link from "next/link";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "Our tutors" };

export default function TutorsPage() {
  return <EditorialPage eyebrow="Learn from thoughtful teachers" title={<>Guidance from people who <em>care.</em></>}><p className="editorial-lede">Tutor profiles will be published as educators are approved and add their first courses to the academy.</p><div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>Tutor directory is coming together</h2><p>Only approved teaching profiles will appear in this directory.</p></div></div><div className="about-cta"><div><span className="eyebrow">Already approved as a tutor?</span><h2>Open your teaching workspace.</h2><p>Create course drafts, add lessons, and follow your review status.</p></div><Link className="button button-primary" href="/tutor/login">Tutor login <span aria-hidden="true">→</span></Link></div></EditorialPage>;
}
