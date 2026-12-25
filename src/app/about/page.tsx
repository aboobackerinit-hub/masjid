import type { Metadata } from "next";
import Link from "next/link";
import { EditorialPage } from "@/components/editorial-page";
import { getOfficialWhatsappNumber } from "@/lib/courses";
import {
  buildTelHref,
  buildWhatsappChatUrl,
  formatDisplayWhatsappNumber,
} from "@/lib/whatsapp";

export const metadata: Metadata = { title: "About Masjid Academy" };
export const dynamic = "force-dynamic";

const values = [
  { number: "01", symbol: "۞", title: "Learn", copy: "Clear courses and useful resources help you build understanding one step at a time." },
  { number: "02", symbol: "◌", title: "Teach", copy: "Thoughtful tutors bring care, context, and a human connection to learning." },
  { number: "03", symbol: "✳", title: "Grow", copy: "A steady learning path makes it easier to revisit ideas and keep moving forward." },
];

export default async function AboutPage() {
  const officialWhatsapp = await getOfficialWhatsappNumber();
  const displayPhone = formatDisplayWhatsappNumber(officialWhatsapp);
  const telHref = buildTelHref(officialWhatsapp);
  const whatsappUrl = buildWhatsappChatUrl(
    officialWhatsapp,
    "Assalamu Alaikum Masjid Academy, I would like to know more about joining a course.",
  );

  return (
    <EditorialPage className="about-page" eyebrow="About Masjid Academy" title={<>Knowledge with purpose. <em>Growth for life.</em></>}>
      <p className="editorial-lede about-lede">Masjid Academy is a welcoming place to learn, teach, guide, and grow—online and wherever your day takes you.</p>
      <div className="about-values">
        {values.map((value) => (
          <article className="about-value-card" key={value.number}>
            <div className="about-value-top"><span>{value.number}</span><span className="about-value-symbol" aria-hidden="true">{value.symbol}</span></div>
            <h2>{value.title}</h2>
            <p>{value.copy}</p>
          </article>
        ))}
      </div>
      <div className="about-cta">
        <div>
          <span className="eyebrow">Teach · Touch · Transform</span>
          <h2>Find your next step.</h2>
          <p>Explore the course library or speak directly with our admissions desk at <a className="about-inline-phone" href={telHref}>{displayPhone}</a>.</p>
        </div>
        <div className="about-cta-actions">
          <a className="button button-outline" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
            WhatsApp · {displayPhone} <span aria-hidden="true">↗</span>
          </a>
          <Link className="button button-primary" href="/courses">Explore courses <span aria-hidden="true">↗</span></Link>
        </div>
      </div>
    </EditorialPage>
  );
}
