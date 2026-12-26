import type { Metadata } from "next";
import { EditorialPage } from "@/components/editorial-page";
import { getPublicLegalSettings } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy policy" };
export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
  const legal = await getPublicLegalSettings();
  if (legal.privacyText) {
    return (
      <EditorialPage eyebrow="Privacy" title={<>Your learning deserves <em>care.</em></>}>
        {legal.privacyApprovedBy && <p className="portal-subtle-copy">Approved Reference: {legal.privacyApprovedBy}</p>}
        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.8 }}>{legal.privacyText}</div>
      </EditorialPage>
    );
  }

  return (
    <EditorialPage eyebrow="Privacy" title={<>Your learning deserves <em>care.</em></>}>
      <div className="policy-draft">
        <strong>Draft for institutional review</strong>
        <p>This page is a project placeholder, not an approved privacy policy. The academy must publish reviewed terms describing its legal entity, data controller, purposes, retention periods, vendors, user rights, and contact route before collecting real student data.</p>
      </div>
      <h2>Information handled by the platform</h2>
      <p>When enabled, the service uses account details to authenticate students and associate them with courses and learning progress. Database access is restricted by account identity and role.</p>
      <h2>Questions and requests</h2>
      <p>Use the verified support contact published on the <a href="/contact">contact page</a>.</p>
    </EditorialPage>
  );
}
