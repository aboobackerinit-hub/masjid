"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

async function requireApprovedMentor() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login?role=mentor&next=%2Fportal%2Fmentoring");
  if (!["mentor", "super_admin"].includes(identity.role) || identity.approvalStatus !== "approved") redirect("/portal");
  return identity;
}

export async function createMentorSessionAction(formData: FormData) {
  const identity = await requireApprovedMentor();
  const studentUid = String(formData.get("studentUid") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const startsAtValue = String(formData.get("startsAt") ?? "").trim();
  const meetingUrl = String(formData.get("meetingUrl") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) || title.length < 3 || title.length > 120 || notes.length > 2000 ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startsAtValue) || (meetingUrl && !/^https:\/\//i.test(meetingUrl))) {
    redirect("/portal/mentoring?error=session");
  }
  const startsAt = new Date(startsAtValue + ":00+05:30");
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now() - 60_000) redirect("/portal/mentoring?error=session");

  const { db } = getFirebaseAdmin();
  const student = await db.collection("profiles").doc(studentUid).get();
  if (!student.exists || student.data()?.role !== "student" || (identity.role !== "super_admin" && student.data()?.mentorUid !== identity.uid)) {
    redirect("/portal/mentoring?error=student");
  }
  await db.collection("mentorSessions").add({
    mentorUid: identity.uid,
    studentUid,
    title,
    startsAt: Timestamp.fromDate(startsAt),
    meetingUrl: meetingUrl || null,
    notes,
    state: "scheduled",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal/mentoring");
  redirect("/portal/mentoring?saved=session");
}

export async function updateMentorSessionAction(formData: FormData) {
  const identity = await requireApprovedMentor();
  const sessionId = String(formData.get("sessionId") ?? "");
  const state = String(formData.get("state") ?? "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(sessionId) || !["completed", "cancelled"].includes(state)) redirect("/portal/mentoring?error=session");
  const { db } = getFirebaseAdmin();
  const sessionRef = db.collection("mentorSessions").doc(sessionId);
  const session = await sessionRef.get();
  if (!session.exists || (identity.role !== "super_admin" && session.data()?.mentorUid !== identity.uid) || session.data()?.state !== "scheduled") redirect("/portal/mentoring?error=session");
  await sessionRef.update({ state, updatedAt: FieldValue.serverTimestamp() });
  revalidatePath("/portal/mentoring");
  redirect("/portal/mentoring?saved=update");
}

async function mentorCanControlCourseOrTutor(db: FirebaseFirestore.Firestore, mentorUid: string, tutorUid?: string | null, courseId?: string | null) {
  if (tutorUid) {
    const tutor = await db.collection("profiles").doc(tutorUid).get();
    if (tutor.exists && tutor.data()?.mentorUid === mentorUid) return true;
  }
  if (courseId) {
    const course = await db.collection("courses").doc(courseId).get();
    if (course.exists && course.data()?.mentorUid === mentorUid) return true;
  }
  return false;
}

export async function controlTutorLiveClassAction(formData: FormData) {
  const identity = await requireApprovedMentor();
  const liveClassId = String(formData.get("liveClassId") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const mentorNote = String(formData.get("mentorNote") ?? "").trim().slice(0, 500);
  const meetingUrl = String(formData.get("meetingUrl") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(liveClassId) || !["pause", "resume", "end", "update"].includes(decision)) {
    redirect("/portal/mentoring?error=live");
  }
  if (meetingUrl && !/^https:\/\//i.test(meetingUrl)) redirect("/portal/mentoring?error=live");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("liveClasses").doc(liveClassId);
  const doc = await ref.get();
  if (!doc.exists) redirect("/portal/mentoring?error=live");
  const data = doc.data() ?? {};

  const allowed = identity.role === "super_admin"
    || data.mentorUid === identity.uid
    || await mentorCanControlCourseOrTutor(db, identity.uid, data.tutorUid ? String(data.tutorUid) : null, data.courseId ? String(data.courseId) : null);
  if (!allowed) redirect("/portal/mentoring?error=live");

  const updates: Record<string, unknown> = {
    controlledByUid: identity.uid,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (decision === "pause") updates.status = "paused_by_mentor";
  if (decision === "resume") updates.status = "live";
  if (decision === "end") {
    updates.status = "ended";
    updates.endedAt = FieldValue.serverTimestamp();
  }
  if (mentorNote) updates.mentorNote = mentorNote;
  if (meetingUrl) updates.meetingUrl = meetingUrl;

  await ref.update(updates);
  revalidatePath("/portal/mentoring");
  revalidatePath("/portal/teaching");
  revalidatePath("/portal");
  redirect("/portal/mentoring?saved=live");
}

export async function startMentorTutorLiveClassAction(formData: FormData) {
  const identity = await requireApprovedMentor();
  const courseId = String(formData.get("courseId") ?? "").trim();
  const titleInput = String(formData.get("title") ?? "").trim().slice(0, 140);
  const customUrl = String(formData.get("meetingUrl") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId) || (customUrl && !/^https:\/\//i.test(customUrl))) {
    redirect("/portal/mentoring?error=live");
  }
  const { db } = getFirebaseAdmin();
  const courseDoc = await db.collection("courses").doc(courseId).get();
  if (!courseDoc.exists) redirect("/portal/mentoring?error=live");
  const course = courseDoc.data() ?? {};
  const tutorUid = String(course.tutorUid ?? "");
  const allowed = identity.role === "super_admin"
    || course.mentorUid === identity.uid
    || await mentorCanControlCourseOrTutor(db, identity.uid, tutorUid, courseId);
  if (!allowed) redirect("/portal/mentoring?error=live");

  const courseTitle = String(course.title ?? "Live Class");
  const jitsiDomain = (process.env.JITSI_DOMAIN || "meet.ffmuc.net").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  const meetingUrl = customUrl || `https://${jitsiDomain}/masjid-academy-${courseId.slice(0, 10)}-${randomUUID().slice(0, 6)}`;
  await db.collection("liveClasses").add({
    courseId,
    courseTitle,
    tutorUid,
    tutorName: String(course.instructorName ?? "Tutor"),
    mentorUid: identity.uid,
    title: titleInput || `${courseTitle} — Mentor & Tutor Live Class`,
    meetingUrl,
    status: "live",
    mentorNote: "Opened by mentor",
    startedByUid: identity.uid,
    startedAt: FieldValue.serverTimestamp(),
    endedAt: null,
    updatedAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal/mentoring");
  revalidatePath("/portal/teaching");
  revalidatePath("/portal");
  redirect("/portal/mentoring?saved=live");
}
