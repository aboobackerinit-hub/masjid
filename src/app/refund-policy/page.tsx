import type { Metadata } from "next";
import { EditorialPage } from "@/components/editorial-page";
import { getPublicLegalSettings } from "@/lib/legal";

export const metadata: Metadata = { title: "Refund policy" };
export const dynamic = "force-dynamic";

export default async function RefundPolicyPage() {
  const legal = await getPublicLegalSettings();
  if (legal.refundText) {
    return (
      <EditorialPage eyebrow="Refunds" title={<>Fair terms for every <em>learner.</em></>}>
        {legal.refundApprovedBy && <p className="portal-subtle-copy">Approved Reference: {legal.refundApprovedBy}</p>}
        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.8 }}>{legal.refundText}</div>
      </EditorialPage>
    );
  }

  return (
    <EditorialPage eyebrow="Refunds" title={<>Fair terms for every <em>learner.</em></>}>
      <div className="policy-draft">
        <strong>Draft for institutional review</strong>
        <p>This placeholder is not an approved refund policy. The academy must set and publish eligibility, deadlines, processing timelines, statutory rights, and support details before it accepts payments.</p>
      </div>
      <h2>Requesting a refund review</h2>
      <p>When paid enrollment is active, students can submit a refund request from their learning portal. A manager can review it and submit an approved full refund through the configured payment provider.</p>
    </EditorialPage>
  );
}
