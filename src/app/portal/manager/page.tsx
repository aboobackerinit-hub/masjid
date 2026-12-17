import Link from "next/link";
import { redirect } from "next/navigation";
import {
  addManagerLessonAction,
  archiveManagerCourseAction,
  assignMentorAction,
  assignTutorMentorAction,
  createAnnouncementAction,
  deleteManagerLessonAction,
  deleteStudyMaterialAction,
  enrollStudentAction,
  reviewApplicationAction,
  reviewRefundAction,
  saveManagerCourseAction,
  saveStudyMaterialAction,
  setAnnouncementPublishedAction,
  setEnrollmentStateAction,
  setStudyMaterialPublishedAction,
} from "@/app/portal/manager/actions";
import { ManagerRefundButton } from "@/components/manager-refund-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { formatPrice, mapFirebaseCourse, type Course } from "@/lib/courses";

export const dynamic = "force-dynamic";

type ManagerDataRow = { id: string; [key: string]: any };

type CourseLessonRow = { id: string; title: string; summary: string; videoUrl: string | null; pdfUrl: string | null; isPreview: boolean; sortOrder: number };
type CourseModuleRow = { id: string; title: string; sortOrder: number; lessons: CourseLessonRow[] };
type CourseWithModules = Course & { modules: CourseModuleRow[] };

const tabs = [
  { id: "courses", label: "Courses & lessons", icon: "✳", permission: "courses.read" },
  { id: "materials", label: "Videos & PDF library", icon: "▤", permission: "courses.manage" },
  { id: "enrollments", label: "Academic & students", icon: "◎", permission: "enrollments.read" },
  { id: "reports", label: "Class reports", icon: "◷", permission: "courses.read" },
  { id: "applications", label: "Tutor & mentor approvals", icon: "♙", permission: "applications.manage" },
  { id: "payments", label: "Payments & refunds", icon: "₹", permission: "payments.read" },
  { id: "announcements", label: "Announcements & live classes", icon: "◉", permission: "announcements.manage" },
] as const;

function dateText(value: unknown, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) {
  const date = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
    ? value.toDate() as Date
    : value instanceof Date ? value : value ? new Date(String(value)) : null;
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat("en-IN", options).format(date) : "—";
}

function money(value: unknown) {
  return formatPrice(Number(value ?? 0));
}

function CourseFields({
  categories,
  tutors,
  mentors,
  course,
}: {
  categories: { id: string; name: string }[];
  tutors: { id: string; name: string; email: string }[];
  mentors: { id: string; name: string; email: string }[];
  course?: Course;
}) {
  return <>
    {course && <input type="hidden" name="courseId" value={course.id} />}
    <div className="manager-form-grid">
      <label>Course title<input name="title" required minLength={3} maxLength={120} defaultValue={course?.title ?? ""} placeholder="Qur’an foundations" /></label>
      <label>Subtitle<input name="subtitle" maxLength={160} defaultValue={course?.subtitle ?? ""} placeholder="A confident start for every learner" /></label>
      <label>Category / subject<select name="categoryId" defaultValue={course?.category_id ?? ""}><option value="">Choose a subject</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label>Assigned tutor (teacher)<select name="tutorUid" defaultValue={course?.tutor_id ?? ""}><option value="">Select approved tutor (or current user)</option>{tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name} ({tutor.email})</option>)}</select></label>
      <label>Assigned mentor<select name="mentorUid" defaultValue={course?.mentor_id ?? ""}><option value="">No mentor assigned</option>{mentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{mentor.name} ({mentor.email})</option>)}</select></label>
      <label>Instructor display name<input name="instructorName" maxLength={100} defaultValue={course?.instructor_name ?? ""} placeholder="Auto-filled from tutor if left blank" /></label>
      <label>Pricing type<select name="pricingType" defaultValue={Number(course?.price_inr ?? 0) === 0 ? "free" : "paid"}><option value="free">Free</option><option value="paid">Paid</option></select></label>
      <label>Fee in ₹ (enter 0 for Free)<input name="priceInr" type="number" min="0" max="1000000" step="0.01" defaultValue={course?.price_inr ?? 0} required /></label>
      <label>Access duration in days<input name="durationDays" type="number" min="1" max="3650" defaultValue={course?.access_duration_days ?? ""} placeholder="Blank means lifetime access" /></label>
      <label>Level<input name="level" maxLength={40} defaultValue={course?.level ?? "All levels"} /></label>
      <label>Language<input name="language" maxLength={60} defaultValue={course?.language ?? "English"} /></label>
      <label>Schedule / access type<input name="scheduleAccess" maxLength={180} defaultValue={course?.schedule_access ?? ""} placeholder="Live + recorded · lifetime access" /></label>
      <label>Cover image URL (HTTPS)<input name="thumbnailUrl" type="url" maxLength={1000} defaultValue={course?.thumbnail_url ?? ""} placeholder="https://…" /></label>
      <label>Intro video URL (HTTPS · YouTube / Vimeo / MP4)<input name="introVideoUrl" type="url" maxLength={1000} defaultValue={course?.intro_video_url ?? ""} placeholder="https://…" /></label>
      <label>Syllabus / notes PDF URL (HTTPS)<input name="syllabusPdfUrl" type="url" maxLength={1000} defaultValue={course?.syllabus_pdf_url ?? ""} placeholder="https://…" /></label>
      <label>Discount / coupon badge<input name="couponBadge" maxLength={60} defaultValue={course?.coupon_badge ?? ""} placeholder="Early bird · 20% off" /></label>
      <label className="manager-form-wide">Short summary<textarea name="summary" maxLength={280} rows={2} defaultValue={course?.summary ?? ""} placeholder="What will students learn?" /></label>
      <label className="manager-form-wide">Full course details &amp; syllabus<textarea name="description" maxLength={8000} rows={5} defaultValue={course?.description ?? ""} placeholder="Course goals, lesson sequence, prerequisites, and what students will be able to do." /></label>
    </div>
    <div className="manager-form-options">
      <label><input type="checkbox" name="showOnHomepage" defaultChecked={course?.show_on_homepage ?? true} /> Show on main homepage</label>
      <label><input type="checkbox" name="isPublished" defaultChecked={course?.state === "published"} /> Published / live</label>
    </div>
    <button className="button button-primary" type="submit">{course ? "Save course changes" : "Create course"} <span aria-hidden="true">→</span></button>
  </>;
}

function CourseEditor({
  categories,
  tutors,
  mentors,
  course,
  canManage,
}: {
  categories: { id: string; name: string }[];
  tutors: { id: string; name: string; email: string }[];
  mentors: { id: string; name: string; email: string }[];
  course: CourseWithModules;
  canManage: boolean;
}) {
  const lessonCount = course.modules.reduce((sum, item) => sum + item.lessons.length, 0);
  return <details className="manager-course-details">
    <summary><div><span className={"state-pill state-" + (course.state ?? "draft")}>{course.state ?? "draft"}</span><h3>{course.title}</h3><p>{course.category?.name || "Uncategorized"} · {course.instructor_name || "Tutor not set"} · {money(course.price_inr)} · {course.modules.length} modules · {lessonCount} lessons</p></div><span className="manager-disclosure">Edit course &amp; media <span aria-hidden="true">⌄</span></span></summary>
    <form action={saveManagerCourseAction} className="manager-editor-form"><CourseFields categories={categories} tutors={tutors} mentors={mentors} course={course} /></form>
    <div className="manager-lesson-panel">
      <div className="manager-lesson-header"><strong>Course lessons (Videos &amp; PDFs)</strong><span>{lessonCount} lesson{lessonCount === 1 ? "" : "s"}</span></div>
      {course.modules.length ? <div className="manager-module-list">{course.modules.map((mod) => <div className="manager-module-item" key={mod.id}>
        <strong>{mod.title}</strong>
        {mod.lessons.length ? <ul>{mod.lessons.map((lesson) => <li key={lesson.id}>
          <div>
            <span>{lesson.title}</span>
            {lesson.isPreview && <span className="preview-pill">Preview</span>}
            {lesson.videoUrl && <a className="media-chip" href={lesson.videoUrl} target="_blank" rel="noreferrer">Video ↗</a>}
            {lesson.pdfUrl && <a className="media-chip" href={lesson.pdfUrl} target="_blank" rel="noreferrer">PDF ↗</a>}
          </div>
          {canManage && <form action={deleteManagerLessonAction}><input type="hidden" name="courseId" value={course.id} /><input type="hidden" name="moduleId" value={mod.id} /><input type="hidden" name="lessonId" value={lesson.id} /><button className="button button-outline button-xs" type="submit">Remove</button></form>}
        </li>)}</ul> : <p className="portal-subtle-copy">No lessons in this module yet.</p>}
      </div>)}</div> : <p className="portal-subtle-copy">Add a module and lesson with video/PDF links below.</p>}
      {canManage && <form action={addManagerLessonAction} className="manager-lesson-form">
        <input type="hidden" name="courseId" value={course.id} />
        <div className="manager-form-grid">
          <label>Module<select name="moduleId" defaultValue=""><option value="">Create new module</option>{course.modules.map((mod) => <option key={mod.id} value={mod.id}>{mod.title}</option>)}</select></label>
          <label>New module title<input name="moduleTitle" maxLength={120} placeholder="e.g. Week 1 · Foundations" /></label>
          <label>Lesson title<input name="lessonTitle" required minLength={2} maxLength={150} placeholder="Lesson 1: Introduction" /></label>
          <label>Video URL (HTTPS)<input name="videoUrl" type="url" maxLength={1000} placeholder="https://youtube.com/... or https://.../video.mp4" /></label>
          <label>PDF / Notes URL (HTTPS)<input name="pdfUrl" type="url" maxLength={1000} placeholder="https://.../notes.pdf" /></label>
          <label>Lesson summary<input name="lessonSummary" maxLength={2000} placeholder="Topics covered in this lesson" /></label>
        </div>
        <div className="manager-form-options"><label><input type="checkbox" name="isPreview" /> Free preview lesson</label></div>
        <button className="button button-outline" type="submit">Add video / PDF lesson ＋</button>
      </form>}
    </div>
    {course.state !== "archived" && <form action={archiveManagerCourseAction} className="manager-archive-form"><input type="hidden" name="courseId" value={course.id} /><button className="button button-outline" type="submit">Archive course (stop new enrollment)</button></form>}
  </details>;
}

function tabHref(tab: string) {
  return "/portal/manager?tab=" + tab;
}

export default async function ManagerPortalPage({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string; saved?: string; access?: string }> }) {
  if (!isFirebaseAdminConfigured()) {
    return <section className="portal-page section"><div className="shell status-panel"><span className="eyebrow">Manager portal · Firebase</span><h1>Finish server setup</h1><p>The Firebase web app is configured. Add the Firebase Admin service account to the server as <code>FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON</code> or set <code>GOOGLE_APPLICATION_CREDENTIALS</code>, then restart the app to enable manager data and actions.</p></div></section>;
  }
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (!["manager", "super_admin"].includes(identity.role)) redirect("/portal");
  if (identity.approvalStatus !== "approved") redirect("/portal");
  const allowedTabs = tabs.filter((tab) => hasWorkspacePermission(identity, tab.permission));
  if (!allowedTabs.length) return <section className="portal-page section"><div className="shell status-panel"><span className="eyebrow">Manager portal</span><h1>Your workspace access is not configured</h1><p>A Firebase administrator must grant manager permissions to this account.</p><Link className="button button-outline" href="/portal">Return to portal</Link></div></section>;
  const currentTab = allowedTabs.some((tab) => tab.id === params.tab) ? params.tab! : allowedTabs[0].id;
  const { db } = getFirebaseAdmin();
  const coursesPromise = ["courses", "materials", "enrollments"].includes(currentTab) && allowedTabs.some((tab) => tab.id === "courses")
    ? db.collection("courses").get()
    : Promise.resolve(null);
  const categoriesPromise = ["courses", "materials"].includes(currentTab) ? db.collection("categories").get() : Promise.resolve(null);
  const tutorsPromise = ["courses", "enrollments"].includes(currentTab) ? db.collection("profiles").where("role", "==", "tutor").limit(100).get() : Promise.resolve(null);
  const materialsPromise = currentTab === "materials" ? db.collection("studyMaterials").limit(100).get() : Promise.resolve(null);
  const enrollmentsPromise = currentTab === "enrollments" ? db.collection("enrollments").limit(100).get() : Promise.resolve(null);
  const mentorStudentsPromise = currentTab === "enrollments" ? db.collection("profiles").where("role", "==", "student").limit(100).get() : Promise.resolve(null);
  const mentorsPromise = ["courses", "enrollments"].includes(currentTab) ? db.collection("profiles").where("role", "==", "mentor").limit(100).get() : Promise.resolve(null);
  const applicationsPromise = currentTab === "applications" ? db.collection("profiles").where("approvalStatus", "==", "pending").get() : Promise.resolve(null);
  const paymentsPromise = currentTab === "payments" ? db.collection("payments").limit(100).get() : Promise.resolve(null);
  const refundsPromise = currentTab === "payments" ? db.collection("refundRequests").limit(100).get() : Promise.resolve(null);
  const announcementsPromise = ["announcements", "reports"].includes(currentTab) ? db.collection("announcements").limit(100).get() : Promise.resolve(null);
  const liveClassesReportPromise = currentTab === "reports" ? db.collection("liveClasses").limit(200).get() : Promise.resolve(null);
  const mentorSessionsReportPromise = currentTab === "reports" ? db.collection("mentorSessions").limit(200).get() : Promise.resolve(null);
  const [courseRows, categoryRows, tutorRows, materialRows, enrollmentRows, mentorStudentRows, mentorRows, applicationRows, paymentRows, refundRows, announcementRows, liveClassReportRows, mentorSessionReportRows] = await Promise.all([
    coursesPromise, categoriesPromise, tutorsPromise, materialsPromise, enrollmentsPromise, mentorStudentsPromise, mentorsPromise, applicationsPromise, paymentsPromise, refundsPromise, announcementsPromise, liveClassesReportPromise, mentorSessionsReportPromise,
  ]);
  const rawCourses = (courseRows?.docs ?? []).map((doc) => ({ doc, course: mapFirebaseCourse(doc.id, doc.data()) }))
    .sort((a, b) => b.course.created_at.localeCompare(a.course.created_at));
  const courses: CourseWithModules[] = currentTab === "courses"
    ? await Promise.all(rawCourses.map(async ({ doc, course }) => {
        const modSnap = await doc.ref.collection("modules").get();
        const modules: CourseModuleRow[] = await Promise.all(modSnap.docs.map(async (modDoc) => {
          const modData = modDoc.data();
          const lessonSnap = await modDoc.ref.collection("lessons").get();
          const lessons: CourseLessonRow[] = lessonSnap.docs.map((lDoc) => ({
            id: lDoc.id,
            title: String(lDoc.data().title ?? ""),
            summary: String(lDoc.data().summary ?? ""),
            videoUrl: lDoc.data().videoUrl ? String(lDoc.data().videoUrl) : null,
            pdfUrl: lDoc.data().pdfUrl ? String(lDoc.data().pdfUrl) : null,
            isPreview: Boolean(lDoc.data().isPreview),
            sortOrder: Number(lDoc.data().sortOrder ?? 0),
          })).sort((a, b) => a.sortOrder - b.sortOrder);
          return { id: modDoc.id, title: String(modData.title ?? ""), sortOrder: Number(modData.sortOrder ?? 0), lessons };
        }));
        modules.sort((a, b) => a.sortOrder - b.sortOrder);
        return { ...course, modules };
      }))
    : rawCourses.map(({ course }) => ({ ...course, modules: [] }));
  const categories = (categoryRows?.docs ?? []).map((doc) => ({ id: doc.id, name: String(doc.data().name ?? "") })).sort((a, b) => a.name.localeCompare(b.name));
  const allTutors = ((tutorRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .filter((row) => row.approvalStatus === "approved")
    .map((row) => ({ id: row.id, name: String(row.displayName ?? row.email ?? "Tutor"), email: String(row.email ?? ""), mentorUid: row.mentorUid ? String(row.mentorUid) : "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const studyMaterials = ((materialRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const enrollments = await Promise.all((enrollmentRows?.docs ?? []).map(async (doc) => {
    const row = doc.data();
    const [course, student] = await Promise.all([
      db.collection("courses").doc(String(row.courseId ?? "")).get(),
      db.collection("profiles").doc(String(row.studentUid ?? "")).get(),
    ]);
    return { id: doc.id, state: String(row.state ?? ""), enrolledAt: row.enrolledAt, course: course.data(), student: student.data() };
  }));
  const mentorStudents = ((mentorStudentRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(a.displayName ?? "").localeCompare(String(b.displayName ?? "")));
  const approvedMentors = ((mentorRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .filter((row) => row.approvalStatus === "approved")
    .sort((a, b) => String(a.displayName ?? "").localeCompare(String(b.displayName ?? "")));
  const mentorOptions = approvedMentors.map((row) => ({ id: row.id, name: String(row.displayName ?? row.email ?? "Mentor"), email: String(row.email ?? "") }));
  const applications = ((applicationRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .filter((row) => ["tutor", "mentor"].includes(String(row.role)));
  const payments: ManagerDataRow[] = await Promise.all((paymentRows?.docs ?? []).map(async (doc) => {
    const row = doc.data();
    const [course, student] = await Promise.all([
      db.collection("courses").doc(String(row.courseId ?? "")).get(),
      db.collection("profiles").doc(String(row.studentUid ?? "")).get(),
    ]);
    return { id: doc.id, ...row, course: course.data(), student: student.data() };
  }));
  const refunds: ManagerDataRow[] = await Promise.all((refundRows?.docs ?? []).map(async (doc) => {
    const row = doc.data();
    const payment = await db.collection("payments").doc(String(row.paymentId ?? "")).get();
    const pay = payment.data() ?? {};
    const [course, student] = await Promise.all([
      db.collection("courses").doc(String(pay.courseId ?? "")).get(),
      db.collection("profiles").doc(String(row.studentUid ?? "")).get(),
    ]);
    return { id: doc.id, ...row, payment: pay, course: course.data(), student: student.data() };
  }));
  const announcements = ((announcementRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const paidTotal = payments.filter((payment) => payment.state === "paid").reduce((sum, payment) => sum + Number(payment.amountInr ?? 0), 0);

  const nowMs = Date.now();
  const toMs = (value: unknown) => {
    const d = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
      ? value.toDate() as Date
      : value instanceof Date ? value : value ? new Date(String(value)) : null;
    return d && !Number.isNaN(d.getTime()) ? d.getTime() : null;
  };
  const liveClassReports = (liveClassReportRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() }) as ManagerDataRow);
  const mentorSessionReports = (mentorSessionReportRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() }) as ManagerDataRow);
  const scheduledLiveAnnouncements = announcements.filter((item) => item.kind === "live_class");

  const reportTaken = [
    ...liveClassReports.filter((c) => c.status === "ended").map((c) => ({
      id: "lc-" + c.id, kind: "Tutor Live Class", title: String(c.title ?? "Live Class"),
      detail: `${String(c.courseTitle ?? "Course")} · Tutor: ${String(c.tutorName ?? "Tutor")}`,
      when: dateText(c.endedAt ?? c.startedAt, { dateStyle: "medium", timeStyle: "short" }),
    })),
    ...mentorSessionReports.filter((s) => s.state === "completed").map((s) => ({
      id: "ms-" + s.id, kind: "Mentor Check-in", title: String(s.title ?? "Mentoring Session"),
      detail: "Completed mentoring session",
      when: dateText(s.startsAt, { dateStyle: "medium", timeStyle: "short" }),
    })),
  ];
  const reportLiveNow = liveClassReports.filter((c) => c.status === "live" || c.status === "paused_by_mentor").map((c) => ({
    id: "lc-live-" + c.id, status: String(c.status), title: String(c.title ?? "Live Class"),
    detail: `${String(c.courseTitle ?? "Course")} · Tutor: ${String(c.tutorName ?? "Tutor")}`,
    when: dateText(c.startedAt, { dateStyle: "medium", timeStyle: "short" }),
    meetingUrl: c.meetingUrl ? String(c.meetingUrl) : null,
  }));
  const reportPending = [
    ...mentorSessionReports.filter((s) => s.state === "scheduled" && (toMs(s.startsAt) ?? 0) >= nowMs).map((s) => ({
      id: "ms-p-" + s.id, kind: "Mentor Session", title: String(s.title ?? "Mentoring Session"),
      when: dateText(s.startsAt, { dateStyle: "medium", timeStyle: "short" }),
    })),
    ...scheduledLiveAnnouncements.filter((a) => (toMs(a.startsAt) ?? 0) >= nowMs).map((a) => ({
      id: "an-p-" + a.id, kind: "Scheduled Live Class", title: String(a.title ?? "Live Class"),
      when: dateText(a.startsAt, { dateStyle: "medium", timeStyle: "short" }),
    })),
  ];
  const reportMissed = [
    ...mentorSessionReports.filter((s) => s.state === "scheduled" && (toMs(s.startsAt) ?? Number.MAX_SAFE_INTEGER) < nowMs).map((s) => ({
      id: "ms-m-" + s.id, kind: "Mentor Session", title: String(s.title ?? "Mentoring Session"),
      when: dateText(s.startsAt, { dateStyle: "medium", timeStyle: "short" }),
    })),
    ...scheduledLiveAnnouncements.filter((a) => (toMs(a.startsAt) ?? Number.MAX_SAFE_INTEGER) < nowMs).map((a) => ({
      id: "an-m-" + a.id, kind: "Scheduled Live Class", title: String(a.title ?? "Live Class"),
      when: dateText(a.startsAt, { dateStyle: "medium", timeStyle: "short" }),
    })),
  ];

  return <section className="portal-page section"><div className="shell manager-shell">
    <div className="portal-subnav"><Link className="back-link" href="/portal">← Portal home</Link><span className="eyebrow">MASJID ACADEMY · MANAGER</span></div>
    <div className="manager-heading"><div><span className="eyebrow">Learning operations</span><h1>Manager <em>workspace.</em></h1><p>Publish courses, support learners, and keep the academy in sync.</p></div><div className="manager-identity"><span className="portal-avatar">{identity.displayName.charAt(0).toUpperCase()}</span><span>{identity.displayName}</span></div></div>
    {params.access && <p className="form-notice form-error" role="alert">This manager account does not have the permission needed for that section.</p>}
    {params.saved && <p className="form-notice form-success" role="status">Your {params.saved} update has been saved.</p>}
    {params.error && <p className="form-notice form-error" role="alert">The change could not be saved. Check the fields and permissions, then try again.</p>}
    <div className="manager-workspace-layout">
    <aside className="manager-sidebar"><span className="eyebrow">Workspace</span><nav aria-label="Manager sections">{allowedTabs.map((tab) => <Link key={tab.id} href={tabHref(tab.id)} className={currentTab === tab.id ? "active" : ""} aria-current={currentTab === tab.id ? "page" : undefined}><span aria-hidden="true">{tab.icon}</span>{tab.label}</Link>)}</nav><Link className="manager-sidebar-home" href="/">← View academy homepage</Link></aside>
    <main className="manager-content">
    {currentTab === "courses" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Academic catalog</span><h2>Courses, tutors &amp; lessons</h2></div><p>{courses.length} course{courses.length === 1 ? "" : "s"} · assign tutors/mentors and add video &amp; PDF lessons.</p></div>
      {hasWorkspacePermission(identity, "courses.manage") && <details className="manager-create-course" open={params.saved === "course"}><summary><span className="manager-create-icon">＋</span><span><strong>Add course to homepage</strong><small>Build a course listing, attach intro video/PDF, and publish it live.</small></span><span className="manager-disclosure">New course <span aria-hidden="true">⌄</span></span></summary><form action={saveManagerCourseAction} className="manager-editor-form"><CourseFields categories={categories} tutors={allTutors} mentors={mentorOptions} /></form></details>}
      <div className="manager-course-list">{courses.length ? courses.map((course) => <CourseEditor key={course.id} course={course} categories={categories} tutors={allTutors} mentors={mentorOptions} canManage={hasWorkspacePermission(identity, "courses.manage")} />) : <div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>No courses yet</h3><p>Add a course to make it available in the homepage workflow.</p></div></div>}</div>
    </section>}
    {currentTab === "materials" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Academic resources</span><h2>Videos &amp; PDF study materials</h2></div><p>Publish standalone PDFs, recorded videos, and academic notes to the Study Materials library.</p></div>
      <form action={saveStudyMaterialAction} className="manager-announcement-form">
        <div className="manager-form-grid">
          <label>Resource title<input name="title" required minLength={2} maxLength={140} placeholder="Tajwid Rulebook · Module 1 PDF" /></label>
          <label>Resource type<select name="kind"><option value="pdf">PDF Document</option><option value="video">Recorded Video</option><option value="notes">Notes &amp; Mixed</option></select></label>
          <label>Subject / category<select name="categoryId" defaultValue=""><option value="">All subjects</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Linked course (optional)<select name="courseId" defaultValue=""><option value="">General academy resource</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
          <label>PDF URL (HTTPS)<input name="pdfUrl" type="url" maxLength={1000} placeholder="https://.../document.pdf" /></label>
          <label>Video URL (HTTPS)<input name="videoUrl" type="url" maxLength={1000} placeholder="https://youtube.com/... or https://.../video.mp4" /></label>
          <label className="manager-form-wide">Description<textarea name="description" rows={2} maxLength={2000} placeholder="What does this PDF or video cover?" /></label>
        </div>
        <div className="manager-form-options"><label><input type="checkbox" name="isPublished" defaultChecked /> Publish to Study Materials</label></div>
        <button className="button button-primary" type="submit">Add study material <span aria-hidden="true">→</span></button>
      </form>
      <div className="manager-announcement-list">{studyMaterials.length ? studyMaterials.map((item) => <article className="manager-announcement-card" key={item.id}>
        <div>
          <span className="eyebrow">{String(item.kind ?? "pdf").toUpperCase()} · {item.isPublished ? "Published" : "Draft"}{item.courseTitle ? " · " + String(item.courseTitle) : ""}</span>
          <h3>{String(item.title ?? "")}</h3>
          {item.description && <p>{String(item.description)}</p>}
          <div className="media-links-row">
            {item.pdfUrl && <a href={String(item.pdfUrl)} target="_blank" rel="noreferrer" className="media-chip">Open PDF ↗</a>}
            {item.videoUrl && <a href={String(item.videoUrl)} target="_blank" rel="noreferrer" className="media-chip">Watch Video ↗</a>}
          </div>
        </div>
        <div className="manager-inline-action">
          <form action={setStudyMaterialPublishedAction}><input type="hidden" name="materialId" value={item.id} /><input type="hidden" name="isPublished" value={String(!item.isPublished)} /><button className="button button-outline" type="submit">{item.isPublished ? "Unpublish" : "Publish"}</button></form>
          <form action={deleteStudyMaterialAction}><input type="hidden" name="materialId" value={item.id} /><button className="button button-outline" type="submit">Delete</button></form>
        </div>
      </article>) : <div className="empty-catalog"><div className="empty-symbol">▤</div><div><h3>No study materials yet</h3><p>Add a PDF or video link above to populate the study library.</p></div></div>}</div>
    </section>}
    {currentTab === "enrollments" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Academic coordination</span><h2>Students, tutors &amp; enrollments</h2></div><p>Enroll students into courses, assign mentors to tutors, and match learners with mentors.</p></div>
      {hasWorkspacePermission(identity, "enrollments.manage") && mentorStudents.length > 0 && courses.length > 0 && (
        <form action={enrollStudentAction} className="manager-announcement-form">
          <div className="manager-section-heading manager-subheading-tight"><div><span className="eyebrow">Direct enrollment</span><h3>Assign student to a course</h3></div></div>
          <div className="manager-form-grid">
            <label>Student<select name="studentUid" required defaultValue=""><option value="" disabled>Choose a student</option>{mentorStudents.map((student) => <option key={student.id} value={student.id}>{String(student.displayName ?? "Student")} ({String(student.email ?? "")})</option>)}</select></label>
            <label>Course<select name="courseId" required defaultValue=""><option value="" disabled>Choose a course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title} ({course.state})</option>)}</select></label>
          </div>
          <button className="button button-primary" type="submit">Assign student to course <span aria-hidden="true">→</span></button>
        </form>
      )}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Class oversight</span><h2>Assign mentor to tutor</h2></div><p>Assigned mentors can control and join all live classes of their assigned tutors.</p></div>
      {allTutors.length ? <div className="mentor-assignment-list">{allTutors.map((tutor) => <article className="mentor-assignment-row" key={tutor.id}><div><strong>{tutor.name}</strong><small>{tutor.email}</small></div>{hasWorkspacePermission(identity, "enrollments.manage") ? <form action={assignTutorMentorAction}><input type="hidden" name="tutorUid" value={tutor.id} /><select name="mentorUid" defaultValue={tutor.mentorUid} aria-label={"Mentor for tutor " + tutor.name}><option value="">No mentor assigned</option>{approvedMentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{String(mentor.displayName ?? mentor.email ?? "Mentor")}</option>)}</select><button className="button button-outline" type="submit">Save mentor</button></form> : <small>Mentor · {approvedMentors.find((mentor) => mentor.id === tutor.mentorUid)?.displayName ?? "Not assigned"}</small>}</article>)}</div> : <p className="portal-subtle-copy">Approved tutor accounts will appear here for mentor assignment.</p>}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Mentor matching</span><h2>Assign mentor to student</h2></div><p>Only approved mentor accounts can be assigned. Mentors will see their students in their own portal.</p></div>
      {mentorStudents.length ? <div className="mentor-assignment-list">{mentorStudents.map((student) => <article className="mentor-assignment-row" key={student.id}><div><strong>{String(student.displayName ?? "Student")}</strong><small>{String(student.email ?? "—")}</small></div>{hasWorkspacePermission(identity, "enrollments.manage") ? <form action={assignMentorAction}><input type="hidden" name="studentUid" value={student.id} /><select name="mentorUid" defaultValue={String(student.mentorUid ?? "")} aria-label={"Mentor for " + String(student.displayName ?? "student")}><option value="">No mentor assigned</option>{approvedMentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{String(mentor.displayName ?? mentor.email ?? "Mentor")}</option>)}</select><button className="button button-outline" type="submit">Save mentor</button></form> : <small>Mentor · {approvedMentors.find((mentor) => mentor.id === student.mentorUid)?.displayName ?? "Not assigned"}</small>}</article>)}</div> : <p className="portal-subtle-copy">Student accounts will appear here for mentor assignment.</p>}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Active records</span><h2>Course enrollments</h2></div></div>
      <div className="manager-data-list">{enrollments.length ? enrollments.map((enrollment) => <article className="manager-data-row" key={enrollment.id}><div><strong>{String(enrollment.student?.displayName ?? "Student")}</strong><small>{String(enrollment.student?.email ?? "—")} · {String(enrollment.course?.title ?? "Course")} · Joined {dateText(enrollment.enrolledAt)}</small></div><span className={"state-pill state-" + enrollment.state}>{enrollment.state}</span>{hasWorkspacePermission(identity, "enrollments.manage") && <form action={setEnrollmentStateAction} className="manager-inline-action"><input type="hidden" name="enrollmentId" value={enrollment.id} /><select name="state" defaultValue={enrollment.state} aria-label="Enrollment status"><option value="active">Active</option><option value="completed">Completed</option><option value="expired">Expired</option></select><button className="button button-outline" type="submit">Update</button></form>}</article>) : <div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>No enrollments yet</h3><p>Student enrollments will appear here.</p></div></div>}</div>
    </section>}
    {currentTab === "reports" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Academic &amp; class reports</span><h2>Taken, pending &amp; missed classes</h2></div><p>Live overview of completed classes, active rooms, upcoming sessions, and missed classes.</p></div>
      <div className="portal-stats">
        <article><span>Classes taken</span><strong>{reportTaken.length}</strong></article>
        <article><span>Live now</span><strong>{reportLiveNow.length}</strong></article>
        <article><span>Pending / upcoming</span><strong>{reportPending.length}</strong></article>
        <article><span>Missed classes</span><strong>{reportMissed.length}</strong></article>
      </div>
      {reportLiveNow.length > 0 && <>
        <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Active classrooms</span><h3>Live now</h3></div></div>
        <div className="manager-data-list">{reportLiveNow.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.detail} · Started {item.when}</small></div><span className={"state-pill " + (item.status === "live" ? "state-live" : "state-pending")}>{item.status === "live" ? "LIVE" : "PAUSED"}</span>{item.meetingUrl && <a className="button button-outline" href={item.meetingUrl} target="_blank" rel="noreferrer">Open ↗</a>}</article>)}</div>
      </>}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Completed</span><h3>Classes taken ({reportTaken.length})</h3></div></div>
      <div className="manager-data-list">{reportTaken.length ? reportTaken.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.kind} · {item.detail} · {item.when}</small></div><span className="state-pill state-active">Taken</span></article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No completed classes yet</h3><p>Ended tutor live classes and completed mentor sessions will appear here.</p></div></div>}</div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Upcoming</span><h3>Pending classes ({reportPending.length})</h3></div></div>
      <div className="manager-data-list">{reportPending.length ? reportPending.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.kind} · Scheduled for {item.when}</small></div><span className="state-pill state-pending">Pending</span></article>) : <div className="empty-catalog"><div className="empty-symbol">◷</div><div><h3>No pending classes</h3><p>Upcoming scheduled classes will appear here.</p></div></div>}</div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Follow-up needed</span><h3>Missed classes ({reportMissed.length})</h3></div></div>
      <div className="manager-data-list">{reportMissed.length ? reportMissed.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.kind} · Was scheduled for {item.when}</small></div><span className="state-pill state-rejected">Missed</span></article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No missed classes</h3><p>Scheduled classes whose start time passed without completion will appear here.</p></div></div>}</div>
    </section>}
    {currentTab === "applications" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Educator onboarding</span><h2>Tutor &amp; mentor approvals</h2></div><p>Approve only accounts with a verified academy application.</p></div>
      <div className="manager-data-list">{applications.length ? applications.map((application) => <article className="manager-data-row" key={application.id}><div><strong>{String(application.displayName ?? "Applicant")}</strong><small>{String(application.email ?? "—")} · {String(application.role)} · Applied {dateText(application.createdAt)}</small></div><form action={reviewApplicationAction} className="manager-inline-action"><input type="hidden" name="targetUser" value={application.id} /><button className="button button-outline" name="decision" value="reject" type="submit">Reject</button><button className="button button-primary" name="decision" value="approve" type="submit">Approve</button></form></article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No pending applications</h3><p>New tutor and mentor applications will appear here.</p></div></div>}</div>
    </section>}
    {currentTab === "payments" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Finance overview</span><h2>Payments &amp; refunds</h2></div><p>Paid course fees collected: <strong>{money(paidTotal)}</strong></p></div>
      <div className="manager-data-list">{payments.length ? payments.map((payment) => <article className="manager-data-row" key={payment.id}><div><strong>{String(payment.course?.title ?? "Course")} · {money(payment.amountInr)}</strong><small>{String(payment.student?.displayName ?? "Student")} · {String(payment.student?.email ?? "—")} · {String(payment.state)} · {dateText(payment.paidAt ?? payment.createdAt)}</small></div><span className={"state-pill state-" + String(payment.state)}>{String(payment.state)}</span></article>) : <div className="empty-catalog"><div className="empty-symbol">₹</div><div><h3>No payment records yet</h3><p>Completed course payments will appear here.</p></div></div>}</div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Learner requests</span><h2>Refund requests</h2></div><p>Approved requests can be sent to the configured payment provider.</p></div>
      <div className="manager-data-list">{refunds.length ? refunds.map((refund) => <article className="manager-refund-card" key={refund.id}><div className="manager-refund-head"><div><span className={"state-pill state-" + String(refund.status)}>{String(refund.status)}</span><h3>{String(refund.course?.title ?? "Course")} · {money(refund.payment?.amountInr)}</h3><p>{String(refund.student?.displayName ?? "Student")} · {String(refund.student?.email ?? "—")}</p></div><small>Requested {dateText(refund.createdAt)}</small></div><p className="manager-refund-reason">{String(refund.reason ?? "")}</p>
        {["pending", "reviewing"].includes(String(refund.status)) && <form action={reviewRefundAction} className="manager-inline-action"><input type="hidden" name="requestId" value={refund.id} />{refund.status === "pending" && <button className="button button-outline" name="decision" value="review" type="submit">Mark reviewing</button>}<button className="button button-outline" name="decision" value="reject" type="submit">Reject request</button><button className="button button-primary" name="decision" value="approve" type="submit">Approve refund</button></form>}
        {refund.status === "approved" && hasWorkspacePermission(identity, "payments.refund") && <ManagerRefundButton requestId={refund.id} amount={money(refund.payment?.amountInr)} />}
      </article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No refund requests</h3><p>Student refund requests will appear here for review.</p></div></div>}</div>
    </section>}
    {currentTab === "announcements" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Student communications</span><h2>Announcements &amp; live classes</h2></div><p>Publish a homepage update or schedule a class with a secure HTTPS meeting link.</p></div>
      <form action={createAnnouncementAction} className="manager-announcement-form">
        <div className="manager-form-grid"><label>Post type<select name="kind"><option value="announcement">Announcement</option><option value="live_class">Live class</option></select></label><label>Title<input name="title" required minLength={3} maxLength={140} /></label><label>Start time (required for live classes)<input name="startsAt" type="datetime-local" /></label><label>Meeting URL (HTTPS)<input name="meetingUrl" type="url" maxLength={1000} placeholder="https://…" /></label><label className="manager-form-wide">Message<textarea name="body" rows={3} required minLength={3} maxLength={3000} /></label></div>
        <div className="manager-form-options"><label><input type="checkbox" name="isPublished" /> Publish to students and homepage</label></div><button className="button button-primary" type="submit">Create update <span aria-hidden="true">→</span></button>
      </form>
      <div className="manager-announcement-list">{announcements.map((item) => <article className="manager-announcement-card" key={item.id}><div><span className="eyebrow">{item.kind === "live_class" ? "Live class" : "Announcement"} · {item.isPublished ? "Published" : "Draft"}</span><h3>{String(item.title ?? "")}</h3><p>{String(item.body ?? "")}</p>{item.startsAt && <small>{dateText(item.startsAt, { dateStyle: "medium", timeStyle: "short" })}</small>}{item.meetingUrl && <a href={String(item.meetingUrl)} target="_blank" rel="noreferrer" className="text-link">Open meeting link <span aria-hidden="true">↗</span></a>}</div><form action={setAnnouncementPublishedAction}><input type="hidden" name="announcementId" value={item.id} /><input type="hidden" name="isPublished" value={String(!item.isPublished)} /><button className="button button-outline" type="submit">{item.isPublished ? "Unpublish" : "Publish"}</button></form></article>)}</div>
    </section>}
    </main>
    <nav className="manager-mobile-nav" aria-label="Manager sections">{allowedTabs.map((tab) => <Link key={tab.id} href={tabHref(tab.id)} className={currentTab === tab.id ? "active" : ""} aria-current={currentTab === tab.id ? "page" : undefined}><span aria-hidden="true">{tab.icon}</span><small>{tab.id === "enrollments" ? "Students" : tab.id === "applications" ? "Approvals" : tab.id === "announcements" ? "Updates" : tab.id === "payments" ? "Payments" : tab.id === "materials" ? "Media" : tab.id === "reports" ? "Reports" : "Courses"}</small></Link>)}</nav>
    </div>
  </div></section>;
}
