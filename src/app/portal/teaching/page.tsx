import Link from "next/link";
import { redirect } from "next/navigation";
import { AddLessonForm } from "@/components/add-lesson-form";
import { LogoutButton } from "@/components/logout-button";
import { NewCourseForm } from "@/components/new-course-form";
import { endLiveClassAction, startLiveClassAction, submitCourseAction } from "@/app/portal/teaching/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { formatPrice, getCategories } from "@/lib/courses";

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
  const [courseRows, categories, liveRows, allEnrollments] = await Promise.all([
    isSuperAdmin ? db.collection("courses").limit(200).get() : db.collection("courses").where("tutorUid", "==", identity.uid).get(),
    getCategories(),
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
          <a href="#live-classes"><span aria-hidden="true">◉</span> Live Classes</a>
          <a href="#my-courses"><span aria-hidden="true">✳</span> My Courses</a>
          <a href="#assigned-students"><span aria-hidden="true">◎</span> Assigned Students</a>
          <a href="#new-course"><span aria-hidden="true">＋</span> Create Course</a>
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
          <div className="section-heading tutor-heading"><div><span className="eyebrow">Teaching workspace</span><h2>My Courses</h2></div><a className="button button-primary" href="#new-course">Create a course ＋</a></div>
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
                  <form action={startLiveClassAction}><input type="hidden" name="courseId" value={course.id} /><button className="button button-primary" type="submit">Live <span aria-hidden="true">◉</span></button></form>
                  <a className="button button-outline" href={"#course-" + course.id}>Manage</a>
                </div>
              </div>
            </article>;
          })}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>No courses assigned yet</h2><p>Create a draft below or ask the academy manager to assign a course to you.</p></div></div>}
        </section>

        <section className="live-control-panel" id="live-classes">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Live classroom</span><h2>Start a live class</h2></div></div>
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

        <section className="mentor-section" id="assigned-students">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Your learners</span><h2>Assigned students &amp; courses</h2></div></div>
          {assignedStudents.length ? <div className="tutor-table-wrap"><table className="tutor-table"><thead><tr><th>Student Name</th><th>Email</th><th>Course</th><th>Status</th></tr></thead><tbody>
            {assignedStudents.map((item) => <tr key={item.enrollmentId}><td><strong>{item.studentName}</strong></td><td>{item.studentEmail || "—"}</td><td>{item.courseTitle}</td><td><span className={"state-pill state-" + item.state}>{item.state}</span></td></tr>)}
          </tbody></table></div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◎</div><div><h3>No students enrolled in your courses yet</h3><p>When students join or the manager assigns them to your courses, they will appear here.</p></div></div>}
        </section>

        {courses.length > 0 && <section className="tutor-dash-section">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Curriculum details</span><h2>Course modules &amp; lessons</h2></div></div>
          <div className="tutor-course-list">{courses.map((course) => {
            const modules = course.modules;
            const lessonCount = modules.reduce((total, item) => total + item.lessons.length, 0);
            return <article className="tutor-course-card" id={"course-" + course.id} key={course.id}>
              <div className="tutor-course-head"><div><span className={"state-pill state-" + course.state}>{course.state.replaceAll("_", " ")}</span><h2>{course.title}</h2><p>{course.summary || "Add a summary to introduce your course."}</p>
                <div className="media-links-row">
                  {course.introVideoUrl && <a className="media-chip" href={course.introVideoUrl} target="_blank" rel="noreferrer">Intro video ↗</a>}
                  {course.syllabusPdfUrl && <a className="media-chip" href={course.syllabusPdfUrl} target="_blank" rel="noreferrer">Syllabus PDF ↗</a>}
                </div>
              </div><div className="tutor-course-metrics"><strong>{formatPrice(course.priceInr)}</strong><span>{modules.length} modules · {lessonCount} lessons</span></div></div>
              {modules.map((module) => <div className="tutor-module" key={module.id}><strong>{module.title}</strong><span>{module.lessons.length} lessons</span><ul>{module.lessons.map((lesson) => <li key={lesson.id}><span>{lesson.title}</span>{lesson.videoUrl && <a className="media-chip" href={lesson.videoUrl} target="_blank" rel="noreferrer">Video ↗</a>}{lesson.pdfUrl && <a className="media-chip" href={lesson.pdfUrl} target="_blank" rel="noreferrer">PDF ↗</a>}</li>)}</ul></div>)}
              <div className="tutor-actions">
                <form action={startLiveClassAction}><input type="hidden" name="courseId" value={course.id} /><button className="button button-primary" type="submit">Start live class <span aria-hidden="true">→</span></button></form>
                {(course.state === "draft" || course.state === "rejected" || isSuperAdmin) && <AddLessonForm courseId={course.id} modules={modules} />}
                {(course.state === "draft" || course.state === "rejected") && <form action={submitCourseAction}><input type="hidden" name="courseId" value={course.id} /><button className="button button-outline" type="submit" disabled={lessonCount === 0}>Submit for approval <span aria-hidden="true">→</span></button></form>}
              </div>
            </article>;
          })}</div>
        </section>}

        <div className="course-creation-panel" id="new-course"><div className="creation-intro"><span className="eyebrow">A new course begins here</span><h2>Create a course draft</h2><p>Your work stays private until you submit it and an academy reviewer approves it.</p></div><NewCourseForm categories={categories} /></div>
      </main>
    </div>
  </div></section>;
}
