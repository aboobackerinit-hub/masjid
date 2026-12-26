"use server";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

async function requireSuperAdmin() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");
  return identity;
}

export async function savePublicPoliciesAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const privacyText = String(formData.get("privacyText") ?? "").trim().slice(0, 20000);
  const privacyApprovedBy = String(formData.get("privacyApprovedBy") ?? "").trim().slice(0, 120);
  const termsText = String(formData.get("termsText") ?? "").trim().slice(0, 20000);
  const termsApprovedBy = String(formData.get("termsApprovedBy") ?? "").trim().slice(0, 120);
  const refundText = String(formData.get("refundText") ?? "").trim().slice(0, 20000);
  const refundApprovedBy = String(formData.get("refundApprovedBy") ?? "").trim().slice(0, 120);

  const { db } = getFirebaseAdmin();
  await db.collection("academySettings").doc("legal").set({
    privacyText,
    privacyApprovedBy,
    termsText,
    termsApprovedBy,
    refundText,
    refundApprovedBy,
    updatedBy: identity.uid,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "legal.policies_updated",
    targetId: "academySettings/legal",
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/privacy");
  revalidatePath("/terms");
  revalidatePath("/refund-policy");
  revalidatePath("/portal/admin/legal");
  redirect("/portal/admin/legal?saved=policies");
}

export async function saveTutorAgreementConfigAction(formData: FormData) {
  const identity = await requireSuperAdmin();
  const version = String(formData.get("version") ?? "v1.0").trim().slice(0, 32);
  const title = String(formData.get("title") ?? "Masjid Academy Tutor Agreement").trim().slice(0, 160);
  const body = String(formData.get("body") ?? "").trim().slice(0, 25000);
  const approvedBy = String(formData.get("approvedBy") ?? "").trim().slice(0, 120);
  const isActive = formData.get("isActive") === "on";

  if (!version || (isActive && body.length < 40)) {
    redirect("/portal/admin/legal?error=agreement");
  }

  const { db } = getFirebaseAdmin();
  await db.collection("academySettings").doc("tutorAgreement").set({
    version,
    title,
    body,
    approvedBy,
    isActive,
    updatedBy: identity.uid,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "legal.tutor_agreement_updated",
    targetId: version,
    isActive,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/admin/legal");
  revalidatePath("/portal/teaching");
  revalidatePath("/register");
  redirect("/portal/admin/legal?saved=agreement");
}
