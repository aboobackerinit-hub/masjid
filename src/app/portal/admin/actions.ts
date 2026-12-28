"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CLEAR_PENDING_CV_FIELDS, destroyPendingCvFromProfile } from "@/lib/applicant-cv";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { ensureStudentId, ensureTutorMatId } from "@/lib/student-ids";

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

export async function createAcademyUserAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const displayName = String(formData.get("displayName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "student");
  if (displayName.length < 2 || displayName.length > 100 || !email.includes("@") || password.length < 6 ||
      !["student", "tutor", "mentor", "manager", "super_admin"].includes(role)) {
    redirect("/portal/admin?error=create-user");
  }

  const { auth, db } = getFirebaseAdmin();
  const permissions = role === "manager" ? managerPermissions : [];
  try {
    let userRecord;
    try {
      userRecord = await auth.getUserByEmail(email);
      await auth.updateUser(userRecord.uid, { displayName, emailVerified: true });
    } catch {
      userRecord = await auth.createUser({ email, password, displayName, emailVerified: true });
    }
    await auth.setCustomUserClaims(userRecord.uid, {
      ...(userRecord.customClaims ?? {}),
      role,
      approvalStatus: "approved",
      permissions,
    });
    await db.collection("profiles").doc(userRecord.uid).set({
      uid: userRecord.uid,
      displayName,
      email,
      role,
      approvalStatus: "approved",
      permissions,
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await db.collection("auditLogs").add({
      actorUid: identity.uid, action: "user.provisioned", targetId: userRecord.uid, role, createdAt: FieldValue.serverTimestamp(),
    });
    if (role === "student") {
      await ensureStudentId(userRecord.uid);
    } else if (role === "tutor") {
      await ensureTutorMatId(userRecord.uid);
    }
  } catch {
    redirect("/portal/admin?error=create-user");
  }
  revalidatePath("/portal/admin");
  revalidatePath("/portal/manager");
  redirect("/portal/admin?created=1");
}

export async function editAcademyUserAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const targetUid = String(formData.get("targetUser") ?? "").trim();
  const displayName = String(formData.get("displayName") ?? "").trim();
  const newPassword = String(formData.get("newPassword") ?? "");
  const role = String(formData.get("role") ?? "");
  const approvalStatus = String(formData.get("status") ?? "");
  if (!targetUid || displayName.length < 2 || displayName.length > 100 ||
      (newPassword && newPassword.length < 6) ||
      !["student", "tutor", "mentor", "manager", "super_admin"].includes(role) ||
      !["approved", "pending", "rejected", "suspended"].includes(approvalStatus)) {
    redirect("/portal/admin?error=access");
  }

  const { auth, db } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(targetUid);
  const target = await profileRef.get();
  if (!target.exists) redirect("/portal/admin?error=access");

  if (target.data()?.role === "super_admin" && (role !== "super_admin" || approvalStatus !== "approved")) {
    const admins = await db.collection("profiles").where("role", "==", "super_admin").get();
    if (admins.docs.filter((doc) => doc.id !== targetUid && doc.data().approvalStatus === "approved").length === 0) {
      redirect("/portal/admin?error=last-admin");
    }
  }

  const user = await auth.getUser(targetUid);
  await auth.updateUser(targetUid, {
    displayName,
    disabled: approvalStatus === "suspended",
    ...(newPassword ? { password: newPassword } : {}),
  });
  const claims: Record<string, unknown> = { ...(user.customClaims ?? {}), role, approvalStatus };
  if (role !== "manager") delete claims.permissions;
  const permissions = role === "manager" ? (Array.isArray(user.customClaims?.permissions) && user.customClaims.permissions.length ? user.customClaims.permissions : managerPermissions) : [];
  if (role === "manager") claims.permissions = permissions;
  await auth.setCustomUserClaims(targetUid, claims);
  const targetData = target.data();
  const clearCv = targetData?.approvalStatus === "pending" && approvalStatus !== "pending";
  await profileRef.set({
    displayName,
    role,
    approvalStatus,
    permissions,
    ...(clearCv ? CLEAR_PENDING_CV_FIELDS : {}),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (clearCv) {
    await destroyPendingCvFromProfile(targetData);
  }
  await auth.revokeRefreshTokens(targetUid);
  await db.collection("auditLogs").add({
    actorUid: identity.uid, action: "user.edited", targetId: targetUid, role, approvalStatus,
    createdAt: FieldValue.serverTimestamp(),
  });
  if (role === "student") {
    await ensureStudentId(targetUid);
  } else if (role === "tutor" && approvalStatus === "approved") {
    await ensureTutorMatId(targetUid);
  }
  revalidatePath("/portal/admin");
  revalidatePath("/portal/manager");
  redirect("/portal/admin?updated=1");
}

export async function savePlatformSettingsAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const rawMinutes = Number(formData.get("attendanceRequiredMinutes") ?? "22");
  const attendanceRequiredMinutes = [20, 22].includes(rawMinutes) ? rawMinutes : 22;
  const requireOverlappingPresence = formData.get("requireOverlappingPresence") === "on";
  const defaultClassRemunerationInr = Math.max(0, Math.min(50000, Number(formData.get("defaultClassRemunerationInr") ?? "250") || 250));

  const { db } = getFirebaseAdmin();
  await db.collection("academySettings").doc("public").set({
    attendanceRequiredMinutes,
    requireOverlappingPresence,
    defaultClassRemunerationInr,
    updatedBy: identity.uid,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "platform.settings_updated",
    targetId: "academySettings/public",
    attendanceRequiredMinutes,
    requireOverlappingPresence,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/admin");
  revalidatePath("/portal/classroom/[id]", "page");
  redirect("/portal/admin?settings=1");
}
