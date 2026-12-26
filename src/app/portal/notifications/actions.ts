"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

const ALL_CATEGORIES = ["assignment", "schedule", "attendance", "payment", "announcement", "exam", "certificate", "ticket"] as const;

export async function markNotificationReadAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  const notificationId = String(formData.get("notificationId") ?? "").trim();
  const markAll = String(formData.get("markAll") ?? "false") === "true";

  const { db } = getFirebaseAdmin();
  if (markAll) {
    const snap = await db.collection("notifications").where("recipientUid", "==", identity.uid).where("read", "==", false).limit(100).get();
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.update(doc.ref, { read: true, readAt: FieldValue.serverTimestamp() }));
    await batch.commit();
  } else if (/^[A-Za-z0-9_-]{1,128}$/.test(notificationId)) {
    const ref = db.collection("notifications").doc(notificationId);
    const snap = await ref.get();
    if (snap.exists && String(snap.data()?.recipientUid ?? "") === identity.uid) {
      await ref.update({ read: true, readAt: FieldValue.serverTimestamp() });
    }
  }

  revalidatePath("/portal/notifications");
  redirect("/portal/notifications");
}

export async function saveNotificationPreferencesAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");

  const enabled = new Set(formData.getAll("enabled").map(String));
  const mutedCategories = ALL_CATEGORIES.filter((cat) => !enabled.has(cat));

  const { db } = getFirebaseAdmin();
  await db.collection("notificationPrefs").doc(identity.uid).set({
    mutedCategories,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  revalidatePath("/portal/notifications");
  redirect("/portal/notifications?saved=prefs");
}
