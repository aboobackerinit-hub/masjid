import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { docRow, toMillis } from "@/lib/finance";
import { ManualAttendanceForm } from "@/components/manual-attendance-form";
import {
  cancelScheduleAction,
  correctLiveAttendanceAction,
  createClassScheduleAction,
  requestRescheduleAction,
  reviewRescheduleAction,
} from "@/app/portal/schedules/actions";

export const dynamic = "force-dynamic";

function dateText(value: unknown) {
  const ms = toMillis(value);
  if (ms === null) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
}

export default async function SchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const isStaffScheduler = identity.role === "super_admin"
    || identity.role === "mentor"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "announcements.manage"));
  const isManagerOrAdmin = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"));

  const { db } = getFirebaseAdmin();
  const [schedulesSnap, liveClassesSnap, coursesSnap, profilesSnap, settingsSnap] = await Promise.all([
    db.collection("classSchedules").limit(1500).get(),
    isManagerOrAdmin ? db.collection("liveClasses").limit(500).get() : Promise.resolve(null),
    isStaffScheduler || isManagerOrAdmin ? db.collection("courses").limit(500).get() : Promise.resolve(null),
    isStaffScheduler || isManagerOrAdmin ? db.collection("profiles").limit(2000).get() : Promise.resolve(null),
    isManagerOrAdmin ? db.collection("academySettings").doc("public").get() : Promise.resolve(null),
  ]);
  const defaultClassRemunerationInr = Number(settingsSnap?.exists ? settingsSnap.data()?.defaultClassRemunerationInr ?? 250 : 250);
  const manualCourses = (coursesSnap?.docs ?? [])
    .map((d) => ({ id: d.id, title: String(d.data().title ?? "Course") }))
    .sort((a, b) => a.title.localeCompare(b.title));

  let studentEnrolledCourseIds = new Set<string>();
  if (identity.role === "student") {
    const enr = await db.collection("enrollments").where("studentUid", "==", identity.uid).get();
    studentEnrolledCourseIds = new Set(enr.docs.filter((d) => d.data().state === "active").map((d) => String(d.data().courseId ?? "")));
  }

  const allSchedules = schedulesSnap.docs
    .map(docRow)
    .filter((s) => {
      if (isStaffScheduler || isManagerOrAdmin) return true;
      if (identity.role === "tutor") return String(s.tutorUid ?? "") === identity.uid;
      if (identity.role === "student") {
        if (s.studentUid) return String(s.studentUid) === identity.uid;
        return s.courseId ? studentEnrolledCourseIds.has(String(s.courseId)) : false;
      }
      return false;
    })
    .sort((a, b) => (toMillis(a.scheduledAt) ?? 0) - (toMillis(b.scheduledAt) ?? 0));

  const upcoming = allSchedules.filter((s) => s.status !== "cancelled" && (toMillis(s.scheduledAt) ?? 0) >= Date.now() - 3600000);
  const cancelled = allSchedules.filter((s) => s.status === "cancelled");
  const history = allSchedules.filter((s) => s.status !== "cancelled" && (toMillis(s.scheduledAt) ?? 0) < Date.now() - 3600000);

  const tutors = (profilesSnap?.docs ?? [])
    .filter((d) => d.data().role === "tutor" && d.data().approvalStatus === "approved")
    .map((d) => ({ uid: d.id, name: String(d.data().displayName ?? "Tutor"), matId: String(d.data().matId ?? "") }));
  const students = (profilesSnap?.docs ?? [])
    .filter((d) => d.data().role === "student")
    .map((d) => ({ uid: d.id, name: String(d.data().displayName ?? "Student"), studentId: String(d.data().studentId ?? "") }));

  const backHref = identity.role === "super_admin"
    ? "/portal/admin"
    : identity.role === "manager"
      ? "/portal/manager"
      : identity.role === "mentor"
        ? "/portal/mentoring"
        : identity.role === "tutor"
          ? "/portal/teaching"
          : "/portal";

  const liveSessions = (liveClassesSnap?.docs ?? [])
    .map(docRow)
    .sort((a, b) => (toMillis(b.startedAt) ?? 0) - (toMillis(a.startedAt) ?? 0))
    .slice(0, 50);

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Smart Class Calendar &amp; Attendance Control</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Masjid Academy Scheduling</span>
            <h1>Class Calendar &amp; Attendance</h1>
            <p className="portal-subtle-copy">
              Scheduled classes, one-click Join Class links, rescheduling requests, cancellations &amp; verified overlap attendance review.
            </p>
          </div>
        </div>

        {params.saved && (
          <p className="form-notice form-success" role="status">
            {params.saved === "manual-attendance"
              ? "Manual class attendance recorded, audit logged, and eligible Mukafa'ah payout queued."
              : "Schedule / attendance record updated with audit log."}
          </p>
        )}
        {params.error && (
          <p className="form-notice form-error" role="alert">
            {params.error === "manual-attendance"
              ? "Could not record manual attendance. Verify course, tutor, date, duration, and enter a reason (min 3 characters)."
              : "Could not complete schedule update. Verify dates and permissions."}
          </p>
        )}

        <div className="portal-stats">
          <article><span>Upcoming scheduled</span><strong>{upcoming.length}</strong></article>
          <article><span>Past sessions</span><strong>{history.length}</strong></article>
          <article><span>Cancelled records</span><strong>{cancelled.length}</strong></article>
          <article><span>Reschedule requests</span><strong>{allSchedules.filter((s) => s.rescheduleStatus === "requested").length}</strong></article>
        </div>

        {isStaffScheduler && (
          <section className="manager-section" style={{ marginTop: 22 }}>
            <div className="manager-section-heading">
              <div><span className="eyebrow">Manager / Mentor control</span><h2>Schedule a Live Class</h2></div>
              <p>Tutors and students receive automatic reminders and can request rescheduling when needed.</p>
            </div>
            <form action={createClassScheduleAction} className="manager-announcement-form">
              <div className="manager-form-grid">
                <label>Course
                  <select name="courseId" required defaultValue="">
                    <option value="" disabled>Select course</option>
                    {(coursesSnap?.docs ?? []).map((c) => (
                      <option key={c.id} value={c.id}>{String(c.data().title ?? "Course")}</option>
                    ))}
                  </select>
                </label>
                <label>Assigned Tutor
                  <select name="tutorUid" required defaultValue="">
                    <option value="" disabled>Select approved tutor</option>
                    {tutors.map((t) => (
                      <option key={t.uid} value={t.uid}>{t.name}{t.matId ? ` (${t.matId})` : ""}</option>
                    ))}
                  </select>
                </label>
                <label>Student (optional for 1:1)
                  <select name="studentUid" defaultValue="">
                    <option value="">All enrolled course students</option>
                    {students.map((s) => (
                      <option key={s.uid} value={s.uid}>{s.studentId ? `${s.studentId} · ` : ""}{s.name}</option>
                    ))}
                  </select>
                </label>
                <label>Date &amp; Time (IST)<input type="datetime-local" name="scheduledAt" required /></label>
                <label>Duration (minutes)<input type="number" name="durationMinutes" min="15" max="240" defaultValue="45" /></label>
                <label>Title (optional)<input name="title" maxLength={140} placeholder="Hifz Revision Slot" /></label>
                <label className="manager-form-wide">Notes<input name="notes" maxLength={500} placeholder="Class instructions or topic" /></label>
              </div>
              <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Schedule Class →</button>
            </form>
          </section>
        )}

        <section className="manager-section" style={{ marginTop: 26 }}>
          <div className="manager-section-heading"><div><span className="eyebrow">Calendar</span><h2>Upcoming Classes ({upcoming.length})</h2></div></div>
          <div className="manager-data-list">
            {upcoming.length ? upcoming.map((s) => {
              const joinUrl = `/api/classroom/redirect?courseId=${encodeURIComponent(String(s.courseId ?? ""))}${s.studentUid ? `&studentUid=${encodeURIComponent(String(s.studentUid))}` : ""}`;
              return (
                <article className="manager-refund-card" key={s.id}>
                  <div className="manager-refund-head">
                    <div>
                      <span className={"state-pill " + (s.rescheduleStatus === "requested" ? "state-pending" : "state-active")}>
                        {s.rescheduleStatus === "requested" ? "Reschedule Requested" : "Scheduled"}
                      </span>
                      <h3>{String(s.title ?? "Scheduled Class")}</h3>
                      <p>
                        {dateText(s.scheduledAt)} ({Number(s.durationMinutes ?? 45)} mins) · Tutor: <strong>{String(s.tutorName ?? "Tutor")}</strong>
                        {s.studentName ? ` · Student: ${String(s.studentName)}` : ""}
                      </p>
                      {s.notes && <p className="portal-subtle-copy">{String(s.notes)}</p>}
                      {s.rescheduleStatus === "requested" && (
                        <p className="form-notice form-success" style={{ marginTop: 8 }}>
                          Reschedule proposed by {String(s.rescheduleRequestedByName ?? "Participant")} for <strong>{dateText(s.proposedScheduledAt)}</strong>: {String(s.rescheduleReason ?? "")}
                        </p>
                      )}
                    </div>
                    <div className="manager-inline-action">
                      <a className="button button-primary" href={joinUrl} target="_blank" rel="noopener noreferrer">Join Class ↗</a>
                    </div>
                  </div>

                  {["tutor", "student"].includes(identity.role) && s.rescheduleStatus !== "requested" && (
                    <form action={requestRescheduleAction} className="manager-inline-action" style={{ marginTop: 10 }}>
                      <input type="hidden" name="scheduleId" value={s.id} />
                      <input type="datetime-local" name="proposedAt" required aria-label="New proposed time" />
                      <input name="reason" required minLength={3} maxLength={300} placeholder="Reason to reschedule" aria-label="Reason" />
                      <button className="button button-outline" type="submit">Request Reschedule</button>
                    </form>
                  )}

                  {isStaffScheduler && (
                    <div className="manager-inline-action" style={{ marginTop: 10 }}>
                      {s.rescheduleStatus === "requested" && (
                        <form action={reviewRescheduleAction} className="manager-inline-action">
                          <input type="hidden" name="scheduleId" value={s.id} />
                          <button className="button button-primary" name="decision" value="approve" type="submit">Approve New Time</button>
                          <button className="button button-outline" name="decision" value="reject" type="submit">Keep Current Time</button>
                        </form>
                      )}
                      <form action={cancelScheduleAction} className="manager-inline-action">
                        <input type="hidden" name="scheduleId" value={s.id} />
                        <input name="cancelReason" maxLength={200} placeholder="Cancel reason (optional)" aria-label="Cancel reason" style={{ width: 170 }} />
                        <button className="button button-outline" type="submit">Cancel Class</button>
                      </form>
                    </div>
                  )}
                </article>
              );
            }) : <div className="empty-catalog"><div className="empty-symbol">◷</div><div><h3>No upcoming scheduled classes</h3><p>Scheduled sessions appear here once added by your Manager or Mentor.</p></div></div>}
          </div>
        </section>

        {(history.length > 0 || cancelled.length > 0) && (
          <section className="manager-section" style={{ marginTop: 26 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Archive</span><h2>Class History &amp; Cancellations</h2></div></div>
            <div className="manager-data-list">
              {history.slice(0, 20).map((s) => (
                <article className="manager-data-row" key={s.id}>
                  <div><strong>{String(s.title ?? "Class")}</strong><small>{dateText(s.scheduledAt)} · Tutor: {String(s.tutorName ?? "—")}{s.studentName ? ` · Student: ${String(s.studentName)}` : ""}</small></div>
                  <span className="state-pill state-active">Completed / Past</span>
                </article>
              ))}
              {cancelled.map((s) => (
                <article className="manager-data-row" key={s.id}>
                  <div><strong>Cancelled · {String(s.title ?? "Class")}</strong><small>{dateText(s.scheduledAt)} · Reason: {String(s.cancelReason ?? "Cancelled")}</small></div>
                  <span className="state-pill state-rejected">Cancelled</span>
                </article>
              ))}
            </div>
          </section>
        )}

        {isManagerOrAdmin && (
          <section className="manager-section" id="manual-attendance" style={{ marginTop: 30 }}>
            <div className="manager-section-heading">
              <div><span className="eyebrow">Off-app / network fallback</span><h2>Record Manual Attendance</h2></div>
              <p>Add attendance when a tutor conducted class outside the in-app room (e.g., network outage) after mentor confirmation.</p>
            </div>
            <ManualAttendanceForm
              courses={manualCourses}
              tutors={tutors.map((t) => ({ id: t.uid, name: t.name, matId: t.matId }))}
              students={students.map((s) => ({ id: s.uid, name: s.name, studentId: s.studentId }))}
              defaultRemunerationInr={defaultClassRemunerationInr}
              returnTo="/portal/schedules#attendance-audit"
            />
          </section>
        )}

        {isManagerOrAdmin && (
          <section className="manager-section" id="attendance-audit" style={{ marginTop: 30 }}>
            <div className="manager-section-heading">
              <div><span className="eyebrow">Attendance verification &amp; corrections</span><h2>Live Session Attendance Audit</h2></div>
              <p>Review server-verified overlap duration and correct qualification with an immutable audit trail.</p>
            </div>
            <div className="manager-data-list">
              {liveSessions.map((lc) => {
                const mins = Math.floor(Number(lc.tutorAccumulatedMs ?? 0) / 60000);
                const qualified = Boolean(lc.attendanceQualified || lc.remunerationRecorded);
                return (
                  <article className="manager-refund-card" key={lc.id}>
                    <div className="manager-refund-head">
                      <div>
                        <span className={"state-pill " + (qualified ? "state-active" : "state-pending")}>
                          {qualified ? "Qualified" : `${mins} min logged`}
                        </span>
                        {lc.manualEntry && <span className="state-pill state-active" style={{ marginLeft: 8 }}>Manual Entry</span>}
                        <h3>{String(lc.title ?? "Live Class")}</h3>
                        <p>
                          Tutor: {String(lc.tutorName ?? "Tutor")} · First Student: {String(lc.firstStudentName ?? "Pending")} · Started {dateText(lc.startedAt)} · Verified Presence: <strong>{mins} mins</strong>
                        </p>
                        {lc.attendanceCorrectionNote && (
                          <p className="portal-subtle-copy">Audit note: {String(lc.attendanceCorrectionNote)}</p>
                        )}
                      </div>
                    </div>
                    <form action={correctLiveAttendanceAction} className="manager-inline-action" style={{ marginTop: 10 }}>
                      <input type="hidden" name="liveClassId" value={lc.id} />
                      <input name="adjustedMinutes" type="number" min="0" max="240" defaultValue={mins} aria-label="Verified minutes" style={{ width: 90 }} />
                      <input name="reason" required minLength={3} maxLength={300} placeholder="Mandatory audit reason for adjustment" aria-label="Audit reason" style={{ minWidth: 220 }} />
                      <button className="button button-primary" name="decision" value="qualify" type="submit">Verify &amp; Qualify</button>
                      <button className="button button-outline" name="decision" value="unqualify" type="submit">Mark Unverified</button>
                    </form>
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
