import Link from "next/link";
import { redirect } from "next/navigation";
import { CourseCard } from "@/components/course-card";
import { LogoutButton } from "@/components/logout-button";
import { RequestRefundForm } from "@/components/request-refund-form";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, getFirebaseProfile } from "@/lib/firebase/server-auth";
import { formatPrice, getPublishedAnnouncements, getPublishedStudyMaterials, mapFirebaseCourse, type Course, type StudyMaterial } from "@/lib/courses";

export const dynamic = "force-dynamic";

const roleNames: Record<string, string> = {
  student: "Student", tutor: "Tutor", mentor: "Mentor", manager: "Manager", super_admin: "Super administrator",
};

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ enrolled?: string; refund?: string }> }) {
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
  let paidCourses: { paymentId: string; courseTitle: string; amount: number; refundStatus: string | null }[] = [];
  let activeLiveClasses: { id: string; title: string; courseTitle: string; tutorName: string; meetingUrl: string }[] = [];
  let courseMaterials: StudyMaterial[] = [];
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
    const [paymentRows, liveRows, materialsRes] = await Promise.all([
      db.collection("payments").where("studentUid", "==", identity.uid).get(),
      db.collection("liveClasses").where("status", "==", "live").limit(50).get(),
      getPublishedStudyMaterials(24),
    ]);
    activeLiveClasses = liveRows.docs
      .filter((doc) => !doc.data().courseId || enrolledCourseIds.has(String(doc.data().courseId)))
      .map((doc) => ({
        id: doc.id,
        title: String(doc.data().title ?? "Live Class"),
        courseTitle: String(doc.data().courseTitle ?? "Academy session"),
        tutorName: String(doc.data().tutorName ?? "Tutor"),
        meetingUrl: String(doc.data().meetingUrl ?? ""),
      }));
    courseMaterials = materialsRes.materials.filter((item) => !item.course_id || enrolledCourseIds.has(item.course_id));
    paidCourses = (await Promise.all(paymentRows.docs.filter((row) => row.data().state === "paid").map(async (row) => {
      const payment = row.data();
      const [courseDoc, refundDoc] = await Promise.all([
        db.collection("courses").doc(String(payment.courseId ?? "")).get(),
        db.collection("refundRequests").doc(row.id).get(),
      ]);
      return {
        paymentId: row.id, courseTitle: String(courseDoc.data()?.title ?? "Course"), amount: Number(payment.amountInr ?? 0),
        refundStatus: refundDoc.exists ? String(refundDoc.data()?.status ?? "pending") : null,
      };
    })));
  }

  return (
    <section className="portal-page section"><div className="shell">
      <div className="portal-topline"><div className="portal-brandline"><span className="portal-avatar">{displayName.charAt(0).toUpperCase()}</span><div><span className="eyebrow">{roleNames[role] ?? "Academy portal"}</span><h1>As-salamu alaykum, {displayName.split(" ")[0]}.</h1></div></div><LogoutButton /></div>
      {role === "student" ? <>
        {params.enrolled && <p className="form-notice form-success" role="status">You’re enrolled. Your course is ready in your learning library.</p>}
        <div className="portal-welcome"><div><span className="eyebrow">Your learning space</span><h2>Keep your learning moving.</h2><p>Return to a course or explore something new today.</p></div><Link className="button button-light" href="/courses">Explore courses <span aria-hidden="true">→</span></Link></div>
        <div className="portal-stats"><article><span>Enrolled courses</span><strong>{enrollmentCount}</strong></article><article><span>Account email</span><strong className="portal-email">{identity.email}</strong></article><article><span>Live classes now</span><strong>{activeLiveClasses.length}</strong></article></div>
        {activeLiveClasses.length > 0 && <section className="portal-live-banner"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Live classroom</span><h2>Join your live classes</h2></div></div><div className="live-class-list">{activeLiveClasses.map((live) => <article className="live-class-card" key={live.id}><div><span className="state-pill state-live">LIVE NOW</span><h3>{live.title}</h3><p>{live.courseTitle} · Tutor: {live.tutorName}</p></div>{live.meetingUrl && <a className="button button-primary" href={live.meetingUrl} target="_blank" rel="noreferrer">Join live class <span aria-hidden="true">↗</span></a>}</article>)}</div></section>}
        <div className="section-heading portal-section-heading"><div><span className="eyebrow">Your library</span><h2>My classes</h2></div></div>
        {courses.length ? <div className="course-grid">{courses.map((course) => <CourseCard course={course} key={course.id} />)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h3>Your first course is waiting</h3><p>When you enroll in a class, it will be ready for you here.</p></div><Link className="button button-primary" href="/courses">Explore courses <span aria-hidden="true">→</span></Link></div>}
        {courseMaterials.length > 0 && <section className="portal-announcements"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Study resources</span><h2>PDFs &amp; recorded videos</h2></div><Link className="text-link" href="/study-materials">All study materials <span aria-hidden="true">→</span></Link></div><div className="portal-announcement-grid">{courseMaterials.slice(0, 6).map((item) => <article key={item.id}><span className="eyebrow">{item.kind.toUpperCase()}{item.course_title ? " · " + item.course_title : ""}</span><h3>{item.title}</h3>{item.description && <p>{item.description}</p>}<div className="media-links-row">{item.pdf_url && <a href={item.pdf_url} target="_blank" rel="noreferrer" className="media-chip">Open PDF ↗</a>}{item.video_url && <a href={item.video_url} target="_blank" rel="noreferrer" className="media-chip">Watch Video ↗</a>}</div></article>)}</div></section>}
        {params.refund === "requested" && <p className="form-notice form-success" role="status">Your refund request has been sent to the academy team.</p>}
        <section className="portal-refunds"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Payment support</span><h2>Refund requests</h2></div></div>{paidCourses.length ? <div className="portal-refund-list">{paidCourses.map((payment) => <article key={payment.paymentId}><div><strong>{payment.courseTitle}</strong><span>{formatPrice(payment.amount)}</span></div>{payment.refundStatus ? <p className="refund-request-status">Request status · {payment.refundStatus}</p> : <RequestRefundForm paymentId={payment.paymentId} />}</article>)}</div> : <p className="portal-subtle-copy">Paid course payments eligible for refund review will appear here.</p>}</section>
      </> : <div className="portal-welcome portal-role-welcome"><div><span className="eyebrow">{roleNames[role] ?? "Academy portal"}</span><h2>Your academy workspace</h2><p>{role === "tutor" ? "Create course drafts, organize lessons, and submit your work for review." : role === "mentor" ? "Mentor assignments and session tools are being prepared for the academy." : "Manage academy access and course publishing."}</p></div>{role === "tutor" && <Link className="button button-light" href="/portal/teaching">Open tutor workspace <span aria-hidden="true">→</span></Link>}{role === "super_admin" && <Link className="button button-light" href="/portal/admin">Open administration <span aria-hidden="true">→</span></Link>}</div>}
      {announcements.length > 0 && <section className="portal-announcements"><div className="section-heading portal-section-heading"><div><span className="eyebrow">Academy updates</span><h2>Announcements &amp; live classes</h2></div></div><div className="portal-announcement-grid">{announcements.map((item) => <article key={item.id}><span className="eyebrow">{item.kind === "live_class" ? "Live class" : "Announcement"}</span><h3>{item.title}</h3><p>{item.body}</p>{item.starts_at && <time dateTime={item.starts_at}>{new Date(item.starts_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>}{item.meeting_url && <a href={item.meeting_url} target="_blank" rel="noreferrer" className="text-link">Open class link <span aria-hidden="true">↗</span></a>}</article>)}</div></section>}
    </div></section>
  );
}
