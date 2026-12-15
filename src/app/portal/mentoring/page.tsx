import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { createMentorSessionAction, updateMentorSessionAction } from "@/app/portal/mentoring/actions";

export const dynamic = "force-dynamic";

type MentorSessionRow = { id: string; [key: string]: any };

function sessionDate(value: unknown) {
  const date = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
    ? value.toDate() as Date
    : value instanceof Date ? value : value ? new Date(String(value)) : null;
  return date && !Number.isNaN(date.getTime())
    ? { label: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(date), iso: date.toISOString(), time: date.getTime() }
    : { label: "Time to be confirmed", iso: undefined, time: Number.MAX_SAFE_INTEGER };
}

export default async function MentoringPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login?role=mentor&next=%2Fportal%2Fmentoring");
  if (identity.role !== "mentor" || identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const [studentsSnapshot, sessionsSnapshot] = await Promise.all([
    db.collection("profiles").where("mentorUid", "==", identity.uid).get(),
    db.collection("mentorSessions").where("mentorUid", "==", identity.uid).limit(100).get(),
  ]);
  const students = studentsSnapshot.docs
    .filter((doc) => doc.data().role === "student")
    .map((doc) => ({ uid: doc.id, name: String(doc.data().displayName ?? "Student"), email: String(doc.data().email ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const studentByUid = new Map(students.map((student) => [student.uid, student]));
  const sessions: MentorSessionRow[] = sessionsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const datedSessions = sessions.map((session): MentorSessionRow & { date: ReturnType<typeof sessionDate> } => ({ ...session, date: sessionDate(session.startsAt) }))
    .sort((a, b) => a.date.time - b.date.time);
  const upcoming = datedSessions.filter((session) => session.state === "scheduled" && session.date.time >= Date.now());
  const completed = sessions.filter((session) => session.state === "completed").length;

  return <section className="portal-page section"><div className="shell mentor-shell">
    <div className="portal-subnav"><Link className="back-link" href="/portal">← Portal home</Link><span className="eyebrow">Mentor workspace</span></div>
    <div className="portal-topline mentor-topline"><div className="portal-brandline"><span className="portal-avatar">{identity.displayName.charAt(0).toUpperCase()}</span><div><span className="eyebrow">Guide with Masjid Academy</span><h1>As-salamu alaykum, {identity.displayName.split(" ")[0]}.</h1></div></div><LogoutButton /></div>
    <div className="portal-welcome mentor-welcome"><div><span className="eyebrow">Your mentoring space</span><h2>Small steps. Steady growth.</h2><p>Meet your assigned learners, schedule check-ins, and keep each session focused.</p></div><a className="button button-light" href="#schedule-session">Schedule a check-in <span aria-hidden="true">→</span></a></div>
    {params.saved && <p className="form-notice form-success" role="status">{params.saved === "session" ? "Your session is scheduled." : "The session update has been saved."}</p>}
    {params.error && <p className="form-notice form-error" role="alert">{params.error === "student" ? "That learner is no longer assigned to your account." : "Check the session details and try again."}</p>}
    <div className="portal-stats"><article><span>Assigned learners</span><strong>{students.length}</strong></article><article><span>Upcoming sessions</span><strong>{upcoming.length}</strong></article><article><span>Completed sessions</span><strong>{completed}</strong></article></div>

    <section className="mentor-section"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Your learners</span><h2>Assigned students</h2></div></div>
      {students.length ? <div className="mentor-learner-grid">{students.map((student) => <article className="mentor-learner-card" key={student.uid}><span className="portal-avatar">{student.name.charAt(0).toUpperCase()}</span><div><strong>{student.name}</strong><small>{student.email || "Masjid Academy learner"}</small></div><span className="state-pill state-active">Assigned</span></article>)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◎</div><div><h3>No learners assigned yet</h3><p>An academy manager will connect learners to your mentor account. Your portal will update when they do.</p></div></div>}
    </section>

    <section className="mentor-section" id="schedule-session"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Plan a conversation</span><h2>Schedule a check-in</h2></div></div>
      {students.length ? <form action={createMentorSessionAction} className="mentor-session-form"><div className="manager-form-grid"><label>Student<select name="studentUid" required defaultValue=""><option value="" disabled>Choose an assigned learner</option>{students.map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select></label><label>Session title<input name="title" required minLength={3} maxLength={120} defaultValue="Learning check-in" /></label><label>Time · India Standard Time<input name="startsAt" type="datetime-local" required /></label><label>Meeting link (optional, HTTPS)<input name="meetingUrl" type="url" maxLength={1000} placeholder="https://…" /></label><label className="manager-form-wide">Session notes for your own reference<textarea name="notes" maxLength={2000} rows={3} placeholder="Goals to revisit, topics to discuss, or follow-up points." /></label></div><button className="button button-primary" type="submit">Schedule session <span aria-hidden="true">→</span></button></form> : <p className="portal-subtle-copy">Session scheduling will be available after a learner is assigned to you.</p>}
    </section>

    <section className="mentor-section"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Your calendar</span><h2>Mentoring sessions</h2></div></div>
      {datedSessions.length ? <div className="mentor-session-list">{datedSessions.map((session) => {
        const student = studentByUid.get(String(session.studentUid ?? ""));
        return <article className="mentor-session-card" key={session.id}><div className="mentor-session-details"><span className={"state-pill state-" + String(session.state ?? "scheduled")}>{String(session.state ?? "scheduled")}</span><h3>{String(session.title ?? "Mentoring session")}</h3><p>{student?.name ?? "Assigned learner"}{student?.email ? " · " + student.email : ""}</p><time dateTime={session.date.iso}>{session.date.label}</time>{session.notes && <p className="mentor-session-notes">{String(session.notes)}</p>}{session.meetingUrl && session.state === "scheduled" && <a className="text-link" href={String(session.meetingUrl)} target="_blank" rel="noreferrer">Open meeting link <span aria-hidden="true">↗</span></a>}</div>
          {session.state === "scheduled" && <form action={updateMentorSessionAction} className="manager-inline-action"><input type="hidden" name="sessionId" value={session.id} /><button className="button button-outline" name="state" value="cancelled" type="submit">Cancel</button><button className="button button-primary" name="state" value="completed" type="submit">Mark complete</button></form>}
        </article>;
      })}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◷</div><div><h3>No sessions scheduled</h3><p>Schedule a check-in with one of your assigned learners to get started.</p></div></div>}
    </section>
  </div></section>;
}
