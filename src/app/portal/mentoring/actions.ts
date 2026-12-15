"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

async function requireApprovedMentor() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login?role=mentor&next=%2Fportal%2Fmentoring");
  if (identity.role !== "mentor" || identity.approvalStatus !== "approved") redirect("/portal");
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
  if (!student.exists || student.data()?.role !== "student" || student.data()?.mentorUid !== identity.uid) {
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
  if (!session.exists || session.data()?.mentorUid !== identity.uid || session.data()?.state !== "scheduled") redirect("/portal/mentoring?error=session");
  await sessionRef.update({ state, updatedAt: FieldValue.serverTimestamp() });
  revalidatePath("/portal/mentoring");
  redirect("/portal/mentoring?saved=update");
}
