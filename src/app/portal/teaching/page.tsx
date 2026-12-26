import Link from "next/link";
import { redirect } from "next/navigation";
import { KithaabReader, type KithaabBook } from "@/components/kithaab-reader";
import { LogoutButton } from "@/components/logout-button";
import { acceptTutorAgreementAction, endLiveClassAction, saveTutorBankDetailsAction, submitTaqreerReportAction } from "@/app/portal/teaching/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { getAllCourseModulesMap, type AcademyModuleRow } from "@/lib/courses";
import { getActiveTutorAgreement, hasTutorAcceptedVersion } from "@/lib/legal";

export const dynamic = "force-dynamic";

type LiveClassRow = {
  id: string;
  courseId: string | null;
  courseTitle: string;
  studentUid: string | null;
  groupId: string | null;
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

export default async function TeachingPage({ searchParams }: { searchParams: Promise<{ tab?: string; courseId?: string; section?: string; error?: string; submitted?: string; lesson?: string; live?: string; saved?: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const activeTab = ["dashboard", "majlis", "taqreer", "mukafaah", "profile", "course"].includes(String(params.tab ?? ""))
    ? String(params.tab)
    : params.saved === "taqreer" || params.error === "taqreer"
      ? "taqreer"
      : params.saved === "bank" || params.error === "bank" || params.error === "bank-locked"
        ? "profile"
        : params.live === "started" || params.live === "ended"
          ? "majlis"
          : "dashboard";
  const selectedCourseId = String(params.courseId ?? "").trim();
  const courseSection = ["students", "videos", "kithaab", "board"].includes(String(params.section ?? "")) ? String(params.section) : "";
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login?role=tutor&next=%2Fportal%2Fteaching");
  if (!["tutor", "super_admin"].includes(identity.role) || identity.approvalStatus !== "approved") redirect("/portal");

  if (identity.role === "tutor") {
    const activeAgreement = await getActiveTutorAgreement();
    if (activeAgreement && !(await hasTutorAcceptedVersion(identity.uid, activeAgreement.version))) {
      return (
        <section className="section portal-page">
          <div className="shell manager-shell" style={{ maxWidth: 780 }}>
            <div className="portal-subnav">
              <Link className="back-link" href="/portal">← Portal home</Link>
              <span className="eyebrow">Tutor Onboarding Agreement · {activeAgreement.version}</span>
            </div>
            <div className="manager-refund-card">
              <span className="eyebrow">Required before teaching access</span>
              <h1 style={{ marginTop: 8 }}>{activeAgreement.title}</h1>
              {activeAgreement.approvedBy && <p className="portal-subtle-copy">Reference: {activeAgreement.approvedBy}</p>}
              <div style={{ maxHeight: 360, overflowY: "auto", padding: 16, margin: "16px 0", borderRadius: 10, border: "1px solid #d5e8da", background: "#f8fcf9", whiteSpace: "pre-wrap", lineHeight: 1.75 }}>
                {activeAgreement.body}
              </div>
              <form action={acceptTutorAgreementAction}>
                <input type="hidden" name="agreementVersion" value={activeAgreement.version} />
                <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, fontWeight: 650 }}>
                  <input type="checkbox" name="acceptAgreement" required />
                  <span>I have read and agree to comply with {activeAgreement.title} ({activeAgreement.version}).</span>
                </label>
                <div className="manager-inline-action">
                  <button className="button button-primary" type="submit">Accept Agreement &amp; Enter Workspace →</button>
                  <LogoutButton />
                </div>
              </form>
            </div>
          </div>
        </section>
      );
    }
  }
  const { db } = getFirebaseAdmin();
  const isSuperAdmin = identity.role === "super_admin";
  const [courseRows, liveRows, tutorProfileDoc, remunerationSnap, majlisSnap, directStudentsSnap, studyMaterialsSnap] = await Promise.all([
    isSuperAdmin ? db.collection("courses").limit(500).get() : db.collection("courses").where("tutorUid", "==", identity.uid).get(),
    isSuperAdmin ? db.collection("liveClasses").limit(500).get() : db.collection("liveClasses").where("tutorUid", "==", identity.uid).limit(300).get(),
    db.collection("profiles").doc(identity.uid).get(),
    isSuperAdmin ? db.collection("tutorRemunerations").limit(500).get() : db.collection("tutorRemunerations").where("tutorUid", "==", identity.uid).limit(500).get(),
    db.collection("announcements").where("kind", "==", "live_class").limit(50).get(),
    isSuperAdmin ? Promise.resolve(null) : db.collection("profiles").where("tutorUid", "==", identity.uid).limit(500).get(),
    db.collection("studyMaterials").where("isPublished", "==", true).limit(300).get(),
  ]);
  const directStudentDocs = (directStudentsSnap?.docs ?? []).filter((doc) => doc.data().role === "student");
  const directStudentIds = directStudentDocs.map((doc) => doc.id);
  const directCourseIdSet = new Set(courseRows.docs.map((doc) => doc.id));

  const enrollmentMap = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  if (isSuperAdmin) {
    const snap = await db.collection("enrollments").limit(2500).get();
    snap.docs.forEach((doc) => enrollmentMap.set(doc.id, doc));
  } else {
    const chunkQueries: Promise<FirebaseFirestore.QuerySnapshot>[] = [];
    for (let i = 0; i < directStudentIds.length; i += 30) {
      chunkQueries.push(db.collection("enrollments").where("studentUid", "in", directStudentIds.slice(i, i + 30)).get());
    }
    const directCourseIds = Array.from(directCourseIdSet);
    for (let i = 0; i < directCourseIds.length; i += 30) {
      chunkQueries.push(db.collection("enrollments").where("courseId", "in", directCourseIds.slice(i, i + 30)).get());
    }
    const snaps = await Promise.all(chunkQueries);
    snaps.forEach((snap) => snap.docs.forEach((doc) => enrollmentMap.set(doc.id, doc)));
  }

  const courseDocMap = new Map<string, FirebaseFirestore.DocumentSnapshot>(courseRows.docs.map((doc) => [doc.id, doc]));
  if (!isSuperAdmin && directStudentIds.length > 0) {
    const directStudentIdSet = new Set(directStudentIds);
    const missingCourseIds = new Set<string>();
    enrollmentMap.forEach((doc) => {
      const d = doc.data();
      const sUid = String(d.studentUid ?? "");
      const cId = String(d.courseId ?? "");
      const state = String(d.state ?? "active");
      if (directStudentIdSet.has(sUid) && cId && state !== "expired" && !courseDocMap.has(cId)) {
        missingCourseIds.add(cId);
      }
    });
    const missingList = Array.from(missingCourseIds);
    const extraCourses = missingList.length
      ? await db.getAll(...missingList.map((cId) => db.collection("courses").doc(cId)))
      : [];
    extraCourses.forEach((doc) => {
      if (doc.exists) courseDocMap.set(doc.id, doc);
    });
  }
  const majlisMeetings = majlisSnap.docs
    .filter((doc) => doc.data().isPublished === true)
    .map((doc, idx) => {
      const d = doc.data();
      const dt = d.startsAt && typeof d.startsAt.toDate === "function" ? (d.startsAt.toDate() as Date) : null;
      return {
        id: doc.id,
        sl: idx + 1,
        title: String(d.title ?? "Majlis Meeting"),
        date: dt ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(dt) : "—",
        time: dt ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", timeStyle: "short" }).format(dt) : "—",
        meetingUrl: d.meetingUrl ? String(d.meetingUrl) : null,
      };
    });
  const tutorProfile = tutorProfileDoc.data() ?? {};
  let matId = tutorProfile.matId ? String(tutorProfile.matId) : "";
  if (!matId && identity.role === "tutor") {
    const allTutorsSnap = await db.collection("profiles").where("role", "==", "tutor").get();
    const existingIds = allTutorsSnap.docs
      .map((d) => String(d.data().matId ?? ""))
      .filter((v) => /^MAT-\d{3}$/.test(v));
    const nextNum = existingIds.length
      ? Math.max(...existingIds.map((v) => Number(v.slice(4)))) + 1
      : 1;
    matId = `MAT-${String(nextNum).padStart(3, "0")}`;
    await db.collection("profiles").doc(identity.uid).set({ matId }, { merge: true });
  }
  const bankDetails = (tutorProfile.bankDetails ?? {}) as { accountHolder?: string; accountNumber?: string; bankName?: string; ifscCode?: string };
  const bankLocked = Boolean(tutorProfile.bankDetailsSubmitted) && !isSuperAdmin;
  const remunerations = remunerationSnap.docs.map((doc, idx) => {
    const d = doc.data();
    return {
      id: doc.id,
      sl: idx + 1,
      courseTitle: String(d.courseTitle ?? "Course"),
      studentName: String(d.studentName ?? "Student"),
      dateLabel: formatTimestamp(d.date ?? d.createdAt),
      amountInr: Number(d.amountInr ?? 0),
      status: String(d.status ?? "pending"),
    };
  });
  const totalReceived = remunerations.filter((r) => r.status === "received").reduce((sum, r) => sum + r.amountInr, 0);
  const totalPending = remunerations.filter((r) => r.status !== "received").reduce((sum, r) => sum + r.amountInr, 0);

  const modulesByCourse: Map<string, AcademyModuleRow[]> = courseDocMap.size
    ? await getAllCourseModulesMap(new Set(courseDocMap.keys()))
    : new Map<string, AcademyModuleRow[]>();

  const courses = Array.from(courseDocMap.values()).map((courseDoc) => {
    const row = courseDoc.data() ?? {};
    const modules = (modulesByCourse.get(courseDoc.id) ?? []).map((mod) => ({
      id: mod.id,
      title: mod.title,
      sort_order: mod.sortOrder,
      lessons: mod.lessons.map((lessonDoc) => ({
        id: lessonDoc.id,
        title: lessonDoc.title,
        videoUrl: lessonDoc.videoUrl,
        pdfUrl: lessonDoc.pdfUrl,
        audioUrl: lessonDoc.audioUrl,
        sort_order: lessonDoc.sortOrder,
      })),
    }));
    return {
      id: courseDoc.id, title: String(row.title ?? ""), slug: String(row.slug ?? ""),
      tutorUid: row.tutorUid ? String(row.tutorUid) : "",
      summary: String(row.summary ?? ""), state: String(row.state ?? "draft"), priceInr: Number(row.priceInr ?? 0),
      introVideoUrl: row.introVideoUrl ? String(row.introVideoUrl) : null,
      syllabusPdfUrl: row.syllabusPdfUrl ? String(row.syllabusPdfUrl) : null,
      syllabusAudioUrl: row.syllabusAudioUrl ? String(row.syllabusAudioUrl) : null,
      kithaabBooks: Array.isArray(row.kithaabBooks)
        ? row.kithaabBooks
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && item.pdfUrl))
            .map((item, idx) => ({
              id: item.id ? String(item.id) : `kb_${idx}`,
              title: String(item.title ?? `Kithaab ${idx + 1}`),
              pdfUrl: String(item.pdfUrl ?? ""),
              audioUrl: item.audioUrl ? String(item.audioUrl) : null,
            }))
        : [],
      createdAt: row.createdAt, modules,
    };
  });
  courses.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));

  const courseById = new Map(courses.map((course) => [course.id, course]));
  const matchingEnrollments = Array.from(enrollmentMap.values()).filter((doc) => {
    const courseId = String(doc.data().courseId ?? "");
    const state = String(doc.data().state ?? "active");
    return courseById.has(courseId) && state !== "expired";
  });
  const studentUids = Array.from(new Set(matchingEnrollments.map((doc) => String(doc.data().studentUid ?? "")).filter(Boolean)));
  const studentProfiles = new Map<string, { name: string; email: string; tutorUid: string }>();
  directStudentDocs.forEach((doc) => {
    const d = doc.data();
    studentProfiles.set(doc.id, {
      name: String(d.displayName ?? "Student"),
      email: String(d.email ?? ""),
      tutorUid: String(d.tutorUid ?? ""),
    });
  });
  await Promise.all(studentUids.filter((uid) => !studentProfiles.has(uid)).map(async (uid) => {
    const snap = await db.collection("profiles").doc(uid).get();
    if (snap.exists) {
      const d = snap.data() ?? {};
      studentProfiles.set(uid, {
        name: String(d.displayName ?? "Student"),
        email: String(d.email ?? ""),
        tutorUid: String(d.tutorUid ?? ""),
      });
    }
  }));

  const enrolledStudents: AssignedStudentRow[] = matchingEnrollments
    .filter((doc) => {
      if (isSuperAdmin) return true;
      const row = doc.data();
      const studentUid = String(row.studentUid ?? "");
      const courseId = String(row.courseId ?? "");
      const studentTutorUid = studentProfiles.get(studentUid)?.tutorUid ?? "";
      const courseTutorUid = courseById.get(courseId)?.tutorUid ?? "";
      return studentTutorUid === identity.uid || (!studentTutorUid && courseTutorUid === identity.uid);
    })
    .map((doc) => {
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
  const enrolledStudentUids = new Set(enrolledStudents.map((s) => s.studentUid));
  const directAssignedStudents: AssignedStudentRow[] = directStudentDocs
    .filter((doc) => !enrolledStudentUids.has(doc.id))
    .map((doc) => ({
      enrollmentId: "direct-" + doc.id,
      studentUid: doc.id,
      studentName: String(doc.data().displayName ?? "Student"),
      studentEmail: String(doc.data().email ?? ""),
      courseId: "",
      courseTitle: "Course pending assignment",
      state: "active",
    }));
  const assignedStudents: AssignedStudentRow[] = [...enrolledStudents, ...directAssignedStudents];

  const liveClasses: LiveClassRow[] = liveRows.docs.map((doc) => {
    const row = doc.data();
    return {
      id: doc.id,
      courseId: row.courseId ? String(row.courseId) : null,
      courseTitle: String(row.courseTitle ?? "Live Class"),
      studentUid: row.studentUid ? String(row.studentUid) : null,
      groupId: row.groupId ? String(row.groupId) : null,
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
          <div><strong>{identity.displayName}</strong>{matId && <small style={{ fontWeight: 700, color: "#16834a" }}>{matId}</small>}<small>{identity.email}</small></div>
        </div>
        <nav aria-label="Tutor navigation">
          <Link href="/portal/teaching?tab=dashboard" className={activeTab === "dashboard" ? "active" : ""}><span aria-hidden="true">⊞</span> Dashboard</Link>
          <Link href="/portal/teaching?tab=majlis" className={activeTab === "majlis" ? "active" : ""}><span aria-hidden="true">◉</span> Majlis</Link>
          <Link href="/portal/teaching?tab=taqreer" className={activeTab === "taqreer" ? "active" : ""}><span aria-hidden="true">▤</span> Taqreer</Link>
          <Link href="/portal/teaching?tab=mukafaah" className={activeTab === "mukafaah" ? "active" : ""}><span aria-hidden="true">◈</span> Mukafa&apos;ah</Link>
          <Link href="/portal/teaching?tab=profile" className={activeTab === "profile" ? "active" : ""}><span aria-hidden="true">◎</span> Profile</Link>
          <Link href="/portal/schedules"><span aria-hidden="true">◷</span> Schedules</Link>
          <Link href="/portal/progress"><span aria-hidden="true">✳</span> Progress</Link>
          <Link href="/portal/exams"><span aria-hidden="true">✓</span> Exams</Link>
          <Link href="/portal/notifications"><span aria-hidden="true">◉</span> Alerts</Link>
          <Link href="/portal/tickets"><span aria-hidden="true">✉</span> Support</Link>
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

        {activeTab === "dashboard" && <section className="tutor-dash-section" id="my-courses">
          <div className="section-heading tutor-heading"><div><span className="eyebrow">Teaching workspace</span><h2>Assigned students &amp; courses</h2></div></div>
          {courses.length ? <div className="tutor-card-grid">{courses.map((course) => {
            const lessonCount = course.modules.reduce((total, item) => total + item.lessons.length, 0);
            const courseStudents = assignedStudents.filter((student) => student.courseId === course.id);
            return <article className="tutor-grid-card tutor-grid-card-clickable" key={course.id}>
              <Link href={"/portal/teaching?tab=course&courseId=" + course.id} className="tutor-grid-card-link">
                <div className="tutor-grid-card-banner">
                  <span className="tutor-grid-letter">{course.title.charAt(0).toUpperCase()}</span>
                </div>
                <div className="tutor-grid-card-body">
                  <h3>{course.title}</h3>
                  <p>{course.summary || "Structured lessons and live guidance."}</p>
                  <div className="tutor-grid-meta">
                    <span>{courseStudents.length} {courseStudents.length === 1 ? "student" : "students"}</span>
                    <span>{course.modules.length} modules · {lessonCount} lessons</span>
                  </div>
                </div>
              </Link>
            </article>;
          })}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>No courses assigned yet</h2><p>Ask the academy manager to assign a course to you.</p></div></div>}
        </section>}

        {activeTab === "course" && (() => {
          const activeCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0];
          if (!activeCourse) {
            return <section className="tutor-dash-section"><div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>Course not found</h3><p>Return to Dashboard to pick an assigned course.</p></div><Link className="button button-primary" href="/portal/teaching?tab=dashboard">Back to Dashboard</Link></div></section>;
          }
          const courseStudents = assignedStudents.filter((s) => s.courseId === activeCourse.id);
          const linkedMaterials = studyMaterialsSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as { id: string; courseId?: string; title?: string; pdfUrl?: string; videoUrl?: string; audioUrl?: string })
            .filter((m) => String(m.courseId ?? "") === activeCourse.id);
          const courseVideos = [
            ...(activeCourse.introVideoUrl ? [{ id: "intro", title: "Course Intro Video", url: activeCourse.introVideoUrl }] : []),
            ...activeCourse.modules.flatMap((m) => m.lessons.filter((l) => l.videoUrl).map((l) => ({ id: l.id, title: `${m.title} · ${l.title}`, url: l.videoUrl! }))),
            ...linkedMaterials.filter((m) => m.videoUrl).map((m) => ({ id: `mat-v-${m.id}`, title: String(m.title ?? "Study Video"), url: String(m.videoUrl) })),
          ];
          const courseBooks: KithaabBook[] = [
            ...(activeCourse.syllabusPdfUrl ? [{
              id: "syllabus",
              title: `${activeCourse.title} · Kithaab`,
              proxyUrl: `/api/kithaab/pdf?courseId=${encodeURIComponent(activeCourse.id)}&bookId=syllabus`,
              audioUrl: activeCourse.syllabusAudioUrl ?? null,
            }] : []),
            ...activeCourse.kithaabBooks.map((b) => {
              const bId = `coursebook:${b.id}`;
              return {
                id: bId,
                title: b.title,
                proxyUrl: `/api/kithaab/pdf?courseId=${encodeURIComponent(activeCourse.id)}&bookId=${encodeURIComponent(bId)}`,
                audioUrl: b.audioUrl ?? null,
              };
            }),
            ...activeCourse.modules.flatMap((m) =>
              m.lessons.filter((l) => l.pdfUrl).map((l) => {
                const bId = `lesson:${m.id}:${l.id}`;
                return {
                  id: bId,
                  title: `${m.title} · ${l.title}`,
                  proxyUrl: `/api/kithaab/pdf?courseId=${encodeURIComponent(activeCourse.id)}&bookId=${encodeURIComponent(bId)}`,
                  audioUrl: l.audioUrl ?? null,
                };
              }),
            ),
            ...linkedMaterials.filter((m) => m.pdfUrl).map((m) => {
              const bId = `material:${m.id}`;
              return {
                id: bId,
                title: String(m.title ?? "Kithaab PDF"),
                proxyUrl: `/api/kithaab/pdf?courseId=${encodeURIComponent(activeCourse.id)}&bookId=${encodeURIComponent(bId)}`,
                audioUrl: m.audioUrl ? String(m.audioUrl) : null,
              };
            }),
          ];
          const baseHref = `/portal/teaching?tab=course&courseId=${activeCourse.id}`;
          const activeCourseLive = activeLiveClasses.find((live) => live.courseId === activeCourse.id && !live.studentUid);
          const sectionLabels: Record<string, string> = {
            students: "Enrolled Students",
            videos: "Course Videos",
            kithaab: "Kithaab & PDFs",
            board: "Interactive Board",
          };
          return <section className="tutor-dash-section" id="course-workspace">
            <div className="section-heading portal-section-heading">
              <div>
                <Link className="back-link" href={courseSection ? baseHref : "/portal/teaching?tab=dashboard"}>
                  {courseSection ? `← Back to ${activeCourse.title}` : "← Back to courses"}
                </Link>
                <h2>{courseSection ? `${activeCourse.title} · ${sectionLabels[courseSection]}` : activeCourse.title}</h2>
              </div>
              {activeCourseLive && <Link className="button button-primary" href={`/api/classroom/redirect?id=${activeCourseLive.id}`} target="_blank" rel="noopener noreferrer">Join Live Class <span aria-hidden="true">↗</span></Link>}
            </div>
            {!courseSection && <div className="tutor-course-hub-grid">
              <Link className={"tutor-hub-card" + (courseSection === "students" ? " active" : "")} href={`${baseHref}&section=students`}>
                <span className="tutor-hub-icon" aria-hidden="true">◎</span>
                <strong>Students</strong>
                <small>{courseStudents.length} enrolled</small>
              </Link>
              <Link className={"tutor-hub-card" + (courseSection === "videos" ? " active" : "")} href={`${baseHref}&section=videos`}>
                <span className="tutor-hub-icon" aria-hidden="true">▶</span>
                <strong>Videos</strong>
                <small>{courseVideos.length} video{courseVideos.length === 1 ? "" : "s"}</small>
              </Link>
              <Link className={"tutor-hub-card" + (courseSection === "kithaab" ? " active" : "")} href={`${baseHref}&section=kithaab`}>
                <span className="tutor-hub-icon" aria-hidden="true">▤</span>
                <strong>Kithaab</strong>
                <small>{courseBooks.length} PDF{courseBooks.length === 1 ? "" : "s"}</small>
              </Link>
              <Link className={"tutor-hub-card" + (courseSection === "board" ? " active" : "")} href={`${baseHref}&section=board`}>
                <span className="tutor-hub-icon" aria-hidden="true">✎</span>
                <strong>Board</strong>
                <small>Interactive whiteboard</small>
              </Link>
            </div>}

            {courseSection === "students" && <div className="tutor-dash-section">
              <div className="tutor-table-wrap">
                <div className="tutor-table-header"><h3>Individual Students</h3></div>
                <table className="tutor-table"><thead><tr><th>Sl No</th><th>Student</th><th>Class Type</th><th>Action</th></tr></thead><tbody>
                  {courseStudents.length ? courseStudents.map((s, idx) => {
                    const studentLive = activeLiveClasses.find((live) => live.courseId === activeCourse.id && live.studentUid === s.studentUid);
                    return <tr key={s.enrollmentId}>
                      <td>{idx + 1}</td>
                      <td><strong>{s.studentName}</strong></td>
                      <td><span className={"state-pill state-" + s.state}>Individual</span></td>
                      <td><a className="button button-primary button-xs" href={studentLive ? `/api/classroom/redirect?id=${studentLive.id}` : `/api/classroom/redirect?courseId=${activeCourse.id}&studentUid=${s.studentUid}`} target="_blank" rel="noopener noreferrer">Join Class ↗</a></td>
                    </tr>;
                  }) : <tr><td colSpan={4} style={{ textAlign: "center", padding: "20px" }}>No individual students enrolled yet.</td></tr>}
                </tbody></table>
              </div>
              <div className="tutor-table-wrap">
                <div className="tutor-table-header"><h3>Assigned Groups</h3></div>
                <table className="tutor-table"><thead><tr><th>Sl No</th><th>Group Name</th><th>Active Students</th><th>Action</th></tr></thead><tbody>
                  <tr>
                    <td>1</td>
                    <td><strong>{courseStudents.length ? courseStudents.map((s) => s.studentName).join(", ") : `${activeCourse.title} · Batch 1`}</strong></td>
                    <td>{courseStudents.length ? `${courseStudents.length} active` : "None"}</td>
                    <td><a className="button button-primary button-xs" href={activeCourseLive ? `/api/classroom/redirect?id=${activeCourseLive.id}` : `/api/classroom/redirect?courseId=${activeCourse.id}&groupId=batch`} target="_blank" rel="noopener noreferrer">Join Class ↗</a></td>
                  </tr>
                </tbody></table>
              </div>
            </div>}

            {courseSection === "videos" && (courseVideos.length ? <div className="manager-data-list">{courseVideos.map((v) => <article className="manager-data-row" key={v.id}><div><strong>{v.title}</strong><small>{v.url}</small></div><a className="button button-primary" href={v.url} target="_blank" rel="noreferrer">Watch Video ↗</a></article>)}</div> : <div className="empty-catalog"><div className="empty-symbol">▶</div><div><h3>No videos added yet</h3><p>Videos added by the manager to {activeCourse.title} will appear here.</p></div></div>)}

            {courseSection === "kithaab" && (courseBooks.length ? <KithaabReader books={courseBooks} courseTitle={activeCourse.title} /> : <div className="empty-catalog"><div className="empty-symbol">▤</div><div><h3>No Kithaab / PDFs added yet</h3><p>Books and PDFs added by the admin or manager to {activeCourse.title} will appear here.</p></div></div>)}

            {courseSection === "board" && <div className="empty-catalog">
              <div className="empty-symbol" aria-hidden="true">✎</div>
              <div><h3>Teaching Whiteboard</h3><p>Open the interactive digital board for {activeCourse.title} during your live class.</p></div>
              <a className="button button-primary" href="https://excalidraw.com" target="_blank" rel="noreferrer">Open Whiteboard ↗</a>
            </div>}
          </section>;
        })()}

        {activeTab === "majlis" && <section className="tutor-dash-section" id="live-classes">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Monthly Meetings</span><h2>Majlis</h2></div></div>
          <div className="tutor-table-wrap">
            <table className="tutor-table"><thead><tr><th>Sl No</th><th>Meeting Title</th><th>Date</th><th>Time</th><th>Action</th></tr></thead><tbody>
              {majlisMeetings.length ? majlisMeetings.map((m) => <tr key={m.id}>
                <td>{m.sl}</td>
                <td><strong>{m.title}</strong></td>
                <td>{m.date}</td>
                <td>{m.time}</td>
                <td>{m.meetingUrl ? <a className="button button-primary button-xs" href={m.meetingUrl} target="_blank" rel="noreferrer">Join Majlis ↗</a> : <span className="portal-subtle-copy">Link pending</span>}</td>
              </tr>) : <tr><td colSpan={5} style={{ textAlign: "center", padding: "20px" }}>No Majlis meetings scheduled yet.</td></tr>}
            </tbody></table>
          </div>
          {activeLiveClasses.length > 0 && <div className="live-class-list">
            {activeLiveClasses.map((item) => <article className="live-class-card" key={item.id}>
              <div>
                <span className={"state-pill " + (item.status === "live" ? "state-live" : "state-pending")}>{item.status === "live" ? "LIVE NOW" : "PAUSED BY MENTOR"}</span>
                <h3>{item.title}</h3>
                <p>{item.courseTitle} · Started {item.startedAtLabel}</p>
                {item.mentorNote && <p className="mentor-session-notes">Mentor note: {item.mentorNote}</p>}
              </div>
              <div className="manager-inline-action">
                {item.status === "live" && <Link className="button button-primary" href={`/portal/classroom/${item.id}`}>Open live classroom <span aria-hidden="true">→</span></Link>}
                <form action={endLiveClassAction}><input type="hidden" name="liveClassId" value={item.id} /><button className="button button-outline" type="submit">End class</button></form>
              </div>
            </article>)}
          </div>}
        </section>}

        {activeTab === "taqreer" && <section className="tutor-dash-section" id="taqreer">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Weekly Assessment</span><h2>Taqreer</h2></div></div>
          <div className="tutor-info-banner">Reports can be submitted on Sundays (or anytime for weekly review).</div>
          {params.saved === "taqreer" && <p className="form-notice form-success" role="status">Taqreer report submitted.</p>}
          {params.error === "taqreer" && <p className="form-notice form-error" role="alert">Enter portions covered before submitting.</p>}
          {enrolledStudents.length ? <div className="tutor-table-wrap"><table className="tutor-table"><thead><tr><th>Student Name</th><th>Course</th><th>Attendance</th><th>Portions Covered</th><th>Remarks</th><th>Action</th></tr></thead><tbody>
            {enrolledStudents.map((item) => <tr key={"tq-" + item.enrollmentId}>
              <td><strong>{item.studentName}</strong></td>
              <td>{item.courseTitle}</td>
              <td colSpan={4}>
                <form action={submitTaqreerReportAction} className="taqreer-inline-form">
                  <input type="hidden" name="studentUid" value={item.studentUid} />
                  <input type="hidden" name="studentName" value={item.studentName} />
                  <input type="hidden" name="courseId" value={item.courseId} />
                  <input type="hidden" name="courseTitle" value={item.courseTitle} />
                  <select name="attendance" defaultValue="Present" aria-label="Attendance"><option value="Present">Present</option><option value="Absent">Absent</option><option value="Late">Late</option></select>
                  <input name="portionsCovered" required minLength={2} maxLength={300} placeholder="Portions covered" />
                  <input name="remarks" maxLength={500} placeholder="Remarks" />
                  <button className="button button-primary button-xs" type="submit">Submit</button>
                </form>
              </td>
            </tr>)}
          </tbody></table></div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">▤</div><div><h3>No assigned students yet</h3><p>Students enrolled in your courses will appear here for weekly Taqreer.</p></div></div>}
        </section>}

        {activeTab === "mukafaah" && <section className="tutor-dash-section" id="mukafaah">
          <div className="section-heading portal-section-heading">
            <div><span className="eyebrow">Remuneration</span><h2>Mukafa&apos;ah</h2></div>
            <div className="mukafaah-totals"><span>Total Received: <strong>₹{totalReceived}/-</strong></span><span>Total Pending: <strong>₹{totalPending}/-</strong></span></div>
          </div>
          {remunerations.length ? <div className="tutor-table-wrap"><table className="tutor-table"><thead><tr><th>Sl No</th><th>Course</th><th>Student</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead><tbody>
            {remunerations.map((row) => <tr key={row.id}><td>{row.sl}</td><td>{row.courseTitle}</td><td>{row.studentName}</td><td>{row.dateLabel}</td><td>₹{row.amountInr}</td><td><span className={"state-pill " + (row.status === "received" ? "state-active" : "state-pending")}>{row.status === "received" ? "Received" : "Pending"}</span></td></tr>)}
          </tbody></table></div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">◈</div><div><h3>No remuneration entries yet</h3><p>Your completed class payouts and pending remuneration will appear here.</p></div></div>}
        </section>}

        {activeTab === "profile" && <section className="tutor-dash-section" id="profile">
          <div className="section-heading portal-section-heading"><div><span className="eyebrow">Account</span><h2>My Profile</h2></div></div>
          {params.saved === "bank" && <p className="form-notice form-success" role="status">Bank details saved.</p>}
          {params.error === "bank" && <p className="form-notice form-error" role="alert">Check all bank detail fields and try again.</p>}
          <div className="tutor-profile-grid">
            <article className="tutor-profile-card">
              <span className="tutor-profile-avatar">{identity.displayName.charAt(0).toUpperCase()}</span>
              <h3>{identity.displayName}</h3>
              {matId && <span className="state-pill state-active">{matId}</span>}
              <p>{identity.email}</p>
              {tutorProfile.phone && <p>{String(tutorProfile.phone)}</p>}
              <span className="state-pill state-active">Approved Tutor</span>
            </article>
            <article className="tutor-bank-card">
              <h3>Bank Details</h3>
              {bankLocked
                ? <div className="tutor-info-banner">Bank details have already been submitted and cannot be updated.</div>
                : <div className="tutor-info-banner">Important: Once you submit your bank details, they cannot be updated later. Please verify carefully before saving.</div>}
              <form action={saveTutorBankDetailsAction} className="mentor-session-form">
                <div className="manager-form-grid">
                  <label>Account Holder Name<input name="accountHolder" required minLength={2} maxLength={120} defaultValue={bankDetails.accountHolder ?? ""} disabled={bankLocked} placeholder="Full name as in bank" /></label>
                  <label>Account Number<input name="accountNumber" required minLength={6} maxLength={40} defaultValue={bankDetails.accountNumber ?? ""} disabled={bankLocked} placeholder="Account number" /></label>
                  <label>Bank Name<input name="bankName" required minLength={2} maxLength={120} defaultValue={bankDetails.bankName ?? ""} disabled={bankLocked} placeholder="e.g. State Bank of India" /></label>
                  <label>IFSC Code<input name="ifscCode" required minLength={4} maxLength={20} defaultValue={bankDetails.ifscCode ?? ""} disabled={bankLocked} placeholder="e.g. SBIN0070177" /></label>
                  <label className="manager-form-wide">Phone Number<input name="phone" maxLength={20} defaultValue={String(tutorProfile.phone ?? "")} disabled={bankLocked} placeholder="Mobile number" /></label>
                </div>
                {!bankLocked && <button className="button button-primary" type="submit">Save Bank Details <span aria-hidden="true">→</span></button>}
              </form>
            </article>
          </div>
        </section>}
      </main>
    </div>
  </div></section>;
}
