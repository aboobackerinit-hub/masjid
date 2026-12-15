import type { Metadata } from "next";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "Refund policy" };

export default function RefundPolicyPage() {
  return <EditorialPage eyebrow="Refunds" title={<>Fair terms for every <em>learner.</em></>}><div className="policy-draft"><strong>Draft for institutional review</strong><p>This placeholder is not an approved refund policy. The academy must set and publish eligibility, deadlines, processing timelines, statutory rights, and support details before it accepts payments.</p></div><h2>Requesting a refund review</h2><p>When paid enrollment is active, students can submit a refund request from their learning portal. A manager can review it and submit an approved full refund through the configured payment provider. Provider confirmation controls when course access is withdrawn. Publish institution-approved refund terms before enabling paid enrollment.</p></EditorialPage>;
}
