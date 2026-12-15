import type { Metadata } from "next";
import Link from "next/link";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "About Masjid Academy" };

const values = [
  { number: "01", symbol: "۞", title: "Learn", copy: "Clear courses and useful resources help you build understanding one step at a time." },
  { number: "02", symbol: "◌", title: "Teach", copy: "Thoughtful tutors bring care, context, and a human connection to learning." },
  { number: "03", symbol: "✳", title: "Grow", copy: "A steady learning path makes it easier to revisit ideas and keep moving forward." },
];

export default function AboutPage() {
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
        <div><span className="eyebrow">Learn · Teach · Guide · Grow</span><h2>Find your next step.</h2><p>Explore the course library and see what is available today.</p></div>
        <Link className="button button-primary" href="/courses">Explore courses <span aria-hidden="true">↗</span></Link>
      </div>
    </EditorialPage>
  );
}
