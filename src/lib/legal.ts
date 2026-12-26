import "server-only";

import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

export type LegalPolicyDoc = {
  privacyText: string;
  privacyApprovedBy: string;
  termsText: string;
  termsApprovedBy: string;
  refundText: string;
  refundApprovedBy: string;
};

export type TutorAgreementConfig = {
  version: string;
  title: string;
  body: string;
  isActive: boolean;
  approvedBy: string;
};

export async function getPublicLegalSettings(): Promise<LegalPolicyDoc> {
  const empty: LegalPolicyDoc = {
    privacyText: "",
    privacyApprovedBy: "",
    termsText: "",
    termsApprovedBy: "",
    refundText: "",
    refundApprovedBy: "",
  };
  if (!isFirebaseAdminConfigured()) return empty;
  try {
    const { db } = getFirebaseAdmin();
    const doc = await db.collection("academySettings").doc("legal").get();
    if (!doc.exists) return empty;
    const d = doc.data() ?? {};
    return {
      privacyText: String(d.privacyText ?? "").trim(),
      privacyApprovedBy: String(d.privacyApprovedBy ?? "").trim(),
      termsText: String(d.termsText ?? "").trim(),
      termsApprovedBy: String(d.termsApprovedBy ?? "").trim(),
      refundText: String(d.refundText ?? "").trim(),
      refundApprovedBy: String(d.refundApprovedBy ?? "").trim(),
    };
  } catch {
    return empty;
  }
}

export async function getActiveTutorAgreement(): Promise<TutorAgreementConfig | null> {
  if (!isFirebaseAdminConfigured()) return null;
  try {
    const { db } = getFirebaseAdmin();
    const doc = await db.collection("academySettings").doc("tutorAgreement").get();
    if (!doc.exists) return null;
    const d = doc.data() ?? {};
    const body = String(d.body ?? "").trim();
    const version = String(d.version ?? "v1.0").trim();
    if (!body || !version || d.isActive !== true) return null;
    return {
      version,
      title: String(d.title ?? "Masjid Academy Tutor Engagement & Confidentiality Agreement").trim(),
      body,
      isActive: true,
      approvedBy: String(d.approvedBy ?? "").trim(),
    };
  } catch {
    return null;
  }
}

export async function getTutorAgreementConfigRaw(): Promise<TutorAgreementConfig> {
  const fallback: TutorAgreementConfig = {
    version: "v1.0",
    title: "Masjid Academy Tutor Agreement",
    body: "",
    isActive: false,
    approvedBy: "",
  };
  if (!isFirebaseAdminConfigured()) return fallback;
  try {
    const { db } = getFirebaseAdmin();
    const doc = await db.collection("academySettings").doc("tutorAgreement").get();
    if (!doc.exists) return fallback;
    const d = doc.data() ?? {};
    return {
      version: String(d.version ?? "v1.0").trim(),
      title: String(d.title ?? fallback.title).trim(),
      body: String(d.body ?? "").trim(),
      isActive: Boolean(d.isActive),
      approvedBy: String(d.approvedBy ?? "").trim(),
    };
  } catch {
    return fallback;
  }
}

export async function hasTutorAcceptedVersion(tutorUid: string, version: string): Promise<boolean> {
  if (!tutorUid || !version || !isFirebaseAdminConfigured()) return false;
  try {
    const { db } = getFirebaseAdmin();
    const safeVersion = version.replace(/[^A-Za-z0-9_.-]/g, "_");
    const doc = await db.collection("tutorAgreements").doc(`${tutorUid}_${safeVersion}`).get();
    return doc.exists && doc.data()?.status === "accepted";
  } catch {
    return false;
  }
}
