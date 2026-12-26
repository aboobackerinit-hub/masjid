"use server";

import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { createNotification } from "@/lib/notifications";

async function requireFinanceAccess(requireWrite = true) {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved" || !["super_admin", "manager"].includes(identity.role)) {
    redirect("/portal");
  }
  const perm = requireWrite ? "payments.read" : "payments.read";
  if (identity.role !== "super_admin" && !hasWorkspacePermission(identity, perm)) {
    redirect("/portal/manager?access=restricted");
  }
  return identity;
}

export async function recordFeeCollectionAction(formData: FormData) {
  const identity = await requireFinanceAccess(true);
  const studentUid = String(formData.get("studentUid") ?? "").trim();
  const courseId = String(formData.get("courseId") ?? "").trim();
  const amountInr = Number(formData.get("amountInr") ?? "0");
  const billingMonth = String(formData.get("billingMonth") ?? "").trim().slice(0, 20);
  const method = String(formData.get("method") ?? "UPI / Bank Transfer").trim().slice(0, 60);
  const status = String(formData.get("status") ?? "paid") === "pending" ? "pending" : "paid";
  const collectedDate = String(formData.get("collectedDate") ?? "").trim().slice(0, 20);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) || !Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 1000000) {
    redirect("/portal/finance?error=fee");
  }

  const { db } = getFirebaseAdmin();
  const [studentDoc, courseDoc] = await Promise.all([
    db.collection("profiles").doc(studentUid).get(),
    courseId ? db.collection("courses").doc(courseId).get() : Promise.resolve(null),
  ]);
  if (!studentDoc.exists) redirect("/portal/finance?error=fee");
  const parsedDate = collectedDate ? new Date(`${collectedDate}T12:00:00+05:30`) : new Date();
  const effectiveDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const ref = await db.collection("feeCollections").add({
    studentUid,
    studentId: String(studentDoc.data()?.studentId ?? ""),
    studentName: String(studentDoc.data()?.displayName ?? "Student"),
    courseId: courseId || null,
    courseTitle: courseDoc?.exists ? String(courseDoc.data()?.title ?? "Course") : "General Tuition",
    amountInr,
    billingMonth: billingMonth || effectiveDate.toISOString().slice(0, 7),
    method: method || "Direct",
    status,
    reference: reference || null,
    collectedAt: effectiveDate,
    recordedBy: identity.uid,
    createdAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "finance.fee_recorded",
    targetId: ref.id,
    studentUid,
    amountInr,
    status,
    createdAt: FieldValue.serverTimestamp(),
  });

  await createNotification({
    recipientUid: studentUid,
    category: "payment",
    title: status === "paid" ? "Payment receipt recorded" : "Pending fee update",
    body: `Fee entry of ₹${amountInr} (${billingMonth || effectiveDate.toISOString().slice(0, 7)}) was recorded as ${status}.`,
    link: `/portal/students/${studentUid}`,
  });

  revalidatePath("/portal/finance");
  revalidatePath("/portal/admin");
  revalidatePath(`/portal/students/${studentUid}`);
  redirect("/portal/finance?saved=fee");
}

export async function toggleFeeCollectionStatusAction(formData: FormData) {
  const identity = await requireFinanceAccess(true);
  const entryId = String(formData.get("entryId") ?? "").trim();
  const nextStatus = String(formData.get("nextStatus") ?? "paid") === "paid" ? "paid" : "pending";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(entryId)) redirect("/portal/finance?error=fee");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("feeCollections").doc(entryId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/finance?error=fee");

  await ref.update({ status: nextStatus, updatedAt: FieldValue.serverTimestamp(), updatedBy: identity.uid });
  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "finance.fee_status_changed",
    targetId: entryId,
    status: nextStatus,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/finance");
  revalidatePath("/portal/admin");
  redirect("/portal/finance?saved=fee-status");
}

export async function recordExpenseAction(formData: FormData) {
  const identity = await requireFinanceAccess(true);
  const title = String(formData.get("title") ?? "").trim().slice(0, 140);
  const category = String(formData.get("category") ?? "Operations").trim().slice(0, 60);
  const amountInr = Number(formData.get("amountInr") ?? "0");
  const vendor = String(formData.get("vendor") ?? "").trim().slice(0, 100);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);
  const expenseDate = String(formData.get("expenseDate") ?? "").trim().slice(0, 20);
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500);

  if (title.length < 2 || !Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 10000000) {
    redirect("/portal/finance?error=expense");
  }

  const parsedDate = expenseDate ? new Date(`${expenseDate}T12:00:00+05:30`) : new Date();
  const effectiveDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const { db } = getFirebaseAdmin();
  const ref = await db.collection("expenses").add({
    title,
    category: category || "Operations",
    amountInr,
    vendor: vendor || null,
    reference: reference || null,
    notes: notes || null,
    expenseDate: effectiveDate,
    recordedBy: identity.uid,
    createdAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "finance.expense_recorded",
    targetId: ref.id,
    amountInr,
    category,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/finance");
  revalidatePath("/portal/admin");
  redirect("/portal/finance?saved=expense");
}

export async function createQardLoanAction(formData: FormData) {
  const identity = await requireFinanceAccess(true);
  if (identity.role !== "super_admin" && !hasWorkspacePermission(identity, "payments.refund")) {
    redirect("/portal/finance?error=forbidden");
  }
  const lenderName = String(formData.get("lenderName") ?? "").trim().slice(0, 120);
  const lenderContact = String(formData.get("lenderContact") ?? "").trim().slice(0, 80);
  const principalInr = Number(formData.get("principalInr") ?? "0");
  const dateReceived = String(formData.get("dateReceived") ?? "").trim().slice(0, 20);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500);

  if (lenderName.length < 2 || !Number.isFinite(principalInr) || principalInr <= 0 || principalInr > 50000000) {
    redirect("/portal/finance?error=qard");
  }

  const parsedDate = dateReceived ? new Date(`${dateReceived}T12:00:00+05:30`) : new Date();
  const effectiveDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const { db } = getFirebaseAdmin();
  const ref = await db.collection("qardLoans").add({
    lenderName,
    lenderContact: lenderContact || null,
    principalInr,
    repaidInr: 0,
    outstandingInr: principalInr,
    dateReceived: effectiveDate,
    lastRepaymentDate: null,
    status: "active",
    reference: reference || null,
    notes: notes || null,
    repayments: [],
    recordedBy: identity.uid,
    createdAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "finance.qard_loan_recorded",
    targetId: ref.id,
    principalInr,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/finance");
  redirect("/portal/finance?saved=qard");
}

export async function recordQardRepaymentAction(formData: FormData) {
  const identity = await requireFinanceAccess(true);
  if (identity.role !== "super_admin" && !hasWorkspacePermission(identity, "payments.refund")) {
    redirect("/portal/finance?error=forbidden");
  }
  const loanId = String(formData.get("loanId") ?? "").trim();
  const amountInr = Number(formData.get("amountInr") ?? "0");
  const repaymentDate = String(formData.get("repaymentDate") ?? "").trim().slice(0, 20);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);
  const note = String(formData.get("note") ?? "").trim().slice(0, 240);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(loanId) || !Number.isFinite(amountInr) || amountInr <= 0) {
    redirect("/portal/finance?error=repayment");
  }

  const parsedDate = repaymentDate ? new Date(`${repaymentDate}T12:00:00+05:30`) : new Date();
  const effectiveDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const { db } = getFirebaseAdmin();
  const ref = db.collection("qardLoans").doc(loanId);

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("missing");
      const data = snap.data() ?? {};
      const principal = Number(data.principalInr ?? 0);
      const currentRepaid = Number(data.repaidInr ?? 0);
      const currentOutstanding = Math.max(0, principal - currentRepaid);
      if (amountInr > currentOutstanding + 0.001) {
        throw new Error("exceeds-outstanding");
      }
      const nextRepaid = Math.round((currentRepaid + amountInr) * 100) / 100;
      const nextOutstanding = Math.max(0, Math.round((principal - nextRepaid) * 100) / 100);
      const prevRepayments = Array.isArray(data.repayments) ? data.repayments : [];
      tx.update(ref, {
        repaidInr: nextRepaid,
        outstandingInr: nextOutstanding,
        lastRepaymentDate: effectiveDate,
        status: nextOutstanding <= 0 ? "repaid" : "active",
        repayments: [
          ...prevRepayments,
          {
            id: randomUUID().slice(0, 8),
            amountInr,
            date: effectiveDate.toISOString().slice(0, 10),
            reference: reference || null,
            note: note || null,
            recordedBy: identity.uid,
          },
        ],
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    await db.collection("auditLogs").add({
      actorUid: identity.uid,
      action: "finance.qard_repayment_recorded",
      targetId: loanId,
      amountInr,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch {
    redirect("/portal/finance?error=repayment");
  }

  revalidatePath("/portal/finance");
  redirect("/portal/finance?saved=repayment");
}

export async function saveGoogleSheetsWebhookAction(formData: FormData) {
  const identity = await requireFinanceAccess(true);
  if (identity.role !== "super_admin") redirect("/portal/finance?error=forbidden");
  const raw = String(formData.get("sheetsWebhookUrl") ?? "").trim().slice(0, 400);
  if (raw && !/^https:\/\/script\.google\.com\//i.test(raw)) {
    redirect("/portal/finance?error=sheets");
  }
  const { db } = getFirebaseAdmin();
  await db.collection("academySettings").doc("finance").set({
    sheetsWebhookUrl: raw || null,
    updatedBy: identity.uid,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  revalidatePath("/portal/finance");
  redirect("/portal/finance?saved=sheets");
}
