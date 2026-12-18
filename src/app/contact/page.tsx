import type { Metadata } from "next";
import Link from "next/link";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "Contact Masjid Academy" };

export default function ContactPage() {
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "masjidinacademy@gmail.com";

  return (
    <EditorialPage className="contact-page" eyebrow="Student support · Masjid Academy" title={<>How can we help <em>you today?</em></>}>
      <p className="editorial-lede contact-lede">Questions about a course or your account? Choose a path below and we’ll help you find the right next step.</p>
      <div className="contact-options">
        <section className="contact-support-card">
          <span className="contact-support-icon" aria-hidden="true">✉</span>
          <span className="contact-option-label">Student support</span>
          <h2>Talk to our team</h2>
          {supportEmail ? (
            <>
              <p>Send us an email about your account or course. Include the email address on your academy account so we can help faster.</p>
              <a className="button button-light" href={`mailto:${supportEmail}`}>Email student support <span aria-hidden="true">↗</span></a>
              <span className="contact-address">{supportEmail}</span>
            </>
          ) : (
            <p>Support email details are being prepared. In the meantime, browse the FAQs or course library for help getting started.</p>
          )}
        </section>
        <aside className="contact-shortcuts">
          <span className="eyebrow">Quick links</span>
          <h2>Start here</h2>
          <Link href="/faq"><span><strong>Frequently asked questions</strong><small>Find answers about learning and accounts</small></span><b aria-hidden="true">↗</b></Link>
          <Link href="/courses"><span><strong>Course library</strong><small>Browse available classes</small></span><b aria-hidden="true">↗</b></Link>
          <Link href="/login"><span><strong>Your account</strong><small>Continue your learning journey</small></span><b aria-hidden="true">↗</b></Link>
        </aside>
      </div>
    </EditorialPage>
  );
}
