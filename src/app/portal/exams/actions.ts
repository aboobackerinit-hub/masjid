"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { createNotification } from "@/lib/notifications";
import { docRow } from "@/lib/finance";
import { ensureStudentId } from "@/lib/student-ids";

async function canTutorManageCourse(db: FirebaseFirestore.Firestore, uid: string, courseId: string): Promise<boolean> {
  if (!courseId) return false;
  const courseDoc = await db.collection("courses").doc(courseId).get();
  if (!courseDoc.exists) return false;
  return String(courseDoc.data()?.tutorUid ?? "") === uid;
}

export async function createExamAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");

  const title = String(formData.get("title") ?? "").trim().slice(0, 140);
  const courseId = String(formData.get("courseId") ?? "").trim();
  const category = String(formData.get("category") ?? "General").trim().slice(0, 60);
  const difficulty = ["Beginner", "Intermediate", "Advanced"].includes(String(formData.get("difficulty") ?? ""))
    ? String(formData.get("difficulty"))
    : "Beginner";
  const durationMinutes = Math.max(5, Math.min(180, Number(formData.get("durationMinutes") ?? "20") || 20));
  const passingPercent = Math.max(10, Math.min(100, Number(formData.get("passingPercent") ?? "60") || 60));
  const allowRetake = formData.get("allowRetake") === "on";
  const isPublished = formData.get("isPublished") === "on";

  const { db } = getFirebaseAdmin();
  const isStaffManager = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "courses.manage"))
    || identity.role === "mentor";
  const isAuthorizedTutor = identity.role === "tutor" && courseId && await canTutorManageCourse(db, identity.uid, courseId);

  if (!isStaffManager && !isAuthorizedTutor) {
    redirect("/portal/exams?error=forbidden");
  }
  if (title.length < 3) redirect("/portal/exams?error=create");

  const courseDoc = courseId ? await db.collection("courses").doc(courseId).get() : null;
  const ref = await db.collection("exams").add({
    title,
    courseId: courseId || null,
    courseTitle: courseDoc?.exists ? String(courseDoc.data()?.title ?? "Course") : "Academy Assessment",
    category,
    difficulty,
    durationMinutes,
    passingPercent,
    allowRetake,
    isPublished,
    createdByUid: identity.uid,
    createdByName: identity.displayName,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "exam.created",
    targetId: ref.id,
    title,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/exams");
  redirect(`/portal/exams/${ref.id}?saved=created`);
}

export async function addExamQuestionAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");
  const examId = String(formData.get("examId") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(examId)) redirect("/portal/exams?error=question");

  const { db } = getFirebaseAdmin();
  const examDoc = await db.collection("exams").doc(examId).get();
  if (!examDoc.exists) redirect("/portal/exams");
  const eData = examDoc.data() ?? {};

  const isStaff = identity.role === "super_admin"
    || identity.role === "mentor"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "courses.manage"));
  const isOwnerTutor = identity.role === "tutor" && (
    String(eData.createdByUid ?? "") === identity.uid
    || (eData.courseId ? await canTutorManageCourse(db, identity.uid, String(eData.courseId)) : false)
  );
  if (!isStaff && !isOwnerTutor) redirect(`/portal/exams/${examId}?error=forbidden`);

  const prompt = String(formData.get("prompt") ?? "").trim().slice(0, 1200);
  const options = [0, 1, 2, 3].map((idx) => String(formData.get(`option${idx}`) ?? "").trim().slice(0, 400));
  const correctIndex = Math.max(0, Math.min(3, Number(formData.get("correctIndex") ?? "0")));
  const category = String(formData.get("category") ?? eData.category ?? "General").trim().slice(0, 60);
  const difficulty = String(formData.get("difficulty") ?? eData.difficulty ?? "Beginner").trim().slice(0, 30);
  const explanation = String(formData.get("explanation") ?? "").trim().slice(0, 800);

  if (prompt.length < 3 || options.some((o) => !o)) {
    redirect(`/portal/exams/${examId}?error=question`);
  }

  const existing = await db.collection("examQuestions").where("examId", "==", examId).get();
  await db.collection("examQuestions").add({
    examId,
    prompt,
    options,
    correctIndex,
    category,
    difficulty,
    explanation: explanation || null,
    sortOrder: existing.size,
    createdByUid: identity.uid,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath(`/portal/exams/${examId}`);
  redirect(`/portal/exams/${examId}?saved=question`);
}

export async function toggleExamPublishAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");
  const examId = String(formData.get("examId") ?? "").trim();
  const nextPublished = String(formData.get("isPublished") ?? "false") === "true";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(examId)) redirect("/portal/exams");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("exams").doc(examId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/exams");

  const isStaff = identity.role === "super_admin" || identity.role === "mentor"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "courses.manage"));
  if (!isStaff && !(identity.role === "tutor" && String(snap.data()?.createdByUid ?? "") === identity.uid)) {
    redirect(`/portal/exams/${examId}?error=forbidden`);
  }

  await ref.update({ isPublished: nextPublished, updatedAt: FieldValue.serverTimestamp() });
  if (nextPublished && snap.data()?.courseId) {
    const enrolled = await db.collection("enrollments").where("courseId", "==", String(snap.data()?.courseId)).get();
    await Promise.all(
      enrolled.docs
        .filter((d) => d.data().state === "active")
        .map((d) => createNotification({
          recipientUid: String(d.data().studentUid),
          category: "exam",
          title: "New examination published",
          body: `${String(snap.data()?.title ?? "Assessment")} is now available in your portal.`,
          link: `/portal/exams/${examId}`,
        })),
    );
  }
  revalidatePath(`/portal/exams/${examId}`);
  revalidatePath("/portal/exams");
  redirect(`/portal/exams/${examId}?saved=status`);
}

export async function submitExamAttemptAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved" || identity.role !== "student") {
    redirect("/portal/exams?error=forbidden");
  }

  const examId = String(formData.get("examId") ?? "").trim();
  const autoSubmitted = String(formData.get("autoSubmitted") ?? "false") === "true";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(examId)) redirect("/portal/exams");

  const { db } = getFirebaseAdmin();
  const [examSnap, questionsSnap, priorAttemptsSnap, studentDoc] = await Promise.all([
    db.collection("exams").doc(examId).get(),
    db.collection("examQuestions").where("examId", "==", examId).get(),
    db.collection("examAttempts").where("examId", "==", examId).where("studentUid", "==", identity.uid).get(),
    db.collection("profiles").doc(identity.uid).get(),
  ]);

  if (!examSnap.exists || examSnap.data()?.isPublished !== true) {
    redirect("/portal/exams?error=unavailable");
  }
  const examData = examSnap.data() ?? {};

  if (examData.courseId) {
    const enrollment = await db.collection("enrollments").doc(`${identity.uid}_${String(examData.courseId)}`).get();
    if (!enrollment.exists || enrollment.data()?.state !== "active") {
      redirect("/portal/exams?error=forbidden");
    }
  }

  if (!examData.allowRetake && priorAttemptsSnap.size > 0) {
    redirect(`/portal/exams/${examId}?error=already-submitted`);
  }

  const questions = questionsSnap.docs
    .map(docRow)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));

  if (!questions.length) redirect(`/portal/exams/${examId}?error=empty`);

  const answers: Record<string, number> = {};
  let score = 0;
  for (const q of questions) {
    const raw = formData.get(`q_${q.id}`);
    const selected = raw === null || raw === "" ? -1 : Number(raw);
    answers[q.id] = Number.isInteger(selected) ? selected : -1;
    if (selected === Number(q.correctIndex ?? 0)) {
      score += 1;
    }
  }

  const totalQuestions = questions.length;
  const percentage = Math.round((score / totalQuestions) * 100);
  const passingPercent = Number(examData.passingPercent ?? 60);
  const passed = percentage >= passingPercent;
  const studentId = (await ensureStudentId(identity.uid)) ?? String(studentDoc.data()?.studentId ?? "");

  await db.collection("examAttempts").add({
    examId,
    examTitle: String(examData.title ?? "Exam"),
    courseId: examData.courseId ? String(examData.courseId) : null,
    studentUid: identity.uid,
    studentId,
    studentName: identity.displayName,
    score,
    totalQuestions,
    percentage,
    passed,
    answers,
    autoSubmitted,
    submittedAt: FieldValue.serverTimestamp(),
  });

  if (examData.courseId) {
    const progId = `${identity.uid}_${String(examData.courseId)}_exam_${examId}`;
    await db.collection("learningProgress").doc(progId).set({
      studentUid: identity.uid,
      courseId: String(examData.courseId),
      itemId: `exam_${examId}`,
      itemKind: "lesson",
      itemTitle: `Exam: ${String(examData.title ?? "Exam")} (${percentage}%)`,
      completed: passed,
      updatedBy: identity.uid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  await createNotification({
    recipientUid: identity.uid,
    category: "exam",
    title: `Exam Result: ${String(examData.title ?? "Assessment")}`,
    body: `You scored ${score}/${totalQuestions} (${percentage}%) — ${passed ? "Passed" : "Needs Review"}.`,
    link: `/portal/exams/${examId}`,
  });

  revalidatePath(`/portal/exams/${examId}`);
  revalidatePath("/portal/exams");
  revalidatePath("/portal/progress");
  redirect(`/portal/exams/${examId}?submitted=1`);
}
