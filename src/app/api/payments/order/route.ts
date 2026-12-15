import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { isRazorpayConfigured, razorpayAuthorization } from "@/lib/payments";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  if (!isFirebaseAdminConfigured() || !isRazorpayConfigured()) return NextResponse.json({ error: "Secure checkout is not configured yet." }, { status: 503 });
  let payload: { courseId?: string };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const courseId = payload.courseId ?? "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId)) return NextResponse.json({ error: "Choose a valid course." }, { status: 400 });
  const identity = await getFirebaseIdentity();
  if (!identity) return NextResponse.json({ error: "Log in to continue." }, { status: 401 });
  if (identity.role !== "student" || identity.approvalStatus !== "approved") return NextResponse.json({ error: "Only active student accounts can enroll in a course." }, { status: 403 });

  const { db } = getFirebaseAdmin();
  const courseSnapshot = await db.collection("courses").doc(courseId).get();
  const course = courseSnapshot.data();
  if (!courseSnapshot.exists || course?.state !== "published" || Number(course?.priceInr ?? 0) <= 0) return NextResponse.json({ error: "This course is not available for paid enrollment." }, { status: 404 });
  const enrollment = await db.collection("enrollments").doc(identity.uid + "_" + courseId).get();
  if (enrollment.exists && enrollment.data()?.state === "active") return NextResponse.json({ error: "You already have access to this course." }, { status: 409 });

  const amountPaise = Math.round(Number(course.priceInr) * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) return NextResponse.json({ error: "This course price is not valid for checkout." }, { status: 400 });
  const receipt = randomUUID().replaceAll("-", "").slice(0, 24);
  let order: { id: string; amount: number; currency: string };
  try {
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: razorpayAuthorization(), "Content-Type": "application/json" },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes: { course_id: courseId, student_id: identity.uid } }),
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ error: "The payment service could not start checkout. Please try again." }, { status: 502 });
    order = await response.json();
  } catch {
    return NextResponse.json({ error: "The payment service is temporarily unavailable." }, { status: 502 });
  }

  try {
    await db.collection("payments").doc(order.id).create({
      studentUid: identity.uid, courseId, provider: "razorpay", providerOrderId: order.id,
      providerPaymentId: null, amountInr: Number(course.priceInr), currency: "INR",
      state: "pending", receipt, createdAt: new Date(),
    });
  } catch {
    return NextResponse.json({ error: "Checkout could not be recorded. Contact support before retrying." }, { status: 500 });
  }

  return NextResponse.json({ orderId: order.id, amount: order.amount, currency: order.currency, courseTitle: String(course.title ?? "Course"), keyId: process.env.RAZORPAY_KEY_ID });
}
