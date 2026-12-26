import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { docRow } from "@/lib/finance";
import { ExamRunner, type SafeExamQuestion } from "@/components/exam-runner";
import { addExamQuestionAction, toggleExamPublishAction } from "@/app/portal/exams/actions";

export const dynamic = "force-dynamic";

export default async function ExamDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; submitted?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();

  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const examDoc = await db.collection("exams").doc(id).get();
  if (!examDoc.exists) notFound();
  const exam = examDoc.data() ?? {};

  const isStaffManager = identity.role === "super_admin"
    || identity.role === "mentor"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "courses.manage"));
  let canEditExam = isStaffManager;
  if (identity.role === "tutor") {
    if (String(exam.createdByUid ?? "") === identity.uid) canEditExam = true;
    else if (exam.courseId) {
      const cDoc = await db.collection("courses").doc(String(exam.courseId)).get();
      if (cDoc.exists && String(cDoc.data()?.tutorUid ?? "") === identity.uid) canEditExam = true;
    }
  }

  if (identity.role === "student") {
    if (exam.isPublished !== true) redirect("/portal/exams?error=unavailable");
    if (exam.courseId) {
      const enr = await db.collection("enrollments").doc(`${identity.uid}_${String(exam.courseId)}`).get();
      if (!enr.exists || enr.data()?.state !== "active") redirect("/portal/exams?error=forbidden");
    }
  } else if (!canEditExam) {
    redirect("/portal/exams?error=forbidden");
  }

  const [questionsSnap, studentAttemptsSnap, allAttemptsSnap] = await Promise.all([
    db.collection("examQuestions").where("examId", "==", id).get(),
    identity.role === "student"
      ? db.collection("examAttempts").where("examId", "==", id).where("studentUid", "==", identity.uid).get()
      : Promise.resolve(null),
    canEditExam ? db.collection("examAttempts").where("examId", "==", id).limit(100).get() : Promise.resolve(null),
  ]);

  const fullQuestions = questionsSnap.docs
    .map(docRow)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));

  // Strictly omit correctIndex & explanation for students taking the quiz!
  const safeQuestions: SafeExamQuestion[] = fullQuestions.map((q) => ({
    id: q.id,
    prompt: String(q.prompt ?? ""),
    options: Array.isArray(q.options) ? q.options.map(String) : [],
    category: q.category ? String(q.category) : undefined,
    difficulty: q.difficulty ? String(q.difficulty) : undefined,
  }));

  const studentAttempts = (studentAttemptsSnap?.docs ?? []).map(docRow);
  const latestAttempt = studentAttempts[studentAttempts.length - 1] ?? null;
  const studentLocked = identity.role === "student" && latestAttempt && exam.allowRetake !== true;

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href="/portal/exams">← All Examinations</Link>
          <span className="eyebrow">{String(exam.category ?? "Assessment")} · {String(exam.difficulty ?? "Beginner")}</span>
        </div>

        <div className="portal-topline">
          <div>
            <h1>{String(exam.title ?? "Examination")}</h1>
            <p className="portal-subtle-copy">
              {String(exam.courseTitle ?? "Academy Assessment")} · {Number(exam.durationMinutes ?? 20)} minutes · Passing mark: {Number(exam.passingPercent ?? 60)}%
            </p>
          </div>
          {canEditExam && (
            <form action={toggleExamPublishAction}>
              <input type="hidden" name="examId" value={id} />
              <input type="hidden" name="isPublished" value={String(!exam.isPublished)} />
              <button className="button button-outline" type="submit">
                {exam.isPublished ? "Unpublish Exam" : "Publish to Students"}
              </button>
            </form>
          )}
        </div>

        {query.saved && <p className="form-notice form-success" role="status">Examination updated.</p>}
        {query.submitted && <p className="form-notice form-success" role="status">Your answers were graded on the server.</p>}
        {query.error && <p className="form-notice form-error" role="alert">Submission or question update failed ({query.error}).</p>}

        {identity.role === "student" && latestAttempt && (
          <div className="manager-refund-card" style={{ marginBottom: 22 }}>
            <span className={"state-pill " + (latestAttempt.passed ? "state-active" : "state-rejected")}>
              {latestAttempt.passed ? "PASSED" : "NEEDS REVIEW"} · {Number(latestAttempt.percentage ?? 0)}%
            </span>
            <h2 style={{ marginTop: 8 }}>Score: {Number(latestAttempt.score ?? 0)} / {Number(latestAttempt.totalQuestions ?? 0)}</h2>
            <div className="manager-data-list" style={{ marginTop: 12 }}>
              {fullQuestions.map((q, idx) => {
                const chosen = Number((latestAttempt.answers as Record<string, number> | undefined)?.[q.id] ?? -1);
                const correct = Number(q.correctIndex ?? 0);
                const opts = Array.isArray(q.options) ? q.options : [];
                return (
                  <article className="manager-data-row" key={q.id}>
                    <div>
                      <strong>Q{idx + 1}: {String(q.prompt ?? "")}</strong>
                      <small>
                        Your Answer: {chosen >= 0 ? String(opts[chosen] ?? "—") : "Not answered"} · Correct: {String(opts[correct] ?? "—")}
                        {q.explanation ? ` · Note: ${String(q.explanation)}` : ""}
                      </small>
                    </div>
                    <span className={"state-pill " + (chosen === correct ? "state-active" : "state-rejected")}>{chosen === correct ? "Correct" : "Incorrect"}</span>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {identity.role === "student" && !studentLocked && (
          safeQuestions.length > 0 ? (
            <ExamRunner examId={id} durationMinutes={Number(exam.durationMinutes ?? 20)} questions={safeQuestions} />
          ) : (
            <div className="empty-catalog"><div className="empty-symbol">✓</div><div><h3>Questions are being prepared</h3><p>Check back soon.</p></div></div>
          )
        )}

        {canEditExam && (
          <>
            <section className="manager-section" style={{ marginTop: 22 }}>
              <div className="manager-section-heading"><div><span className="eyebrow">Question bank</span><h2>Add Multiple-Choice Question</h2></div></div>
              <form action={addExamQuestionAction} className="manager-announcement-form">
                <input type="hidden" name="examId" value={id} />
                <div className="manager-form-grid">
                  <label className="manager-form-wide">Question Prompt (Arabic / English / Malayalam)<textarea name="prompt" rows={3} required minLength={3} maxLength={1200} /></label>
                  <label>Option A<input name="option0" required maxLength={400} /></label>
                  <label>Option B<input name="option1" required maxLength={400} /></label>
                  <label>Option C<input name="option2" required maxLength={400} /></label>
                  <label>Option D<input name="option3" required maxLength={400} /></label>
                  <label>Correct Answer
                    <select name="correctIndex" defaultValue="0">
                      <option value="0">Option A</option>
                      <option value="1">Option B</option>
                      <option value="2">Option C</option>
                      <option value="3">Option D</option>
                    </select>
                  </label>
                  <label>Difficulty
                    <select name="difficulty" defaultValue={String(exam.difficulty ?? "Beginner")}>
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </label>
                  <label className="manager-form-wide">Explanation (shown after submission, optional)<input name="explanation" maxLength={800} /></label>
                </div>
                <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Add Question ＋</button>
              </form>
            </section>

            <section className="manager-section" style={{ marginTop: 24 }}>
              <div className="manager-section-heading"><div><span className="eyebrow">Questions ({fullQuestions.length})</span><h2>Question Bank Preview</h2></div></div>
              <div className="manager-data-list">
                {fullQuestions.map((q, idx) => (
                  <article className="manager-data-row" key={q.id}>
                    <div>
                      <strong>Q{idx + 1}: {String(q.prompt ?? "")}</strong>
                      <small>Correct Option: {(Array.isArray(q.options) ? q.options[Number(q.correctIndex ?? 0)] : "—") as string}</small>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {(allAttemptsSnap?.size ?? 0) > 0 && (
              <section className="manager-section" style={{ marginTop: 24 }}>
                <div className="manager-section-heading"><div><span className="eyebrow">Submissions</span><h2>Student Results ({allAttemptsSnap?.size})</h2></div></div>
                <div className="manager-data-list">
                  {allAttemptsSnap?.docs.map((doc) => {
                    const a = doc.data();
                    return (
                      <article className="manager-data-row" key={doc.id}>
                        <div><strong>{String(a.studentId ?? "")} {String(a.studentName ?? "Student")}</strong><small>{Number(a.score ?? 0)}/{Number(a.totalQuestions ?? 0)} ({Number(a.percentage ?? 0)}%)</small></div>
                        <span className={"state-pill " + (a.passed ? "state-active" : "state-rejected")}>{a.passed ? "Passed" : "Needs Review"}</span>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </section>
  );
}
