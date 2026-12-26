"use server";

import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { createNotification, notifyManagersAndAdmins } from "@/lib/notifications";

const TICKET_STATUSES = ["Open", "In Progress", "Waiting for User", "Resolved", "Closed"];

export async function createSupportTicketAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");

  const category = String(formData.get("category") ?? "Course question").trim().slice(0, 60);
  const subject = String(formData.get("subject") ?? "").trim().slice(0, 140);
  const description = String(formData.get("description") ?? "").trim().slice(0, 3000);
  if (subject.length < 3 || description.length < 5) {
    redirect("/portal/tickets?error=create");
  }

  const { db } = getFirebaseAdmin();
  const profileDoc = await db.collection("profiles").doc(identity.uid).get();
  const ticketNumber = `MA-TKT-${randomUUID().slice(0, 6).toUpperCase()}`;

  const ref = await db.collection("supportTickets").add({
    ticketNumber,
    category,
    subject,
    description,
    status: "Open",
    studentUid: identity.uid,
    studentId: String(profileDoc.data()?.studentId ?? ""),
    studentName: identity.displayName,
    assignedAdminUid: null,
    assignedAdminName: null,
    resolutionNotes: null,
    responses: [],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await notifyManagersAndAdmins({
    category: "ticket",
    title: `New Support Ticket ${ticketNumber}`,
    body: `${identity.displayName} (${category}): ${subject}`,
    link: `/portal/tickets/${ref.id}`,
  });

  revalidatePath("/portal/tickets");
  redirect(`/portal/tickets/${ref.id}?saved=created`);
}

export async function replySupportTicketAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");

  const ticketId = String(formData.get("ticketId") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim().slice(0, 2000);
  const nextStatus = String(formData.get("status") ?? "").trim();
  const assignedAdminUid = String(formData.get("assignedAdminUid") ?? "").trim();
  const resolutionNotes = String(formData.get("resolutionNotes") ?? "").trim().slice(0, 800);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(ticketId)) redirect("/portal/tickets");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("supportTickets").doc(ticketId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/tickets");
  const data = snap.data() ?? {};

  const isStaff = identity.role === "super_admin"
    || (identity.role === "manager" && (hasWorkspacePermission(identity, "enrollments.read") || hasWorkspacePermission(identity, "applications.manage")));
  const isOwner = String(data.studentUid ?? "") === identity.uid;
  if (!isStaff && !isOwner) redirect("/portal/tickets?error=forbidden");

  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (message) {
    const prev = Array.isArray(data.responses) ? data.responses : [];
    updates.responses = [
      ...prev,
      {
        id: randomUUID().slice(0, 8),
        senderUid: identity.uid,
        senderName: identity.displayName,
        senderRole: identity.role,
        message,
        createdAt: new Date().toISOString(),
      },
    ];
  }

  if (isStaff) {
    if (TICKET_STATUSES.includes(nextStatus)) updates.status = nextStatus;
    if (assignedAdminUid) {
      const adminDoc = await db.collection("profiles").doc(assignedAdminUid).get();
      updates.assignedAdminUid = assignedAdminUid;
      updates.assignedAdminName = adminDoc.exists ? String(adminDoc.data()?.displayName ?? "Admin") : "Staff";
    }
    if (resolutionNotes) updates.resolutionNotes = resolutionNotes;
  }

  await ref.update(updates);

  if (isStaff && data.studentUid && String(data.studentUid) !== identity.uid) {
    await createNotification({
      recipientUid: String(data.studentUid),
      category: "ticket",
      title: `Ticket ${String(data.ticketNumber ?? "")} updated`,
      body: message || `Status updated to ${nextStatus || String(data.status ?? "Open")}.`,
      link: `/portal/tickets/${ticketId}`,
    });
  }

  revalidatePath(`/portal/tickets/${ticketId}`);
  revalidatePath("/portal/tickets");
  redirect(`/portal/tickets/${ticketId}?saved=updated`);
}
