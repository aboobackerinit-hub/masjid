import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { verifyRazorpaySignature } from "@/lib/payments";

export const runtime = "nodejs";

type RazorpayEvent = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; status?: string } };
    refund?: { entity?: { id?: string; payment_id?: string; amount?: number; status?: string; notes?: { refund_request_id?: string } } };
  };
};

async function settlePayment(db: FirebaseFirestore.Firestore, orderId: string, paymentId: string, amountPaise: number) {
  const paymentRef = db.collection("payments").doc(orderId);
  await db.runTransaction(async (transaction) => {
    const payment = await transaction.get(paymentRef);
    const row = payment.data();
    if (!payment.exists || row?.provider !== "razorpay") throw new Error("Order not found.");
    if (row.state === "paid" && row.providerPaymentId === paymentId) return;
    if (row.state !== "pending" || Math.round(Number(row.amountInr) * 100) !== amountPaise) throw new Error("Payment does not match the order.");
    const courseRef = db.collection("courses").doc(String(row.courseId));
    const enrollmentRef = db.collection("enrollments").doc(String(row.studentUid) + "_" + String(row.courseId));
    const [course, enrollment] = await Promise.all([transaction.get(courseRef), transaction.get(enrollmentRef)]);
    if (!course.exists || course.data()?.state !== "published") throw new Error("Course is unavailable.");
    const days = Number(course.data()?.accessDurationDays ?? 0);
    const expiresAt = days > 0 ? Timestamp.fromDate(new Date(Date.now() + days * 86400000)) : null;
    transaction.update(paymentRef, { state: "paid", providerPaymentId: paymentId, paidAt: FieldValue.serverTimestamp() });
    transaction.set(enrollmentRef, {
      studentUid: row.studentUid, courseId: row.courseId, state: "active", progressPercent: 0,
      enrolledAt: FieldValue.serverTimestamp(), expiresAt,
    }, { merge: true });
  });
}

async function settleRefund(db: FirebaseFirestore.Firestore, providerPaymentId: string, refundId: string, amountPaise: number, requestId?: string) {
  const matches = await db.collection("payments").where("providerPaymentId", "==", providerPaymentId).limit(1).get();
  const paymentDoc = matches.docs[0];
  if (!paymentDoc) throw new Error("Payment record not found.");
  const paymentRef = paymentDoc.ref;
  await db.runTransaction(async (transaction) => {
    const payment = await transaction.get(paymentRef);
    const row = payment.data();
    if (!payment.exists) throw new Error("Payment record not found.");
    if (row?.state === "refunded") return;
    if (row?.state !== "paid" || Math.round(Number(row.amountInr) * 100) !== amountPaise) throw new Error("Refund amount does not match the payment.");
    const studentUid = String(row.studentUid);
    const courseId = String(row.courseId);
    const enrollmentRef = db.collection("enrollments").doc(studentUid + "_" + courseId);
    const refundRef = requestId ? db.collection("refundRequests").doc(requestId) : null;
    const [enrollment, refund] = await Promise.all([
      transaction.get(enrollmentRef),
      refundRef ? transaction.get(refundRef) : Promise.resolve(null),
    ]);
    transaction.update(paymentRef, { state: "refunded", refundedAt: FieldValue.serverTimestamp() });
    if (enrollment.exists) transaction.update(enrollmentRef, { state: "refunded", updatedAt: FieldValue.serverTimestamp() });
    if (refundRef && refund?.exists) transaction.update(refundRef, {
      status: "processed", providerRefundId: refundId, providerStatus: "processed", updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

export async function POST(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) return NextResponse.json({ error: "Firebase payment storage is not configured." }, { status: 503 });
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!verifyRazorpaySignature(rawBody, signature, secret)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  let event: RazorpayEvent;
  try {
    event = JSON.parse(rawBody) as RazorpayEvent;
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  const { db } = getFirebaseAdmin();
  try {
    if (event.event === "payment.captured" || event.event === "order.paid") {
      const payment = event.payload?.payment?.entity;
      if (!payment?.order_id || !payment.id || typeof payment.amount !== "number" || !Number.isInteger(payment.amount) || payment.currency !== "INR" || payment.status !== "captured") {
        return NextResponse.json({ error: "Payment event is incomplete." }, { status: 400 });
      }
      await settlePayment(db, payment.order_id, payment.id, payment.amount);
    } else if (event.event === "refund.processed") {
      const refund = event.payload?.refund?.entity;
      if (refund?.status !== "processed" || !refund.id || !refund.payment_id || typeof refund.amount !== "number" || !Number.isInteger(refund.amount)) {
        return NextResponse.json({ error: "Refund event is incomplete." }, { status: 400 });
      }
      await settleRefund(db, refund.payment_id, refund.id, refund.amount, refund.notes?.refund_request_id);
    }
  } catch {
    return NextResponse.json({ error: "Payment event could not be reconciled." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
