import { FieldValue } from "firebase-admin/firestore";
import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { isRazorpayConfigured, razorpayAuthorization } from "@/lib/payments";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved" || !hasWorkspacePermission(identity, "payments.refund")) {
    return NextResponse.json({ error: "Refund management permission is required." }, { status: 403 });
  }
  if (!isFirebaseAdminConfigured() || !isRazorpayConfigured()) {
    return NextResponse.json({ error: "Firebase and Razorpay server credentials must be configured before refunds can be issued." }, { status: 503 });
  }
  let body: { requestId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const requestId = body.requestId ?? "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(requestId)) return NextResponse.json({ error: "Refund request was not found." }, { status: 400 });

  const { db } = getFirebaseAdmin();
  const refundRef = db.collection("refundRequests").doc(requestId);
  let paymentId = "";
  let providerPaymentId = "";
  let amountInr = 0;
  let studentUid = "";
  let courseId = "";
  try {
    await db.runTransaction(async (transaction) => {
      const refund = await transaction.get(refundRef);
      if (!refund.exists || refund.data()?.status !== "approved") throw new Error("Refund request must be approved before processing.");
      paymentId = String(refund.data()?.paymentId ?? "");
      studentUid = String(refund.data()?.studentUid ?? "");
      courseId = String(refund.data()?.courseId ?? "");
      const paymentRef = db.collection("payments").doc(paymentId);
      const payment = await transaction.get(paymentRef);
      const row = payment.data();
      if (!payment.exists || row?.state !== "paid" || row?.provider !== "razorpay" || !row?.providerPaymentId) {
        throw new Error("A confirmed Razorpay payment is required.");
      }
      providerPaymentId = String(row.providerPaymentId);
      amountInr = Number(row.amountInr);
      const amountPaise = Math.round(amountInr * 100);
      if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) throw new Error("The refund amount is invalid.");
      transaction.update(refundRef, {
        status: "processing", processingBy: identity.uid, processingAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Refund request is no longer available." }, { status: 409 });
  }

  const amount = Math.round(amountInr * 100);
  let providerResponse: Response;
  try {
    providerResponse = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(providerPaymentId) + "/refund", {
      method: "POST",
      headers: { Authorization: razorpayAuthorization(), "Content-Type": "application/json" },
      body: JSON.stringify({ amount, notes: { refund_request_id: requestId } }),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "Razorpay did not confirm the request. Check the Razorpay dashboard before retrying." }, { status: 502 });
  }

  if (!providerResponse.ok) {
    await refundRef.update({ status: "approved", lastError: "Payment provider rejected the refund request.", updatedAt: FieldValue.serverTimestamp() });
    return NextResponse.json({ error: "Razorpay rejected the refund request. Review the payment details before retrying." }, { status: 502 });
  }

  let providerRefund: { id?: string; payment_id?: string; amount?: number; status?: string };
  try {
    providerRefund = await providerResponse.json();
  } catch {
    return NextResponse.json({ error: "Razorpay returned an unreadable response. Check the payment dashboard." }, { status: 502 });
  }
  if (!providerRefund.id || providerRefund.payment_id !== providerPaymentId || providerRefund.amount !== amount || !["processed", "pending"].includes(String(providerRefund.status))) {
    return NextResponse.json({ error: "Razorpay response could not be reconciled. Check the payment dashboard before retrying." }, { status: 502 });
  }

  await refundRef.update({ providerRefundId: providerRefund.id, providerStatus: providerRefund.status, updatedAt: FieldValue.serverTimestamp() });
  if (providerRefund.status === "processed") {
    const paymentRef = db.collection("payments").doc(paymentId);
    const enrollmentRef = db.collection("enrollments").doc(studentUid + "_" + courseId);
    await db.runTransaction(async (transaction) => {
      const [payment, refund, enrollment] = await Promise.all([
        transaction.get(paymentRef), transaction.get(refundRef), transaction.get(enrollmentRef),
      ]);
      if (!payment.exists || payment.data()?.state !== "paid" || !refund.exists) throw new Error("Refund reconciliation is pending.");
      transaction.update(paymentRef, { state: "refunded", refundedAt: FieldValue.serverTimestamp() });
      transaction.update(refundRef, { status: "processed", updatedAt: FieldValue.serverTimestamp() });
      if (enrollment.exists) transaction.update(enrollmentRef, { state: "refunded", updatedAt: FieldValue.serverTimestamp() });
    });
  }
  return NextResponse.json({ ok: true, status: providerRefund.status });
}
