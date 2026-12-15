import Link from "next/link";
import { redirect } from "next/navigation";
import { AddLessonForm } from "@/components/add-lesson-form";
import { NewCourseForm } from "@/components/new-course-form";
import { submitCourseAction } from "@/app/portal/teaching/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { formatPrice, getCategories } from "@/lib/courses";

export const dynamic = "force-dynamic";

export default async function TeachingPage({ searchParams }: { searchParams: Promise<{ error?: string; submitted?: string; lesson?: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "tutor" || identity.approvalStatus !== "approved") redirect("/portal");
  const { db } = getFirebaseAdmin();
  const [courseRows, categories] = await Promise.all([
    db.collection("courses").where("tutorUid", "==", identity.uid).get(),
    getCategories(),
  ]);
  const courses = await Promise.all(courseRows.docs.map(async (courseDoc) => {
    const row = courseDoc.data();
    const modulesSnapshot = await courseDoc.ref.collection("modules").get();
    const modules = await Promise.all(modulesSnapshot.docs.map(async (moduleDoc) => {
      const module = moduleDoc.data();
      const lessonsSnapshot = await moduleDoc.ref.collection("lessons").get();
      return {
        id: moduleDoc.id, title: String(module.title ?? ""), sort_order: Number(module.sortOrder ?? 0),
        lessons: lessonsSnapshot.docs.map((lessonDoc) => ({ id: lessonDoc.id, title: String(lessonDoc.data().title ?? ""), sort_order: Number(lessonDoc.data().sortOrder ?? 0) })),
      };
    }));
    return {
      id: courseDoc.id, title: String(row.title ?? ""), slug: String(row.slug ?? ""),
      summary: String(row.summary ?? ""), state: String(row.state ?? "draft"), priceInr: Number(row.priceInr ?? 0),
      createdAt: row.createdAt, modules: modules.sort((a, b) => a.sort_order - b.sort_order),
    };
  }));
  courses.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const errors: Record<string, string> = {
    lesson: "The lesson could not be saved. Refresh the page and try again.",
    "lesson-details": "Check the lesson title and summary, then try again.",
    "module-title": "Enter a title for the new module.",
    module: "The module could not be created or was not part of this course.",
    course: "This course is no longer an editable draft.",
    submit: "Add a title, useful summary, and at least one lesson before submitting.",
  };

  return <section className="section portal-page"><div className="shell">
    <div className="portal-subnav"><Link className="back-link" href="/portal">← Portal home</Link><span className="eyebrow">Tutor workspace</span></div>
    <div className="section-heading tutor-heading"><div><span className="eyebrow">Teach with Masjid Academy</span><h1>Your courses</h1></div><a className="button button-outline" href="#new-course">Create a course <span aria-hidden="true">＋</span></a></div>
    {params.submitted && <p className="form-notice form-success" role="status">Course submitted. The academy team will review it before publishing.</p>}
    {params.lesson && <p className="form-notice form-success" role="status">Lesson saved to your course.</p>}
    {params.error && <p className="form-notice form-error" role="alert">{errors[params.error] ?? "That action could not be completed."}</p>}
    <div className="tutor-course-list">{courses.length ? courses.map((course) => {
      const modules = course.modules;
      const lessonCount = modules.reduce((total, item) => total + item.lessons.length, 0);
      return <article className="tutor-course-card" key={course.id}>
        <div className="tutor-course-head"><div><span className={"state-pill state-" + course.state}>{course.state.replaceAll("_", " ")}</span><h2>{course.title}</h2><p>{course.summary || "Add a summary to introduce your course."}</p></div><div className="tutor-course-metrics"><strong>{formatPrice(course.priceInr)}</strong><span>{modules.length} modules · {lessonCount} lessons</span></div></div>
        {modules.map((module) => <div className="tutor-module" key={module.id}><strong>{module.title}</strong><span>{module.lessons.length} lessons</span><ul>{module.lessons.map((lesson) => <li key={lesson.id}>{lesson.title}</li>)}</ul></div>)}
        {course.state === "draft" || course.state === "rejected" ? <div className="tutor-actions"><AddLessonForm courseId={course.id} modules={modules} /><form action={submitCourseAction}><input type="hidden" name="courseId" value={course.id} /><button className="button button-primary" type="submit" disabled={lessonCount === 0}>Submit for approval <span aria-hidden="true">→</span></button></form></div> : null}
      </article>;
    }) : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>No courses yet</h2><p>Create a draft, add its lessons, and send it for review.</p></div></div>}</div>
    <div className="course-creation-panel" id="new-course"><div className="creation-intro"><span className="eyebrow">A new course begins here</span><h2>Create a course draft</h2><p>Your work stays private until you submit it and an academy reviewer approves it.</p></div><NewCourseForm categories={categories} /></div>
  </div></section>;
}
