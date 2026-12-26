import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { docRow, toMillis } from "@/lib/finance";
import { createExamAction } from "@/app/portal/exams/actions";

export const dynamic = "force-dynamic";

const EXAM_CATEGORIES = ["Arabic Grammar", "Aqeedah", "Hadith", "Quran & Tajwid", "Islamic Studies", "General"];

export default async function ExamsHubPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; difficulty?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const catFilter = String(params.category ?? "all");
  const diffFilter = String(params.difficulty ?? "all");

  const { db } = getFirebaseAdmin();
  const isAdminOrManager = identity.role === "super_admin"
    || identity.role === "mentor"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "courses.manage"));

  const [examsSnap, coursesSnap, attemptsSnap, enrollmentsSnap] = await Promise.all([
    db.collection("exams").limit(500).get(),
    db.collection("courses").limit(500).get(),
    identity.role === "student"
      ? db.collection("examAttempts").where("studentUid", "==", identity.uid).limit(200).get()
      : db.collection("examAttempts").limit(1000).get(),
    identity.role === "student"
      ? db.collection("enrollments").where("studentUid", "==", identity.uid).get()
      : Promise.resolve(null),
  ]);

  const enrolledCourseIds = new Set(
    (enrollmentsSnap?.docs ?? []).filter((d) => d.data().state === "active").map((d) => String(d.data().courseId ?? "")),
  );
  const tutorCourseIds = new Set(
    coursesSnap.docs.filter((c) => String(c.data().tutorUid ?? "") === identity.uid).map((c) => c.id),
  );
  const tutorCourses = coursesSnap.docs.filter((c) => isAdminOrManager || tutorCourseIds.has(c.id));
  const canCreateExam = isAdminOrManager || (identity.role === "tutor" && tutorCourseIds.size > 0);

  const visibleExams = examsSnap.docs
    .map(docRow)
    .filter((ex) => {
      if (isAdminOrManager) return true;
      if (identity.role === "tutor") {
        return String(ex.createdByUid ?? "") === identity.uid || (ex.courseId && tutorCourseIds.has(String(ex.courseId)));
      }
      if (identity.role === "student") {
        return ex.isPublished === true && (!ex.courseId || enrolledCourseIds.has(String(ex.courseId)));
      }
      return false;
    })
    .filter((ex) => catFilter === "all" || String(ex.category ?? "") === catFilter)
    .filter((ex) => diffFilter === "all" || String(ex.difficulty ?? "") === diffFilter)
    .sort((a, b) => (toMillis(b.createdAt) ?? 0) - (toMillis(a.createdAt) ?? 0));

  const attempts = attemptsSnap.docs
    .map(docRow)
    .sort((a, b) => (toMillis(b.submittedAt) ?? 0) - (toMillis(a.submittedAt) ?? 0));

  const backHref = identity.role === "super_admin"
    ? "/portal/admin"
    : identity.role === "manager"
      ? "/portal/manager"
      : identity.role === "mentor"
        ? "/portal/mentoring"
        : identity.role === "tutor"
          ? "/portal/teaching"
          : "/portal";

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Online Examination &amp; Quiz System</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Arabic Grammar · Aqeedah · Hadith · Course Tests</span>
            <h1>Examinations &amp; Quizzes</h1>
            <p className="portal-subtle-copy">Timed MCQ examinations, automatic server-side grading, performance reports &amp; question banks.</p>
          </div>
        </div>

        {params.error && <p className="form-notice form-error" role="alert">Access denied or invalid exam details.</p>}

        {canCreateExam && (
          <section className="manager-section" style={{ marginBottom: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Question bank builder</span><h2>Create New Examination</h2></div></div>
            <form action={createExamAction} className="manager-announcement-form">
              <div className="manager-form-grid">
                <label>Exam Title<input name="title" required minLength={3} maxLength={140} placeholder="Aqeedah Level 1 Assessment" /></label>
                <label>Course
                  <select name="courseId" defaultValue="" required={identity.role === "tutor"}>
                    {isAdminOrManager && <option value="">General Academy Quiz</option>}
                    {tutorCourses.map((c) => <option key={c.id} value={c.id}>{String(c.data().title ?? "Course")}</option>)}
                  </select>
                </label>
                <label>Category
                  <select name="category" defaultValue="Arabic Grammar">
                    {EXAM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>Difficulty
                  <select name="difficulty" defaultValue="Beginner">
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </label>
                <label>Duration (Minutes)<input name="durationMinutes" type="number" min="5" max="180" defaultValue="20" required /></label>
                <label>Passing Score (%)<input name="passingPercent" type="number" min="10" max="100" defaultValue="60" required /></label>
              </div>
              <div className="manager-form-options">
                <label><input type="checkbox" name="allowRetake" /> Allow retakes</label>
                <label><input type="checkbox" name="isPublished" /> Publish immediately</label>
              </div>
              <button className="button button-primary" type="submit">Create Exam &amp; Add Questions →</button>
            </form>
          </section>
        )}

        <form method="GET" action="/portal/exams" className="manager-inline-action" style={{ marginBottom: 16 }}>
          <select name="category" defaultValue={catFilter}>
            <option value="all">All Categories</option>
            {EXAM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select name="difficulty" defaultValue={diffFilter}>
            <option value="all">All Levels</option>
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
          <button className="button button-outline" type="submit">Filter</button>
        </form>

        <div className="manager-data-list">
          {visibleExams.length ? visibleExams.map((ex) => (
            <article className="manager-data-row" key={ex.id}>
              <div>
                <strong>{String(ex.title ?? "Exam")}</strong>
                <small>{String(ex.category ?? "General")} · {String(ex.difficulty ?? "Beginner")} · {String(ex.courseTitle ?? "Course")} · {Number(ex.durationMinutes ?? 20)} mins · Pass {Number(ex.passingPercent ?? 60)}%</small>
              </div>
              <div className="manager-inline-action">
                <span className={"state-pill " + (ex.isPublished ? "state-active" : "state-pending")}>{ex.isPublished ? "Published" : "Draft"}</span>
                <Link className="button button-primary" href={`/portal/exams/${ex.id}`}>
                  {identity.role === "student" ? "Open Exam →" : "Manage / Results →"}
                </Link>
              </div>
            </article>
          )) : <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>No examinations in this filter</h3><p>Published quizzes and course assessments appear here.</p></div></div>}
        </div>

        {attempts.length > 0 && (
          <section className="manager-section" style={{ marginTop: 28 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Results</span><h2>{identity.role === "student" ? "Your Result History" : "Recent Student Performance Reports"}</h2></div></div>
            <div className="manager-data-list">
              {attempts.slice(0, 30).map((a) => (
                <article className="manager-data-row" key={a.id}>
                  <div>
                    <strong>{String(a.examTitle ?? "Exam")} {identity.role !== "student" ? `· ${String(a.studentId ?? "")} ${String(a.studentName ?? "Student")}` : ""}</strong>
                    <small>Score: {Number(a.score ?? 0)} / {Number(a.totalQuestions ?? 0)} ({Number(a.percentage ?? 0)}%)</small>
                  </div>
                  <span className={"state-pill " + (a.passed ? "state-active" : "state-rejected")}>{a.passed ? "Passed" : "Needs Review"}</span>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
