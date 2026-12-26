import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import {
  controlTutorLiveClassAction,
  createMentorSessionAction,
  startMentorTutorLiveClassAction,
  updateMentorSessionAction,
} from "@/app/portal/mentoring/actions";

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
  if (!["mentor", "super_admin"].includes(identity.role) || identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const isSuperAdmin = identity.role === "super_admin";
  const [profilesSnapshot, sessionsSnapshot, coursesSnapshot, liveClassesSnapshot] = await Promise.all([
    db.collection("profiles").limit(2000).get(),
    isSuperAdmin ? db.collection("mentorSessions").limit(500).get() : db.collection("mentorSessions").where("mentorUid", "==", identity.uid).limit(500).get(),
    db.collection("courses").limit(500).get(),
    db.collection("liveClasses").limit(500).get(),
  ]);

  const allProfiles = profilesSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as MentorSessionRow[];
  const students = allProfiles
    .filter((doc) => doc.role === "student" && (isSuperAdmin || doc.mentorUid === identity.uid))
    .map((doc) => ({ uid: doc.id, name: String(doc.displayName ?? "Student"), email: String(doc.email ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const assignedTutors = allProfiles
    .filter((doc) => doc.role === "tutor" && (isSuperAdmin || doc.mentorUid === identity.uid))
    .map((doc) => ({ uid: doc.id, name: String(doc.displayName ?? "Tutor"), email: String(doc.email ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const assignedTutorIds = new Set(assignedTutors.map((t) => t.uid));

  const assignedCourses = coursesSnapshot.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }) as MentorSessionRow)
    .filter((course) => isSuperAdmin || course.mentorUid === identity.uid || assignedTutorIds.has(String(course.tutorUid ?? "")))
    .map((course) => ({
      id: course.id,
      title: String(course.title ?? "Course"),
      tutorName: String(course.instructorName ?? "Tutor"),
      tutorUid: String(course.tutorUid ?? ""),
      state: String(course.state ?? "draft"),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
  const assignedCourseIds = new Set(assignedCourses.map((c) => c.id));

  const tutorLiveClasses = liveClassesSnapshot.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }) as MentorSessionRow)
    .filter((item) => isSuperAdmin || item.mentorUid === identity.uid || assignedTutorIds.has(String(item.tutorUid ?? "")) || assignedCourseIds.has(String(item.courseId ?? "")))
    .map((item) => ({
      id: item.id,
      title: String(item.title ?? "Live Class"),
      courseTitle: String(item.courseTitle ?? "Course"),
      tutorName: String(item.tutorName ?? "Tutor"),
      meetingUrl: String(item.meetingUrl ?? ""),
      status: String(item.status ?? "live"),
      mentorNote: item.mentorNote ? String(item.mentorNote) : "",
      started: sessionDate(item.startedAt),
    }))
    .sort((a, b) => (a.status === "live" ? -1 : 1) - (b.status === "live" ? -1 : 1));

  const activeLiveClasses = tutorLiveClasses.filter((item) => item.status === "live" || item.status === "paused_by_mentor");
  const studentByUid = new Map(students.map((student) => [student.uid, student]));
  const sessions: MentorSessionRow[] = sessionsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const datedSessions = sessions.map((session): MentorSessionRow & { date: ReturnType<typeof sessionDate> } => ({ ...session, date: sessionDate(session.startsAt) }))
    .sort((a, b) => a.date.time - b.date.time);
  const upcoming = datedSessions.filter((session) => session.state === "scheduled" && session.date.time >= Date.now());
  const completed = sessions.filter((session) => session.state === "completed").length;

  return <section className="portal-page section"><div className="shell mentor-shell">
    <div className="portal-subnav"><Link className="back-link" href={isSuperAdmin ? "/portal/admin" : "/portal"}>← {isSuperAdmin ? "Admin overview" : "Portal home"}</Link><span className="eyebrow">Mentor workspace</span></div>
    <div className="portal-topline mentor-topline"><div className="portal-brandline"><span className="portal-avatar">{identity.displayName.charAt(0).toUpperCase()}</span><div><span className="eyebrow">Guide &amp; oversee with Masjid Academy</span><h1>As-salamu alaykum, {identity.displayName.split(" ")[0]}.</h1></div></div><LogoutButton /></div>
    <div className="portal-welcome mentor-welcome"><div><span className="eyebrow">Your mentoring &amp; class control space</span><h2>Oversee tutor classes &amp; support learners.</h2><p>Join all assigned tutor live classes, pause or manage active rooms, and guide your assigned students.</p></div><a className="button button-light" href="#tutor-live-classes">Control live classes <span aria-hidden="true">→</span></a></div>
    <div className="manager-inline-action" style={{ flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
      <Link className="button button-outline" href="/portal/schedules">Class Calendar</Link>
      <Link className="button button-outline" href="/portal/progress">Learner Progress</Link>
      <Link className="button button-outline" href="/portal/exams">Exams</Link>
      <Link className="button button-outline" href="/portal/notifications">Notifications</Link>
      <Link className="button button-outline" href="/portal/tickets">Support Desk</Link>
    </div>
    {params.saved && <p className="form-notice form-success" role="status">{params.saved === "session" ? "Your session is scheduled." : params.saved === "live" ? "Live class control updated." : "The session update has been saved."}</p>}
    {params.error && <p className="form-notice form-error" role="alert">{params.error === "student" ? "That learner is no longer assigned to your account." : params.error === "live" ? "Could not update that live class. Check permissions and meeting URL." : "Check the session details and try again."}</p>}
    <div className="portal-stats">
      <article><span>Assigned tutors</span><strong>{assignedTutors.length}</strong></article>
      <article><span>Assigned courses</span><strong>{assignedCourses.length}</strong></article>
      <article><span>Active live classes</span><strong>{activeLiveClasses.length}</strong></article>
      <article><span>Assigned learners</span><strong>{students.length}</strong></article>
    </div>

    <section className="mentor-section" id="tutor-live-classes">
      <div className="section-heading portal-section-heading"><div><span className="eyebrow">Class oversight</span><h2>Assigned tutor live classes</h2></div></div>
      {tutorLiveClasses.length ? <div className="live-class-list">
        {tutorLiveClasses.map((item) => <article className="live-class-card live-class-card-mentor" key={item.id}>
          <div className="live-class-head">
            <div>
              <span className={"state-pill " + (item.status === "live" ? "state-live" : item.status === "paused_by_mentor" ? "state-pending" : "state-draft")}>{item.status === "live" ? "LIVE NOW" : item.status === "paused_by_mentor" ? "PAUSED BY MENTOR" : "ENDED"}</span>
              <h3>{item.title}</h3>
              <p>{item.courseTitle} · Tutor: {item.tutorName} · Started {item.started.label}</p>
              {item.mentorNote && <p className="mentor-session-notes">Mentor note: {item.mentorNote}</p>}
            </div>
            {item.status !== "ended" && <Link className="button button-primary" href={`/portal/classroom/${item.id}`}>Join live class <span aria-hidden="true">→</span></Link>}
          </div>
          {item.status !== "ended" && <form action={controlTutorLiveClassAction} className="mentor-live-controls">
            <input type="hidden" name="liveClassId" value={item.id} />
            <div className="manager-form-grid">
              <label>Update meeting URL (optional, HTTPS)<input name="meetingUrl" type="url" maxLength={1000} defaultValue={item.meetingUrl} /></label>
              <label>Mentor note to tutor/class<input name="mentorNote" maxLength={500} defaultValue={item.mentorNote} placeholder="e.g. Join this room or wait 5 minutes" /></label>
            </div>
            <div className="manager-inline-action">
              {item.status === "live" ? <button className="button button-outline" name="decision" value="pause" type="submit">Pause class</button>
                : <button className="button button-primary" name="decision" value="resume" type="submit">Resume class</button>}
              <button className="button button-outline" name="decision" value="update" type="submit">Save note / link</button>
              <button className="button button-outline" name="decision" value="end" type="submit">End class</button>
            </div>
          </form>}
        </article>)}
      </div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◉</div><div><h3>No tutor live classes yet</h3><p>When your assigned tutors click Start Live Class, their live rooms will appear here for you to join and control.</p></div></div>}

      {assignedCourses.length > 0 && <form action={startMentorTutorLiveClassAction} className="mentor-session-form mentor-launch-live">
        <div className="manager-section-heading manager-subheading-tight"><div><span className="eyebrow">Direct launch</span><h3>Open a live class for an assigned course</h3></div></div>
        <div className="manager-form-grid">
          <label>Assigned course<select name="courseId" required defaultValue="">
            <option value="" disabled>Choose an assigned course</option>
            {assignedCourses.map((course) => <option key={course.id} value={course.id}>{course.title} ({course.tutorName})</option>)}
          </select></label>
          <label>Session title (optional)<input name="title" maxLength={140} placeholder="e.g. Supervised Revision Session" /></label>
          <label className="manager-form-wide">Meeting link (optional — leave blank for instant room)<input name="meetingUrl" type="url" maxLength={1000} placeholder="https://…" /></label>
        </div>
        <button className="button button-primary" type="submit">Launch &amp; join live class <span aria-hidden="true">→</span></button>
      </form>}
    </section>

    <section className="mentor-section">
      <div className="section-heading portal-section-heading"><div><span className="eyebrow">Teaching oversight</span><h2>Assigned tutors &amp; courses</h2></div></div>
      {assignedTutors.length || assignedCourses.length ? <div className="mentor-learner-grid">
        {assignedTutors.map((tutor) => <article className="mentor-learner-card" key={tutor.uid}><span className="portal-avatar">{tutor.name.charAt(0).toUpperCase()}</span><div><strong>{tutor.name}</strong><small>{tutor.email || "Assigned tutor"}</small></div><span className="state-pill state-active">Tutor</span></article>)}
        {assignedCourses.map((course) => <article className="mentor-learner-card" key={course.id}><span className="portal-avatar">{course.title.charAt(0).toUpperCase()}</span><div><strong>{course.title}</strong><small>Tutor: {course.tutorName}</small></div><span className={"state-pill state-" + course.state}>{course.state}</span></article>)}
      </div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h3>No tutors or courses assigned yet</h3><p>Ask the manager or super admin to assign a tutor or course to your mentor account.</p></div></div>}
    </section>

    <section className="mentor-section"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Your learners</span><h2>Assigned students</h2></div></div>
      {students.length ? <div className="mentor-learner-grid">{students.map((student) => <article className="mentor-learner-card" key={student.uid}><span className="portal-avatar">{student.name.charAt(0).toUpperCase()}</span><div><strong>{student.name}</strong><small>{student.email || "Masjid Academy learner"}</small></div><span className="state-pill state-active">Assigned</span></article>)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◎</div><div><h3>No learners assigned yet</h3><p>An academy manager will connect learners to your mentor account. Your portal will update when they do.</p></div></div>}
    </section>

    <section className="mentor-section" id="schedule-session"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Plan a conversation</span><h2>Schedule a check-in ({upcoming.length} upcoming · {completed} completed)</h2></div></div>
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
