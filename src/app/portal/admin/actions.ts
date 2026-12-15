"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

const managerPermissions = [
  "courses.read", "courses.approve", "courses.manage",
  "enrollments.read", "enrollments.manage", "applications.manage",
  "payments.read", "payments.refund", "announcements.manage",
];

async function requireSuperAdmin() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");
  return identity;
}

export async function setUserAccessAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const targetUid = String(formData.get("targetUser") ?? "");
  const role = String(formData.get("role") ?? "");
  const approvalStatus = String(formData.get("status") ?? "");
  if (!targetUid || targetUid === identity.uid || !["student", "tutor", "mentor", "manager", "super_admin"].includes(role) ||
      !["approved", "pending", "rejected", "suspended"].includes(approvalStatus)) redirect("/portal/admin?error=access");

  const { db, auth } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(targetUid);
  const target = await profileRef.get();
  if (!target.exists) redirect("/portal/admin?error=access");
  if (role === "student" && approvalStatus !== "approved" && approvalStatus !== "suspended") redirect("/portal/admin?error=access");
  const priorRole = String(target.data()?.role ?? "student");
  const priorStatus = String(target.data()?.approvalStatus ?? "approved");
  if (priorRole === "super_admin" && (role !== "super_admin" || approvalStatus !== "approved")) {
    const admins = await db.collection("profiles").where("role", "==", "super_admin").get();
    if (admins.docs.filter((doc) => doc.id !== targetUid && doc.data().approvalStatus === "approved").length === 0) redirect("/portal/admin?error=last-admin");
  }

  const user = await auth.getUser(targetUid);
  const claims = { ...(user.customClaims ?? {}), role, approvalStatus };
  if (role !== "manager") delete (claims as Record<string, unknown>).permissions;
  const permissions = role === "manager" ? Array.isArray(user.customClaims?.permissions) ? user.customClaims.permissions : [] : [];
  await auth.setCustomUserClaims(targetUid, claims);
  await profileRef.set({
    role, approvalStatus, permissions, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await auth.revokeRefreshTokens(targetUid);
  await db.collection("auditLogs").add({
    actorUid: identity.uid, action: "user.access_changed", targetId: targetUid,
    previousRole: priorRole, previousStatus: priorStatus, role, approvalStatus,
    createdAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal/admin");
  redirect("/portal/admin?updated=1");
}

export async function saveManagerPermissionsAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const targetUid = String(formData.get("targetUser") ?? "");
  if (!targetUid || targetUid === identity.uid) redirect("/portal/admin?error=permissions");
  const selected = Array.from(new Set(formData.getAll("permission").map(String)));
  if (selected.some((permission) => !managerPermissions.includes(permission))) redirect("/portal/admin?error=permissions");
  const { db, auth } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(targetUid);
  const profile = await profileRef.get();
  if (!profile.exists || profile.data()?.role !== "manager") redirect("/portal/admin?error=permissions");
  const user = await auth.getUser(targetUid);
  await auth.setCustomUserClaims(targetUid, {
    ...(user.customClaims ?? {}), role: "manager", approvalStatus: String(profile.data()?.approvalStatus ?? "approved"), permissions: selected,
  });
  await profileRef.set({ permissions: selected, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await auth.revokeRefreshTokens(targetUid);
  await db.collection("auditLogs").add({
    actorUid: identity.uid, action: "manager.permissions_changed", targetId: targetUid, permissions: selected,
    createdAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal/admin");
  redirect("/portal/admin?permissions=1");
}
