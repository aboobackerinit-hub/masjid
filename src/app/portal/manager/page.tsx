import Link from "next/link";
import { redirect } from "next/navigation";
import {
  addManagerLessonAction,
  archiveManagerCourseAction,
  assignMentorAction,
  assignStudentTutorAction,
  assignTutorMentorAction,
  createAnnouncementAction,
  createTutorRemunerationAction,
  deleteManagerLessonAction,
  deleteStudyMaterialAction,
  enrollStudentAction,
  markRemunerationReceivedAction,
  reviewApplicationAction,
  reviewRefundAction,
  saveAcademyContactAction,
  saveManagerCourseAction,
  saveStudyMaterialAction,
  setAnnouncementPublishedAction,
  setEnrollmentStateAction,
  setStudyMaterialPublishedAction,
  updateEnrollmentFeeAction,
} from "@/app/portal/manager/actions";
import { CourseImageUpload } from "@/components/course-image-upload";
import { CourseKithaabEditor } from "@/components/course-kithaab-editor";
import { CourseAssetUpload } from "@/components/course-pdf-upload";
import { CoursePricingEditor } from "@/components/course-pricing-editor";
import { ManagerRefundButton } from "@/components/manager-refund-button";
import { ManualAttendanceForm } from "@/components/manual-attendance-form";
import { PaginationBar } from "@/components/pagination-bar";
import { PrintReportButton } from "@/components/print-report-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { formatPrice, getAcademyContactSettings, getAllCourseModulesMap, mapFirebaseCourse, type Course } from "@/lib/courses";

export const dynamic = "force-dynamic";

type ManagerDataRow = { id: string; [key: string]: any };

type CourseLessonRow = { id: string; title: string; summary: string; videoUrl: string | null; pdfUrl: string | null; isPreview: boolean; sortOrder: number };
type CourseModuleRow = { id: string; title: string; sortOrder: number; lessons: CourseLessonRow[] };
type CourseWithModules = Course & { modules: CourseModuleRow[] };

const tabs = [
  { id: "courses", label: "Courses & lessons", icon: "✳", permission: "courses.read" },
  { id: "materials", label: "Videos & PDF library", icon: "▤", permission: "courses.manage" },
  { id: "enrollments", label: "Academic & students", icon: "◎", permission: "enrollments.read" },
  { id: "reports", label: "Reports (Day/Week/Month)", icon: "◷", permission: "courses.read" },
  { id: "payouts", label: "Tutor Bank & Mukafa'ah", icon: "◈", permission: "payments.read" },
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
      <CourseImageUpload defaultUrl={course?.thumbnail_url ?? ""} />
      <CoursePricingEditor defaultTiers={course?.pricing_tiers ?? []} />
      <label>Intro video URL (HTTPS · YouTube / Vimeo / MP4)<input name="introVideoUrl" type="url" maxLength={1000} defaultValue={course?.intro_video_url ?? ""} placeholder="https://…" /></label>
      <label>Discount / coupon badge<input name="couponBadge" maxLength={60} defaultValue={course?.coupon_badge ?? ""} placeholder="Early bird · 20% off" /></label>
      <CourseAssetUpload
        inputName="syllabusPdfUrl"
        audioInputName="syllabusAudioUrl"
        label="Primary Kithaab / Course Book PDF (upload PDF file or paste HTTPS URL)"
        defaultUrl={course?.syllabus_pdf_url ?? ""}
        defaultAudioUrl={course?.syllabus_audio_url ?? ""}
        placeholder="https://.../kithaab.pdf"
      />
      <CourseKithaabEditor defaultBooks={course?.kithaab_books ?? []} />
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
  const bookCount = (course.syllabus_pdf_url ? 1 : 0) + (course.kithaab_books?.length ?? 0);
  return <details className="manager-course-details">
    <summary><div><span className={"state-pill state-" + (course.state ?? "draft")}>{course.state ?? "draft"}</span><h3>{course.title}</h3><p>{course.category?.name || "Uncategorized"} · {course.instructor_name || "Tutor not set"} · {money(course.price_inr)} · {bookCount} PDF{bookCount === 1 ? "" : "s"} · {course.modules.length} modules · {lessonCount} lessons</p></div><span className="manager-disclosure">Edit course &amp; media <span aria-hidden="true">⌄</span></span></summary>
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
            {lesson.pdfUrl && <a className="media-chip" href={`/api/kithaab/pdf?courseId=${encodeURIComponent(course.id)}&bookId=${encodeURIComponent(`lesson:${mod.id}:${lesson.id}`)}`} target="_blank" rel="noreferrer">PDF ↗</a>}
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
          <label>Lesson summary<input name="lessonSummary" maxLength={2000} placeholder="Topics covered in this lesson" /></label>
          <CourseAssetUpload
            inputName="pdfUrl"
            audioInputName="audioUrl"
            label="Lesson Kithaab / PDF (upload PDF or paste HTTPS URL)"
            placeholder="https://.../notes.pdf"
          />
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

export default async function ManagerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    error?: string;
    saved?: string;
    access?: string;
    scope?: string;
    period?: string;
    date?: string;
    courseId?: string;
    studentUid?: string;
    tutorUid?: string;
    slipMonth?: string;
    q?: string;
    page?: string;
  }>;
}) {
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
  const coursesPromise = ["courses", "materials", "enrollments", "reports", "payouts", "payments"].includes(currentTab) && (allowedTabs.some((tab) => tab.id === "courses") || ["reports", "payments", "enrollments"].includes(currentTab))
    ? db.collection("courses").limit(500).get()
    : Promise.resolve(null);
  const categoriesPromise = ["courses", "materials"].includes(currentTab) ? db.collection("categories").get() : Promise.resolve(null);
  const tutorsPromise = ["courses", "enrollments", "reports", "payouts"].includes(currentTab) ? db.collection("profiles").where("role", "==", "tutor").limit(500).get() : Promise.resolve(null);
  const materialsPromise = currentTab === "materials" ? db.collection("studyMaterials").limit(300).get() : Promise.resolve(null);
  const enrollmentsPromise = currentTab === "enrollments" ? db.collection("enrollments").limit(2500).get() : Promise.resolve(null);
  const mentorStudentsPromise = ["enrollments", "reports", "payouts", "payments"].includes(currentTab) ? db.collection("profiles").where("role", "==", "student").limit(2000).get() : Promise.resolve(null);
  const mentorsPromise = ["courses", "enrollments"].includes(currentTab) ? db.collection("profiles").where("role", "==", "mentor").limit(200).get() : Promise.resolve(null);
  const applicationsPromise = currentTab === "applications" ? db.collection("profiles").where("approvalStatus", "==", "pending").get() : Promise.resolve(null);
  const paymentsPromise = currentTab === "payments" ? db.collection("payments").limit(1500).get() : Promise.resolve(null);
  const refundsPromise = currentTab === "payments" ? db.collection("refundRequests").limit(500).get() : Promise.resolve(null);
  const announcementsPromise = ["announcements", "reports"].includes(currentTab) ? db.collection("announcements").limit(200).get() : Promise.resolve(null);
  const liveClassesReportPromise = currentTab === "reports" ? db.collection("liveClasses").limit(500).get() : Promise.resolve(null);
  const mentorSessionsReportPromise = currentTab === "reports" ? db.collection("mentorSessions").limit(500).get() : Promise.resolve(null);
  const taqreerReportPromise = currentTab === "reports" ? db.collection("taqreerReports").limit(500).get() : Promise.resolve(null);
  const remunerationsPromise = currentTab === "payouts" ? db.collection("tutorRemunerations").limit(1000).get() : Promise.resolve(null);
  const settingsPromise = currentTab === "reports" ? db.collection("academySettings").doc("public").get() : Promise.resolve(null);
  const contactPromise = currentTab === "enrollments" ? getAcademyContactSettings() : Promise.resolve({ whatsappNumber: "", instagramUrl: "", facebookUrl: "" });
  const [courseRows, categoryRows, tutorRows, materialRows, enrollmentRows, mentorStudentRows, mentorRows, applicationRows, paymentRows, refundRows, announcementRows, liveClassReportRows, mentorSessionReportRows, taqreerReportRows, remunerationRows, settingsSnap, contactSettings] = await Promise.all([
    coursesPromise, categoriesPromise, tutorsPromise, materialsPromise, enrollmentsPromise, mentorStudentsPromise, mentorsPromise, applicationsPromise, paymentsPromise, refundsPromise, announcementsPromise, liveClassesReportPromise, mentorSessionsReportPromise, taqreerReportPromise, remunerationsPromise, settingsPromise, contactPromise,
  ]);
  const defaultClassRemunerationInr = Number(settingsSnap?.exists ? settingsSnap.data()?.defaultClassRemunerationInr ?? 250 : 250);
  const rawCourses = (courseRows?.docs ?? []).map((doc) => ({ doc, course: mapFirebaseCourse(doc.id, doc.data()) }))
    .sort((a, b) => b.course.created_at.localeCompare(a.course.created_at));
  const modulesMap = currentTab === "courses" && rawCourses.length
    ? await getAllCourseModulesMap(new Set(rawCourses.map(({ course }) => course.id)))
    : new Map<string, CourseModuleRow[]>();
  const courses: CourseWithModules[] = rawCourses.map(({ course }) => ({
    ...course,
    modules: modulesMap.get(course.id) ?? [],
  }));
  const categories = (categoryRows?.docs ?? []).map((doc) => ({ id: doc.id, name: String(doc.data().name ?? "") })).sort((a, b) => a.name.localeCompare(b.name));
  const allTutors = ((tutorRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .filter((row) => row.approvalStatus === "approved")
    .map((row) => ({ id: row.id, name: String(row.displayName ?? row.email ?? "Tutor"), email: String(row.email ?? ""), mentorUid: row.mentorUid ? String(row.mentorUid) : "", matId: row.matId ? String(row.matId) : "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const studyMaterials = ((materialRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const courseRawMap = new Map((courseRows?.docs ?? []).map((doc) => [doc.id, doc.data() as ManagerDataRow]));
  const studentRawMap = new Map((mentorStudentRows?.docs ?? []).map((doc) => [doc.id, doc.data() as ManagerDataRow]));
  const paymentRawMap = new Map((paymentRows?.docs ?? []).map((doc) => [doc.id, doc.data() as ManagerDataRow]));

  const enrollments = (enrollmentRows?.docs ?? []).map((doc) => {
    const row = doc.data();
    return {
      id: doc.id,
      state: String(row.state ?? ""),
      enrolledAt: row.enrolledAt,
      monthlyFeeAmount: row.monthlyFeeAmount ?? null,
      feeCurrency: row.feeCurrency ? String(row.feeCurrency) : "INR",
      feeNote: row.feeNote ? String(row.feeNote) : "",
      course: courseRawMap.get(String(row.courseId ?? "")),
      student: studentRawMap.get(String(row.studentUid ?? "")),
    };
  });
  const mentorStudents = ((mentorStudentRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(a.displayName ?? "").localeCompare(String(b.displayName ?? "")));
  const approvedMentors = ((mentorRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .filter((row) => row.approvalStatus === "approved")
    .sort((a, b) => String(a.displayName ?? "").localeCompare(String(b.displayName ?? "")));
  const mentorOptions = approvedMentors.map((row) => ({ id: row.id, name: String(row.displayName ?? row.email ?? "Mentor"), email: String(row.email ?? "") }));
  const applications = ((applicationRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .filter((row) => ["tutor", "mentor"].includes(String(row.role)));
  const payments: ManagerDataRow[] = (paymentRows?.docs ?? []).map((doc) => {
    const row = doc.data();
    return {
      id: doc.id,
      ...row,
      course: courseRawMap.get(String(row.courseId ?? "")),
      student: studentRawMap.get(String(row.studentUid ?? "")),
    };
  });
  const refunds: ManagerDataRow[] = (refundRows?.docs ?? []).map((doc) => {
    const row = doc.data();
    const pay: Record<string, any> = paymentRawMap.get(String(row.paymentId ?? "")) ?? {};
    return {
      id: doc.id,
      ...row,
      payment: pay,
      course: courseRawMap.get(String(pay.courseId ?? "")),
      student: studentRawMap.get(String(row.studentUid ?? "")),
    };
  });

  const enrollSearch = String(params.q ?? "").trim().toLowerCase();
  const ENROLL_PAGE_SIZE = 40;
  const rawEnrollPage = Math.max(1, Math.floor(Number(params.page ?? "1") || 1));
  const filteredMentorStudents = enrollSearch
    ? mentorStudents.filter((s) =>
        `${String(s.studentId ?? "")} ${String(s.displayName ?? "")} ${String(s.email ?? "")} ${String(s.phone ?? "")}`
          .toLowerCase()
          .includes(enrollSearch))
    : mentorStudents;
  const filteredEnrollments = enrollSearch
    ? enrollments.filter((e) =>
        `${String(e.student?.studentId ?? "")} ${String(e.student?.displayName ?? "")} ${String(e.student?.email ?? "")} ${String(e.course?.title ?? "")}`
          .toLowerCase()
          .includes(enrollSearch))
    : enrollments;
  const studentListPage = Math.min(rawEnrollPage, Math.max(1, Math.ceil(filteredMentorStudents.length / ENROLL_PAGE_SIZE)));
  const pagedMentorStudents = filteredMentorStudents.slice((studentListPage - 1) * ENROLL_PAGE_SIZE, studentListPage * ENROLL_PAGE_SIZE);
  const enrollmentListPage = Math.min(rawEnrollPage, Math.max(1, Math.ceil(filteredEnrollments.length / ENROLL_PAGE_SIZE)));
  const pagedEnrollments = filteredEnrollments.slice((enrollmentListPage - 1) * ENROLL_PAGE_SIZE, enrollmentListPage * ENROLL_PAGE_SIZE);
  const announcements = ((announcementRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const paidTotal = payments.filter((payment) => payment.state === "paid").reduce((sum, payment) => sum + Number(payment.amountInr ?? 0), 0);

  const tutorBankProfiles = ((tutorRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[])
    .sort((a, b) => String(a.displayName ?? "").localeCompare(String(b.displayName ?? "")));
  const remunerationList = ((remunerationRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[]);
  const slipTutorUid = String(params.tutorUid ?? (allTutors[0]?.id ?? "")).trim();
  const slipMonth = /^\d{4}-\d{2}$/.test(String(params.slipMonth ?? "")) ? String(params.slipMonth) : new Date().toISOString().slice(0, 7);
  const slipTutor = tutorBankProfiles.find((t) => t.id === slipTutorUid) ?? null;
  const slipEntries = remunerationList.filter((r) => {
    if (String(r.tutorUid ?? "") !== slipTutorUid) return false;
    const rawDate = r.date ?? r.createdAt;
    const d = rawDate && typeof rawDate === "object" && "toDate" in rawDate && typeof rawDate.toDate === "function"
      ? (rawDate.toDate() as Date)
      : rawDate ? new Date(String(rawDate)) : null;
    if (!d || Number.isNaN(d.getTime())) return false;
    return d.toISOString().slice(0, 7) === slipMonth;
  });
  const slipTotalClasses = slipEntries.length;
  const slipTotalSalary = slipEntries.reduce((sum, r) => sum + Number(r.amountInr ?? 0), 0);
  const slipReceived = slipEntries.filter((r) => r.status === "received").reduce((sum, r) => sum + Number(r.amountInr ?? 0), 0);
  const slipPending = slipTotalSalary - slipReceived;
  const taqreerReports = ((taqreerReportRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() })) as ManagerDataRow[]);

  const filterScope = ["all", "course", "student", "tutor"].includes(String(params.scope ?? "")) ? String(params.scope) : "all";
  const filterPeriod = ["all", "day", "week", "month", "date"].includes(String(params.period ?? "")) ? String(params.period) : "all";
  const filterDate = String(params.date ?? "").trim();
  const filterCourseId = String(params.courseId ?? "").trim();
  const filterStudentUid = String(params.studentUid ?? "").trim();
  const filterTutorUid = String(params.tutorUid ?? "").trim();

  const matchesPeriod = (ms: number | null) => {
    if (filterPeriod === "all") return true;
    if (ms === null) return false;
    const now = Date.now();
    if (filterPeriod === "day") {
      const d = new Date(ms);
      const t = new Date(now);
      return d.toDateString() === t.toDateString();
    }
    if (filterPeriod === "week") return ms >= now - 7 * 86400000;
    if (filterPeriod === "month") return ms >= now - 30 * 86400000;
    if (filterPeriod === "date" && /^\d{4}-\d{2}-\d{2}$/.test(filterDate)) {
      const iso = new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);
      return iso === filterDate;
    }
    return true;
  };
  const nowMs = Date.now();
  const toMs = (value: unknown) => {
    const d = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
      ? value.toDate() as Date
      : value instanceof Date ? value : value ? new Date(String(value)) : null;
    return d && !Number.isNaN(d.getTime()) ? d.getTime() : null;
  };
  const liveClassReports = (liveClassReportRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() }) as ManagerDataRow)
    .filter((c) => matchesPeriod(toMs(c.endedAt ?? c.startedAt)))
    .filter((c) => filterScope !== "course" || !filterCourseId || String(c.courseId ?? "") === filterCourseId)
    .filter((c) => filterScope !== "tutor" || !filterTutorUid || String(c.tutorUid ?? "") === filterTutorUid)
    .filter((c) => filterScope !== "student" || !filterStudentUid || String(c.studentUid ?? c.firstStudentUid ?? "") === filterStudentUid);
  const mentorSessionReports = (mentorSessionReportRows?.docs ?? []).map((doc) => ({ id: doc.id, ...doc.data() }) as ManagerDataRow)
    .filter((s) => matchesPeriod(toMs(s.startsAt)))
    .filter((s) => filterScope !== "student" || !filterStudentUid || String(s.studentUid ?? "") === filterStudentUid);
  const filteredTaqreer = taqreerReports
    .filter((t) => matchesPeriod(toMs(t.createdAt)))
    .filter((t) => filterScope !== "course" || !filterCourseId || String(t.courseId ?? "") === filterCourseId)
    .filter((t) => filterScope !== "student" || !filterStudentUid || String(t.studentUid ?? "") === filterStudentUid)
    .filter((t) => filterScope !== "tutor" || !filterTutorUid || String(t.tutorUid ?? "") === filterTutorUid);
  const scheduledLiveAnnouncements = announcements.filter((item) => item.kind === "live_class" && matchesPeriod(toMs(item.startsAt)));

  const reportTaken = [
    ...liveClassReports.filter((c) => c.status === "ended").map((c) => ({
      id: "lc-" + c.id,
      kind: c.manualEntry ? "Manual Class Attendance" : "Tutor Live Class",
      title: String(c.title ?? "Live Class"),
      detail: `${String(c.courseTitle ?? "Course")} · Tutor: ${String(c.tutorName ?? "Tutor")}${c.firstStudentName ? ` · Student: ${String(c.firstStudentName)}` : ""}${c.attendanceCorrectionNote ? ` · Note: ${String(c.attendanceCorrectionNote)}` : ""}`,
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
    {params.saved && <p className="form-notice form-success" role="status">{params.saved === "tutor-removed" ? "Tutor assignment removed. You can now assign this student to a new tutor." : params.saved === "tutor" ? "Tutor assigned to student successfully." : params.saved === "whatsapp" ? "Official Masjid Academy WhatsApp number saved." : params.saved === "manual-attendance" ? "Manual class attendance recorded, audit logged, and eligible Mukafa'ah payout queued." : `Your ${params.saved} update has been saved.`}</p>}
    {params.error && <p className="form-notice form-error" role="alert">{params.error === "tutor-locked" ? "This student is already assigned to another tutor. Remove the current tutor assignment first before assigning a new tutor." : params.error === "whatsapp" ? "Enter a valid official WhatsApp number including country code (e.g. +91 98765 43210)." : params.error === "manual-attendance" ? "Could not record manual attendance. Verify course, tutor, date, duration, and enter a mentor/manager reason (min 3 characters)." : "The change could not be saved. Check the fields and permissions, then try again."}</p>}
    <div className="manager-workspace-layout">
    <aside className="manager-sidebar"><span className="eyebrow">Workspace</span><nav aria-label="Manager sections">{allowedTabs.map((tab) => <Link key={tab.id} href={tabHref(tab.id)} className={currentTab === tab.id ? "active" : ""} aria-current={currentTab === tab.id ? "page" : undefined}><span aria-hidden="true">{tab.icon}</span>{tab.label}</Link>)}<Link href="/portal/students"><span aria-hidden="true">◎</span>Student 360°</Link><Link href="/portal/finance"><span aria-hidden="true">₹</span>Finance &amp; Qard</Link><Link href="/portal/schedules"><span aria-hidden="true">◷</span>Class Calendar</Link><Link href="/portal/exams"><span aria-hidden="true">✓</span>Exams &amp; Quizzes</Link><Link href="/portal/certificates"><span aria-hidden="true">۞</span>Certificates</Link><Link href="/portal/feedback"><span aria-hidden="true">✧</span>Feedback</Link><Link href="/portal/notifications"><span aria-hidden="true">◉</span>Notifications</Link><Link href="/portal/tickets"><span aria-hidden="true">✉</span>Tickets</Link></nav><Link className="manager-sidebar-home" href="/">← View academy homepage</Link></aside>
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
          <label>Video URL (HTTPS)<input name="videoUrl" type="url" maxLength={1000} placeholder="https://youtube.com/... or https://.../video.mp4" /></label>
          <label>Author / Scholar (optional)<input name="author" maxLength={120} placeholder="Imam / Author name" /></label>
          <label>Book Language (optional)<select name="language" defaultValue=""><option value="">Not specified</option><option value="Arabic">Arabic</option><option value="Malayalam">Malayalam</option><option value="Arabic & Malayalam">Arabic &amp; Malayalam</option><option value="English">English</option></select></label>
          <CourseAssetUpload
            inputName="pdfUrl"
            audioInputName="audioUrl"
            label="Kithaab / Study PDF (upload PDF or paste HTTPS URL)"
            placeholder="https://.../document.pdf"
          />
          <label className="manager-form-wide">Description<textarea name="description" rows={2} maxLength={2000} placeholder="What does this PDF or video cover?" /></label>
        </div>
        <div className="manager-form-options">
          <label><input type="checkbox" name="isPublished" defaultChecked /> Publish to Study Materials</label>
          <label><input type="checkbox" name="blockDownload" /> Restrict download (view-only in Kithaab reader)</label>
        </div>
        <button className="button button-primary" type="submit">Add study material <span aria-hidden="true">→</span></button>
      </form>
      <div className="manager-announcement-list">{studyMaterials.length ? studyMaterials.map((item) => <article className="manager-announcement-card" key={item.id}>
        <div>
          <span className="eyebrow">{String(item.kind ?? "pdf").toUpperCase()} · {item.isPublished ? "Published" : "Draft"}{item.courseTitle ? " · " + String(item.courseTitle) : ""}</span>
          <h3>{String(item.title ?? "")}</h3>
          {item.description && <p>{String(item.description)}</p>}
          <div className="media-links-row">
            {item.pdfUrl && <a href={`/api/kithaab/pdf?materialId=${encodeURIComponent(item.id)}`} target="_blank" rel="noreferrer" className="media-chip">Open PDF ↗</a>}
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
      {hasWorkspacePermission(identity, "enrollments.manage") && (
        <form action={saveAcademyContactAction} className="manager-announcement-form" style={{ marginBottom: 18 }}>
          <div className="manager-section-heading manager-subheading-tight"><div><span className="eyebrow">Admissions &amp; inquiries</span><h3>Official Masjid Academy Contact &amp; Social Links</h3></div><p>Parents who pick a class ratio (1:1, 1:2, 1:3, 1:5) &amp; preferred timing on the website are directed to this WhatsApp number, and social links appear on the Contact page.</p></div>
          <div className="manager-form-grid">
            <label className="manager-form-wide">Official WhatsApp &amp; Helpline Number (with country code)<input name="whatsappNumber" type="tel" required maxLength={32} defaultValue={contactSettings.whatsappNumber} placeholder="+91 8593917372" /></label>
            <label>Instagram Profile URL (optional)<input name="instagramUrl" type="url" maxLength={260} defaultValue={contactSettings.instagramUrl} placeholder="https://instagram.com/masjidacademy" /></label>
            <label>Facebook Page URL (optional)<input name="facebookUrl" type="url" maxLength={260} defaultValue={contactSettings.facebookUrl} placeholder="https://facebook.com/masjidacademy" /></label>
          </div>
          <button className="button button-primary" type="submit">Save Contact Settings <span aria-hidden="true">→</span></button>
        </form>
      )}
      {hasWorkspacePermission(identity, "enrollments.manage") && mentorStudents.length > 0 && courses.length > 0 && (
        <form action={enrollStudentAction} className="manager-announcement-form">
          <div className="manager-section-heading manager-subheading-tight"><div><span className="eyebrow">Direct enrollment</span><h3>Assign student to a course</h3></div></div>
          <div className="manager-form-grid">
            <label>Student<select name="studentUid" required defaultValue=""><option value="" disabled>Choose a student</option>{mentorStudents.map((student) => {
              const assignedTutor = student.tutorUid ? allTutors.find((t) => t.id === String(student.tutorUid)) : null;
              return <option key={student.id} value={student.id}>{String(student.displayName ?? "Student")} ({String(student.email ?? "")}){assignedTutor ? ` — Tutor: ${assignedTutor.name}` : ""}</option>;
            })}</select></label>
            <label>Course<select name="courseId" required defaultValue=""><option value="" disabled>Choose a course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title} ({course.state})</option>)}</select></label>
            <label>Monthly Fee (optional)<input name="monthlyFeeAmount" type="number" min="0" max="1000000" step="0.01" placeholder="e.g. 210.86 or 1500" /></label>
            <label>Currency<select name="feeCurrency" defaultValue="INR"><option value="INR">INR (₹)</option><option value="AED">AED</option><option value="USD">USD</option></select></label>
            <label className="manager-form-wide">Fee Plan / Class Ratio (optional)<input name="feeNote" maxLength={80} placeholder="e.g. 1:1 (45 Minutes)" /></label>
          </div>
          <button className="button button-primary" type="submit">Assign student to course <span aria-hidden="true">→</span></button>
        </form>
      )}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Class oversight</span><h2>Assign mentor to tutor</h2></div><p>Assigned mentors can control and join all live classes of their assigned tutors.</p></div>
      {allTutors.length ? <div className="mentor-assignment-list">{allTutors.map((tutor) => <article className="mentor-assignment-row" key={tutor.id}><div><strong>{tutor.name}</strong><small>{tutor.email}</small></div>{hasWorkspacePermission(identity, "enrollments.manage") ? <form action={assignTutorMentorAction}><input type="hidden" name="tutorUid" value={tutor.id} /><select name="mentorUid" defaultValue={tutor.mentorUid} aria-label={"Mentor for tutor " + tutor.name}><option value="">No mentor assigned</option>{approvedMentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{String(mentor.displayName ?? mentor.email ?? "Mentor")}</option>)}</select><button className="button button-outline" type="submit">Save mentor</button></form> : <small>Mentor · {approvedMentors.find((mentor) => mentor.id === tutor.mentorUid)?.displayName ?? "Not assigned"}</small>}</article>)}</div> : <p className="portal-subtle-copy">Approved tutor accounts will appear here for mentor assignment.</p>}
      <div className="manager-section-heading manager-subheading" id="student-search">
        <div><span className="eyebrow">Filter &amp; search ({mentorStudents.length} students · {enrollments.length} enrollments)</span><h2>Search Students &amp; Enrollments</h2></div>
        <p>Filter student lists, tutor/mentor assignments, and course enrollments cleanly across large cohorts.</p>
      </div>
      <form method="GET" action="/portal/manager#student-search" className="manager-announcement-form" style={{ marginBottom: 18 }}>
        <input type="hidden" name="tab" value="enrollments" />
        <div className="manager-form-grid">
          <label className="manager-form-wide">
            Search Student ID, Name, Email, Phone, or Course
            <input name="q" defaultValue={params.q ?? ""} placeholder="MA01, student name, email, or course title" />
          </label>
        </div>
        <div className="manager-inline-action" style={{ marginTop: 10 }}>
          <button className="button button-primary" type="submit">Filter Students →</button>
          <Link className="button button-outline" href="/portal/manager?tab=enrollments">Show All</Link>
        </div>
      </form>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Tutor matching</span><h2>Assign tutor to student</h2></div><p>Each student or group can only be assigned to one tutor at a time. Remove the current tutor assignment first before assigning another tutor.</p></div>
      {pagedMentorStudents.length ? <>
        <div className="mentor-assignment-list">{pagedMentorStudents.map((student) => {
          const currentTutorUid = String(student.tutorUid ?? "").trim();
          const currentTutor = currentTutorUid ? allTutors.find((tutor) => tutor.id === currentTutorUid) : null;
          const currentTutorLabel = currentTutor
            ? `${currentTutor.name}${currentTutor.matId ? ` (${currentTutor.matId})` : ` (${currentTutor.email})`}`
            : currentTutorUid
              ? "Assigned tutor"
              : null;
          return <article className="mentor-assignment-row" key={"tut-" + student.id}>
            <div>
              <strong>{student.studentId ? `${String(student.studentId)} · ` : ""}{String(student.displayName ?? "Student")}</strong>
              <small>{String(student.email ?? "—")}{currentTutorLabel ? ` · Assigned Tutor: ${currentTutorLabel}` : " · No tutor assigned"}</small>
            </div>
            {hasWorkspacePermission(identity, "enrollments.manage") ? (
              currentTutorUid ? (
                <form action={assignStudentTutorAction} className="manager-inline-action">
                  <input type="hidden" name="studentUid" value={student.id} />
                  <input type="hidden" name="tutorUid" value="" />
                  <span className="state-pill state-active">{currentTutorLabel}</span>
                  <button className="button button-outline" type="submit">Remove tutor</button>
                </form>
              ) : (
                <form action={assignStudentTutorAction} className="manager-inline-action">
                  <input type="hidden" name="studentUid" value={student.id} />
                  <select name="tutorUid" required defaultValue="" aria-label={"Tutor for " + String(student.displayName ?? "student")}>
                    <option value="" disabled>Select approved tutor</option>
                    {allTutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}{tutor.matId ? ` · ${tutor.matId}` : ""} ({tutor.email})</option>)}
                  </select>
                  <button className="button button-primary" type="submit">Assign tutor</button>
                </form>
              )
            ) : (
              <small>Tutor · {currentTutorLabel ?? "Not assigned"}</small>
            )}
          </article>;
        })}</div>
        <PaginationBar page={studentListPage} totalItems={filteredMentorStudents.length} pageSize={ENROLL_PAGE_SIZE} basePath="/portal/manager" query={{ tab: "enrollments", q: params.q }} anchor="student-search" />
      </> : <p className="portal-subtle-copy">No matching student accounts found for tutor assignment.</p>}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Mentor matching</span><h2>Assign mentor to student</h2></div><p>Only approved mentor accounts can be assigned. Mentors will see their students in their own portal.</p></div>
      {pagedMentorStudents.length ? <div className="mentor-assignment-list">{pagedMentorStudents.map((student) => <article className="mentor-assignment-row" key={student.id}><div><strong>{student.studentId ? `${String(student.studentId)} · ` : ""}{String(student.displayName ?? "Student")}</strong><small>{String(student.email ?? "—")}</small></div>{hasWorkspacePermission(identity, "enrollments.manage") ? <form action={assignMentorAction}><input type="hidden" name="studentUid" value={student.id} /><select name="mentorUid" defaultValue={String(student.mentorUid ?? "")} aria-label={"Mentor for " + String(student.displayName ?? "student")}><option value="">No mentor assigned</option>{approvedMentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{String(mentor.displayName ?? mentor.email ?? "Mentor")}</option>)}</select><button className="button button-outline" type="submit">Save mentor</button></form> : <small>Mentor · {approvedMentors.find((mentor) => mentor.id === student.mentorUid)?.displayName ?? "Not assigned"}</small>}</article>)}</div> : <p className="portal-subtle-copy">No matching student accounts found for mentor assignment.</p>}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Active records</span><h2>Course enrollments ({filteredEnrollments.length})</h2></div></div>
      <div className="manager-data-list">{pagedEnrollments.length ? pagedEnrollments.map((enrollment) => {
        const assignedTutor = enrollment.student?.tutorUid ? allTutors.find((t) => t.id === String(enrollment.student?.tutorUid)) : null;
        return <article className="manager-data-row" key={enrollment.id}><div><strong>{String(enrollment.student?.displayName ?? "Student")}</strong><small>{String(enrollment.student?.email ?? "—")} · {String(enrollment.course?.title ?? "Course")} · Tutor: {assignedTutor ? assignedTutor.name : "Not assigned"} · Joined {dateText(enrollment.enrolledAt)}{enrollment.monthlyFeeAmount !== null ? ` · Monthly Fee: ${enrollment.monthlyFeeAmount} ${enrollment.feeCurrency}${enrollment.feeNote ? " (" + enrollment.feeNote + ")" : ""}` : " · Monthly Fee: Not set"}</small></div><span className={"state-pill state-" + enrollment.state}>{enrollment.state}</span>{hasWorkspacePermission(identity, "enrollments.manage") && <>
        <form action={updateEnrollmentFeeAction} className="manager-inline-action">
          <input type="hidden" name="enrollmentId" value={enrollment.id} />
          <input name="monthlyFeeAmount" type="number" min="0" max="1000000" step="0.01" required defaultValue={enrollment.monthlyFeeAmount ?? ""} placeholder="Monthly fee" aria-label="Monthly fee" style={{ width: 108 }} />
          <select name="feeCurrency" defaultValue={enrollment.feeCurrency} aria-label="Currency"><option value="INR">INR</option><option value="AED">AED</option><option value="USD">USD</option></select>
          <input name="feeNote" maxLength={80} defaultValue={enrollment.feeNote} placeholder="1:1 (45m)" aria-label="Fee plan" style={{ width: 105 }} />
          <button className="button button-outline" type="submit">Save fee</button>
        </form>
        <form action={setEnrollmentStateAction} className="manager-inline-action"><input type="hidden" name="enrollmentId" value={enrollment.id} /><select name="state" defaultValue={enrollment.state} aria-label="Enrollment status"><option value="active">Active</option><option value="completed">Completed</option><option value="expired">Expired</option></select><button className="button button-outline" type="submit">Update</button></form>
      </>}</article>;
      }) : <div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>No matching enrollments</h3><p>Adjust your search query or enroll students above.</p></div></div>}</div>
      <PaginationBar page={enrollmentListPage} totalItems={filteredEnrollments.length} pageSize={ENROLL_PAGE_SIZE} basePath="/portal/manager" query={{ tab: "enrollments", q: params.q }} anchor="student-search" />
    </section>}
    {currentTab === "reports" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Academic &amp; class reports</span><h2>All, Class, Student &amp; Date Reports</h2></div></div>
      <form method="GET" action="/portal/manager" className="manager-announcement-form">
        <input type="hidden" name="tab" value="reports" />
        <div className="manager-form-grid">
          <label>Report Scope
            <select name="scope" defaultValue={filterScope}>
              <option value="all">All Reports</option>
              <option value="course">Each / Single Class (Course)</option>
              <option value="student">Each / Single Student</option>
              <option value="tutor">Each / Single Tutor</option>
            </select>
          </label>
          <label>Time Period
            <select name="period" defaultValue={filterPeriod}>
              <option value="all">All Time</option>
              <option value="day">1 Day (Today)</option>
              <option value="week">1 Week (Last 7 Days)</option>
              <option value="month">1 Month (Last 30 Days)</option>
              <option value="date">Specific Date</option>
            </select>
          </label>
          <label>Specific Date (when Period = Specific Date)<input type="date" name="date" defaultValue={filterDate} /></label>
          <label>Class / Course (optional)
            <select name="courseId" defaultValue={filterCourseId}>
              <option value="">All Courses</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label>Student (optional)
            <select name="studentUid" defaultValue={filterStudentUid}>
              <option value="">All Students</option>
              {mentorStudents.map((s) => <option key={s.id} value={s.id}>{String(s.displayName ?? "Student")}</option>)}
            </select>
          </label>
          <label>Tutor (optional)
            <select name="tutorUid" defaultValue={filterTutorUid}>
              <option value="">All Tutors</option>
              {allTutors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>
        <div className="manager-inline-action" style={{ marginTop: 12 }}>
          <button className="button button-primary" type="submit">Generate Report <span aria-hidden="true">→</span></button>
          <PrintReportButton />
          <Link className="button button-outline" href="/portal/manager?tab=reports">Reset Filters</Link>
        </div>
      </form>

      {hasWorkspacePermission(identity, "enrollments.manage") && (
        <details className="manager-create-course no-print" id="manual-attendance" open={params.error === "manual-attendance"} style={{ marginTop: 18, marginBottom: 18 }}>
          <summary>
            <span className="manager-create-icon">＋</span>
            <span>
              <strong>Record manual class attendance</strong>
              <small>Log off-app classes held outside Jitsi (e.g., network outage) after mentor confirmation and queue Mukafa&apos;ah.</small>
            </span>
            <span className="manager-disclosure">Add attendance <span aria-hidden="true">⌄</span></span>
          </summary>
          <ManualAttendanceForm
            courses={courses.map((c) => ({ id: c.id, title: c.title }))}
            tutors={allTutors.map((t) => ({ id: t.id, name: t.name, matId: t.matId }))}
            students={mentorStudents.map((s) => ({
              id: s.id,
              name: String(s.displayName ?? "Student"),
              studentId: s.studentId ? String(s.studentId) : undefined,
            }))}
            defaultRemunerationInr={defaultClassRemunerationInr}
            returnTo="/portal/manager?tab=reports"
          />
        </details>
      )}

      <div className="portal-stats">
        <article><span>Classes taken</span><strong>{reportTaken.length}</strong></article>
        <article><span>Live now</span><strong>{reportLiveNow.length}</strong></article>
        <article><span>Pending / upcoming</span><strong>{reportPending.length}</strong></article>
        <article><span>Missed classes</span><strong>{reportMissed.length}</strong></article>
        <article><span>Taqreer reports</span><strong>{filteredTaqreer.length}</strong></article>
      </div>
      {reportLiveNow.length > 0 && <>
        <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Active classrooms</span><h3>Live now</h3></div></div>
        <div className="manager-data-list">{reportLiveNow.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.detail} · Started {item.when}</small></div><span className={"state-pill " + (item.status === "live" ? "state-live" : "state-pending")}>{item.status === "live" ? "LIVE" : "PAUSED"}</span>{item.meetingUrl && <a className="button button-outline" href={item.meetingUrl} target="_blank" rel="noreferrer">Open ↗</a>}</article>)}</div>
      </>}
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Completed</span><h3>Classes taken ({reportTaken.length})</h3></div></div>
      <div className="manager-data-list">{reportTaken.length ? reportTaken.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.kind} · {item.detail} · {item.when}</small></div><span className="state-pill state-active">Taken</span></article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No completed classes in this filter</h3><p>Ended tutor live classes and completed mentor sessions will appear here.</p></div></div>}</div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Upcoming</span><h3>Pending classes ({reportPending.length})</h3></div></div>
      <div className="manager-data-list">{reportPending.length ? reportPending.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.kind} · Scheduled for {item.when}</small></div><span className="state-pill state-pending">Pending</span></article>) : <div className="empty-catalog"><div className="empty-symbol">◷</div><div><h3>No pending classes</h3><p>Upcoming scheduled classes will appear here.</p></div></div>}</div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Follow-up needed</span><h3>Missed classes ({reportMissed.length})</h3></div></div>
      <div className="manager-data-list">{reportMissed.length ? reportMissed.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{item.title}</strong><small>{item.kind} · Was scheduled for {item.when}</small></div><span className="state-pill state-rejected">Missed</span></article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No missed classes</h3><p>Scheduled classes whose start time passed without completion will appear here.</p></div></div>}</div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Weekly student assessments</span><h3>Taqreer reports ({filteredTaqreer.length})</h3></div></div>
      <div className="manager-data-list">{filteredTaqreer.length ? filteredTaqreer.map((item) => <article className="manager-data-row" key={item.id}><div><strong>{String(item.studentName ?? "Student")} · {String(item.courseTitle ?? "Course")}</strong><small>Tutor: {String(item.tutorName ?? "Tutor")} · Attendance: {String(item.attendance ?? "Present")} · Portions: {String(item.portionsCovered ?? "—")} {item.remarks ? "· Remarks: " + String(item.remarks) : ""} · {dateText(item.createdAt, { dateStyle: "medium", timeStyle: "short" })}</small></div><span className="state-pill state-active">{String(item.attendance ?? "Present")}</span></article>) : <div className="empty-catalog"><div className="empty-symbol">▤</div><div><h3>No Taqreer reports in this filter</h3><p>Weekly student assessment reports submitted by tutors will appear here.</p></div></div>}</div>
    </section>}
    {currentTab === "payouts" && <section className="manager-section">
      <div className="manager-section-heading no-print"><div><span className="eyebrow">Tutor remuneration &amp; bank details</span><h2>Tutor Bank Details &amp; Mukafa&apos;ah</h2></div><p>View tutor bank accounts submitted from their profile and record salary / Mukafa&apos;ah payouts.</p></div>
      <div className="manager-section-heading manager-subheading no-print"><div><span className="eyebrow">Submitted accounts</span><h3>Tutor Bank Details</h3></div></div>
      <div className="manager-data-list no-print">{tutorBankProfiles.length ? tutorBankProfiles.map((tutor) => {
        const bank = (tutor.bankDetails ?? {}) as { accountHolder?: string; accountNumber?: string; bankName?: string; ifscCode?: string };
        const hasBank = Boolean(bank.accountNumber);
        const tutorEntries = remunerationList.filter((r) => String(r.tutorUid ?? "") === tutor.id);
        const pendingEntries = tutorEntries.filter((r) => r.status !== "received");
        const tutorPendingAmt = pendingEntries.reduce((sum, r) => sum + Number(r.amountInr ?? 0), 0);
        const tutorPaidAmt = tutorEntries.filter((r) => r.status === "received").reduce((sum, r) => sum + Number(r.amountInr ?? 0), 0);
        return <article className="manager-data-row" key={tutor.id}>
          <div>
            <strong>{String(tutor.displayName ?? "Tutor")}{tutor.matId ? ` · ${String(tutor.matId)}` : ""} ({String(tutor.email ?? "—")})</strong>
            <small>
              Pending to Pay: <strong>₹{tutorPendingAmt}</strong> ({pendingEntries.length} unpaid) · Total Paid: ₹{tutorPaidAmt}
              {" · "}
              {hasBank ? `Holder: ${bank.accountHolder} · A/C: ${bank.accountNumber} · Bank: ${bank.bankName} · IFSC: ${bank.ifscCode}` : "Bank details not submitted yet"}
            </small>
          </div>
          <div className="manager-inline-action">
            <span className={"state-pill " + (tutorPendingAmt > 0 ? "state-pending" : "state-active")}>
              {tutorPendingAmt > 0 ? `Due ₹${tutorPendingAmt}` : "Settled ₹0"}
            </span>
            <Link className="button button-outline" href={`/portal/manager?tab=payouts&tutorUid=${encodeURIComponent(tutor.id)}`}>Monthly Slip</Link>
          </div>
        </article>;
      }) : <div className="empty-catalog"><div className="empty-symbol">◈</div><div><h3>No tutors found</h3><p>Approved tutors will appear here.</p></div></div>}</div>

      <div className="manager-section-heading manager-subheading no-print"><div><span className="eyebrow">Send or schedule payout</span><h3>Add Mukafa&apos;ah / Salary Entry</h3></div></div>
      <form action={createTutorRemunerationAction} className="manager-announcement-form no-print">
        <div className="manager-form-grid">
          <label>Tutor<select name="tutorUid" required defaultValue=""><option value="" disabled>Choose a tutor</option>{allTutors.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.email})</option>)}</select></label>
          <label>Course (optional)<select name="courseId" defaultValue=""><option value="">General / All Courses</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
          <label>Student (optional)<select name="studentUid" defaultValue=""><option value="">General</option>{mentorStudents.map((s) => <option key={s.id} value={s.id}>{String(s.displayName ?? "Student")}</option>)}</select></label>
          <label>Amount (INR ₹)<input name="amountInr" type="number" min="1" max="1000000" step="1" required placeholder="e.g. 1500" /></label>
          <label>Date<input name="date" type="date" /></label>
          <label>Status<select name="status" defaultValue="pending"><option value="pending">Pending</option><option value="received">Received (Paid)</option></select></label>
        </div>
        <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Save Mukafa&apos;ah Entry <span aria-hidden="true">→</span></button>
      </form>

      <div className="manager-section-heading manager-subheading no-print"><div><span className="eyebrow">Monthly salary slip</span><h3>Download Tutor Mukafa&apos;ah Slip</h3></div><p>Generate and download a tutor&apos;s monthly slip before salary date to confirm on WhatsApp.</p></div>
      <form method="GET" action="/portal/manager" className="manager-announcement-form no-print">
        <input type="hidden" name="tab" value="payouts" />
        <div className="manager-form-grid">
          <label>Select Tutor<select name="tutorUid" defaultValue={slipTutorUid}>{allTutors.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.email})</option>)}</select></label>
          <label>Select Month<input type="month" name="slipMonth" defaultValue={slipMonth} /></label>
        </div>
        <div className="manager-inline-action" style={{ marginTop: 12 }}>
          <button className="button button-primary" type="submit">Load Monthly Slip <span aria-hidden="true">→</span></button>
          <PrintReportButton />
        </div>
      </form>
      {slipTutor && <div className="manager-data-list printable-slip" style={{ marginBottom: 20 }}>
        <div className="manager-section-heading"><div><span className="eyebrow">Monthly Mukafa&apos;ah Slip · {slipMonth}</span><h3>{String(slipTutor.displayName ?? "Tutor")} ({String(slipTutor.email ?? "—")})</h3></div></div>
        <article className="manager-data-row">
          <div>
            <strong>Summary · {slipMonth}</strong>
            <small>Total Classes Taken: <strong>{slipTotalClasses}</strong> · Total Salary: <strong>₹{slipTotalSalary}</strong> (Received: ₹{slipReceived} · Pending: ₹{slipPending})</small>
          </div>
          <span className="state-pill state-active">{slipTotalClasses} classes · ₹{slipTotalSalary}</span>
        </article>
        {slipEntries.map((row, idx) => <article className="manager-data-row" key={"slip-" + row.id}>
          <div>
            <strong>{idx + 1}. {String(row.courseTitle ?? "Class")} · ₹{Number(row.amountInr ?? 0)}</strong>
            <small>Student: {String(row.studentName ?? "General")} · Date: {dateText(row.date ?? row.createdAt)}</small>
          </div>
          <span className={"state-pill " + (row.status === "received" ? "state-active" : "state-pending")}>{row.status === "received" ? "Received" : "Pending"}</span>
        </article>)}
      </div>}

      <div className="manager-section-heading manager-subheading no-print"><div><span className="eyebrow">Payout history</span><h3>Mukafa&apos;ah Entries ({remunerationList.length})</h3></div></div>
      <div className="manager-data-list no-print">{remunerationList.length ? remunerationList.map((row) => <article className="manager-data-row" key={row.id}>
        <div>
          <strong>{String(row.tutorName ?? "Tutor")} · ₹{Number(row.amountInr ?? 0)}</strong>
          <small>{String(row.courseTitle ?? "Course")} · Student: {String(row.studentName ?? "General")} · {dateText(row.date ?? row.createdAt)}</small>
        </div>
        <span className={"state-pill " + (row.status === "received" ? "state-active" : "state-pending")}>{row.status === "received" ? "Received" : "Pending"}</span>
        {row.status !== "received" && <form action={markRemunerationReceivedAction}><input type="hidden" name="remunerationId" value={row.id} /><button className="button button-outline" type="submit">Mark Received</button></form>}
      </article>) : <div className="empty-catalog"><div className="empty-symbol">₹</div><div><h3>No Mukafa&apos;ah entries yet</h3><p>Add a salary/remuneration entry above to send it to the tutor&apos;s Mukafa&apos;ah tab.</p></div></div>}</div>
    </section>}
    {currentTab === "applications" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Educator onboarding</span><h2>Tutor &amp; mentor approvals</h2></div><p>Review applicant CVs and approve verified accounts. Any temporary CV is automatically deleted once you Approve or Reject.</p></div>
      <div className="manager-data-list">{applications.length ? applications.map((application) => <article className="manager-data-row" key={application.id}><div><strong>{String(application.displayName ?? "Applicant")}</strong><small>{String(application.email ?? "—")} · {String(application.role)} · Applied {dateText(application.createdAt)}{application.phone ? " · Phone: " + String(application.phone) : ""}{application.applicationNotes ? " · Notes: " + String(application.applicationNotes) : ""}</small>{(application.cvUrl || application.cvPublicId) && <div className="media-links-row" style={{ marginTop: 6 }}><a className="media-chip" href={`/api/manager/applicant-cv?uid=${encodeURIComponent(application.id)}`} target="_blank" rel="noreferrer">View CV ({String(application.cvFileName ?? "Document")}) ↗</a><small style={{ color: "#5d7265" }}>Auto-removed on decision</small></div>}</div><form action={reviewApplicationAction} className="manager-inline-action"><input type="hidden" name="targetUser" value={application.id} /><button className="button button-outline" name="decision" value="reject" type="submit">Reject</button><button className="button button-primary" name="decision" value="approve" type="submit">Approve</button></form></article>) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No pending applications</h3><p>New tutor and mentor applications will appear here.</p></div></div>}</div>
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
    <nav className="manager-mobile-nav" aria-label="Manager sections">{allowedTabs.map((tab) => <Link key={tab.id} href={tabHref(tab.id)} className={currentTab === tab.id ? "active" : ""} aria-current={currentTab === tab.id ? "page" : undefined}><span aria-hidden="true">{tab.icon}</span><small>{tab.id === "enrollments" ? "Students" : tab.id === "applications" ? "Approvals" : tab.id === "announcements" ? "Updates" : tab.id === "payments" ? "Payments" : tab.id === "materials" ? "Media" : tab.id === "reports" ? "Reports" : tab.id === "payouts" ? "Bank" : "Courses"}</small></Link>)}</nav>
    </div>
  </div></section>;
}
