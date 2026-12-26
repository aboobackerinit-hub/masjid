import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { ensureStudentId } from "@/lib/student-ids";
import { docRow } from "@/lib/finance";
import { transferStudentCourseAction, updateStudentProfileAction } from "@/app/portal/students/[uid]/actions";

export const dynamic = "force-dynamic";

function dateText(value: unknown, withTime = false) {
  const date = value && typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function"
    ? (value as { toDate: () => Date }).toDate()
    : value instanceof Date ? value : value ? new Date(String(value)) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(date);
}

export default async function StudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ uid: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const [{ uid }, query] = await Promise.all([params, searchParams]);
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const profileDoc = await db.collection("profiles").doc(uid).get();
  if (!profileDoc.exists) notFound();
  const profile = profileDoc.data() ?? {};
  if (String(profile.role ?? "") !== "student") notFound();

  const isAdminOrManager = identity.role === "super_admin" || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"));
  const canEdit = identity.role === "super_admin" || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"));
  const isSelf = identity.role === "student" && identity.uid === uid;
  const isAssignedMentor = identity.role === "mentor" && String(profile.mentorUid ?? "") === identity.uid;

  const enrollmentsSnap = await db.collection("enrollments").where("studentUid", "==", uid).get();
  const enrolledCourseIds = enrollmentsSnap.docs.map((d) => String(d.data().courseId ?? "")).filter(Boolean);
  const assignedTutorUid = String(profile.tutorUid ?? "");

  let isAuthorizedTutor = false;
  if (identity.role === "tutor") {
    if (assignedTutorUid === identity.uid) {
      isAuthorizedTutor = true;
    } else if (enrolledCourseIds.length > 0) {
      const courseSnaps = await Promise.all(enrolledCourseIds.map((id) => db.collection("courses").doc(id).get()));
      isAuthorizedTutor = courseSnaps.some((c) => c.exists && String(c.data()?.tutorUid ?? "") === identity.uid);
    }
  }

  if (!isAdminOrManager && !isSelf && !isAssignedMentor && !isAuthorizedTutor) {
    redirect("/portal");
  }

  const studentId = await ensureStudentId(uid) ?? String(profile.studentId ?? "Pending");
  const showSensitive = isAdminOrManager || isSelf;
  const showAdminOnly = isAdminOrManager;

  const [
    coursesSnap,
    tutorDoc,
    mentorDoc,
    liveClassesSnap,
    taqreerSnap,
    paymentsSnap,
    feeCollectionsSnap,
    progressSnap,
    examsSnap,
    certsSnap,
    auditSnap,
  ] = await Promise.all([
    db.collection("courses").limit(200).get(),
    assignedTutorUid ? db.collection("profiles").doc(assignedTutorUid).get() : Promise.resolve(null),
    profile.mentorUid ? db.collection("profiles").doc(String(profile.mentorUid)).get() : Promise.resolve(null),
    db.collection("liveClasses").limit(250).get(),
    db.collection("taqreerReports").where("studentUid", "==", uid).limit(100).get(),
    showSensitive ? db.collection("payments").where("studentUid", "==", uid).limit(100).get() : Promise.resolve(null),
    showSensitive ? db.collection("feeCollections").where("studentUid", "==", uid).limit(100).get() : Promise.resolve(null),
    db.collection("learningProgress").where("studentUid", "==", uid).limit(200).get(),
    db.collection("examAttempts").where("studentUid", "==", uid).limit(100).get(),
    db.collection("certificates").where("studentUid", "==", uid).limit(50).get(),
    showAdminOnly ? db.collection("auditLogs").where("targetId", "==", uid).limit(50).get() : Promise.resolve(null),
  ]);

  const courseById = new Map(coursesSnap.docs.map((d) => [d.id, d.data()]));
  const enrollments = enrollmentsSnap.docs.map((doc) => {
    const d = doc.data();
    const cId = String(d.courseId ?? "");
    const cData = courseById.get(cId);
    return {
      id: doc.id,
      courseId: cId,
      courseTitle: String(cData?.title ?? "Course"),
      state: String(d.state ?? "active"),
      enrolledAt: d.enrolledAt,
      transferredAt: d.transferredAt,
      transferReason: d.transferReason ? String(d.transferReason) : "",
      monthlyFeeAmount: typeof d.monthlyFeeAmount === "number" ? d.monthlyFeeAmount : null,
      feeCurrency: String(d.feeCurrency ?? "INR"),
      feeNote: String(d.feeNote ?? ""),
    };
  });

  const relevantLiveClasses = liveClassesSnap.docs
    .filter((d) => {
      const data = d.data();
      return String(data.firstStudentUid ?? "") === uid
        || String(data.studentUid ?? "") === uid
        || (data.courseId && enrolledCourseIds.includes(String(data.courseId)));
    })
    .slice(0, 40)
    .map((d) => ({
      id: d.id,
      title: String(d.data().title ?? "Live Class"),
      courseTitle: String(d.data().courseTitle ?? "Course"),
      tutorName: String(d.data().tutorName ?? "Tutor"),
      status: String(d.data().status ?? "live"),
      qualified: Boolean(d.data().attendanceQualified || d.data().remunerationRecorded),
      minutes: Math.floor(Number(d.data().tutorAccumulatedMs ?? 0) / 60000),
      startedAt: d.data().startedAt,
    }));

  const taqreers = taqreerSnap.docs.map(docRow);
  const completedLessonsCount = progressSnap.docs.filter((d) => d.data().completed === true).length;
  const activeCoursesCount = enrollments.filter((e) => e.state === "active").length;
  const completedCoursesCount = enrollments.filter((e) => e.state === "completed").length;

  const backHref = isAdminOrManager ? "/portal/students" : identity.role === "tutor" ? "/portal/teaching" : identity.role === "mentor" ? "/portal/mentoring" : "/portal";

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back</Link>
          <span className="eyebrow">Permanent Student Record · {studentId}</span>
        </div>

        <div className="portal-topline">
          <div className="portal-brandline">
            <span className="portal-avatar">{String(profile.displayName ?? "S").charAt(0).toUpperCase()}</span>
            <div>
              <span className="state-pill state-active" style={{ marginBottom: 6 }}>{studentId} · {String(profile.studentStatus ?? "active").toUpperCase()}</span>
              <h1>{String(profile.displayName ?? "Student")}</h1>
              <p className="portal-subtle-copy">
                Assigned Tutor: <strong>{tutorDoc?.exists ? `${String(tutorDoc.data()?.displayName ?? "Tutor")}${tutorDoc.data()?.matId ? ` (${tutorDoc.data()?.matId})` : ""}` : "Not assigned"}</strong>
                {mentorDoc?.exists ? ` · Mentor: ${String(mentorDoc.data()?.displayName ?? "Mentor")}` : ""}
              </p>
            </div>
          </div>
        </div>

        {query.saved && <p className="form-notice form-success" role="status">{query.saved === "transfer" ? "Student course transfer recorded and history preserved." : "Student profile updated."}</p>}
        {query.error && <p className="form-notice form-error" role="alert">Action could not be completed. Check fields and permissions.</p>}

        <div className="portal-stats">
          <article><span>Student ID</span><strong>{studentId}</strong></article>
          <article><span>Active courses</span><strong>{activeCoursesCount}</strong></article>
          <article><span>Completed courses</span><strong>{completedCoursesCount}</strong></article>
          <article><span>Completed lessons/books</span><strong>{completedLessonsCount}</strong></article>
          <article><span>Exams taken</span><strong>{examsSnap.size}</strong></article>
          <article><span>Certificates</span><strong>{certsSnap.size}</strong></article>
        </div>

        {canEdit && (
          <section className="manager-section" style={{ marginTop: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Personal, guardian &amp; contact details</span><h2>Edit student record</h2></div></div>
            <form action={updateStudentProfileAction} className="manager-announcement-form">
              <input type="hidden" name="studentUid" value={uid} />
              <div className="manager-form-grid">
                <label>Full Name<input name="displayName" required minLength={2} maxLength={100} defaultValue={String(profile.displayName ?? "")} /></label>
                <label>Account Status
                  <select name="studentStatus" defaultValue={String(profile.studentStatus ?? "active")}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <label>Student Phone<input name="phone" maxLength={32} defaultValue={String(profile.phone ?? "")} placeholder="+91…" /></label>
                <label>Student WhatsApp<input name="whatsapp" maxLength={32} defaultValue={String(profile.whatsapp ?? "")} placeholder="+91…" /></label>
                <label>Date of Birth<input name="dateOfBirth" type="date" defaultValue={String(profile.dateOfBirth ?? "")} /></label>
                <label>Gender
                  <select name="gender" defaultValue={String(profile.gender ?? "")}>
                    <option value="">Not specified</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </label>
                <label>City / Place<input name="city" maxLength={80} defaultValue={String(profile.city ?? "")} /></label>
                <label>Country<input name="country" maxLength={80} defaultValue={String(profile.country ?? "")} /></label>
                <label>Parent / Guardian Name<input name="guardianName" maxLength={100} defaultValue={String(profile.guardianName ?? "")} placeholder="Father / Mother / Guardian" /></label>
                <label>Relationship<input name="guardianRelation" maxLength={40} defaultValue={String(profile.guardianRelation ?? "")} placeholder="Father / Mother" /></label>
                <label>Guardian Contact Number<input name="guardianPhone" maxLength={32} defaultValue={String(profile.guardianPhone ?? "")} /></label>
                <label>Guardian Email<input name="guardianEmail" type="email" maxLength={160} defaultValue={String(profile.guardianEmail ?? "")} /></label>
                <label className="manager-form-wide">Administrative Notes (Staff Only)<textarea name="adminNotes" rows={2} maxLength={2000} defaultValue={String(profile.adminNotes ?? "")} placeholder="Internal onboarding, schedule or fee coordination notes" /></label>
              </div>
              <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Save Student Profile →</button>
            </form>
          </section>
        )}

        {!canEdit && showSensitive && (
          <section className="manager-section" style={{ marginTop: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Profile summary</span><h2>Personal &amp; Guardian Information</h2></div></div>
            <div className="manager-data-list">
              <article className="manager-data-row"><div><strong>Contact Details</strong><small>Email: {String(profile.email ?? "—")} · Phone: {String(profile.phone ?? "—")} · WhatsApp: {String(profile.whatsapp ?? "—")} · Location: {[profile.city, profile.country].filter(Boolean).join(", ") || "—"}</small></div></article>
              <article className="manager-data-row"><div><strong>Parent / Guardian</strong><small>{String(profile.guardianName ?? "Not provided")} {profile.guardianRelation ? `(${profile.guardianRelation})` : ""} · Phone: {String(profile.guardianPhone ?? "—")} · Email: {String(profile.guardianEmail ?? "—")}</small></div></article>
            </div>
          </section>
        )}

        <section className="manager-section" style={{ marginTop: 24 }}>
          <div className="manager-section-heading"><div><span className="eyebrow">Enrollments &amp; history</span><h2>Courses &amp; Course Transfer</h2></div></div>
          {canEdit && (
            <form action={transferStudentCourseAction} className="manager-announcement-form" style={{ marginBottom: 16 }}>
              <input type="hidden" name="studentUid" value={uid} />
              <div className="manager-form-grid">
                <label>Transfer From (optional)
                  <select name="fromEnrollmentId" defaultValue="">
                    <option value="">Direct new enrollment (keep existing)</option>
                    {enrollments.filter((e) => e.state === "active").map((e) => (
                      <option key={e.id} value={e.id}>{e.courseTitle}</option>
                    ))}
                  </select>
                </label>
                <label>Target Course
                  <select name="toCourseId" required defaultValue="">
                    <option value="" disabled>Choose destination course</option>
                    {coursesSnap.docs.map((c) => (
                      <option key={c.id} value={c.id}>{String(c.data().title ?? "Course")}</option>
                    ))}
                  </select>
                </label>
                <label className="manager-form-wide">Reason / Note<input name="transferReason" maxLength={300} placeholder="Level upgrade / parent timing change" /></label>
              </div>
              <button className="button button-outline" type="submit" style={{ marginTop: 10 }}>Transfer / Enroll Course →</button>
            </form>
          )}
          <div className="manager-data-list">
            {enrollments.length ? enrollments.map((item) => (
              <article className="manager-data-row" key={item.id}>
                <div>
                  <strong>{item.courseTitle}</strong>
                  <small>
                    Joined {dateText(item.enrolledAt)}
                    {showSensitive && item.monthlyFeeAmount !== null ? ` · Fee: ${item.monthlyFeeAmount} ${item.feeCurrency}` : ""}
                    {item.transferReason ? ` · Transfer note: ${item.transferReason}` : ""}
                  </small>
                </div>
                <span className={"state-pill state-" + (item.state === "active" ? "active" : item.state === "completed" ? "active" : "pending")}>{item.state}</span>
              </article>
            )) : <p className="portal-subtle-copy">No course enrollments recorded yet.</p>}
          </div>
        </section>

        <section className="manager-section" style={{ marginTop: 24 }}>
          <div className="manager-section-heading"><div><span className="eyebrow">Academic records</span><h2>Attendance &amp; Taqreer History</h2></div></div>
          <div className="manager-data-list">
            {relevantLiveClasses.map((lc) => (
              <article className="manager-data-row" key={lc.id}>
                <div><strong>{lc.title}</strong><small>{lc.courseTitle} · Tutor: {lc.tutorName} · {lc.minutes} min verified · {dateText(lc.startedAt, true)}</small></div>
                <span className={"state-pill " + (lc.qualified ? "state-active" : "state-pending")}>{lc.qualified ? "Attendance Qualified" : lc.status}</span>
              </article>
            ))}
            {taqreers.map((t) => (
              <article className="manager-data-row" key={t.id}>
                <div><strong>Taqreer · {String(t.courseTitle ?? "Course")}</strong><small>Tutor: {String(t.tutorName ?? "Tutor")} · Portions: {String(t.portionsCovered ?? "—")} · {dateText(t.createdAt, true)}</small></div>
                <span className="state-pill state-active">{String(t.attendance ?? "Present")}</span>
              </article>
            ))}
            {!relevantLiveClasses.length && !taqreers.length && <p className="portal-subtle-copy">No attendance or Taqreer records yet.</p>}
          </div>
        </section>

        <section className="manager-section" style={{ marginTop: 24 }}>
          <div className="manager-section-heading"><div><span className="eyebrow">Assessments &amp; credentials</span><h2>Exams &amp; Certificates</h2></div></div>
          <div className="manager-data-list">
            {examsSnap.docs.map((doc) => {
              const ex = doc.data();
              return (
                <article className="manager-data-row" key={doc.id}>
                  <div><strong>{String(ex.examTitle ?? "Exam")}</strong><small>Score: {Number(ex.score ?? 0)} / {Number(ex.totalQuestions ?? 0)} ({Number(ex.percentage ?? 0)}%) · Submitted {dateText(ex.submittedAt, true)}</small></div>
                  <span className={"state-pill " + (Number(ex.percentage ?? 0) >= 50 ? "state-active" : "state-pending")}>{Number(ex.percentage ?? 0)}%</span>
                </article>
              );
            })}
            {certsSnap.docs.map((doc) => {
              const cert = doc.data();
              return (
                <article className="manager-data-row" key={doc.id}>
                  <div><strong>Certificate · {String(cert.courseTitle ?? "Course")}</strong><small>ID: {String(cert.certificateId ?? doc.id)} · Issued {dateText(cert.issuedAt)}</small></div>
                  <Link className="button button-outline" href={`/verify/${encodeURIComponent(String(cert.certificateId ?? doc.id))}`}>Verify ↗</Link>
                </article>
              );
            })}
            {!examsSnap.size && !certsSnap.size && <p className="portal-subtle-copy">No examination results or certificates yet.</p>}
          </div>
        </section>

        {showSensitive && (
          <section className="manager-section" style={{ marginTop: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Fee ledger</span><h2>Payment History</h2></div></div>
            <div className="manager-data-list">
              {(paymentsSnap?.docs ?? []).map((doc) => {
                const p = doc.data();
                return (
                  <article className="manager-data-row" key={doc.id}>
                    <div><strong>Online Payment · ₹{Number(p.amountInr ?? 0)}</strong><small>Course: {String(courseById.get(String(p.courseId ?? ""))?.title ?? "Course")} · {dateText(p.paidAt ?? p.createdAt, true)}</small></div>
                    <span className="state-pill state-active">{String(p.state ?? "paid")}</span>
                  </article>
                );
              })}
              {(feeCollectionsSnap?.docs ?? []).map((doc) => {
                const f = doc.data();
                return (
                  <article className="manager-data-row" key={doc.id}>
                    <div><strong>{String(f.billingMonth ?? "Monthly Fee")} · ₹{Number(f.amountInr ?? 0)}</strong><small>{String(f.courseTitle ?? "Course")} · {String(f.method ?? "Direct")} · {dateText(f.collectedAt ?? f.createdAt)}</small></div>
                    <span className={"state-pill " + (f.status === "paid" ? "state-active" : "state-pending")}>{String(f.status ?? "paid")}</span>
                  </article>
                );
              })}
              {!(paymentsSnap?.size) && !(feeCollectionsSnap?.size) && <p className="portal-subtle-copy">No fee transactions recorded yet.</p>}
            </div>
          </section>
        )}

        {showAdminOnly && (auditSnap?.size ?? 0) > 0 && (
          <section className="manager-section" style={{ marginTop: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Audit history</span><h2>Administrative Log</h2></div></div>
            <div className="manager-data-list">
              {auditSnap?.docs.map((doc) => {
                const log = doc.data();
                return (
                  <article className="manager-data-row" key={doc.id}>
                    <div><strong>{String(log.action ?? "event")}</strong><small>Actor UID: {String(log.actorUid ?? "—")} · {dateText(log.createdAt, true)}</small></div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
