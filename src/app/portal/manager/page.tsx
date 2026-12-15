import Link from "next/link";
import { redirect } from "next/navigation";
import {
  archiveManagerCourseAction,
  assignMentorAction,
  createAnnouncementAction,
  reviewApplicationAction,
  reviewRefundAction,
  saveManagerCourseAction,
  setAnnouncementPublishedAction,
  setEnrollmentStateAction,
} from "@/app/portal/manager/actions";
import { ManagerRefundButton } from "@/components/manager-refund-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { formatPrice, mapFirebaseCourse, type Course } from "@/lib/courses";

export const dynamic = "force-dynamic";

type ManagerDataRow = { id: string; [key: string]: any };

const tabs = [
  { id: "courses", label: "Homepage courses", icon: "✳", permission: "courses.read" },
  { id: "enrollments", label: "Enrollments & students", icon: "◎", permission: "enrollments.read" },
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

function CourseFields({ categories, course }: { categories: { id: string; name: string }[]; course?: Course }) {
  return <>
    {course && <input type="hidden" name="courseId" value={course.id} />}
    <div className="manager-form-grid">
      <label>Course title<input name="title" required minLength={3} maxLength={120} defaultValue={course?.title ?? ""} placeholder="Qur’an foundations" /></label>
      <label>Subtitle<input name="subtitle" maxLength={160} defaultValue={course?.subtitle ?? ""} placeholder="A confident start for every learner" /></label>
      <label>Category / subject<select name="categoryId" defaultValue={course?.category_id ?? ""}><option value="">Choose a subject</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label>Tutor / instructor<input name="instructorName" maxLength={100} defaultValue={course?.instructor_name ?? ""} placeholder="Instructor name" /></label>
      <label>Pricing type<select name="pricingType" defaultValue={Number(course?.price_inr ?? 0) === 0 ? "free" : "paid"}><option value="free">Free</option><option value="paid">Paid</option></select></label>
      <label>Fee in ₹ (enter 0 for Free)<input name="priceInr" type="number" min="0" max="1000000" step="0.01" defaultValue={course?.price_inr ?? 0} required /></label>
      <label>Access duration in days<input name="durationDays" type="number" min="1" max="3650" defaultValue={course?.access_duration_days ?? ""} placeholder="Blank means lifetime access" /></label>
      <label>Level<input name="level" maxLength={40} defaultValue={course?.level ?? "All levels"} /></label>
      <label>Language<input name="language" maxLength={60} defaultValue={course?.language ?? "English"} /></label>
      <label>Schedule / access type<input name="scheduleAccess" maxLength={180} defaultValue={course?.schedule_access ?? ""} placeholder="Self paced · lifetime access" /></label>
      <label>Cover image URL<input name="thumbnailUrl" type="url" maxLength={1000} defaultValue={course?.thumbnail_url ?? ""} placeholder="https://…" /></label>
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

function CourseEditor({ categories, course }: { categories: { id: string; name: string }[]; course: Course }) {
  return <details className="manager-course-details">
    <summary><div><span className={"state-pill state-" + (course.state ?? "draft")}>{course.state ?? "draft"}</span><h3>{course.title}</h3><p>{course.category?.name || "Uncategorized"} · {course.instructor_name || "Tutor not set"} · {money(course.price_inr)}</p></div><span className="manager-disclosure">Edit course <span aria-hidden="true">⌄</span></span></summary>
    <form action={saveManagerCourseAction} className="manager-editor-form"><CourseFields categories={categories} course={course} /></form>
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
  const coursesPromise = allowedTabs.some((tab) => tab.id === "courses")
    ? db.collection("courses").get()
    : Promise.resolve(null);
  const categoriesPromise = currentTab === "courses" ? db.collection("categories").get() : Promise.resolve(null);
  const enrollmentsPromise = currentTab === "enrollments" ? db.collection("enrollments").limit(100).get() : Promise.resolve(null);
  const mentorStudentsPromise = currentTab === "enrollments" ? db.collection("profiles").where("role", "==", "student").limit(100).get() : Promise.resolve(null);
  const mentorsPromise = currentTab === "enrollments" ? db.collection("profiles").where("role", "==", "mentor").limit(100).get() : Promise.resolve(null);
  const applicationsPromise = currentTab === "applications" ? db.collection("profiles").where("approvalStatus", "==", "pending").get() : Promise.resolve(null);
  const paymentsPromise = currentTab === "payments" ? db.collection("payments").limit(100).get() : Promise.resolve(null);
  const refundsPromise = currentTab === "payments" ? db.collection("refundRequests").limit(100).get() : Promise.resolve(null);
  const announcementsPromise = currentTab === "announcements" ? db.collection("announcements").limit(100).get() : Promise.resolve(null);
  const [courseRows, categoryRows, enrollmentRows, mentorStudentRows, mentorRows, applicationRows, paymentRows, refundRows, announcementRows] = await Promise.all([
    coursesPromise, categoriesPromise, enrollmentsPromise, mentorStudentsPromise, mentorsPromise, applicationsPromise, paymentsPromise, refundsPromise, announcementsPromise,
  ]);
  const courses = (courseRows?.docs ?? []).map((doc) => mapFirebaseCourse(doc.id, doc.data())).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const categories = (categoryRows?.docs ?? []).map((doc) => ({ id: doc.id, name: String(doc.data().name ?? "") })).sort((a, b) => a.name.localeCompare(b.name));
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
      <div className="manager-section-heading"><div><span className="eyebrow">Homepage catalog</span><h2>Manage homepage courses</h2></div><p>{courses.length} course{courses.length === 1 ? "" : "s"} · publish and choose which cards appear on the first page.</p></div>
      {hasWorkspacePermission(identity, "courses.manage") && <details className="manager-create-course" open={params.saved === "course"}><summary><span className="manager-create-icon">＋</span><span><strong>Add course to homepage</strong><small>Build a course listing and publish it live.</small></span><span className="manager-disclosure">New course <span aria-hidden="true">⌄</span></span></summary><form action={saveManagerCourseAction} className="manager-editor-form"><CourseFields categories={categories} /></form></details>}
      <div className="manager-course-list">{courses.length ? courses.map((course) => <CourseEditor key={course.id} course={course} categories={categories} />) : <div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>No courses yet</h3><p>Add a course to make it available in the homepage workflow.</p></div></div>}</div>
    </section>}
    {currentTab === "enrollments" && <section className="manager-section">
      <div className="manager-section-heading"><div><span className="eyebrow">Learner support</span><h2>Enrollments &amp; students</h2></div><p>Manage access and enrollment status for students.</p></div>
      <div className="manager-section-heading manager-subheading"><div><span className="eyebrow">Mentor matching</span><h2>Assign a mentor</h2></div><p>Only approved mentor accounts can be assigned. Mentors will see their students in their own portal.</p></div>
      {mentorStudents.length ? <div className="mentor-assignment-list">{mentorStudents.map((student) => <article className="mentor-assignment-row" key={student.id}><div><strong>{String(student.displayName ?? "Student")}</strong><small>{String(student.email ?? "—")}</small></div>{hasWorkspacePermission(identity, "enrollments.manage") ? <form action={assignMentorAction}><input type="hidden" name="studentUid" value={student.id} /><select name="mentorUid" defaultValue={String(student.mentorUid ?? "")} aria-label={"Mentor for " + String(student.displayName ?? "student")}><option value="">No mentor assigned</option>{approvedMentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{String(mentor.displayName ?? mentor.email ?? "Mentor")}</option>)}</select><button className="button button-outline" type="submit">Save mentor</button></form> : <small>Mentor · {approvedMentors.find((mentor) => mentor.id === student.mentorUid)?.displayName ?? "Not assigned"}</small>}</article>)}</div> : <p className="portal-subtle-copy">Student accounts will appear here for mentor assignment.</p>}
      <div className="manager-data-list">{enrollments.length ? enrollments.map((enrollment) => <article className="manager-data-row" key={enrollment.id}><div><strong>{String(enrollment.student?.displayName ?? "Student")}</strong><small>{String(enrollment.student?.email ?? "—")} · {String(enrollment.course?.title ?? "Course")} · Joined {dateText(enrollment.enrolledAt)}</small></div><span className={"state-pill state-" + enrollment.state}>{enrollment.state}</span>{hasWorkspacePermission(identity, "enrollments.manage") && <form action={setEnrollmentStateAction} className="manager-inline-action"><input type="hidden" name="enrollmentId" value={enrollment.id} /><select name="state" defaultValue={enrollment.state} aria-label="Enrollment status"><option value="active">Active</option><option value="completed">Completed</option><option value="expired">Expired</option></select><button className="button button-outline" type="submit">Update</button></form>}</article>) : <div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>No enrollments yet</h3><p>Student enrollments will appear here.</p></div></div>}</div>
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
    <nav className="manager-mobile-nav" aria-label="Manager sections">{allowedTabs.map((tab) => <Link key={tab.id} href={tabHref(tab.id)} className={currentTab === tab.id ? "active" : ""} aria-current={currentTab === tab.id ? "page" : undefined}><span aria-hidden="true">{tab.icon}</span><small>{tab.id === "enrollments" ? "Students" : tab.id === "applications" ? "Approvals" : tab.id === "announcements" ? "Updates" : tab.id === "payments" ? "Payments" : "Courses"}</small></Link>)}</nav>
    </div>
  </div></section>;
}
