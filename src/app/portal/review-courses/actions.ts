"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { invalidateAcademyCatalogCache } from "@/lib/courses";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";

export async function reviewCourseAction(formData: FormData) {
  const courseId = String(formData.get("courseId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const feedback = String(formData.get("feedback") ?? "").trim().slice(0, 1000);
  if (!courseId || !["approve", "reject"].includes(decision)) redirect("/portal/review-courses?error=invalid");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved" || !hasWorkspacePermission(identity, "courses.approve")) redirect("/portal");
  const { db } = getFirebaseAdmin();
  const courseRef = db.collection("courses").doc(courseId);
  try {
    await db.runTransaction(async (transaction) => {
      const course = await transaction.get(courseRef);
      const row = course.data();
      if (!course.exists || row?.state !== "pending_approval") throw new Error("not pending");
      const moduleSnapshot = await courseRef.collection("modules").get();
      let lessonsCount = 0;
      for (const module of moduleSnapshot.docs) {
        const lessons = await module.ref.collection("lessons").limit(1).get();
        lessonsCount += lessons.size;
      }
      if (decision === "approve" && lessonsCount === 0) throw new Error("course needs a lesson");
      transaction.update(courseRef, {
        state: decision === "approve" ? "published" : "rejected",
        publishedAt: decision === "approve" ? Timestamp.now() : null,
        reviewFeedback: feedback,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "course.reviewed", targetId: courseId, decision, feedback,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch {
    redirect("/portal/review-courses?error=review");
  }
  invalidateAcademyCatalogCache();
  revalidatePath("/");
  revalidatePath("/courses");
  revalidatePath("/portal/review-courses");
  revalidatePath("/portal/teaching");
  redirect("/portal/review-courses?" + (decision === "approve" ? "approved=1" : "rejected=1"));
}
