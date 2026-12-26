"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";

export async function toggleProgressItemAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");

  const courseId = String(formData.get("courseId") ?? "").trim();
  const itemId = String(formData.get("itemId") ?? "").trim();
  const itemKind = String(formData.get("itemKind") ?? "lesson") === "material" ? "material" : "lesson";
  const itemTitle = String(formData.get("itemTitle") ?? "Item").trim().slice(0, 140);
  const completed = String(formData.get("completed") ?? "true") === "true";
  const requestedStudentUid = String(formData.get("studentUid") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "/portal/progress");

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId) || !/^[A-Za-z0-9_:-]{1,180}$/.test(itemId)) {
    redirect("/portal/progress?error=invalid");
  }

  let studentUid = identity.uid;
  if (requestedStudentUid && requestedStudentUid !== identity.uid) {
    const canManage = identity.role === "super_admin"
      || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"));
    if (!canManage) redirect("/portal/progress?error=forbidden");
    studentUid = requestedStudentUid;
  }

  const { db } = getFirebaseAdmin();
  if (identity.role === "student") {
    const enrollment = await db.collection("enrollments").doc(`${studentUid}_${courseId}`).get();
    if (!enrollment.exists || enrollment.data()?.state !== "active") {
      redirect("/portal/progress?error=forbidden");
    }
  }

  const safeDocId = `${studentUid}_${courseId}_${itemId.replaceAll(":", "_")}`.slice(0, 320);
  await db.collection("learningProgress").doc(safeDocId).set({
    studentUid,
    courseId,
    itemId,
    itemKind,
    itemTitle,
    completed,
    completedAt: completed ? FieldValue.serverTimestamp() : null,
    updatedBy: identity.uid,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  revalidatePath("/portal/progress");
  revalidatePath("/portal");
  revalidatePath(`/portal/students/${studentUid}`);
  const safeRedirect = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/portal/progress";
  redirect(safeRedirect);
}
