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
  const rawStudentUid = String(request.nextUrl.searchParams.get("studentUid") ?? "").trim();
  const rawGroupId = String(request.nextUrl.searchParams.get("groupId") ?? "").trim();
  const queryStudentUid = /^[A-Za-z0-9_-]{1,128}$/.test(rawStudentUid) ? rawStudentUid : "";
  const queryGroupId = /^[A-Za-z0-9_-]{1,64}$/.test(rawGroupId) ? rawGroupId : "";
  const { db } = getFirebaseAdmin();

  if (!liveClassId && /^[A-Za-z0-9_-]{1,128}$/.test(queryCourseId)) {
    const courseDoc = await db.collection("courses").doc(queryCourseId).get();
    if (!courseDoc.exists) return NextResponse.redirect(new URL("/portal", request.url));
    const cData = courseDoc.data() ?? {};
    const courseTutorUid = String(cData.tutorUid ?? "");
    let roomTutorUid = courseTutorUid;
    let roomTutorName = String(cData.instructorName ?? identity.displayName);
    let roomMentorUid: string | null = cData.mentorUid ? String(cData.mentorUid) : null;
    let targetStudentName = "";

    if (identity.role === "tutor") {
      if (queryStudentUid) {
        const [sDoc, eDoc] = await Promise.all([
          db.collection("profiles").doc(queryStudentUid).get(),
          db.collection("enrollments").doc(`${queryStudentUid}_${queryCourseId}`).get(),
        ]);
        const sTutorUid = String(sDoc.data()?.tutorUid ?? "");
        const canTeachStudent = sDoc.exists && sDoc.data()?.role === "student"
          && (sTutorUid === identity.uid || (!sTutorUid && courseTutorUid === identity.uid))
          && eDoc.exists && eDoc.data()?.state !== "expired";
        if (!canTeachStudent) {
          return NextResponse.redirect(new URL("/portal/teaching?error=live", request.url));
        }
        targetStudentName = String(sDoc.data()?.displayName ?? "Student");
      } else if (courseTutorUid !== identity.uid) {
        const assignedSnap = await db.collection("profiles").where("tutorUid", "==", identity.uid).limit(200).get();
        const assignedIds = assignedSnap.docs.filter((d) => d.data().role === "student").map((d) => d.id);
        const enrollmentDocs = await Promise.all(assignedIds.map((sId) => db.collection("enrollments").doc(`${sId}_${queryCourseId}`).get()));
        const teachesAnyStudent = enrollmentDocs.some((d) => d.exists && d.data()?.state !== "expired");
        if (!teachesAnyStudent) {
          return NextResponse.redirect(new URL("/portal/teaching?error=live", request.url));
        }
      }
      roomTutorUid = identity.uid;
      roomTutorName = identity.displayName;
      const tutorProfileSnap = await db.collection("profiles").doc(identity.uid).get();
      if (tutorProfileSnap.exists && tutorProfileSnap.data()?.mentorUid) {
        roomMentorUid = String(tutorProfileSnap.data()?.mentorUid);
      }
    } else if (identity.role === "student") {
      const [enrollmentDoc, studentProfile] = await Promise.all([
        db.collection("enrollments").doc(`${identity.uid}_${queryCourseId}`).get(),
        db.collection("profiles").doc(identity.uid).get(),
      ]);
      if (!enrollmentDoc.exists || enrollmentDoc.data()?.state !== "active") {
        return NextResponse.redirect(new URL("/portal", request.url));
      }
      roomTutorUid = String(studentProfile.data()?.tutorUid || courseTutorUid);
    } else if (!["mentor", "manager", "super_admin"].includes(identity.role)) {
      return NextResponse.redirect(new URL("/portal", request.url));
    }

    const existingSnap = await db.collection("liveClasses").where("courseId", "==", queryCourseId).where("status", "==", "live").limit(50).get();
    const matched = existingSnap.docs.find((doc) => {
      const d = doc.data();
      if (roomTutorUid && String(d.tutorUid ?? "") !== roomTutorUid) return false;
      if (queryStudentUid) return String(d.studentUid ?? "") === queryStudentUid;
      if (queryGroupId) return !d.studentUid && String(d.groupId ?? "") === queryGroupId;
      return !d.studentUid;
    });

    if (matched) {
      liveClassId = matched.id;
    } else {
      const newRef = db.collection("liveClasses").doc();
      liveClassId = newRef.id;
      const scopeGroupId = queryStudentUid ? `student_${queryStudentUid}` : (queryGroupId || "default");
      const roomName = buildSecureRoomName(queryCourseId, roomTutorUid || identity.uid, scopeGroupId, liveClassId);
      const domain = (process.env.JITSI_DOMAIN || "meet.ffmuc.net").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
      const courseTitle = String(cData.title ?? "Course");
      await newRef.set({
        courseId: queryCourseId,
        courseTitle,
        tutorUid: roomTutorUid,
        tutorName: roomTutorName,
        mentorUid: roomMentorUid,
        studentUid: queryStudentUid || null,
        studentName: targetStudentName || null,
        groupId: scopeGroupId,
        title: targetStudentName ? `${courseTitle} — ${targetStudentName}` : `${courseTitle} — Live Class`,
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
    let courseDefaultTutorUid = "";
    if (courseId) {
      const [enrollment, courseSnap] = await Promise.all([
        db.collection("enrollments").doc(`${identity.uid}_${courseId}`).get(),
        db.collection("courses").doc(courseId).get(),
      ]);
      if (!enrollment.exists || enrollment.data()?.state !== "active") {
        return NextResponse.redirect(new URL("/portal", request.url));
      }
      courseDefaultTutorUid = String(courseSnap.data()?.tutorUid ?? "");
    }
    if (data.studentUid && String(data.studentUid) !== identity.uid) {
      return NextResponse.redirect(new URL("/portal", request.url));
    }
    const studentProfile = await db.collection("profiles").doc(identity.uid).get();
    const effectiveTutorUid = String(studentProfile.data()?.tutorUid ?? "") || courseDefaultTutorUid;
    if (effectiveTutorUid && tutorUid && effectiveTutorUid !== tutorUid) {
      return NextResponse.redirect(new URL("/portal", request.url));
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
