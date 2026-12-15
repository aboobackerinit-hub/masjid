import Link from "next/link";
import { redirect } from "next/navigation";
import { reviewCourseAction } from "@/app/portal/review-courses/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { formatPrice } from "@/lib/courses";

export const dynamic = "force-dynamic";

type ReviewCourseRow = {
  id: string;
  createdAt?: unknown;
  title?: unknown;
  summary?: unknown;
  priceInr?: unknown;
  description?: unknown;
  tutor?: { displayName?: string };
  modules: { id: string; title: string; lessons: { id: string; title: string; isPreview: boolean }[] }[];
};

function dateLabel(value: unknown) {
  const date = value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
    ? value.toDate() as Date : value ? new Date(String(value)) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString("en-IN", { dateStyle: "medium" }) : "—";
}

export default async function ReviewCoursesPage({ searchParams }: { searchParams: Promise<{ error?: string; approved?: string; rejected?: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved" || !hasWorkspacePermission(identity, "courses.approve")) redirect("/portal");
  const { db } = getFirebaseAdmin();
  const snapshot = await db.collection("courses").where("state", "==", "pending_approval").get();
  const courses = await Promise.all(snapshot.docs.map(async (doc) => {
    const row = doc.data();
    const tutor = await db.collection("profiles").doc(String(row.tutorUid ?? "")).get();
    const modulesSnapshot = await doc.ref.collection("modules").get();
    const modules = await Promise.all(modulesSnapshot.docs.map(async (module) => {
      const moduleData = module.data();
      const lessons = await module.ref.collection("lessons").get();
      return { id: module.id, title: String(moduleData.title ?? ""), lessons: lessons.docs.map((lesson) => ({
        id: lesson.id, title: String(lesson.data().title ?? ""), isPreview: Boolean(lesson.data().isPreview),
      })) };
    }));
    return { id: doc.id, ...row, tutor: tutor.data(), modules };
  })) as ReviewCourseRow[];
  courses.sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));

  return <section className="section portal-page"><div className="shell"><div className="portal-subnav"><Link className="back-link" href={identity.role === "manager" ? "/portal/manager" : "/portal/admin"}>← Portal home</Link><span className="eyebrow">Course review</span></div>
    <div className="page-intro"><span className="eyebrow">Tutor submissions</span><h1>Review with <em>care.</em></h1><p>Read the course details and learning outline before publishing a tutor submission.</p></div>
    {params.approved && <p className="form-notice form-success" role="status">Course approved and published.</p>}{params.rejected && <p className="form-notice form-success" role="status">Course returned to the tutor for revision.</p>}{params.error && <p className="form-notice form-error" role="alert">The review could not be saved. The course may already have been reviewed.</p>}
    {courses.length ? <div className="review-list">{courses.map((course) => <article className="review-card" key={course.id}><div className="review-card-top"><div><span className="eyebrow">Submitted {dateLabel(course.createdAt)} · {String(course.tutor?.displayName ?? "Tutor not set")}</span><h2>{String(course.title ?? "")}</h2><p>{String(course.summary ?? "")}</p></div><span className="price-chip">{formatPrice(Number(course.priceInr ?? 0))}</span></div><p className="review-description">{String(course.description || "No extended description was added.")}</p><div className="review-curriculum"><strong>Curriculum</strong>{course.modules.length ? course.modules.map((module) => <div key={module.id}><span>{module.title}</span><ul>{module.lessons.map((lesson) => <li key={lesson.id}>{lesson.title}{lesson.isPreview && <span className="preview-pill">Preview</span>}</li>)}</ul></div>) : <p>No lessons are attached.</p>}</div><form action={reviewCourseAction} className="review-form"><input type="hidden" name="courseId" value={course.id} /><label>Feedback for tutor<textarea name="feedback" rows={2} maxLength={1000} placeholder="Share specific changes needed if returning this course." /></label><div><button className="button button-outline" name="decision" value="reject" type="submit">Return for revision</button><button className="button button-primary" name="decision" value="approve" type="submit">Approve and publish <span aria-hidden="true">→</span></button></div></form></article>)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✓</div><div><h2>Review queue is clear</h2><p>Courses submitted by approved tutors will appear here.</p></div></div>}
  </div></section>;
}
