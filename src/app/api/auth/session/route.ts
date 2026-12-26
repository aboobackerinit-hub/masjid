import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { ensureStudentId } from "@/lib/student-ids";
import { FIREBASE_SESSION_COOKIE, getIdentityFromClaims, isAllowlistedManager, isAllowlistedMentor, isAllowlistedSuperAdmin, isAllowlistedTutor } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

function safeNextPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/portal";
  return value;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  if (!isFirebaseAdminConfigured()) return NextResponse.json({ error: "Firebase server authentication is not configured." }, { status: 503 });
  let body: { idToken?: string; next?: string; turnstileToken?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid sign-in request." }, { status: 400 });
  }
  const turnstileOk = await verifyTurnstileToken(body.turnstileToken);
  if (!turnstileOk) return NextResponse.json({ error: "Security verification failed." }, { status: 400 });
  if (!body.idToken || body.idToken.length > 20000) return NextResponse.json({ error: "A Firebase sign-in token is required." }, { status: 400 });

  try {
    const { auth, db } = getFirebaseAdmin();
    const decoded = await auth.verifyIdToken(body.idToken, true);
    const identity = getIdentityFromClaims(decoded as Record<string, unknown>);
    if (identity.role === "unknown") return NextResponse.json({ error: "This account has no recognized academy role." }, { status: 403 });
    if (identity.role !== "student" && decoded.email_verified !== true) {
      return NextResponse.json({ error: "Verify the email address before accessing the staff workspace." }, { status: 403 });
    }
    const profileRef = db.collection("profiles").doc(identity.uid);
    const profile = await profileRef.get();
    if (!profile.exists) {
      await profileRef.create({
        uid: identity.uid,
        displayName: identity.displayName,
        email: identity.email,
        role: identity.role,
        approvalStatus: identity.approvalStatus,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } else if (identity.role === "super_admin" && isAllowlistedSuperAdmin(identity.email) && (profile.data()?.role !== "super_admin" || profile.data()?.approvalStatus !== "approved")) {
      await profileRef.set({ role: "super_admin", approvalStatus: "approved", updatedAt: new Date() }, { merge: true });
    } else if (identity.role === "manager" && isAllowlistedManager(identity.email) && (profile.data()?.role !== "manager" || profile.data()?.approvalStatus !== "approved")) {
      await profileRef.set({ role: "manager", approvalStatus: "approved", updatedAt: new Date() }, { merge: true });
    } else if (identity.role === "mentor" && isAllowlistedMentor(identity.email) && (profile.data()?.role !== "mentor" || profile.data()?.approvalStatus !== "approved")) {
      await profileRef.set({ role: "mentor", approvalStatus: "approved", updatedAt: new Date() }, { merge: true });
    } else if (identity.role === "tutor" && isAllowlistedTutor(identity.email) && (profile.data()?.role !== "tutor" || profile.data()?.approvalStatus !== "approved")) {
      await profileRef.set({ role: "tutor", approvalStatus: "approved", updatedAt: new Date() }, { merge: true });
    }
    if (identity.role === "student") {
      await ensureStudentId(identity.uid);
    }

    const expiresIn = 5 * 24 * 60 * 60 * 1000;
    const sessionCookie = await auth.createSessionCookie(body.idToken, { expiresIn });
    const destination = identity.role === "super_admin" && identity.approvalStatus === "approved"
      ? "/portal/admin"
      : identity.role === "manager" && identity.approvalStatus === "approved"
        ? "/portal/manager"
        : identity.role === "tutor" && identity.approvalStatus === "approved"
          ? "/portal/teaching"
          : identity.role === "mentor" && identity.approvalStatus === "approved"
            ? "/portal/mentoring"
            : safeNextPath(body.next);
    const response = NextResponse.json({ destination });
    response.cookies.set(FIREBASE_SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: expiresIn / 1000,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.json({ error: "The Firebase session could not be established. Sign in again." }, { status: 401 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(FIREBASE_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
