import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { getPublicLegalSettings, getTutorAgreementConfigRaw } from "@/lib/legal";
import { docRow, toMillis } from "@/lib/finance";
import { savePublicPoliciesAction, saveTutorAgreementConfigAction } from "@/app/portal/admin/legal/actions";

export const dynamic = "force-dynamic";

export default async function AdminLegalPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const { db } = getFirebaseAdmin();
  const [legal, agreement, acceptancesSnap] = await Promise.all([
    getPublicLegalSettings(),
    getTutorAgreementConfigRaw(),
    db.collection("tutorAgreements").limit(200).get(),
  ]);

  const acceptances = acceptancesSnap.docs
    .map(docRow)
    .sort((a, b) => (toMillis(b.acceptedAt) ?? 0) - (toMillis(a.acceptedAt) ?? 0));

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href="/portal/admin">← Super Admin overview</Link>
          <span className="eyebrow">Advocate-Approved Policies &amp; Tutor Agreement</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Governance &amp; Legal Records</span>
            <h1>Legal Policies &amp; Tutor Agreement</h1>
            <p className="portal-subtle-copy">
              Publish only advocate-approved Privacy Policy, Terms &amp; Conditions, Refund Policy, and versioned Tutor Agreement text. Blank policies remain marked as drafts.
            </p>
          </div>
        </div>

        {params.saved && <p className="form-notice form-success" role="status">Legal configuration updated and logged.</p>}
        {params.error && <p className="form-notice form-error" role="alert">Please provide full advocate-approved text before activating an agreement.</p>}

        <section className="manager-section" style={{ marginTop: 22 }}>
          <div className="manager-section-heading">
            <div><span className="eyebrow">Public Website Policies</span><h2>Privacy, Terms &amp; Refund Policy</h2></div>
            <p>Footer links (`/privacy`, `/terms`, `/refund-policy`) render approved text entered below.</p>
          </div>
          <form action={savePublicPoliciesAction} className="manager-announcement-form">
            <div className="manager-form-grid">
              <label className="manager-form-wide">Advocate-Approved Privacy Policy (blank keeps Draft notice)
                <textarea name="privacyText" rows={4} maxLength={20000} defaultValue={legal.privacyText} placeholder="Paste final advocate-approved Privacy Policy…" />
              </label>
              <label className="manager-form-wide">Privacy Approved Reference<input name="privacyApprovedBy" maxLength={120} defaultValue={legal.privacyApprovedBy} placeholder="e.g. Reviewed by Academy Legal Counsel" /></label>

              <label className="manager-form-wide">Advocate-Approved Terms &amp; Conditions (blank keeps Draft notice)
                <textarea name="termsText" rows={4} maxLength={20000} defaultValue={legal.termsText} placeholder="Paste final advocate-approved Terms &amp; Conditions…" />
              </label>
              <label className="manager-form-wide">Terms Approved Reference<input name="termsApprovedBy" maxLength={120} defaultValue={legal.termsApprovedBy} /></label>

              <label className="manager-form-wide">Advocate-Approved Refund Policy (blank keeps Draft notice)
                <textarea name="refundText" rows={4} maxLength={20000} defaultValue={legal.refundText} placeholder="Paste final advocate-approved Refund Policy…" />
              </label>
              <label className="manager-form-wide">Refund Approved Reference<input name="refundApprovedBy" maxLength={120} defaultValue={legal.refundApprovedBy} /></label>
            </div>
            <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Save Public Policies →</button>
          </form>
        </section>

        <section className="manager-section" style={{ marginTop: 28 }}>
          <div className="manager-section-heading">
            <div><span className="eyebrow">Separate Onboarding Contract</span><h2>Versioned Tutor Agreement</h2></div>
            <p>
              Covers Confidentiality, Student Data Protection, Child Safety, Tutor Responsibilities, Academy-Owned Courses, Authorized Channels, Non-Solicitation (subject to law), and Termination. Prior accepted versions are always preserved.
            </p>
          </div>
          <form action={saveTutorAgreementConfigAction} className="manager-announcement-form">
            <div className="manager-form-grid">
              <label>Version Code<input name="version" required maxLength={32} defaultValue={agreement.version} placeholder="v1.0" /></label>
              <label>Agreement Title<input name="title" required maxLength={160} defaultValue={agreement.title} /></label>
              <label className="manager-form-wide">Approved Counsel / Date Reference<input name="approvedBy" maxLength={120} defaultValue={agreement.approvedBy} placeholder="Advocate approval reference" /></label>
              <label className="manager-form-wide">Final Tutor Agreement Text
                <textarea name="body" rows={8} maxLength={25000} defaultValue={agreement.body} placeholder="Paste the Academy advocate's final Tutor Agreement covering confidentiality, child safety, academy course ownership, non-solicitation, and authorized communication..." />
              </label>
            </div>
            <div className="manager-form-options">
              <label><input type="checkbox" name="isActive" defaultChecked={agreement.isActive} /> Require explicit tutor acceptance for this active version</label>
            </div>
            <button className="button button-primary" type="submit">Save Tutor Agreement Version →</button>
          </form>

          <div className="manager-section-heading" style={{ marginTop: 24 }}>
            <div><span className="eyebrow">Immutable records</span><h3>Tutor Acceptance Log ({acceptances.length})</h3></div>
          </div>
          <div className="manager-data-list">
            {acceptances.length ? acceptances.map((a) => (
              <article className="manager-data-row" key={a.id}>
                <div>
                  <strong>{String(a.tutorName ?? "Tutor")} {a.matId ? `(${String(a.matId)})` : ""} · Version {String(a.agreementVersion ?? "v1.0")}</strong>
                  <small>Tutor UID: {String(a.tutorUid ?? "—")} · Status: {String(a.status ?? "accepted")}</small>
                </div>
                <span className="state-pill state-active">{String(a.status ?? "accepted")}</span>
              </article>
            )) : <p className="portal-subtle-copy">No tutor agreement acceptances recorded yet.</p>}
          </div>
        </section>
      </div>
    </section>
  );
}
