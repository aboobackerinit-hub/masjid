import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { isRazorpayConfigured, razorpayAuthorization, verifyRazorpaySignature } from "@/lib/payments";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  if (!isFirebaseAdminConfigured() || !isRazorpayConfigured()) return NextResponse.json({ error: "Payment verification is not configured." }, { status: 503 });
  let payload: { orderId?: string; paymentId?: string; signature?: string };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { orderId, paymentId, signature } = payload;
  if (!orderId || !paymentId || !signature || orderId.length > 100 || paymentId.length > 100) return NextResponse.json({ error: "Payment details are incomplete." }, { status: 400 });

  const identity = await getFirebaseIdentity();
  if (!identity) return NextResponse.json({ error: "Log in to verify this payment." }, { status: 401 });
  if (identity.role !== "student" || identity.approvalStatus !== "approved") return NextResponse.json({ error: "Only active students can complete enrollment." }, { status: 403 });
  const { db } = getFirebaseAdmin();
  const paymentDoc = await db.collection("payments").doc(orderId).get();
  const paymentData = paymentDoc.data();
  if (!paymentDoc.exists || !paymentData || paymentData.studentUid !== identity.uid) return NextResponse.json({ error: "Payment record was not found." }, { status: 404 });
  if (paymentData.state === "paid" && paymentData.providerPaymentId === paymentId) return NextResponse.json({ ok: true, message: "Enrollment is already active." });
  if (paymentData.state !== "pending") return NextResponse.json({ error: "This payment is no longer pending." }, { status: 409 });

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret || !verifyRazorpaySignature(orderId + "|" + paymentId, signature, keySecret)) return NextResponse.json({ error: "Payment signature could not be verified." }, { status: 400 });

  let gatewayPayment: { id: string; order_id: string; amount: number; currency: string; status: string };
  try {
    const response = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId), {
      headers: { Authorization: razorpayAuthorization() }, cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ error: "Payment confirmation is not available yet. It will be checked again shortly." }, { status: 409 });
    gatewayPayment = await response.json();
  } catch {
    return NextResponse.json({ error: "Payment confirmation is temporarily unavailable." }, { status: 502 });
  }

  const expectedPaise = Math.round(Number(paymentData.amountInr) * 100);
  if (gatewayPayment.order_id !== orderId || gatewayPayment.amount !== expectedPaise || gatewayPayment.currency !== "INR") return NextResponse.json({ error: "The confirmed payment does not match this course order." }, { status: 400 });
  if (gatewayPayment.status !== "captured") return NextResponse.json({ error: "Payment is awaiting capture. Enrollment will begin after confirmation." }, { status: 409 });

  const paymentRef = db.collection("payments").doc(paymentDoc.id);
  const courseRef = db.collection("courses").doc(String(paymentData.courseId));
  const enrollmentRef = db.collection("enrollments").doc(identity.uid + "_" + String(paymentData.courseId));
  try {
    await db.runTransaction(async (transaction) => {
      const [currentPayment, course, currentEnrollment] = await Promise.all([
        transaction.get(paymentRef), transaction.get(courseRef), transaction.get(enrollmentRef),
      ]);
      if (!currentPayment.exists || currentPayment.data()?.state !== "pending") {
        if (currentPayment.data()?.state === "paid" && currentPayment.data()?.providerPaymentId === paymentId) return;
        throw new Error("Payment state changed.");
      }
      const courseData = course.data();
      if (!course.exists || courseData?.state !== "published") throw new Error("Course is no longer available.");
      const durationDays = Number(courseData.accessDurationDays ?? 0);
      const expiresAt = durationDays > 0 ? Timestamp.fromDate(new Date(Date.now() + durationDays * 86400000)) : null;
      transaction.update(paymentRef, { state: "paid", providerPaymentId: paymentId, paidAt: FieldValue.serverTimestamp() });
      transaction.set(enrollmentRef, {
        studentUid: identity.uid, courseId: String(paymentData.courseId), state: "active", progressPercent: 0,
        enrolledAt: FieldValue.serverTimestamp(), expiresAt,
      }, { merge: true });
      if (currentEnrollment.exists && currentEnrollment.data()?.state === "active") {
        transaction.update(enrollmentRef, { state: "active", updatedAt: FieldValue.serverTimestamp() });
      }
    });
  } catch {
    return NextResponse.json({ error: "Payment is verified, but enrollment needs a retry. Contact support if access does not appear shortly." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, message: "Payment confirmed and course access is active." });
}
