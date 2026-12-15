"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export async function enrollFreeCourse(formData: FormData) {
  const courseId = String(formData.get("courseId") ?? "");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "student" || identity.approvalStatus !== "approved") redirect("/portal");
  if (!isFirebaseAdminConfigured() || !/^[A-Za-z0-9_-]{1,128}$/.test(courseId)) redirect("/courses");

  const { db } = getFirebaseAdmin();
  const courseRef = db.collection("courses").doc(courseId);
  const enrollmentRef = db.collection("enrollments").doc(identity.uid + "_" + courseId);
  let slug = "";
  try {
    await db.runTransaction(async (transaction) => {
      const [courseSnapshot, enrollmentSnapshot] = await Promise.all([transaction.get(courseRef), transaction.get(enrollmentRef)]);
      if (!courseSnapshot.exists || courseSnapshot.data()?.state !== "published" || Number(courseSnapshot.data()?.priceInr ?? 0) !== 0) throw new Error("unavailable");
      slug = String(courseSnapshot.data()?.slug ?? courseId);
      if (enrollmentSnapshot.exists && enrollmentSnapshot.data()?.state === "active") return;
      const days = Number(courseSnapshot.data()?.accessDurationDays ?? 0);
      const expiresAt = days > 0 ? Timestamp.fromDate(new Date(Date.now() + days * 86400000)) : null;
      transaction.set(enrollmentRef, {
        studentUid: identity.uid, courseId, state: "active", progressPercent: 0,
        enrolledAt: FieldValue.serverTimestamp(), expiresAt,
      }, { merge: true });
    });
  } catch {
    redirect("/courses/" + encodeURIComponent(slug || courseId) + "?enroll=failed");
  }
  revalidatePath("/");
  revalidatePath("/portal");
  redirect("/portal?enrolled=1");
}
