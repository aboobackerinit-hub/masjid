import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

export type NotificationCategory =
  | "assignment"
  | "schedule"
  | "attendance"
  | "payment"
  | "announcement"
  | "exam"
  | "certificate"
  | "ticket"
  | "system";

export async function createNotification({
  recipientUid,
  category,
  title,
  body,
  link,
}: {
  recipientUid: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link?: string;
}) {
  if (!recipientUid || !isFirebaseAdminConfigured()) return;
  try {
    const { db } = getFirebaseAdmin();
    const prefDoc = await db.collection("notificationPrefs").doc(recipientUid).get();
    const prefs = prefDoc.exists ? prefDoc.data() ?? {} : {};
    if (prefs.mutedCategories && Array.isArray(prefs.mutedCategories) && prefs.mutedCategories.includes(category)) {
      return;
    }
    await db.collection("notifications").add({
      recipientUid,
      category,
      title: title.slice(0, 140),
      body: body.slice(0, 500),
      link: link?.startsWith("/") ? link : "/portal/notifications",
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch {
    // Non-blocking notification helper
  }
}

export async function notifyManagersAndAdmins({
  category,
  title,
  body,
  link,
}: {
  category: NotificationCategory;
  title: string;
  body: string;
  link?: string;
}) {
  if (!isFirebaseAdminConfigured()) return;
  try {
    const { db } = getFirebaseAdmin();
    const snap = await db.collection("profiles").where("role", "in", ["super_admin", "manager"]).limit(100).get();
    await Promise.all(
      snap.docs
        .filter((d) => d.data().approvalStatus === "approved")
        .map((d) => createNotification({ recipientUid: d.id, category, title, body, link })),
    );
  } catch {
    // ignore
  }
}
