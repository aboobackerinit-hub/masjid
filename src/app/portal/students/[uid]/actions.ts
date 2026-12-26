"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { createNotification } from "@/lib/notifications";
import { ensureStudentId } from "@/lib/student-ids";

async function requireStudentManager(uid: string) {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved" || !["super_admin", "manager"].includes(identity.role)) {
    redirect(`/portal/students/${uid}?error=forbidden`);
  }
  if (!hasWorkspacePermission(identity, "enrollments.manage")) {
    redirect(`/portal/students/${uid}?error=forbidden`);
  }
  return identity;
}

export async function updateStudentProfileAction(formData: FormData) {
  const targetUid = String(formData.get("studentUid") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid)) redirect("/portal/students");
  const identity = await requireStudentManager(targetUid);

  const displayName = String(formData.get("displayName") ?? "").trim().slice(0, 100);
  const studentStatus = String(formData.get("studentStatus") ?? "active") === "inactive" ? "inactive" : "active";
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 32);
  const whatsapp = String(formData.get("whatsapp") ?? "").trim().slice(0, 32);
  const gender = String(formData.get("gender") ?? "").trim().slice(0, 24);
  const dateOfBirth = String(formData.get("dateOfBirth") ?? "").trim().slice(0, 20);
  const city = String(formData.get("city") ?? "").trim().slice(0, 80);
  const country = String(formData.get("country") ?? "").trim().slice(0, 80);
  const guardianName = String(formData.get("guardianName") ?? "").trim().slice(0, 100);
  const guardianRelation = String(formData.get("guardianRelation") ?? "").trim().slice(0, 40);
  const guardianPhone = String(formData.get("guardianPhone") ?? "").trim().slice(0, 32);
  const guardianEmail = String(formData.get("guardianEmail") ?? "").trim().slice(0, 160);
  const adminNotes = String(formData.get("adminNotes") ?? "").trim().slice(0, 2000);

  if (displayName.length < 2) {
    redirect(`/portal/students/${targetUid}?error=details`);
  }

  const { db, auth } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(targetUid);
  const snap = await profileRef.get();
  if (!snap.exists || snap.data()?.role !== "student") {
    redirect("/portal/students");
  }

  await ensureStudentId(targetUid);
  await profileRef.set({
    displayName,
    studentStatus,
    phone: phone || null,
    whatsapp: whatsapp || null,
    gender: gender || null,
    dateOfBirth: dateOfBirth || null,
    city: city || null,
    country: country || null,
    guardianName: guardianName || null,
    guardianRelation: guardianRelation || null,
    guardianPhone: guardianPhone || null,
    guardianEmail: guardianEmail || null,
    adminNotes: adminNotes || null,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  try {
    await auth.updateUser(targetUid, { displayName });
  } catch {
    // non-fatal if Firebase Auth record lacks update
  }

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "student.profile_updated",
    targetId: targetUid,
    studentStatus,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath(`/portal/students/${targetUid}`);
  revalidatePath("/portal/students");
  revalidatePath("/portal/manager");
  redirect(`/portal/students/${targetUid}?saved=profile`);
}

export async function transferStudentCourseAction(formData: FormData) {
  const targetUid = String(formData.get("studentUid") ?? "").trim();
  const fromEnrollmentId = String(formData.get("fromEnrollmentId") ?? "").trim();
  const toCourseId = String(formData.get("toCourseId") ?? "").trim();
  const transferReason = String(formData.get("transferReason") ?? "").trim().slice(0, 300);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid) || !/^[A-Za-z0-9_-]{1,128}$/.test(toCourseId)) {
    redirect(`/portal/students/${targetUid}?error=transfer`);
  }
  const identity = await requireStudentManager(targetUid);
  const { db } = getFirebaseAdmin();

  const [studentDoc, toCourseDoc] = await Promise.all([
    db.collection("profiles").doc(targetUid).get(),
    db.collection("courses").doc(toCourseId).get(),
  ]);
  if (!studentDoc.exists || !toCourseDoc.exists) {
    redirect(`/portal/students/${targetUid}?error=transfer`);
  }

  let priorCourseTitle = "Previous course";
  let carriedFee: number | null = null;
  let carriedCurrency = "INR";
  let carriedNote = "";

  if (fromEnrollmentId && /^[A-Za-z0-9_-]{1,260}$/.test(fromEnrollmentId)) {
    const oldRef = db.collection("enrollments").doc(fromEnrollmentId);
    const oldSnap = await oldRef.get();
    if (oldSnap.exists && oldSnap.data()?.studentUid === targetUid) {
      const oldCourseId = String(oldSnap.data()?.courseId ?? "");
      if (oldCourseId === toCourseId) {
        redirect(`/portal/students/${targetUid}?error=same-course`);
      }
      const oldCourseDoc = oldCourseId ? await db.collection("courses").doc(oldCourseId).get() : null;
      priorCourseTitle = String(oldCourseDoc?.data()?.title ?? "Previous course");
      carriedFee = typeof oldSnap.data()?.monthlyFeeAmount === "number" ? Number(oldSnap.data()?.monthlyFeeAmount) : null;
      carriedCurrency = String(oldSnap.data()?.feeCurrency ?? "INR");
      carriedNote = String(oldSnap.data()?.feeNote ?? "");
      await oldRef.set({
        state: "transferred",
        transferredToCourseId: toCourseId,
        transferReason: transferReason || null,
        transferredAt: FieldValue.serverTimestamp(),
        transferredBy: identity.uid,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
  }

  const newEnrollmentId = `${targetUid}_${toCourseId}`;
  await db.collection("enrollments").doc(newEnrollmentId).set({
    studentUid: targetUid,
    courseId: toCourseId,
    state: "active",
    monthlyFeeAmount: carriedFee,
    feeCurrency: carriedCurrency,
    feeNote: carriedNote || null,
    transferredFromEnrollmentId: fromEnrollmentId || null,
    enrolledAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: identity.uid,
  }, { merge: true });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "student.course_transferred",
    targetId: targetUid,
    fromEnrollmentId: fromEnrollmentId || null,
    toCourseId,
    transferReason: transferReason || null,
    createdAt: FieldValue.serverTimestamp(),
  });

  await createNotification({
    recipientUid: targetUid,
    category: "assignment",
    title: "Course transfer confirmed",
    body: `Your enrollment was updated from ${priorCourseTitle} to ${String(toCourseDoc.data()?.title ?? "new course")}.`,
    link: `/portal?courseId=${toCourseId}#kithaab`,
  });

  revalidatePath(`/portal/students/${targetUid}`);
  revalidatePath("/portal/students");
  revalidatePath("/portal/manager");
  revalidatePath("/portal");
  redirect(`/portal/students/${targetUid}?saved=transfer`);
}
