import type { Metadata } from "next";
import { EditorialPage } from "@/components/editorial-page";
import { getPublicLegalSettings } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms and conditions" };
export const dynamic = "force-dynamic";

export default async function TermsPage() {
  const legal = await getPublicLegalSettings();
  if (legal.termsText) {
    return (
      <EditorialPage eyebrow="Terms" title={<>A clear path for <em>everyone.</em></>}>
        {legal.termsApprovedBy && <p className="portal-subtle-copy">Approved Reference: {legal.termsApprovedBy}</p>}
        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.8 }}>{legal.termsText}</div>
      </EditorialPage>
    );
  }

  return (
    <EditorialPage eyebrow="Terms" title={<>A clear path for <em>everyone.</em></>}>
      <div className="policy-draft">
        <strong>Draft for institutional review</strong>
        <p>This project placeholder is not a binding agreement. The academy must publish reviewed terms identifying the provider, eligibility, acceptable use, content rights, service availability, dispute process, and governing law before launch.</p>
      </div>
      <h2>Learning accounts</h2>
      <p>Students are responsible for keeping their sign-in details private and for using the service respectfully. Staff access is approved separately by academy administrators.</p>
      <h2>Courses and access</h2>
      <p>Course availability, duration, assessment, and any payment terms are shown on each course page or shared via official Masjid Academy admissions.</p>
    </EditorialPage>
  );
}
