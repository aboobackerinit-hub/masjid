import type { Metadata } from "next";
import Link from "next/link";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

export const metadata: Metadata = { title: "Verify Certificate" };
export const dynamic = "force-dynamic";

export default async function PublicCertificateVerifyPage({
  params,
}: {
  params: Promise<{ certificateId: string }>;
}) {
  const { certificateId } = await params;

  if (!isFirebaseAdminConfigured()) {
    return (
      <section className="section">
        <div className="shell status-panel">
          <span className="eyebrow">Certificate Verification</span>
          <h1>Verification service unavailable</h1>
          <p>Check back shortly or contact Masjid Academy.</p>
        </div>
      </section>
    );
  }

  const cleanId = decodeURIComponent(certificateId).trim();
  const { db } = getFirebaseAdmin();
  const snap = /^[A-Za-z0-9_-]{4,64}$/.test(cleanId)
    ? await db.collection("certificates").doc(cleanId).get()
    : null;

  const exists = Boolean(snap?.exists);
  const data = exists ? (snap!.data() ?? {}) : null;
  const isRevoked = data?.status === "revoked";

  // Display ONLY public-approved verification attributes (no email, phone, grades, or guardian details).
  return (
    <section className="section">
      <div className="shell manager-shell" style={{ maxWidth: 680 }}>
        <div className="status-panel" style={{ textAlign: "left" }}>
          <span className="eyebrow">Masjid Academy · Public Registry</span>
          <h1>
            {!exists
              ? "Certificate Not Found"
              : isRevoked
                ? "Certificate Revoked"
                : "Verified Authentic Certificate"}
          </h1>

          {exists && data ? (
            <div className="manager-data-list" style={{ marginTop: 18 }}>
              <article className="manager-data-row">
                <div><strong>Status</strong></div>
                <span className={"state-pill " + (isRevoked ? "state-rejected" : "state-active")}>
                  {isRevoked ? "REVOKED" : "VALID & VERIFIED"}
                </span>
              </article>
              <article className="manager-data-row"><div><strong>Student Name</strong></div><span>{String(data.studentName ?? "Student")}</span></article>
              <article className="manager-data-row"><div><strong>Permanent Student ID</strong></div><span>{String(data.studentId ?? "—")}</span></article>
              <article className="manager-data-row"><div><strong>Course Completed</strong></div><span>{String(data.courseTitle ?? "Academy Course")}</span></article>
              <article className="manager-data-row"><div><strong>Completion Date</strong></div><span>{String(data.completionDate ?? "—")}</span></article>
              <article className="manager-data-row"><div><strong>Certificate ID</strong></div><span>{String(data.certificateId ?? cleanId)}</span></article>
              <article className="manager-data-row"><div><strong>Issuing Authority</strong></div><span>{String(data.issuerDesignation ?? "Masjid Academy")}</span></article>
            </div>
          ) : (
            <p>No active certificate matches ID <code>{cleanId}</code>. Confirm the ID on the document or contact Masjid Academy.</p>
          )}

          <div style={{ marginTop: 22 }}>
            <Link className="button button-primary" href="/">Return to Masjid Academy →</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
