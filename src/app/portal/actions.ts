"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export async function requestRefundAction(formData: FormData) {
  const paymentId = String(formData.get("paymentId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 1500) redirect("/portal?refund=invalid");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "student" || identity.approvalStatus !== "approved") redirect("/portal");
  const { db } = getFirebaseAdmin();
  const payment = await db.collection("payments").doc(paymentId).get();
  const paymentData = payment.data();
  if (!payment.exists || paymentData?.studentUid !== identity.uid || paymentData?.state !== "paid") redirect("/portal?refund=unavailable");

  const refundRef = db.collection("refundRequests").doc(paymentId);
  if ((await refundRef.get()).exists) redirect("/portal?refund=exists");
  await refundRef.create({
    studentUid: identity.uid,
    paymentId,
    courseId: String(paymentData.courseId ?? ""),
    reason,
    status: "pending",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal");
  revalidatePath("/portal/manager");
  redirect("/portal?refund=requested");
}
