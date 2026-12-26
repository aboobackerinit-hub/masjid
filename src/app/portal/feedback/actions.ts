"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { notifyManagersAndAdmins } from "@/lib/notifications";

export async function submitStudentFeedbackAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved" || identity.role !== "student") {
    redirect("/portal/feedback?error=forbidden");
  }

  const courseId = String(formData.get("courseId") ?? "").trim();
  const category = String(formData.get("category") ?? "Overall satisfaction").trim().slice(0, 60);
  const rating = Math.max(1, Math.min(5, Math.floor(Number(formData.get("rating") ?? "5") || 5)));
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 2000);
  const submittedAsGuardian = formData.get("submittedAsGuardian") === "on";

  if (comment.length < 4) redirect("/portal/feedback?error=comment");

  const { db } = getFirebaseAdmin();
  const [studentDoc, courseDoc] = await Promise.all([
    db.collection("profiles").doc(identity.uid).get(),
    courseId && /^[A-Za-z0-9_-]{1,128}$/.test(courseId) ? db.collection("courses").doc(courseId).get() : Promise.resolve(null),
  ]);

  const tutorUid = studentDoc.data()?.tutorUid ? String(studentDoc.data()?.tutorUid) : (courseDoc?.data()?.tutorUid ? String(courseDoc.data()?.tutorUid) : null);
  const tutorDoc = tutorUid ? await db.collection("profiles").doc(tutorUid).get() : null;

  await db.collection("feedback").add({
    studentUid: identity.uid,
    studentId: String(studentDoc.data()?.studentId ?? ""),
    studentName: identity.displayName,
    submittedAsGuardian,
    courseId: courseDoc?.exists ? courseDoc.id : null,
    courseTitle: courseDoc?.exists ? String(courseDoc.data()?.title ?? "Course") : null,
    tutorUid,
    tutorName: tutorDoc?.exists ? String(tutorDoc.data()?.displayName ?? "Tutor") : null,
    category,
    rating,
    comment,
    status: "Submitted",
    isPrivate: true,
    createdAt: FieldValue.serverTimestamp(),
  });

  await notifyManagersAndAdmins({
    category: "system",
    title: "New student feedback",
    body: `${identity.displayName} submitted a ${rating}/5 review on ${category}.`,
    link: "/portal/feedback",
  });

  revalidatePath("/portal/feedback");
  redirect("/portal/feedback?saved=1");
}

export async function reviewStudentFeedbackAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");
  const allowed = identity.role === "super_admin" || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"));
  if (!allowed) redirect("/portal/feedback?error=forbidden");

  const feedbackId = String(formData.get("feedbackId") ?? "").trim();
  const status = ["Submitted", "Reviewed", "Action Taken", "Closed"].includes(String(formData.get("status") ?? ""))
    ? String(formData.get("status"))
    : "Reviewed";
  const internalNote = String(formData.get("internalNote") ?? "").trim().slice(0, 600);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(feedbackId)) redirect("/portal/feedback");

  const { db } = getFirebaseAdmin();
  await db.collection("feedback").doc(feedbackId).update({
    status,
    internalNote: internalNote || null,
    reviewedBy: identity.uid,
    reviewedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "feedback.reviewed",
    targetId: feedbackId,
    status,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/feedback");
  redirect("/portal/feedback?saved=reviewed");
}
