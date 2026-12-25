import type { Metadata } from "next";
import Link from "next/link";
import { ContactChannelIcons } from "@/components/contact-channel-icons";
import { EditorialPage } from "@/components/editorial-page";
import { CallLineIcon, MailLineIcon } from "@/components/social-icons";
import { getAcademyContactSettings } from "@/lib/courses";
import {
  buildTelHref,
  buildWhatsappChatUrl,
  formatDisplayWhatsappNumber,
} from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Contact Masjid Academy" };
export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "masjidinacademy@gmail.com";
  const settings = await getAcademyContactSettings();
  const displayPhone = formatDisplayWhatsappNumber(settings.whatsappNumber);
  const telHref = buildTelHref(settings.whatsappNumber);
  const whatsappUrl = buildWhatsappChatUrl(
    settings.whatsappNumber,
    "Assalamu Alaikum Masjid Academy, I would like to enquire about courses & admissions.",
  );

  return (
    <EditorialPage className="contact-page" eyebrow="Student support · Masjid Academy" title={<>How can we help <em>you today?</em></>}>
      <p className="editorial-lede contact-lede">Questions about a course, class timings, or your account? Connect with our admissions &amp; support team directly by phone, WhatsApp, or email.</p>
      <div className="contact-options">
        <section className="contact-support-card">
          <ContactChannelIcons
            telHref={telHref}
            displayPhone={displayPhone}
            supportEmail={supportEmail}
            whatsappUrl={whatsappUrl}
            instagramUrl={settings.instagramUrl}
            facebookUrl={settings.facebookUrl}
          />
          <span className="contact-option-label">Admissions &amp; Student Support</span>
          <h2>Talk to our team</h2>
          <p>Reach our team directly on call or WhatsApp for quick help with admissions, class ratios, and scheduling, or email us anytime.</p>

          <div className="contact-meta-list">
            <div className="contact-meta-row">
              <CallLineIcon className="contact-meta-icon" />
              <span>Contact:</span>
              <a href={telHref}>{displayPhone}</a>
            </div>
            <div className="contact-meta-row">
              <MailLineIcon className="contact-meta-icon" />
              <span>Email support:</span>
              <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
            </div>
          </div>
        </section>

        <aside className="contact-shortcuts">
          <span className="eyebrow">Quick links &amp; email</span>
          <h2>Start here</h2>
          <a href={`mailto:${supportEmail}`}>
            <span>
              <strong>Email student support</strong>
              <small>{supportEmail}</small>
            </span>
            <b aria-hidden="true">↗</b>
          </a>
          <Link href="/faq"><span><strong>Frequently asked questions</strong><small>Find answers about learning and accounts</small></span><b aria-hidden="true">↗</b></Link>
          <Link href="/courses"><span><strong>Course library</strong><small>Browse available classes &amp; submit timing requests</small></span><b aria-hidden="true">↗</b></Link>
          <Link href="/login"><span><strong>Your account</strong><small>Continue your learning journey</small></span><b aria-hidden="true">↗</b></Link>
        </aside>
      </div>
    </EditorialPage>
  );
}
