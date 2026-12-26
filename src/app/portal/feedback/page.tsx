import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { docRow, toMillis } from "@/lib/finance";
import { reviewStudentFeedbackAction, submitStudentFeedbackAction } from "@/app/portal/feedback/actions";

export const dynamic = "force-dynamic";

const CATEGORIES = ["Course quality", "Tutor teaching", "Learning materials", "Technical experience", "Overall satisfaction"];

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const canReview = identity.role === "super_admin" || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"));
  if (!canReview && identity.role !== "student") {
    redirect("/portal");
  }

  const { db } = getFirebaseAdmin();
  const [feedbackSnap, enrollmentsSnap, coursesSnap] = await Promise.all([
    identity.role === "student"
      ? db.collection("feedback").where("studentUid", "==", identity.uid).limit(200).get()
      : db.collection("feedback").limit(1000).get(),
    identity.role === "student"
      ? db.collection("enrollments").where("studentUid", "==", identity.uid).get()
      : Promise.resolve(null),
    db.collection("courses").limit(500).get(),
  ]);

  const courseMap = new Map(coursesSnap.docs.map((d) => [d.id, String(d.data().title ?? "Course")]));
  const enrolledCourses = (enrollmentsSnap?.docs ?? [])
    .filter((d) => d.data().state === "active")
    .map((d) => ({ id: String(d.data().courseId ?? ""), title: courseMap.get(String(d.data().courseId ?? "")) ?? "Course" }));

  const feedbackList = feedbackSnap.docs
    .map(docRow)
    .sort((a, b) => (toMillis(b.createdAt) ?? 0) - (toMillis(a.createdAt) ?? 0));

  const backHref = identity.role === "super_admin" ? "/portal/admin" : identity.role === "manager" ? "/portal/manager" : "/portal";

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Private Student &amp; Guardian Feedback</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Quality &amp; Care</span>
            <h1>Feedback &amp; Reviews</h1>
            <p className="portal-subtle-copy">Private academic feedback reviewed only by Masjid Academy administrators.</p>
          </div>
        </div>

        {params.saved && <p className="form-notice form-success" role="status">Feedback saved.</p>}
        {params.error && <p className="form-notice form-error" role="alert">Check feedback fields and try again.</p>}

        {identity.role === "student" && (
          <section className="manager-section" style={{ marginBottom: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Share privately</span><h2>Submit Feedback</h2></div></div>
            <form action={submitStudentFeedbackAction} className="manager-announcement-form">
              <div className="manager-form-grid">
                <label>Feedback Area
                  <select name="category" defaultValue="Overall satisfaction">
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>Rating
                  <select name="rating" defaultValue="5">
                    <option value="5">5 / 5 — Excellent</option>
                    <option value="4">4 / 5 — Very Good</option>
                    <option value="3">3 / 5 — Satisfactory</option>
                    <option value="2">2 / 5 — Needs Improvement</option>
                    <option value="1">1 / 5 — Poor</option>
                  </select>
                </label>
                <label>Course (optional)
                  <select name="courseId" defaultValue="">
                    <option value="">General / All Courses</option>
                    {enrolledCourses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select>
                </label>
                <label className="manager-form-wide">Your Feedback<textarea name="comment" rows={3} required minLength={4} maxLength={2000} placeholder="Share your experience with the course, tutor, materials, or platform." /></label>
              </div>
              <div className="manager-form-options">
                <label><input type="checkbox" name="submittedAsGuardian" /> Submitted by Parent / Guardian</label>
              </div>
              <button className="button button-primary" type="submit">Submit Private Feedback →</button>
            </form>
          </section>
        )}

        <div className="manager-data-list">
          {feedbackList.length ? feedbackList.map((fb) => (
            <article className="manager-refund-card" key={fb.id}>
              <div className="manager-refund-head">
                <div>
                  <span className="state-pill state-active">{Number(fb.rating ?? 5)} / 5 ★ · {String(fb.category ?? "Feedback")}</span>
                  <h3>{canReview ? `${String(fb.studentId ?? "")} ${String(fb.studentName ?? "Student")}` : String(fb.category ?? "Feedback")}</h3>
                  <p>
                    {fb.courseTitle ? `Course: ${String(fb.courseTitle)} · ` : ""}
                    {fb.tutorName ? `Tutor: ${String(fb.tutorName)} · ` : ""}
                    {fb.submittedAsGuardian ? "Submitted by Guardian · " : ""}
                    Status: <strong>{String(fb.status ?? "Submitted")}</strong>
                  </p>
                </div>
              </div>
              <p className="manager-refund-reason">{String(fb.comment ?? "")}</p>
              {fb.internalNote && canReview && <p className="portal-subtle-copy">Admin note: {String(fb.internalNote)}</p>}
              {canReview && (
                <form action={reviewStudentFeedbackAction} className="manager-inline-action" style={{ marginTop: 10 }}>
                  <input type="hidden" name="feedbackId" value={fb.id} />
                  <select name="status" defaultValue={String(fb.status ?? "Submitted")}>
                    <option value="Submitted">Submitted</option>
                    <option value="Reviewed">Reviewed</option>
                    <option value="Action Taken">Action Taken</option>
                    <option value="Closed">Closed</option>
                  </select>
                  <input name="internalNote" defaultValue={String(fb.internalNote ?? "")} maxLength={600} placeholder="Internal follow-up note" style={{ minWidth: 220 }} />
                  <button className="button button-outline" type="submit">Update Status</button>
                </form>
              )}
            </article>
          )) : <div className="empty-catalog"><div className="empty-symbol">✧</div><div><h3>No feedback entries yet</h3><p>Private ratings &amp; feedback will appear here.</p></div></div>}
        </div>
      </div>
    </section>
  );
}
