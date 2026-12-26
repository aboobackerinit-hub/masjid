import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { docRow } from "@/lib/finance";
import {
  issueCertificateAction,
  markEnrollmentCompletedAction,
  toggleCertificateStatusAction,
} from "@/app/portal/certificates/actions";

export const dynamic = "force-dynamic";

export default async function CertificatesHubPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const isAuthority = identity.role === "super_admin"
    || (identity.role === "manager" && (hasWorkspacePermission(identity, "enrollments.manage") || hasWorkspacePermission(identity, "courses.approve")));
  const canMarkCompleted = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"));

  const { db } = getFirebaseAdmin();
  const [certsSnap, enrollmentsSnap, profilesSnap, coursesSnap] = await Promise.all([
    identity.role === "student"
      ? db.collection("certificates").where("studentUid", "==", identity.uid).get()
      : db.collection("certificates").limit(1500).get(),
    isAuthority ? db.collection("enrollments").limit(2500).get() : Promise.resolve(null),
    isAuthority ? db.collection("profiles").where("role", "==", "student").limit(2000).get() : Promise.resolve(null),
    isAuthority ? db.collection("courses").limit(500).get() : Promise.resolve(null),
  ]);

  const studentMap = new Map((profilesSnap?.docs ?? []).map((d) => [d.id, d.data()]));
  const courseMap = new Map((coursesSnap?.docs ?? []).map((d) => [d.id, d.data()]));
  const allEnrollments = (enrollmentsSnap?.docs ?? []).map((d) => ({ id: d.id, ...d.data() }) as { id: string; [key: string]: unknown });
  const completedEnrollments = allEnrollments.filter((e) => e.state === "completed");
  const activeEnrollments = allEnrollments.filter((e) => e.state === "active");

  const backHref = identity.role === "super_admin"
    ? "/portal/admin"
    : identity.role === "manager"
      ? "/portal/manager"
      : identity.role === "mentor"
        ? "/portal/mentoring"
        : identity.role === "tutor"
          ? "/portal/teaching"
          : "/portal";

  const certs = certsSnap.docs.map(docRow);
  const activeCertKeys = new Set(
    certs.filter((c) => c.status !== "revoked").map((c) => `${String(c.studentUid ?? "")}_${String(c.courseId ?? "")}`),
  );
  const formatEnrollmentLabel = (e: { id: string; [key: string]: unknown }) => {
    const sUid = String(e.studentUid ?? "");
    const cId = String(e.courseId ?? "");
    const s = studentMap.get(sUid);
    const c = courseMap.get(cId);
    const alreadyIssued = activeCertKeys.has(`${sUid}_${cId}`);
    return `${s?.studentId ? String(s.studentId) + " · " : ""}${String(s?.displayName ?? "Student")} — ${String(c?.title ?? "Course")}${alreadyIssued ? " (Certificate issued)" : ""}`;
  };

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Digital Certificates &amp; QR Verification</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Credentials</span>
            <h1>Certificates</h1>
            <p className="portal-subtle-copy">Official Masjid Academy completion certificates with permanent Student IDs and QR verification.</p>
          </div>
        </div>

        {params.saved && (
          <p className="form-notice form-success" role="status">
            {params.saved === "completed"
              ? "Student enrollment marked Completed. Select the student below to generate their certificate & QR code."
              : "Certificate registry updated."}
          </p>
        )}
        {params.error && (
          <p className="form-notice form-error" role="alert">
            {params.error === "not-completed"
              ? "Certificate cannot be issued until the student's enrollment state is marked Completed."
              : params.error === "duplicate"
                ? "An active certificate already exists for this student and course."
                : params.error === "requirements"
                  ? "Select a Completed student enrollment and check the approval confirmation box before submitting."
                  : "Verify completion & approval requirements before issuing a certificate."}
          </p>
        )}

        {isAuthority && (
          <section className="manager-section" style={{ marginBottom: 24 }}>
            <div className="manager-section-heading">
              <div><span className="eyebrow">Approved issuance</span><h2>Issue Course Completion Certificate</h2></div>
              <p>Only enrollments marked <strong>Completed</strong> can receive an approved certificate.</p>
            </div>

            {canMarkCompleted && activeEnrollments.length > 0 && (
              <details
                className="manager-create-course"
                open={completedEnrollments.length === 0}
                style={{ marginBottom: 18 }}
              >
                <summary>
                  <span className="manager-create-icon">✓</span>
                  <span>
                    <strong>
                      {completedEnrollments.length === 0
                        ? "Step 1: Mark a student enrollment Completed first"
                        : "Step 1 (Optional): Mark another active student as Completed"}
                    </strong>
                    <small>
                      {completedEnrollments.length === 0
                        ? `${activeEnrollments.length} active student enrollment(s) found — mark a course Completed here or in Manager -> Students before generating a certificate.`
                        : `${completedEnrollments.length} completed · ${activeEnrollments.length} active enrollment(s) available to mark Completed.`}
                    </small>
                  </span>
                  <span className="manager-disclosure">Mark completed <span aria-hidden="true">⌄</span></span>
                </summary>
                <form action={markEnrollmentCompletedAction} className="manager-editor-form">
                  <div className="manager-form-grid">
                    <label className="manager-form-wide">
                      Active Student Enrollment *
                      <select name="enrollmentId" required defaultValue="">
                        <option value="" disabled>Select active student + course to mark Completed</option>
                        {activeEnrollments.map((e) => (
                          <option key={e.id} value={e.id}>{formatEnrollmentLabel(e)}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="manager-inline-action" style={{ marginTop: 12 }}>
                    <button className="button button-primary" type="submit">Mark Enrollment Completed ✓</button>
                    <Link className="button button-outline" href="/portal/manager?tab=enrollments">Open Manager → Students</Link>
                  </div>
                </form>
              </details>
            )}

            {completedEnrollments.length === 0 && (!canMarkCompleted || activeEnrollments.length === 0) && (
              <p className="form-notice" style={{ marginBottom: 16, background: "#f4faf6", border: "1px solid #cfe0d3", color: "#123b28", fontSize: 13 }}>
                No enrollments are marked <strong>Completed</strong> yet. Go to{" "}
                <Link href="/portal/manager?tab=enrollments" style={{ textDecoration: "underline", fontWeight: 700 }}>
                  Manager → Students
                </Link>{" "}
                and change a student&apos;s status from <strong>Active</strong> to <strong>Completed</strong> first.
              </p>
            )}

            <form action={issueCertificateAction} className="manager-announcement-form">
              <div className="manager-form-grid">
                <label className="manager-form-wide">
                  Completed Student Enrollment (Student &amp; Course) *
                  <select name="enrollmentId" required defaultValue="">
                    <option value="" disabled>
                      {completedEnrollments.length
                        ? "Select student with completed course"
                        : "No completed enrollments found — mark a course Completed above first"}
                    </option>
                    {completedEnrollments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {formatEnrollmentLabel(e)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>Completion Date<input name="completionDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
                <label>Signatory / Designation<input name="issuerDesignation" defaultValue="Principal & Academic Board · Masjid Academy" maxLength={120} required /></label>
              </div>
              <div className="manager-form-options">
                <label><input type="checkbox" name="approvalConfirmed" required /> I confirm academic completion &amp; staff approval requirements are satisfied.</label>
              </div>
              <button className="button button-primary" type="submit" disabled={completedEnrollments.length === 0}>
                Generate Certificate &amp; QR →
              </button>
            </form>
          </section>
        )}

        <div className="manager-data-list">
          {certs.length ? certs.map((c) => (
            <article className="manager-data-row" key={c.id}>
              <div>
                <strong>{String(c.certificateId ?? c.id)} · {String(c.courseTitle ?? "Course")}</strong>
                <small>{String(c.studentId ?? "")} {String(c.studentName ?? "Student")} · Completed {String(c.completionDate ?? "—")}</small>
              </div>
              <div className="manager-inline-action">
                <span className={"state-pill " + (c.status === "revoked" ? "state-rejected" : "state-active")}>{String(c.status ?? "active")}</span>
                <Link className="button button-primary" href={`/portal/certificates/${encodeURIComponent(String(c.certificateId ?? c.id))}`}>Open Certificate ↗</Link>
                <Link className="button button-outline" href={`/verify/${encodeURIComponent(String(c.certificateId ?? c.id))}`}>Public Verify ↗</Link>
                {isAuthority && (
                  <form action={toggleCertificateStatusAction}>
                    <input type="hidden" name="certificateId" value={String(c.certificateId ?? c.id)} />
                    <input type="hidden" name="nextStatus" value={c.status === "revoked" ? "active" : "revoked"} />
                    <button className="button button-outline" type="submit">{c.status === "revoked" ? "Restore" : "Revoke"}</button>
                  </form>
                )}
              </div>
            </article>
          )) : <div className="empty-catalog"><div className="empty-symbol">۞</div><div><h3>No certificates issued yet</h3><p>Approved completion certificates with QR verification will appear here.</p></div></div>}
        </div>
      </div>
    </section>
  );
}
