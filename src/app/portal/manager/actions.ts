"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission, type FirebaseIdentity } from "@/lib/firebase/server-auth";

type Permission = "courses.manage" | "enrollments.manage" | "applications.manage" | "payments.refund" | "announcements.manage";

async function requireWorkspaceAccess(permission: Permission): Promise<FirebaseIdentity> {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved" || !["manager", "super_admin"].includes(identity.role)) redirect("/portal");
  if (!hasWorkspacePermission(identity, permission)) redirect("/portal/manager?access=restricted");
  return identity;
}

function bounded(formData: FormData, name: string, max: number, required = false) {
  const value = String(formData.get(name) ?? "").trim();
  if ((required && !value) || value.length > max) throw new Error("invalid");
  return value;
}

function makeSlug(value: string) {
  const base = value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 72) || "course";
  return base + "-" + randomUUID().slice(0, 8);
}

function revalidateLearningPages() {
  revalidatePath("/");
  revalidatePath("/courses");
  revalidatePath("/portal");
  revalidatePath("/portal/manager");
}

export async function saveManagerCourseAction(formData: FormData) {
  const courseId = String(formData.get("courseId") ?? "");
  try {
    const identity = await requireWorkspaceAccess("courses.manage");
    const { db } = getFirebaseAdmin();
    const title = bounded(formData, "title", 120, true);
    const subtitle = bounded(formData, "subtitle", 160);
    const summary = bounded(formData, "summary", 280);
    const description = bounded(formData, "description", 8000);
    const instructorName = bounded(formData, "instructorName", 100) || identity.displayName;
    const scheduleAccess = bounded(formData, "scheduleAccess", 180);
    const couponBadge = bounded(formData, "couponBadge", 60);
    const thumbnail = bounded(formData, "thumbnailUrl", 1000);
    if (thumbnail && !/^https:\/\//i.test(thumbnail)) throw new Error("invalid");
    const pricingType = String(formData.get("pricingType") ?? "free");
    const rawPrice = String(formData.get("priceInr") ?? "0");
    const priceInr = Number(rawPrice);
    if (!['free', 'paid'].includes(pricingType) || !Number.isFinite(priceInr) || priceInr < 0 || priceInr > 1000000 || !/^\d+(\.\d{1,2})?$/.test(rawPrice)) throw new Error("invalid");
    if ((pricingType === "free" && priceInr !== 0) || (pricingType === "paid" && priceInr <= 0)) throw new Error("invalid");
    const rawDays = String(formData.get("durationDays") ?? "").trim();
    const accessDurationDays = rawDays ? Number(rawDays) : null;
    if (accessDurationDays !== null && (!Number.isInteger(accessDurationDays) || accessDurationDays < 1 || accessDurationDays > 3650)) throw new Error("invalid");
    const categoryId = String(formData.get("categoryId") ?? "") || null;
    let categoryName = "";
    if (categoryId) {
      const category = await db.collection("categories").doc(categoryId).get();
      if (!category.exists) throw new Error("invalid");
      categoryName = String(category.data()?.name ?? "");
    }
    const level = bounded(formData, "level", 40) || "All levels";
    const language = bounded(formData, "language", 60) || "English";
    const isPublished = formData.get("isPublished") === "on";
    const payload = {
      title, subtitle, summary, description, instructorName, scheduleAccess,
      couponBadge: couponBadge || null, thumbnailUrl: thumbnail || null, categoryId, categoryName,
      level, language, priceInr, accessDurationDays,
      showOnHomepage: formData.get("showOnHomepage") === "on",
      state: isPublished ? "published" : "draft",
      publishedAt: isPublished ? Timestamp.now() : null,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (courseId) {
      await db.collection("courses").doc(courseId).update(payload);
    } else {
      const ref = db.collection("courses").doc();
      await ref.create({ ...payload, slug: makeSlug(title), tutorUid: identity.uid, createdAt: FieldValue.serverTimestamp() });
    }
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=courses&error=course");
  }
  redirect("/portal/manager?tab=courses&saved=course");
}

export async function archiveManagerCourseAction(formData: FormData) {
  const courseId = String(formData.get("courseId") ?? "");
  if (!courseId) redirect("/portal/manager?tab=courses&error=course");
  await requireWorkspaceAccess("courses.manage");
  const { db } = getFirebaseAdmin();
  try {
    await db.collection("courses").doc(courseId).update({ state: "archived", showOnHomepage: false, updatedAt: FieldValue.serverTimestamp() });
  } catch {
    redirect("/portal/manager?tab=courses&error=course");
  }
  revalidateLearningPages();
  redirect("/portal/manager?tab=courses&saved=archived");
}

export async function setEnrollmentStateAction(formData: FormData) {
  const enrollmentId = String(formData.get("enrollmentId") ?? "");
  const state = String(formData.get("state") ?? "");
  if (!enrollmentId || !["active", "completed", "expired"].includes(state)) redirect("/portal/manager?tab=enrollments&error=enrollment");
  const identity = await requireWorkspaceAccess("enrollments.manage");
  const { db } = getFirebaseAdmin();
  const ref = db.collection("enrollments").doc(enrollmentId);
  try {
    await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(ref);
      if (!doc.exists) throw new Error("missing");
      transaction.update(ref, { state, completedAt: state === "completed" ? Timestamp.now() : null, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "enrollment.updated", targetId: enrollmentId, state, createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch {
    redirect("/portal/manager?tab=enrollments&error=enrollment");
  }
  revalidatePath("/portal/manager");
  revalidatePath("/portal");
  redirect("/portal/manager?tab=enrollments&saved=enrollment");
}

export async function assignMentorAction(formData: FormData) {
  const studentUid = String(formData.get("studentUid") ?? "");
  const mentorUid = String(formData.get("mentorUid") ?? "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) || (mentorUid && !/^[A-Za-z0-9_-]{1,128}$/.test(mentorUid))) {
    redirect("/portal/manager?tab=enrollments&error=mentor");
  }
  const identity = await requireWorkspaceAccess("enrollments.manage");
  const { db } = getFirebaseAdmin();
  const studentRef = db.collection("profiles").doc(studentUid);
  try {
    await db.runTransaction(async (transaction) => {
      const student = await transaction.get(studentRef);
      if (!student.exists || student.data()?.role !== "student") throw new Error("not a student");
      if (mentorUid) {
        const mentor = await transaction.get(db.collection("profiles").doc(mentorUid));
        if (!mentor.exists || mentor.data()?.role !== "mentor" || mentor.data()?.approvalStatus !== "approved") throw new Error("mentor is not approved");
      }
      transaction.update(studentRef, {
        mentorUid: mentorUid || null,
        mentorAssignedAt: mentorUid ? FieldValue.serverTimestamp() : null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "mentor.assignment_changed", targetId: studentUid,
        mentorUid: mentorUid || null, createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch {
    redirect("/portal/manager?tab=enrollments&error=mentor");
  }
  revalidatePath("/portal/manager");
  revalidatePath("/portal/mentoring");
  redirect("/portal/manager?tab=enrollments&saved=mentor");
}

export async function reviewApplicationAction(formData: FormData) {
  const targetUser = String(formData.get("targetUser") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!targetUser || !["approve", "reject"].includes(decision)) redirect("/portal/manager?tab=applications&error=application");
  const identity = await requireWorkspaceAccess("applications.manage");
  const { db, auth } = getFirebaseAdmin();
  try {
    const ref = db.collection("profiles").doc(targetUser);
    const status = decision === "approve" ? "approved" : "rejected";
    await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      const role = snap.data()?.role;
      if (!snap.exists || !["tutor", "mentor"].includes(role) || snap.data()?.approvalStatus !== "pending") throw new Error("not pending");
      transaction.update(ref, { approvalStatus: status, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "application.reviewed", targetId: targetUser, decision, createdAt: FieldValue.serverTimestamp(),
      });
    });
    const target = await auth.getUser(targetUser);
    const claims = target.customClaims ?? {};
    await auth.setCustomUserClaims(targetUser, { ...claims, role: String((await ref.get()).data()?.role), approvalStatus: status });
  } catch {
    redirect("/portal/manager?tab=applications&error=application");
  }
  revalidatePath("/portal/manager");
  redirect("/portal/manager?tab=applications&saved=" + decision);
}

export async function reviewRefundAction(formData: FormData) {
  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!requestId || !["approve", "reject", "review"].includes(decision)) redirect("/portal/manager?tab=payments&error=refund");
  const identity = await requireWorkspaceAccess("payments.refund");
  const { db } = getFirebaseAdmin();
  try {
    const ref = db.collection("refundRequests").doc(requestId);
    await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      if (!snap.exists || !["pending", "reviewing"].includes(String(snap.data()?.status))) throw new Error("not reviewable");
      transaction.update(ref, {
        status: decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "reviewing",
        reviewedBy: identity.uid, reviewedAt: Timestamp.now(), updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "refund.reviewed", targetId: requestId, decision, createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch {
    redirect("/portal/manager?tab=payments&error=refund");
  }
  revalidatePath("/portal/manager");
  redirect("/portal/manager?tab=payments&saved=refund");
}

export async function createAnnouncementAction(formData: FormData) {
  try {
    const identity = await requireWorkspaceAccess("announcements.manage");
    const { db } = getFirebaseAdmin();
    const title = bounded(formData, "title", 140, true);
    const body = bounded(formData, "body", 3000, true);
    const kind = String(formData.get("kind") ?? "announcement");
    if (!["announcement", "live_class"].includes(kind)) throw new Error("invalid");
    const startsAtText = bounded(formData, "startsAt", 40);
    const startsAt = startsAtText ? new Date(startsAtText) : null;
    if (startsAtText && Number.isNaN(startsAt?.getTime())) throw new Error("invalid");
    if (kind === "live_class" && !startsAt) throw new Error("invalid");
    const meetingUrl = bounded(formData, "meetingUrl", 1000);
    if (meetingUrl && !/^https:\/\//i.test(meetingUrl)) throw new Error("invalid");
    await db.collection("announcements").add({
      title, body, kind, startsAt: startsAt ? Timestamp.fromDate(startsAt) : null,
      meetingUrl: meetingUrl || null, isPublished: formData.get("isPublished") === "on",
      createdBy: identity.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=announcements&error=announcement");
  }
  redirect("/portal/manager?tab=announcements&saved=announcement");
}

export async function setAnnouncementPublishedAction(formData: FormData) {
  const announcementId = String(formData.get("announcementId") ?? "");
  const isPublished = formData.get("isPublished") === "true";
  if (!announcementId) redirect("/portal/manager?tab=announcements&error=announcement");
  await requireWorkspaceAccess("announcements.manage");
  const { db } = getFirebaseAdmin();
  try {
    await db.collection("announcements").doc(announcementId).update({ isPublished, updatedAt: FieldValue.serverTimestamp() });
  } catch {
    redirect("/portal/manager?tab=announcements&error=announcement");
  }
  revalidateLearningPages();
  redirect("/portal/manager?tab=announcements&saved=announcement");
}
