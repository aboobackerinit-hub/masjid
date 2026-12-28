import { NextResponse, type NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { destroyPendingCvFromProfile } from "@/lib/applicant-cv";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getActiveTutorAgreement } from "@/lib/legal";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const runtime = "nodejs";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Firebase server authentication is not configured." }, { status: 503 });
  }

  let body: {
    idToken?: string;
    role?: string;
    fullName?: string;
    phone?: string;
    notes?: string;
    agreementVersion?: string | null;
    acceptedAgreement?: boolean;
    turnstileToken?: string;
    cvUrl?: string | null;
    cvPublicId?: string | null;
    cvResourceType?: string | null;
    cvFileName?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid application request." }, { status: 400 });
  }

  const turnstileOk = await verifyTurnstileToken(body.turnstileToken);
  if (!turnstileOk) {
    return NextResponse.json({ error: "Security verification failed. Refresh and try again." }, { status: 400 });
  }

  const role = String(body.role ?? "").trim();
  const idToken = String(body.idToken ?? "");
  const fullName = String(body.fullName ?? "").trim().slice(0, 100);
  const phone = String(body.phone ?? "").trim().slice(0, 30);
  const notes = String(body.notes ?? "").trim().slice(0, 1000);

  if (!idToken || idToken.length > 20000 || !["tutor", "mentor"].includes(role)) {
    return NextResponse.json({ error: "Invalid role or token." }, { status: 400 });
  }

  const activeAgreement = role === "tutor" ? await getActiveTutorAgreement() : null;
  if (role === "tutor" && activeAgreement && !body.acceptedAgreement) {
    return NextResponse.json({ error: "Please accept the active Masjid Academy Tutor Agreement." }, { status: 400 });
  }

  try {
    const { auth, db } = getFirebaseAdmin();
    const decoded = await auth.verifyIdToken(idToken, true);
    const uid = decoded.uid;
    const email = typeof decoded.email === "string" ? decoded.email.toLowerCase() : null;
    if (!email) {
      return NextResponse.json({ error: "Account email is required." }, { status: 400 });
    }

    const profileRef = db.collection("profiles").doc(uid);
    const existing = await profileRef.get();
    if (existing.exists) {
      const existingRole = String(existing.data()?.role ?? "");
      const existingStatus = String(existing.data()?.approvalStatus ?? "");
      if (["super_admin", "manager"].includes(existingRole) || (["tutor", "mentor"].includes(existingRole) && existingStatus === "approved")) {
        if (body.cvPublicId) {
          await destroyPendingCvFromProfile({ cvPublicId: body.cvPublicId, cvResourceType: body.cvResourceType });
        }
        return NextResponse.json({ error: "This account already holds an approved staff role." }, { status: 409 });
      }
    }

    const cvUrlRaw = String(body.cvUrl ?? "").trim().slice(0, 1000);
    const cvPublicIdRaw = String(body.cvPublicId ?? "").trim().slice(0, 300);
    const cvResourceTypeRaw = body.cvResourceType === "raw" ? "raw" : null;
    const cvFileNameRaw = String(body.cvFileName ?? "").trim().slice(0, 140);
    const hasValidCv = Boolean(
      cvUrlRaw
      && /^https:\/\/res\.cloudinary\.com\//i.test(cvUrlRaw)
      && cvPublicIdRaw.startsWith("masjid-academy/cv-pending/"),
    );

    const existingData = existing.exists ? existing.data() : undefined;
    if (hasValidCv && existingData?.cvPublicId && String(existingData.cvPublicId) !== cvPublicIdRaw) {
      await destroyPendingCvFromProfile(existingData);
    }

    const user = await auth.getUser(uid);
    const displayName = fullName || user.displayName || email.split("@")[0];
    await auth.setCustomUserClaims(uid, {
      ...(user.customClaims ?? {}),
      role,
      approvalStatus: "pending",
      permissions: [],
    });

    await profileRef.set({
      uid,
      displayName,
      email,
      role,
      approvalStatus: "pending",
      phone: phone || null,
      applicationNotes: notes || null,
      ...(hasValidCv ? {
        cvUrl: cvUrlRaw,
        cvPublicId: cvPublicIdRaw,
        cvResourceType: cvResourceTypeRaw ?? "raw",
        cvFileName: cvFileNameRaw || "applicant-cv.pdf",
      } : {}),
      permissions: [],
      createdAt: existing.exists ? (existing.data()?.createdAt ?? FieldValue.serverTimestamp()) : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    await auth.revokeRefreshTokens(uid);
    if (role === "tutor" && activeAgreement && body.acceptedAgreement) {
      const safeVer = activeAgreement.version.replace(/[^A-Za-z0-9_.-]/g, "_");
      await db.collection("tutorAgreements").doc(`${uid}_${safeVer}`).set({
        tutorUid: uid,
        tutorName: displayName,
        agreementVersion: activeAgreement.version,
        status: "accepted",
        acceptedAt: FieldValue.serverTimestamp(),
      });
    }
    return NextResponse.json({ ok: true, role, approvalStatus: "pending" });
  } catch {
    return NextResponse.json({ error: "Could not submit staff application." }, { status: 401 });
  }
}
