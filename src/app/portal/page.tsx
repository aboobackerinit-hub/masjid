import Link from "next/link";
import { redirect } from "next/navigation";
import { CourseCard } from "@/components/course-card";
import { KithaabReader, type KithaabBook } from "@/components/kithaab-reader";
import { LogoutButton } from "@/components/logout-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, getFirebaseProfile } from "@/lib/firebase/server-auth";
import { getPublishedAnnouncements, getPublishedStudyMaterials, getVideoEmbedUrl, mapFirebaseCourse, type Course, type StudyMaterial } from "@/lib/courses";

export const dynamic = "force-dynamic";

const roleNames: Record<string, string> = {
  student: "Student", tutor: "Tutor", mentor: "Mentor", manager: "Manager", super_admin: "Super administrator",
};

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ enrolled?: string; refund?: string; courseId?: string }> }) {
  const params = await searchParams;
  if (!isFirebaseAdminConfigured()) {
    return <section className="section"><div className="shell status-panel"><span className="eyebrow">Learning portal · Firebase</span><h1>Finish server setup</h1><p>The Firebase web app is configured. Add the Firebase Admin service account to the server to enable secure sign-in sessions and learning progress.</p><Link className="button button-primary" href="/login">Go to log in</Link></div></section>;
  }
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role === "manager" && identity.approvalStatus === "approved") redirect("/portal/manager");
  if (identity.role === "super_admin" && identity.approvalStatus === "approved") redirect("/portal/admin");
  if (identity.role === "tutor" && identity.approvalStatus === "approved") redirect("/portal/teaching");
  if (identity.role === "mentor" && identity.approvalStatus === "approved") redirect("/portal/mentoring");
  const profile = await getFirebaseProfile(identity.uid);
  const displayName = String(profile?.displayName ?? identity.displayName ?? identity.email?.split("@")[0] ?? "Learner");
  const announcements = await getPublishedAnnouncements(5);
  const role = identity.role;

  if (role !== "student" && identity.approvalStatus !== "approved") {
    return <section className="section"><div className="shell status-panel"><span className="eyebrow">{roleNames[role] ?? "Academy portal"}</span><h1>Your access is under review</h1><p>The academy team must approve this account before its staff portal becomes available.</p><LogoutButton /></div></section>;
  }

  let courses: Course[] = [];
  let enrollmentCount = 0;
  let activeLiveClasses: { id: string; title: string; courseTitle: string; tutorName: string; meetingUrl: string }[] = [];
  let courseMaterials: StudyMaterial[] = [];
  let activeCourse: Course | null = null;
  let activeCourseBooks: KithaabBook[] = [];
  let activeCourseModules: { id: string; title: string; description: string; sort_order: number; lessons: { id: string; title: string; summary: string; video_url: string | null; pdf_url: string | null; sort_order: number }[] }[] = [];

  if (role === "student") {
    const { db } = getFirebaseAdmin();
    const rows = await db.collection("enrollments").where("studentUid", "==", identity.uid).get();
    const activeRows = rows.docs.filter((row) => row.data().state === "active");
    const enrolledCourseIds = new Set(activeRows.map((row) => String(row.data().courseId ?? "")).filter(Boolean));
    courses = (await Promise.all(activeRows.map(async (row) => {
      const courseId = String(row.data().courseId ?? "");
      const courseDoc = await db.collection("courses").doc(courseId).get();
      return courseDoc.exists ? mapFirebaseCourse(courseDoc.id, courseDoc.data()!) : null;
    }))).filter((course): course is Course => course !== null);
    enrollmentCount = courses.length;

    const [liveRows, materialsRes] = await Promise.all([
      db.collection("liveClasses").where("status", "==", "live").limit(50).get(),
      getPublishedStudyMaterials(60),
    ]);
    const studentTutorUid = profile?.tutorUid ? String(profile.tutorUid) : "";
    const courseTutorById = new Map(courses.map((course) => [course.id, course.tutor_id ? String(course.tutor_id) : ""]));
    activeLiveClasses = liveRows.docs
      .filter((doc) => {
        const d = doc.data();
        const cId = d.courseId ? String(d.courseId) : "";
        if (cId && !enrolledCourseIds.has(cId)) return false;
        if (d.studentUid && String(d.studentUid) !== identity.uid) return false;
        const effectiveTutorUid = studentTutorUid || (cId ? courseTutorById.get(cId) ?? "" : "");
        if (effectiveTutorUid && d.tutorUid && String(d.tutorUid) !== effectiveTutorUid) return false;
        return true;
      })
      .map((doc) => ({
        id: doc.id,
        title: String(doc.data().title ?? "Live Class"),
        courseTitle: String(doc.data().courseTitle ?? "Academy session"),
        tutorName: String(doc.data().tutorName ?? "Tutor"),
        meetingUrl: String(doc.data().meetingUrl ?? ""),
      }));
    courseMaterials = materialsRes.materials.filter((item) => !item.course_id || enrolledCourseIds.has(item.course_id));

    activeCourse = (params.courseId ? courses.find((c) => c.id === params.courseId) : null) ?? courses[0] ?? null;
    if (activeCourse) {
      const moduleSnapshots = await db.collection("courses").doc(activeCourse.id).collection("modules").get();
      activeCourseModules = await Promise.all(moduleSnapshots.docs.map(async (moduleDoc) => {
        const data = moduleDoc.data();
        const lessons = await moduleDoc.ref.collection("lessons").get();
        return {
          id: moduleDoc.id,
          title: String(data.title ?? ""),
          description: String(data.description ?? ""),
          sort_order: Number(data.sortOrder ?? 0),
          lessons: lessons.docs.map((lesson) => ({
            id: lesson.id,
            title: String(lesson.data().title ?? ""),
            summary: String(lesson.data().summary ?? ""),
            video_url: lesson.data().videoUrl ? String(lesson.data().videoUrl) : null,
            pdf_url: lesson.data().pdfUrl ? String(lesson.data().pdfUrl) : null,
            audio_url: lesson.data().audioUrl ? String(lesson.data().audioUrl) : null,
            sort_order: Number(lesson.data().sortOrder ?? 0),
          })).sort((a, b) => a.sort_order - b.sort_order),
        };
      }));
      activeCourseModules.sort((a, b) => a.sort_order - b.sort_order);

      const courseIdSafe = encodeURIComponent(activeCourse.id);
      activeCourseBooks = [
        ...(activeCourse.syllabus_pdf_url
          ? [{
              id: "syllabus",
              title: `${activeCourse.title} · Kithaab`,
              proxyUrl: `/api/kithaab/pdf?courseId=${courseIdSafe}&bookId=syllabus`,
              audioUrl: activeCourse.syllabus_audio_url ?? null,
            }]
          : []),
        ...(activeCourse.kithaab_books ?? []).map((b) => {
          const bId = `coursebook:${b.id}`;
          return {
            id: bId,
            title: b.title,
            proxyUrl: `/api/kithaab/pdf?courseId=${courseIdSafe}&bookId=${encodeURIComponent(bId)}`,
            audioUrl: b.audioUrl ?? null,
          };
        }),
        ...activeCourseModules.flatMap((m) =>
          m.lessons
            .filter((l) => l.pdf_url)
            .map((l) => {
              const bId = `lesson:${m.id}:${l.id}`;
              return {
                id: bId,
                title: `${m.title} · ${l.title}`,
                proxyUrl: `/api/kithaab/pdf?courseId=${courseIdSafe}&bookId=${encodeURIComponent(bId)}`,
                audioUrl: (l as { audio_url?: string | null }).audio_url ?? null,
              };
            }),
        ),
        ...courseMaterials
          .filter((item) => item.course_id === activeCourse!.id && item.pdf_url)
          .map((item) => {
            const bId = `material:${item.id}`;
            return {
              id: bId,
              title: item.title,
              proxyUrl: `/api/kithaab/pdf?courseId=${courseIdSafe}&bookId=${encodeURIComponent(bId)}`,
              audioUrl: item.audio_url ?? null,
            };
          }),
      ];
    }
  }

  return (
    <section className="portal-page section"><div className="shell">
      <div className="portal-topline"><div className="portal-brandline"><span className="portal-avatar">{displayName.charAt(0).toUpperCase()}</span><div><span className="eyebrow">{roleNames[role] ?? "Academy portal"}</span><h1>As-salamu alaykum, {displayName.split(" ")[0]}.</h1></div></div><LogoutButton /></div>
      {role === "student" ? <>
        {params.enrolled && <p className="form-notice form-success" role="status">You’re enrolled. Your course is ready in your learning library.</p>}
        <div className="portal-welcome"><div><span className="eyebrow">Your learning space</span><h2>Keep your learning moving.</h2><p>Join your live classes, flip through your Kithaab books, and follow your lessons.</p></div><Link className="button button-light" href="/courses">Explore courses <span aria-hidden="true">→</span></Link></div>
        <div className="portal-stats"><article><span>Enrolled courses</span><strong>{enrollmentCount}</strong></article><article><span>Account email</span><strong className="portal-email">{identity.email}</strong></article><article><span>Live classes now</span><strong>{activeLiveClasses.length}</strong></article></div>
        {activeLiveClasses.length > 0 && <section className="portal-live-banner"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Live classroom</span><h2>Join your live classes</h2></div></div><div className="live-class-list">{activeLiveClasses.map((live) => <article className="live-class-card" key={live.id}><div><span className="state-pill state-live">LIVE NOW</span><h3>{live.title}</h3><p>{live.courseTitle} · Tutor: {live.tutorName}</p></div><a className="button button-primary" href={`/api/classroom/redirect?id=${live.id}`} target="_blank" rel="noopener noreferrer">Join Class <span aria-hidden="true">↗</span></a></article>)}</div></section>}

        <div className="section-heading portal-section-heading"><div><span className="eyebrow">Your library</span><h2>My classes</h2></div></div>
        {courses.length ? <div className="course-grid">{courses.map((course) => <CourseCard course={course} key={course.id} hrefOverride={`/portal?courseId=${course.id}#kithaab`} actionLabel="Open Kithaab & Lessons" />)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h3>Your first course is waiting</h3><p>When you enroll in a class, your Kithaab books and live classes will appear here.</p></div><Link className="button button-primary" href="/courses">Explore courses <span aria-hidden="true">→</span></Link></div>}

        {activeCourse && (
          <section className="portal-announcements" id="kithaab">
            <div className="section-heading portal-section-heading">
              <div>
                <span className="eyebrow">Enrolled Kithaab Library</span>
                <h2>{activeCourse.title} · Kithaab &amp; Lessons</h2>
              </div>
              {courses.length > 1 && (
                <div className="kithaab-book-tabs">
                  {courses.map((c) => (
                    <Link key={c.id} href={`/portal?courseId=${c.id}#kithaab`} className={`kithaab-book-tab${c.id === activeCourse!.id ? " active" : ""}`}>
                      {c.title}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {activeCourseBooks.length > 0 ? (
              <KithaabReader books={activeCourseBooks} courseTitle={activeCourse.title} />
            ) : (
              <div className="empty-catalog">
                <div className="empty-symbol" aria-hidden="true">▤</div>
                <div>
                  <h3>No Kithaab PDFs uploaded for this course yet</h3>
                  <p>Books added by the academy for {activeCourse.title} will appear here as soon as they are uploaded.</p>
                </div>
              </div>
            )}

            {activeCourseModules.length > 0 && (
              <div className="curriculum-block" style={{ marginTop: 28 }}>
                <div className="curriculum-heading"><div><span className="eyebrow">Lessons</span><h3>Course modules &amp; videos</h3></div><span>{activeCourseModules.length} {activeCourseModules.length === 1 ? "module" : "modules"}</span></div>
                <div className="curriculum-list">
                  {activeCourseModules.map((module) => (
                    <article className="module-row" key={module.id}>
                      <div className="module-symbol">＋</div>
                      <div>
                        <h3>{module.title}</h3>
                        {module.description && <p>{module.description}</p>}
                        {module.lessons.length > 0 && (
                          <ul className="lesson-media-list">
                            {module.lessons.map((lesson) => {
                              const videoEmbed = getVideoEmbedUrl(lesson.video_url);
                              return (
                                <li key={lesson.id}>
                                  <div className="lesson-row-head"><strong>{lesson.title}</strong></div>
                                  {lesson.summary && <p className="lesson-row-summary">{lesson.summary}</p>}
                                  {videoEmbed?.type === "iframe" && <div className="video-frame video-frame-sm"><iframe src={videoEmbed.src} title={lesson.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>}
                                  {videoEmbed?.type === "video" && <video className="video-player" controls src={videoEmbed.src} />}
                                  {(videoEmbed?.type === "link" || lesson.pdf_url) && (
                                    <div className="media-links-row">
                                      {videoEmbed?.type === "link" && <a className="media-chip" href={videoEmbed.src} target="_blank" rel="noreferrer">Watch video ↗</a>}
                                      {lesson.pdf_url && <a className="media-chip" href={`/api/kithaab/pdf?courseId=${encodeURIComponent(activeCourse!.id)}&bookId=${encodeURIComponent(`lesson:${module.id}:${lesson.id}`)}`} target="_blank" rel="noreferrer">Open lesson PDF ↗</a>}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {courseMaterials.filter((m) => !m.course_id).length > 0 && <section className="portal-announcements"><div className="section-heading portal-section-heading"><div><span className="eyebrow">General study resources</span><h2>PDFs &amp; recorded videos</h2></div><Link className="text-link" href="/study-materials">All study materials <span aria-hidden="true">→</span></Link></div><div className="portal-announcement-grid">{courseMaterials.filter((m) => !m.course_id).slice(0, 6).map((item) => <article key={item.id}><span className="eyebrow">{item.kind.toUpperCase()}</span><h3>{item.title}</h3>{item.description && <p>{item.description}</p>}<div className="media-links-row">{item.pdf_url && <a href={`/api/kithaab/pdf?materialId=${encodeURIComponent(item.id)}`} target="_blank" rel="noreferrer" className="media-chip">Open PDF ↗</a>}{item.video_url && <a href={item.video_url} target="_blank" rel="noreferrer" className="media-chip">Watch Video ↗</a>}{item.audio_url && <audio controls preload="metadata" src={item.audio_url} style={{ height: 32, maxWidth: "100%" }} />}</div></article>)}</div></section>}
      </> : <div className="portal-welcome portal-role-welcome"><div><span className="eyebrow">{roleNames[role] ?? "Academy portal"}</span><h2>Your academy workspace</h2><p>{role === "tutor" ? "Create course drafts, organize lessons, and submit your work for review." : role === "mentor" ? "Mentor assignments and session tools are being prepared for the academy." : "Manage academy access and course publishing."}</p></div>{role === "tutor" && <Link className="button button-light" href="/portal/teaching">Open tutor workspace <span aria-hidden="true">→</span></Link>}{role === "super_admin" && <Link className="button button-light" href="/portal/admin">Open administration <span aria-hidden="true">→</span></Link>}</div>}
      {announcements.length > 0 && <section className="portal-announcements"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Academy updates</span><h2>Announcements &amp; live classes</h2></div></div><div className="portal-announcement-grid">{announcements.map((item) => <article key={item.id}><span className="eyebrow">{item.kind === "live_class" ? "Live class" : "Announcement"}</span><h3>{item.title}</h3><p>{item.body}</p>{item.starts_at && <time dateTime={item.starts_at}>{new Date(item.starts_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>}{item.meeting_url && <a href={item.meeting_url} target="_blank" rel="noreferrer" className="text-link">Open class link <span aria-hidden="true">↗</span></a>}</article>)}</div></section>}
    </div></section>
  );
}
