import { NextResponse, type NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

function buildSecureRoomName(courseId: string, tutorUid: string, groupId: string, meetingId: string) {
  const secret = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON?.slice(0, 64) || "masjid-academy-room-key";
  const sig = createHmac("sha256", secret)
    .update(`${courseId}:${tutorUid}:${groupId}:${meetingId}`)
    .digest("hex")
    .slice(0, 16);
  return `masjid-academy-${meetingId.slice(0, 8)}-${sig}`;
}

export async function GET(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.redirect(new URL("/portal", request.url));
  }
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  let liveClassId = String(request.nextUrl.searchParams.get("id") ?? "").trim();
  const queryCourseId = String(request.nextUrl.searchParams.get("courseId") ?? "").trim();
  const { db } = getFirebaseAdmin();

  if (!liveClassId && /^[A-Za-z0-9_-]{1,128}$/.test(queryCourseId)) {
    const existing = await db.collection("liveClasses").where("courseId", "==", queryCourseId).where("status", "==", "live").limit(1).get();
    if (!existing.empty) {
      liveClassId = existing.docs[0].id;
    } else {
      const courseDoc = await db.collection("courses").doc(queryCourseId).get();
      if (!courseDoc.exists) return NextResponse.redirect(new URL("/portal", request.url));
      const cData = courseDoc.data() ?? {};
      const tutorUid = String(cData.tutorUid ?? "");
      if (identity.role === "tutor" && tutorUid !== identity.uid) {
        return NextResponse.redirect(new URL("/portal/teaching", request.url));
      }
      const newRef = db.collection("liveClasses").doc();
      liveClassId = newRef.id;
      const roomName = buildSecureRoomName(queryCourseId, tutorUid, "default", liveClassId);
      const domain = (process.env.JITSI_DOMAIN || "meet.ffmuc.net").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
      await newRef.set({
        courseId: queryCourseId,
        courseTitle: String(cData.title ?? "Course"),
        tutorUid,
        tutorName: String(cData.instructorName ?? identity.displayName),
        mentorUid: cData.mentorUid ? String(cData.mentorUid) : null,
        title: `${String(cData.title ?? "Course")} — Live Class`,
        roomName,
        meetingUrl: `https://${domain}/${roomName}`,
        status: "live",
        startedByUid: identity.uid,
        startedAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(liveClassId)) {
    return NextResponse.redirect(new URL("/portal", request.url));
  }

  const liveRef = db.collection("liveClasses").doc(liveClassId);
  const liveSnap = await liveRef.get();
  if (!liveSnap.exists) {
    return NextResponse.redirect(new URL("/portal", request.url));
  }

  const data = liveSnap.data() ?? {};
  const courseId = data.courseId ? String(data.courseId) : "";
  const tutorUid = data.tutorUid ? String(data.tutorUid) : "";
  const groupId = data.groupId ? String(data.groupId) : "default";

  if (identity.role === "student") {
    if (courseId) {
      const enrollment = await db.collection("enrollments").doc(`${identity.uid}_${courseId}`).get();
      if (!enrollment.exists || enrollment.data()?.state !== "active") {
        return NextResponse.redirect(new URL("/portal", request.url));
      }
    }
  } else if (identity.role === "tutor") {
    if (tutorUid && tutorUid !== identity.uid) {
      return NextResponse.redirect(new URL("/portal/teaching", request.url));
    }
  } else if (!["mentor", "manager", "super_admin"].includes(identity.role)) {
    return NextResponse.redirect(new URL("/portal", request.url));
  }

  const domain = (process.env.JITSI_DOMAIN || "meet.ffmuc.net").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  let roomName = data.roomName ? String(data.roomName) : "";
  if (!roomName) {
    roomName = buildSecureRoomName(courseId, tutorUid, groupId, liveClassId);
    await liveRef.set({ roomName, meetingUrl: `https://${domain}/${roomName}` }, { merge: true });
  }

  return NextResponse.redirect(new URL(`/portal/classroom/${liveClassId}`, request.url));
}
