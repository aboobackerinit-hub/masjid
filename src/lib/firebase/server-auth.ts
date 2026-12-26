import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

export const FIREBASE_SESSION_COOKIE = "__session";

export type FirebaseIdentity = {
  uid: string;
  email: string | null;
  displayName: string;
  role: "student" | "tutor" | "mentor" | "manager" | "super_admin" | "unknown";
  approvalStatus: "approved" | "pending" | "rejected" | "suspended";
  permissions: string[];
};

function managerEmailAllowlist() {
  return new Set((process.env.FIREBASE_MANAGER_EMAILS ?? "vaswidheeqpalakkad@gmail.com").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean));
}

function mentorEmailAllowlist() {
  return new Set((process.env.FIREBASE_MENTOR_EMAILS ?? "masjidinacademy@gmail.com").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean));
}

function tutorEmailAllowlist() {
  return new Set((process.env.FIREBASE_TUTOR_EMAILS ?? "aboobackersidhiq1212@gmail.com").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean));
}

function superAdminEmailAllowlist() {
  return new Set((process.env.FIREBASE_SUPER_ADMIN_EMAILS ?? "aboobacker.init@gmail.com").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean));
}

export function isAllowlistedManager(email: string | undefined | null) {
  return Boolean(email && managerEmailAllowlist().has(email.toLowerCase()));
}

export function isAllowlistedMentor(email: string | undefined | null) {
  return Boolean(email && mentorEmailAllowlist().has(email.toLowerCase()));
}

export function isAllowlistedTutor(email: string | undefined | null) {
  return Boolean(email && tutorEmailAllowlist().has(email.toLowerCase()));
}

export function isAllowlistedSuperAdmin(email: string | undefined | null) {
  return Boolean(email && superAdminEmailAllowlist().has(email.toLowerCase()));
}

export function getIdentityFromClaims(claims: Record<string, unknown>): FirebaseIdentity {
  const email = typeof claims.email === "string" ? claims.email : null;
  const claimedRole = typeof claims.role === "string" ? claims.role : "student";
  const allowlistedSuperAdmin = isAllowlistedSuperAdmin(email) && claims.email_verified === true;
  const allowlistedManager = !allowlistedSuperAdmin && claimedRole !== "super_admin" && isAllowlistedManager(email) && claims.email_verified === true;
  const allowlistedMentor = !allowlistedSuperAdmin && !allowlistedManager && !["super_admin", "manager"].includes(claimedRole) && isAllowlistedMentor(email) && claims.email_verified === true;
  const allowlistedTutor = !allowlistedSuperAdmin && !allowlistedManager && !allowlistedMentor && !["super_admin", "manager", "mentor"].includes(claimedRole) && isAllowlistedTutor(email) && claims.email_verified === true;
  const role = allowlistedSuperAdmin ? "super_admin" : allowlistedManager ? "manager" : allowlistedMentor ? "mentor" : allowlistedTutor ? "tutor" : claimedRole;
  const validRoles = ["student", "tutor", "mentor", "manager", "super_admin"];
  const claimedStatus = typeof claims.approvalStatus === "string" ? claims.approvalStatus : "approved";
  const validStatuses = ["approved", "pending", "rejected", "suspended"];
  const rawPermissions = claims.permissions;
  return {
    uid: String(claims.uid ?? claims.sub ?? ""),
    email,
    displayName: typeof claims.name === "string" ? claims.name : email?.split("@")[0] ?? "Learner",
    role: validRoles.includes(role) ? role as FirebaseIdentity["role"] : "unknown",
    approvalStatus: allowlistedSuperAdmin || allowlistedManager || allowlistedMentor || allowlistedTutor ? "approved" : validStatuses.includes(claimedStatus) ? claimedStatus as FirebaseIdentity["approvalStatus"] : "pending",
    permissions: Array.isArray(rawPermissions) ? rawPermissions.filter((item): item is string => typeof item === "string") : [],
  };
}

export const getFirebaseIdentity = cache(async (): Promise<FirebaseIdentity | null> => {
  if (!isFirebaseAdminConfigured()) return null;
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(FIREBASE_SESSION_COOKIE)?.value;
  if (!sessionCookie) return null;
  try {
    const { auth } = getFirebaseAdmin();
    // Local cryptographic session verification skips blocking remote revocation RPC on every render
    const claims = await auth.verifySessionCookie(sessionCookie, false);
    const identity = getIdentityFromClaims(claims as Record<string, unknown>);
    if (identity.role !== "student" && claims.email_verified !== true) return null;
    if (identity.role === "super_admin" && isAllowlistedSuperAdmin(identity.email)) return identity;
    if (identity.role === "manager" && isAllowlistedManager(identity.email)) return identity;
    if (identity.role === "mentor" && isAllowlistedMentor(identity.email)) return identity;
    if (identity.role === "tutor" && isAllowlistedTutor(identity.email)) return identity;
    const profile = await getFirebaseProfile(identity.uid);
    if (profile && profile.role === identity.role && ["tutor", "mentor", "manager", "super_admin"].includes(identity.role)) {
      const status = String(profile.approvalStatus ?? identity.approvalStatus);
      if (["approved", "pending", "rejected", "suspended"].includes(status)) identity.approvalStatus = status as FirebaseIdentity["approvalStatus"];
    }
    return identity;
  } catch {
    return null;
  }
});

export function hasWorkspacePermission(identity: FirebaseIdentity, permission: string) {
  if (identity.role === "super_admin") return true;
  if (identity.role !== "manager" || identity.approvalStatus !== "approved") return false;
  if (!identity.permissions.length) return true;
  return identity.permissions.includes(permission);
}

export const getFirebaseProfile = cache(async (uid: string) => {
  if (!isFirebaseAdminConfigured() || !uid) return null;
  const { db } = getFirebaseAdmin();
  const snapshot = await db.collection("profiles").doc(uid).get();
  return snapshot.exists ? snapshot.data() ?? null : null;
});

export async function requireFirebaseIdentity() {
  const identity = await getFirebaseIdentity();
  if (!identity) return null;
  if (identity.approvalStatus !== "approved") return identity;
  return identity;
}
