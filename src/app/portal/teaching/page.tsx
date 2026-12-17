import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { endLiveClassAction, startLiveClassAction } from "@/app/portal/teaching/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { formatPrice } from "@/lib/courses";

export const dynamic = "force-dynamic";

type LiveClassRow = {
  id: string;
  courseId: string | null;
  courseTitle: string;
  title: string;
  meetingUrl: string;
  status: string;
  mentorNote: string | null;
  startedAtLabel: string;
};

type AssignedStudentRow = {
  enrollmentId: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  courseId: string;
  courseTitle: string;
  state: string;
};

function formatTimestamp(value: unknown) {
  const date = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
    ? value.toDate() as Date
    : value instanceof Date ? value : value ? new Date(String(value)) : null;
  return date && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(date)
    : "Just now";
}

export default async function TeachingPage({ searchParams }: { searchParams: Promise<{ error?: string; submitted?: string; lesson?: string; live?: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login?role=tutor&next=%2Fportal%2Fteaching");
  if (!["tutor", "super_admin"].includes(identity.role) || identity.approvalStatus !== "approved") redirect("/portal");
  const { db } = getFirebaseAdmin();
  const isSuperAdmin = identity.role === "super_admin";
  const [courseRows, liveRows, allEnrollments] = await Promise.all([
    isSuperAdmin ? db.collection("courses").limit(200).get() : db.collection("courses").where("tutorUid", "==", identity.uid).get(),
    isSuperAdmin ? db.collection("liveClasses").limit(100).get() : db.collection("liveClasses").where("tutorUid", "==", identity.uid).limit(50).get(),
    db.collection("enrollments").limit(500).get(),
  ]);

  const courses = await Promise.all(courseRows.docs.map(async (courseDoc) => {
    const row = courseDoc.data();
    const modulesSnapshot = await courseDoc.ref.collection("modules").get();
    const modules = await Promise.all(modulesSnapshot.docs.map(async (moduleDoc) => {
      const module = moduleDoc.data();
      const lessonsSnapshot = await moduleDoc.ref.collection("lessons").get();
      return {
        id: moduleDoc.id, title: String(module.title ?? ""), sort_order: Number(module.sortOrder ?? 0),
        lessons: lessonsSnapshot.docs.map((lessonDoc) => ({
          id: lessonDoc.id,
          title: String(lessonDoc.data().title ?? ""),
          videoUrl: lessonDoc.data().videoUrl ? String(lessonDoc.data().videoUrl) : null,
          pdfUrl: lessonDoc.data().pdfUrl ? String(lessonDoc.data().pdfUrl) : null,
          sort_order: Number(lessonDoc.data().sortOrder ?? 0),
        })).sort((a, b) => a.sort_order - b.sort_order),
      };
    }));
    return {
      id: courseDoc.id, title: String(row.title ?? ""), slug: String(row.slug ?? ""),
      summary: String(row.summary ?? ""), state: String(row.state ?? "draft"), priceInr: Number(row.priceInr ?? 0),
      introVideoUrl: row.introVideoUrl ? String(row.introVideoUrl) : null,
      syllabusPdfUrl: row.syllabusPdfUrl ? String(row.syllabusPdfUrl) : null,
      createdAt: row.createdAt, modules: modules.sort((a, b) => a.sort_order - b.sort_order),
    };
  }));
  courses.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));

  const courseById = new Map(courses.map((course) => [course.id, course]));
  const matchingEnrollments = allEnrollments.docs.filter((doc) => courseById.has(String(doc.data().courseId ?? "")));
  const studentUids = Array.from(new Set(matchingEnrollments.map((doc) => String(doc.data().studentUid ?? "")).filter(Boolean)));
  const studentProfiles = new Map<string, { name: string; email: string }>();
  await Promise.all(studentUids.map(async (uid) => {
    const snap = await db.collection("profiles").doc(uid).get();
    if (snap.exists) {
      studentProfiles.set(uid, { name: String(snap.data()?.displayName ?? "Student"), email: String(snap.data()?.email ?? "") });
    }
  }));

  const assignedStudents: AssignedStudentRow[] = matchingEnrollments.map((doc) => {
    const row = doc.data();
    const studentUid = String(row.studentUid ?? "");
    const courseId = String(row.courseId ?? "");
    const student = studentProfiles.get(studentUid);
    return {
      enrollmentId: doc.id,
      studentUid,
      studentName: student?.name ?? "Student",
      studentEmail: student?.email ?? "",
      courseId,
      courseTitle: courseById.get(courseId)?.title ?? "Course",
      state: String(row.state ?? "active"),
    };
  });

  const liveClasses: LiveClassRow[] = liveRows.docs.map((doc) => {
    const row = doc.data();
    return {
      id: doc.id,
      courseId: row.courseId ? String(row.courseId) : null,
      courseTitle: String(row.courseTitle ?? "Live Class"),
      title: String(row.title ?? "Live Class Session"),
      meetingUrl: String(row.meetingUrl ?? ""),
      status: String(row.status ?? "live"),
      mentorNote: row.mentorNote ? String(row.mentorNote) : null,
      startedAtLabel: formatTimestamp(row.startedAt),
    };
  }).sort((a, b) => (a.status === "live" ? -1 : 1) - (b.status === "live" ? -1 : 1));

  const activeLiveClasses = liveClasses.filter((item) => item.status === "live" || item.status === "paused_by_mentor");

  const errors: Record<string, string> = {
    lesson: "The lesson could not be saved. Refresh the page and try again.",
    "lesson-details": "Check the lesson title, URLs (must start with https://), and summary, then try again.",
    "module-title": "Enter a title for the new module.",
    module: "The module could not be created or was not part of this course.",
    course: "This course is no longer an editable draft.",
    submit: "Add a title, useful summary, and at least one lesson before submitting.",
    live: "Could not update the live class. Select one of your assigned courses and try again.",
    "live-url": "Custom meeting links must start with https://.",
  };

  return <section className="section portal-page tutor-dash-page"><div className="shell tutor-dash-shell">
    <div className="portal-subnav"><Link className="back-link" href={isSuperAdmin ? "/portal/admin" : "/portal"}>← {isSuperAdmin ? "Admin overview" : "Portal home"}</Link><span className="eyebrow">MASJID ACADEMY · TUTOR PANEL</span></div>
    <div className="tutor-dash-layout">
      <aside className="tutor-sidebar">
        <div className="tutor-sidebar-user">
          <span className="portal-avatar">{identity.displayName.charAt(0).toUpperCase()}</span>
          <div><strong>{identity.displayName}</strong><small>{identity.email}</small></div>
        </div>
        <nav aria-label="Tutor navigation">
          <a href="#dashboard" className="active"><span aria-hidden="true">⊞</span> Dashboard</a>
          <a href="#live-classes"><span aria-hidden="true">◉</span> Majlis</a>
          <a href="#taqreer"><span aria-hidden="true">▤</span> Taqreer</a>
          <a href="#mukafaah"><span aria-hidden="true">◈</span> Mukafa&apos;ah</a>
          <a href="#profile"><span aria-hidden="true">◎</span> Profile</a>
        </nav>
        <div className="tutor-sidebar-footer"><LogoutButton /></div>
      </aside>

      <main className="tutor-dash-main" id="dashboard">
        <div className="portal-stats">
          <article><span>Assigned courses</span><strong>{courses.length}</strong></article>
          <article><span>Assigned students</span><strong>{assignedStudents.length}</strong></article>
          <article><span>Active live classes</span><strong>{activeLiveClasses.length}</strong></article>
        </div>

        {params.live === "started" && <p className="form-notice form-success" role="status">Live class started! Your assigned students and mentor can join now.</p>}
        {params.live === "ended" && <p className="form-notice form-success" role="status">Live class marked as ended.</p>}
        {params.submitted && <p className="form-notice form-success" role="status">Course submitted. The academy team will review it before publishing.</p>}
        {params.lesson && <p className="form-notice form-success" role="status">Lesson saved to your course.</p>}
        {params.error && <p className="form-notice form-error" role="alert">{errors[params.error] ?? "That action could not be completed."}</p>}

        <section className="tutor-dash-section" id="my-courses">
          <div className="section-heading tutor-heading"><div><span className="eyebrow">Teaching workspace</span><h2>Assigned students &amp; courses</h2></div></div>
          {courses.length ? <div className="tutor-card-grid">{courses.map((course) => {
            const lessonCount = course.modules.reduce((total, item) => total + item.lessons.length, 0);
            const courseStudents = assignedStudents.filter((student) => student.courseId === course.id);
            return <article className="tutor-grid-card" key={course.id}>
              <div className="tutor-grid-card-banner">
                <span className="tutor-grid-letter">{course.title.charAt(0).toUpperCase()}</span>
                <span className={"state-pill state-" + course.state}>{course.state.replaceAll("_", " ")}</span>
              </div>
              <div className="tutor-grid-card-body">
                <h3>{course.title}</h3>
                <p>{course.summary || "Structured lessons and live guidance."}</p>
                <div className="tutor-grid-meta">
                  <span>{formatPrice(course.priceInr)}</span>
                  <span>{course.modules.length} modules · {lessonCount} lessons · {courseStudents.length} students</span>
                </div>
                <div className="tutor-grid-actions">
                  <form action={startLiveClassAction}><input type="hidden" name="courseId" value={course.id} /><button className="button button-primary" type="submit">Start Live <span aria-hidden="true">◉</span></button></form>
                </div>
              </div>
            </article>;
          })}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>No courses assigned yet</h2><p>Ask the academy manager to assign a course to you.</p></div></div>}
          {assignedStudents.length > 0 && <div className="tutor-table-wrap"><table className="tutor-table"><thead><tr><th>Student Name</th><th>Email</th><th>Course</th><th>Status</th></tr></thead><tbody>
            {assignedStudents.map((item) => <tr key={item.enrollmentId}><td><strong>{item.studentName}</strong></td><td>{item.studentEmail || "—"}</td><td>{item.courseTitle}</td><td><span className={"state-pill state-" + item.state}>{item.state}</span></td></tr>)}
          </tbody></table></div>}
        </section>

        <section className="live-control-panel" id="live-classes">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Majlis</span><h2>Start a live class</h2></div></div>
          <form action={startLiveClassAction} className="mentor-session-form">
            <div className="manager-form-grid">
              <label>Course
                <select name="courseId" defaultValue={courses[0]?.id ?? ""}>
                  {courses.length === 0 && <option value="">General academy live session</option>}
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.title} ({course.state})</option>)}
                </select>
              </label>
              <label>Session title (optional)<input name="title" maxLength={140} placeholder="e.g. Tajwid Practice · Live Session" /></label>
              <label className="manager-form-wide">Meeting link (optional — leave blank to auto-create an instant classroom link)<input name="meetingUrl" type="url" maxLength={1000} placeholder="https://meet.jit.si/... or Google Meet / Zoom link" /></label>
            </div>
            <button className="button button-primary" type="submit">Start live class now <span aria-hidden="true">→</span></button>
          </form>

          {activeLiveClasses.length > 0 && <div className="live-class-list">
            {activeLiveClasses.map((item) => <article className="live-class-card" key={item.id}>
              <div>
                <span className={"state-pill " + (item.status === "live" ? "state-live" : "state-pending")}>{item.status === "live" ? "LIVE NOW" : "PAUSED BY MENTOR"}</span>
                <h3>{item.title}</h3>
                <p>{item.courseTitle} · Started {item.startedAtLabel}</p>
                {item.mentorNote && <p className="mentor-session-notes">Mentor note: {item.mentorNote}</p>}
              </div>
              <div className="manager-inline-action">
                {item.status === "live" && item.meetingUrl && <a className="button button-primary" href={item.meetingUrl} target="_blank" rel="noreferrer">Open live classroom <span aria-hidden="true">↗</span></a>}
                <form action={endLiveClassAction}><input type="hidden" name="liveClassId" value={item.id} /><button className="button button-outline" type="submit">End class</button></form>
              </div>
            </article>)}
          </div>}
        </section>

        <section className="tutor-dash-section" id="taqreer">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Reports</span><h2>Taqreer</h2></div></div>
          <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">▤</div><div><h3>Class reports</h3><p>{liveClasses.filter((c) => c.status === "ended").length} completed live classes recorded.</p></div></div>
        </section>

        <section className="tutor-dash-section" id="mukafaah">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Remuneration</span><h2>Mukafa&apos;ah</h2></div></div>
          <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◈</div><div><h3>Tutor remuneration</h3><p>Your monthly teaching summary will appear here.</p></div></div>
        </section>

        <section className="tutor-dash-section" id="profile">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Account</span><h2>Profile</h2></div></div>
          <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◎</div><div><h3>{identity.displayName}</h3><p>{identity.email} · Approved Tutor</p></div></div>
        </section>
      </main>
    </div>
  </div></section>;
}
