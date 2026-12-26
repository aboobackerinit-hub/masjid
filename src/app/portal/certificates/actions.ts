"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { createNotification } from "@/lib/notifications";
import { ensureStudentId } from "@/lib/student-ids";

async function requireCertificateAuthority() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  const ok = identity.approvalStatus === "approved" && (
    identity.role === "super_admin"
    || (identity.role === "manager" && (hasWorkspacePermission(identity, "enrollments.manage") || hasWorkspacePermission(identity, "courses.approve")))
  );
  if (!ok) redirect("/portal/certificates?error=forbidden");
  return identity;
}

export async function markEnrollmentCompletedAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  const canUpdateEnrollment = identity.approvalStatus === "approved" && (
    identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"))
  );
  if (!canUpdateEnrollment) redirect("/portal/certificates?error=forbidden");

  const enrollmentId = String(formData.get("enrollmentId") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{3,260}$/.test(enrollmentId)) {
    redirect("/portal/certificates?error=enrollment");
  }

  const { db } = getFirebaseAdmin();
  const ref = db.collection("enrollments").doc(enrollmentId);
  let studentUid = "";
  try {
    await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(ref);
      if (!doc.exists) throw new Error("missing");
      studentUid = String(doc.data()?.studentUid ?? "");
      transaction.update(ref, {
        state: "completed",
        completedAt: Timestamp.now(),
        completedBy: identity.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid,
        action: "enrollment.updated",
        targetId: enrollmentId,
        state: "completed",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch {
    redirect("/portal/certificates?error=enrollment");
  }

  revalidatePath("/portal/certificates");
  revalidatePath("/portal/manager");
  revalidatePath("/portal/progress");
  revalidatePath("/portal");
  if (studentUid) revalidatePath(`/portal/students/${studentUid}`);
  redirect("/portal/certificates?saved=completed");
}

export async function issueCertificateAction(formData: FormData) {
  const identity = await requireCertificateAuthority();
  const enrollmentIdInput = String(formData.get("enrollmentId") ?? "").trim();
  let studentUid = String(formData.get("studentUid") ?? "").trim();
  let courseId = String(formData.get("courseId") ?? "").trim();
  const completionDate = String(formData.get("completionDate") ?? "").trim().slice(0, 20);
  const issuerDesignation = String(formData.get("issuerDesignation") ?? "Principal & Academic Board · Masjid Academy").trim().slice(0, 120);
  const approvalConfirmed = formData.get("approvalConfirmed") === "on";

  if (!approvalConfirmed) {
    redirect("/portal/certificates?error=requirements");
  }

  const { db } = getFirebaseAdmin();
  const resolvedEnrollmentId = /^[A-Za-z0-9_-]{3,260}$/.test(enrollmentIdInput)
    ? enrollmentIdInput
    : (/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) && /^[A-Za-z0-9_-]{1,128}$/.test(courseId) ? `${studentUid}_${courseId}` : "");

  if (!resolvedEnrollmentId) {
    redirect("/portal/certificates?error=requirements");
  }

  const enrollmentDoc = await db.collection("enrollments").doc(resolvedEnrollmentId).get();
  if (!enrollmentDoc.exists) {
    redirect("/portal/certificates?error=enrollment");
  }
  const enrollmentData = enrollmentDoc.data() ?? {};
  studentUid = studentUid || String(enrollmentData.studentUid ?? "").trim();
  courseId = courseId || String(enrollmentData.courseId ?? "").trim();

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) || !/^[A-Za-z0-9_-]{1,128}$/.test(courseId)) {
    redirect("/portal/certificates?error=enrollment");
  }
  if (enrollmentData.state !== "completed") {
    // Only issue certificates when course enrollment is marked completed
    redirect("/portal/certificates?error=not-completed");
  }

  const [studentDoc, courseDoc, existingCerts] = await Promise.all([
    db.collection("profiles").doc(studentUid).get(),
    db.collection("courses").doc(courseId).get(),
    db.collection("certificates").where("studentUid", "==", studentUid).where("courseId", "==", courseId).get(),
  ]);

  if (!studentDoc.exists || !courseDoc.exists) {
    redirect("/portal/certificates?error=enrollment");
  }
  if (existingCerts.docs.some((d) => d.data().status !== "revoked")) {
    redirect("/portal/certificates?error=duplicate");
  }

  const studentId = (await ensureStudentId(studentUid)) ?? String(studentDoc.data()?.studentId ?? "MA000000");
  const studentName = String(studentDoc.data()?.displayName ?? "Student");
  const courseTitle = String(courseDoc.data()?.title ?? "Course");
  const year = (completionDate || new Date().toISOString().slice(0, 10)).slice(0, 4);
  const certificateId = `MA-CERT-${year}-${randomUUID().slice(0, 6).toUpperCase()}`;
  const effectiveDate = completionDate || new Date().toISOString().slice(0, 10);

  await db.collection("certificates").doc(certificateId).set({
    certificateId,
    studentUid,
    studentId,
    studentName,
    courseId,
    courseTitle,
    completionDate: effectiveDate,
    issuedByUid: identity.uid,
    issuedByName: identity.displayName,
    issuerDesignation: issuerDesignation || "Principal & Academic Board · Masjid Academy",
    status: "active",
    issuedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "certificate.issued",
    targetId: certificateId,
    studentUid,
    courseId,
    createdAt: FieldValue.serverTimestamp(),
  });

  await createNotification({
    recipientUid: studentUid,
    category: "certificate",
    title: "Certificate issued",
    body: `Congratulations! Your certificate (${certificateId}) for ${courseTitle} is ready.`,
    link: `/portal/certificates/${certificateId}`,
  });

  revalidatePath("/portal/certificates");
  revalidatePath(`/portal/students/${studentUid}`);
  redirect(`/portal/certificates/${certificateId}`);
}

export async function toggleCertificateStatusAction(formData: FormData) {
  const identity = await requireCertificateAuthority();
  const certificateId = String(formData.get("certificateId") ?? "").trim();
  const nextStatus = String(formData.get("nextStatus") ?? "revoked") === "active" ? "active" : "revoked";
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(certificateId)) redirect("/portal/certificates");

  const { db } = getFirebaseAdmin();
  await db.collection("certificates").doc(certificateId).update({
    status: nextStatus,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: identity.uid,
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: `certificate.${nextStatus}`,
    targetId: certificateId,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/certificates");
  revalidatePath(`/verify/${certificateId}`);
  redirect("/portal/certificates?saved=status");
}
