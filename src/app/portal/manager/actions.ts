"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CLEAR_PENDING_CV_FIELDS, destroyPendingCvFromProfile } from "@/lib/applicant-cv";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission, type FirebaseIdentity } from "@/lib/firebase/server-auth";
import { invalidateAcademyCatalogCache } from "@/lib/courses";
import { createNotification } from "@/lib/notifications";
import { ensureTutorMatId } from "@/lib/student-ids";
import { formatStoredWhatsappNumber, normalizeWhatsappDigits } from "@/lib/whatsapp";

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
  invalidateAcademyCatalogCache();
  revalidatePath("/");
  revalidatePath("/courses");
  revalidatePath("/study-materials");
  revalidatePath("/portal");
  revalidatePath("/portal/manager");
  revalidatePath("/portal/teaching");
  revalidatePath("/portal/mentoring");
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
    let instructorName = bounded(formData, "instructorName", 100);
    const tutorUidRaw = String(formData.get("tutorUid") ?? "").trim();
    const mentorUidRaw = String(formData.get("mentorUid") ?? "").trim();
    let tutorUid = identity.uid;
    if (tutorUidRaw) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(tutorUidRaw)) throw new Error("invalid");
      const tutorDoc = await db.collection("profiles").doc(tutorUidRaw).get();
      if (!tutorDoc.exists || !["tutor", "manager", "super_admin"].includes(String(tutorDoc.data()?.role))) throw new Error("invalid");
      tutorUid = tutorUidRaw;
      if (!instructorName) instructorName = String(tutorDoc.data()?.displayName ?? "");
    }
    if (!instructorName) instructorName = identity.displayName;
    let mentorUid: string | null = null;
    if (mentorUidRaw) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(mentorUidRaw)) throw new Error("invalid");
      const mentorDoc = await db.collection("profiles").doc(mentorUidRaw).get();
      if (!mentorDoc.exists || mentorDoc.data()?.role !== "mentor") throw new Error("invalid");
      mentorUid = mentorUidRaw;
    }
    const scheduleAccess = bounded(formData, "scheduleAccess", 180);
    const couponBadge = bounded(formData, "couponBadge", 60);
    const thumbnail = bounded(formData, "thumbnailUrl", 1000);
    if (thumbnail && !/^https:\/\//i.test(thumbnail)) throw new Error("invalid");
    const introVideoUrl = bounded(formData, "introVideoUrl", 1000);
    if (introVideoUrl && !/^https:\/\//i.test(introVideoUrl)) throw new Error("invalid");
    const syllabusPdfUrl = bounded(formData, "syllabusPdfUrl", 1000);
    if (syllabusPdfUrl && !/^https:\/\//i.test(syllabusPdfUrl)) throw new Error("invalid");
    const syllabusAudioUrl = bounded(formData, "syllabusAudioUrl", 1000);
    if (syllabusAudioUrl && !/^https:\/\//i.test(syllabusAudioUrl)) throw new Error("invalid");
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
    let pricingTiers: { label: string; priceAed?: string; priceUsd?: string; priceInr?: string }[] = [];
    const rawTiers = String(formData.get("pricingTiersJson") ?? "").trim();
    if (rawTiers) {
      const parsed = JSON.parse(rawTiers);
      if (Array.isArray(parsed)) {
        pricingTiers = parsed
          .slice(0, 25)
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item) => ({
            label: String(item.label ?? "").trim().slice(0, 80),
            ...(String(item.priceAed ?? "").trim() ? { priceAed: String(item.priceAed).trim().slice(0, 24) } : {}),
            ...(String(item.priceUsd ?? "").trim() ? { priceUsd: String(item.priceUsd).trim().slice(0, 24) } : {}),
            ...(String(item.priceInr ?? "").trim() ? { priceInr: String(item.priceInr).trim().slice(0, 24) } : {}),
          }))
          .filter((item) => item.label.length > 0);
      }
    }
    let kithaabBooks: { id: string; title: string; pdfUrl: string; audioUrl?: string | null }[] = [];
    const rawBooks = String(formData.get("kithaabBooksJson") ?? "").trim();
    if (rawBooks) {
      const parsedBooks = JSON.parse(rawBooks);
      if (Array.isArray(parsedBooks)) {
        kithaabBooks = parsedBooks
          .slice(0, 25)
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item, idx) => {
            const pdfUrl = String(item.pdfUrl ?? "").trim().slice(0, 1000);
            const audioUrl = String(item.audioUrl ?? "").trim().slice(0, 1000);
            const title = String(item.title ?? "").trim().slice(0, 140) || `Kithaab ${idx + 1}`;
            const rawId = String(item.id ?? "").trim();
            const id = /^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : `kb_${idx}_${randomUUID().slice(0, 6)}`;
            return {
              id,
              title,
              pdfUrl,
              audioUrl: audioUrl && /^https:\/\//i.test(audioUrl) ? audioUrl : null,
            };
          })
          .filter((item) => /^https:\/\//i.test(item.pdfUrl));
      }
    }
    const payload = {
      title, subtitle, summary, description, instructorName, scheduleAccess,
      tutorUid, mentorUid,
      introVideoUrl: introVideoUrl || null,
      syllabusPdfUrl: syllabusPdfUrl || null,
      syllabusAudioUrl: syllabusAudioUrl || null,
      kithaabBooks,
      couponBadge: couponBadge || null, thumbnailUrl: thumbnail || null, categoryId, categoryName,
      level, language, priceInr, pricingTiers, accessDurationDays,
      showOnHomepage: formData.get("showOnHomepage") === "on",
      state: isPublished ? "published" : "draft",
      publishedAt: isPublished ? Timestamp.now() : null,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (courseId) {
      await db.collection("courses").doc(courseId).update(payload);
    } else {
      const ref = db.collection("courses").doc();
      await ref.create({ ...payload, slug: makeSlug(title), createdAt: FieldValue.serverTimestamp() });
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
    let reviewedRole = "";
    let pendingProfileData: Record<string, unknown> | undefined;
    await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      const snapData = snap.data();
      const role = snapData?.role;
      if (!snap.exists || !["tutor", "mentor"].includes(role) || snapData?.approvalStatus !== "pending") throw new Error("not pending");
      reviewedRole = String(role);
      pendingProfileData = snapData;
      transaction.update(ref, {
        approvalStatus: status,
        ...CLEAR_PENDING_CV_FIELDS,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "application.reviewed", targetId: targetUser, decision, createdAt: FieldValue.serverTimestamp(),
      });
    });
    const [target] = await Promise.all([
      auth.getUser(targetUser),
      destroyPendingCvFromProfile(pendingProfileData),
    ]);
    const claims = target.customClaims ?? {};
    await auth.setCustomUserClaims(targetUser, { ...claims, role: reviewedRole, approvalStatus: status });
    if (decision === "approve" && reviewedRole === "tutor") {
      await ensureTutorMatId(targetUser);
    }
  } catch {
    redirect("/portal/manager?tab=applications&error=application");
  }
  revalidatePath("/portal/manager");
  revalidatePath("/portal/admin");
  revalidatePath("/portal/teaching");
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

export async function addManagerLessonAction(formData: FormData) {
  try {
    await requireWorkspaceAccess("courses.manage");
    const courseId = String(formData.get("courseId") ?? "").trim();
    const moduleId = String(formData.get("moduleId") ?? "").trim();
    const moduleTitle = bounded(formData, "moduleTitle", 120);
    const lessonTitle = bounded(formData, "lessonTitle", 150, true);
    const lessonSummary = bounded(formData, "lessonSummary", 2000);
    const videoUrl = bounded(formData, "videoUrl", 1000);
    const pdfUrl = bounded(formData, "pdfUrl", 1000);
    const audioUrl = bounded(formData, "audioUrl", 1000);
    const isPreview = formData.get("isPreview") === "on";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId) || lessonTitle.length < 2) throw new Error("invalid");
    if (!moduleId && moduleTitle.length < 2) throw new Error("invalid");
    if (videoUrl && !/^https:\/\//i.test(videoUrl)) throw new Error("invalid");
    if (pdfUrl && !/^https:\/\//i.test(pdfUrl)) throw new Error("invalid");
    if (audioUrl && !/^https:\/\//i.test(audioUrl)) throw new Error("invalid");

    const { db } = getFirebaseAdmin();
    const courseRef = db.collection("courses").doc(courseId);
    const courseSnap = await courseRef.get();
    if (!courseSnap.exists) throw new Error("missing");

    let moduleRef;
    if (moduleId) {
      moduleRef = courseRef.collection("modules").doc(moduleId);
      if (!(await moduleRef.get()).exists) throw new Error("missing-module");
    } else {
      const existing = await courseRef.collection("modules").get();
      moduleRef = courseRef.collection("modules").doc();
      await moduleRef.create({ title: moduleTitle, description: "", sortOrder: existing.size, createdAt: FieldValue.serverTimestamp() });
    }
    const lessons = await moduleRef.collection("lessons").get();
    await moduleRef.collection("lessons").add({
      title: lessonTitle,
      summary: lessonSummary,
      videoUrl: videoUrl || null,
      pdfUrl: pdfUrl || null,
      audioUrl: audioUrl || null,
      isPreview,
      sortOrder: lessons.size,
      createdAt: FieldValue.serverTimestamp(),
    });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=courses&error=lesson");
  }
  redirect("/portal/manager?tab=courses&saved=lesson");
}

export async function deleteManagerLessonAction(formData: FormData) {
  try {
    await requireWorkspaceAccess("courses.manage");
    const courseId = String(formData.get("courseId") ?? "").trim();
    const moduleId = String(formData.get("moduleId") ?? "").trim();
    const lessonId = String(formData.get("lessonId") ?? "").trim();
    if (![courseId, moduleId, lessonId].every((v) => /^[A-Za-z0-9_-]{1,128}$/.test(v))) throw new Error("invalid");
    const { db } = getFirebaseAdmin();
    await db.collection("courses").doc(courseId).collection("modules").doc(moduleId).collection("lessons").doc(lessonId).delete();
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=courses&error=lesson");
  }
  redirect("/portal/manager?tab=courses&saved=lesson");
}

export async function saveStudyMaterialAction(formData: FormData) {
  try {
    const identity = await requireWorkspaceAccess("courses.manage");
    const title = bounded(formData, "title", 140, true);
    const description = bounded(formData, "description", 2000);
    const kind = String(formData.get("kind") ?? "pdf");
    if (!["pdf", "video", "notes"].includes(kind)) throw new Error("invalid");
    const pdfUrl = bounded(formData, "pdfUrl", 1000);
    const videoUrl = bounded(formData, "videoUrl", 1000);
    const audioUrl = bounded(formData, "audioUrl", 1000);
    const author = bounded(formData, "author", 120);
    const language = bounded(formData, "language", 60);
    const allowDownload = formData.get("allowDownload") !== "off" && formData.get("blockDownload") !== "on";
    if (pdfUrl && !/^https:\/\//i.test(pdfUrl)) throw new Error("invalid");
    if (videoUrl && !/^https:\/\//i.test(videoUrl)) throw new Error("invalid");
    if (audioUrl && !/^https:\/\//i.test(audioUrl)) throw new Error("invalid");
    if (!pdfUrl && !videoUrl) throw new Error("invalid");

    const { db } = getFirebaseAdmin();
    const categoryId = String(formData.get("categoryId") ?? "").trim() || null;
    let categoryName = "";
    if (categoryId) {
      const cat = await db.collection("categories").doc(categoryId).get();
      if (cat.exists) categoryName = String(cat.data()?.name ?? "");
    }
    const courseId = String(formData.get("courseId") ?? "").trim() || null;
    let courseTitle = "";
    if (courseId) {
      const course = await db.collection("courses").doc(courseId).get();
      if (course.exists) courseTitle = String(course.data()?.title ?? "");
    }

    await db.collection("studyMaterials").add({
      title,
      description,
      kind,
      categoryId,
      categoryName,
      courseId,
      courseTitle,
      pdfUrl: pdfUrl || null,
      videoUrl: videoUrl || null,
      audioUrl: audioUrl || null,
      author: author || null,
      language: language || null,
      allowDownload,
      isPublished: formData.get("isPublished") === "on",
      createdBy: identity.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=materials&error=material");
  }
  redirect("/portal/manager?tab=materials&saved=material");
}

export async function setStudyMaterialPublishedAction(formData: FormData) {
  try {
    await requireWorkspaceAccess("courses.manage");
    const materialId = String(formData.get("materialId") ?? "").trim();
    const isPublished = formData.get("isPublished") === "true";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(materialId)) throw new Error("invalid");
    const { db } = getFirebaseAdmin();
    await db.collection("studyMaterials").doc(materialId).update({ isPublished, updatedAt: FieldValue.serverTimestamp() });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=materials&error=material");
  }
  redirect("/portal/manager?tab=materials&saved=material");
}

export async function deleteStudyMaterialAction(formData: FormData) {
  try {
    await requireWorkspaceAccess("courses.manage");
    const materialId = String(formData.get("materialId") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(materialId)) throw new Error("invalid");
    const { db } = getFirebaseAdmin();
    await db.collection("studyMaterials").doc(materialId).delete();
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=materials&error=material");
  }
  redirect("/portal/manager?tab=materials&saved=material");
}

export async function enrollStudentAction(formData: FormData) {
  try {
    const identity = await requireWorkspaceAccess("enrollments.manage");
    const studentUid = String(formData.get("studentUid") ?? "").trim();
    const courseId = String(formData.get("courseId") ?? "").trim();
    const rawFee = String(formData.get("monthlyFeeAmount") ?? "").trim();
    const feeCurrency = String(formData.get("feeCurrency") ?? "INR").trim().toUpperCase();
    const feeNote = String(formData.get("feeNote") ?? "").trim().slice(0, 80);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) || !/^[A-Za-z0-9_-]{1,128}$/.test(courseId)) throw new Error("invalid");
    if (!["INR", "AED", "USD"].includes(feeCurrency)) throw new Error("invalid");
    const monthlyFeeAmount = rawFee ? Number(rawFee) : null;
    if (monthlyFeeAmount !== null && (!Number.isFinite(monthlyFeeAmount) || monthlyFeeAmount < 0 || monthlyFeeAmount > 1000000)) throw new Error("invalid");

    const { db } = getFirebaseAdmin();
    const [student, course] = await Promise.all([
      db.collection("profiles").doc(studentUid).get(),
      db.collection("courses").doc(courseId).get(),
    ]);
    if (!student.exists || student.data()?.role !== "student" || !course.exists) throw new Error("invalid");
    const days = Number(course.data()?.accessDurationDays ?? 0);
    const expiresAt = days > 0 ? Timestamp.fromDate(new Date(Date.now() + days * 86400000)) : null;
    await db.collection("enrollments").doc(studentUid + "_" + courseId).set({
      studentUid,
      courseId,
      state: "active",
      progressPercent: 0,
      ...(monthlyFeeAmount !== null ? { monthlyFeeAmount, feeCurrency, feeNote: feeNote || null } : {}),
      enrolledBy: identity.uid,
      enrolledAt: FieldValue.serverTimestamp(),
      expiresAt,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await db.collection("auditLogs").add({
      actorUid: identity.uid, action: "enrollment.assigned", targetId: studentUid + "_" + courseId, createdAt: FieldValue.serverTimestamp(),
    });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=enrollments&error=enrollment");
  }
  redirect("/portal/manager?tab=enrollments&saved=enrollment");
}

export async function updateEnrollmentFeeAction(formData: FormData) {
  try {
    const identity = await requireWorkspaceAccess("enrollments.manage");
    const enrollmentId = String(formData.get("enrollmentId") ?? "").trim();
    const rawFee = String(formData.get("monthlyFeeAmount") ?? "").trim();
    const feeCurrency = String(formData.get("feeCurrency") ?? "INR").trim().toUpperCase();
    const feeNote = String(formData.get("feeNote") ?? "").trim().slice(0, 80);
    const monthlyFeeAmount = Number(rawFee);
    if (!/^[A-Za-z0-9_-]{1,260}$/.test(enrollmentId) || !rawFee || !Number.isFinite(monthlyFeeAmount) || monthlyFeeAmount < 0 || monthlyFeeAmount > 1000000 || !["INR", "AED", "USD"].includes(feeCurrency)) {
      throw new Error("invalid");
    }
    const { db } = getFirebaseAdmin();
    const ref = db.collection("enrollments").doc(enrollmentId);
    if (!(await ref.get()).exists) throw new Error("missing");
    await ref.update({
      monthlyFeeAmount,
      feeCurrency,
      feeNote: feeNote || null,
      feeUpdatedBy: identity.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await db.collection("auditLogs").add({
      actorUid: identity.uid, action: "enrollment.fee_updated", targetId: enrollmentId, monthlyFeeAmount, feeCurrency, createdAt: FieldValue.serverTimestamp(),
    });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=enrollments&error=fee");
  }
  redirect("/portal/manager?tab=enrollments&saved=fee");
}

export async function assignTutorMentorAction(formData: FormData) {
  const tutorUid = String(formData.get("tutorUid") ?? "").trim();
  const mentorUid = String(formData.get("mentorUid") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(tutorUid) || (mentorUid && !/^[A-Za-z0-9_-]{1,128}$/.test(mentorUid))) {
    redirect("/portal/manager?tab=enrollments&error=mentor");
  }
  const identity = await requireWorkspaceAccess("enrollments.manage");
  const { db } = getFirebaseAdmin();
  const tutorRef = db.collection("profiles").doc(tutorUid);
  try {
    await db.runTransaction(async (transaction) => {
      const tutor = await transaction.get(tutorRef);
      if (!tutor.exists || tutor.data()?.role !== "tutor") throw new Error("not a tutor");
      if (mentorUid) {
        const mentor = await transaction.get(db.collection("profiles").doc(mentorUid));
        if (!mentor.exists || mentor.data()?.role !== "mentor" || mentor.data()?.approvalStatus !== "approved") throw new Error("mentor is not approved");
      }
      transaction.update(tutorRef, {
        mentorUid: mentorUid || null,
        mentorAssignedAt: mentorUid ? FieldValue.serverTimestamp() : null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid, action: "tutor_mentor.assignment_changed", targetId: tutorUid,
        mentorUid: mentorUid || null, createdAt: FieldValue.serverTimestamp(),
      });
    });
    revalidateLearningPages();
  } catch {
    redirect("/portal/manager?tab=enrollments&error=mentor");
  }
  redirect("/portal/manager?tab=enrollments&saved=mentor");
}


export async function createTutorRemunerationAction(formData: FormData) {
  try {
    const identity = await requireWorkspaceAccess("payments.refund");
    const tutorUid = String(formData.get("tutorUid") ?? "").trim();
    const courseId = String(formData.get("courseId") ?? "").trim();
    const studentUid = String(formData.get("studentUid") ?? "").trim();
    const amountInr = Number(formData.get("amountInr") ?? "0");
    const status = String(formData.get("status") ?? "pending");
    const dateStr = String(formData.get("date") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(tutorUid) || !Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 1000000 || !["pending", "received"].includes(status)) {
      throw new Error("invalid");
    }
    const { db } = getFirebaseAdmin();
    const [tutorDoc, courseDoc, studentDoc] = await Promise.all([
      db.collection("profiles").doc(tutorUid).get(),
      courseId ? db.collection("courses").doc(courseId).get() : Promise.resolve(null),
      studentUid ? db.collection("profiles").doc(studentUid).get() : Promise.resolve(null),
    ]);
    if (!tutorDoc.exists) throw new Error("missing-tutor");
    const dateVal = dateStr ? new Date(dateStr + "T12:00:00+05:30") : new Date();
    await db.collection("tutorRemunerations").add({
      tutorUid,
      tutorName: String(tutorDoc.data()?.displayName ?? "Tutor"),
      courseId: courseId || null,
      courseTitle: courseDoc?.exists ? String(courseDoc.data()?.title ?? "Academy Class") : "Academy Class",
      studentUid: studentUid || null,
      studentName: studentDoc?.exists ? String(studentDoc.data()?.displayName ?? "General") : "General",
      amountInr,
      status,
      date: Timestamp.fromDate(Number.isNaN(dateVal.getTime()) ? new Date() : dateVal),
      createdBy: identity.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    revalidatePath("/portal/manager");
    revalidatePath("/portal/teaching");
  } catch {
    redirect("/portal/manager?tab=payouts&error=payout");
  }
  redirect("/portal/manager?tab=payouts&saved=payout");
}

export async function markRemunerationReceivedAction(formData: FormData) {
  try {
    await requireWorkspaceAccess("payments.refund");
    const remunerationId = String(formData.get("remunerationId") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(remunerationId)) throw new Error("invalid");
    const { db } = getFirebaseAdmin();
    await db.collection("tutorRemunerations").doc(remunerationId).update({
      status: "received",
      paidAt: FieldValue.serverTimestamp(),
    });
    revalidatePath("/portal/manager");
    revalidatePath("/portal/teaching");
  } catch {
    redirect("/portal/manager?tab=payouts&error=payout");
  }
  redirect("/portal/manager?tab=payouts&saved=payout");
}


export async function assignStudentTutorAction(formData: FormData) {
  const studentUid = String(formData.get("studentUid") ?? "").trim();
  const tutorUid = String(formData.get("tutorUid") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentUid) || (tutorUid && !/^[A-Za-z0-9_-]{1,128}$/.test(tutorUid))) {
    redirect("/portal/manager?tab=enrollments&error=tutor");
  }
  const identity = await requireWorkspaceAccess("enrollments.manage");
  const { db } = getFirebaseAdmin();
  const studentRef = db.collection("profiles").doc(studentUid);
  const outcome = tutorUid ? "tutor" : "tutor-removed";
  let errorCode = "tutor";
  try {
    await db.runTransaction(async (transaction) => {
      const student = await transaction.get(studentRef);
      if (!student.exists || student.data()?.role !== "student") throw new Error("not a student");
      const currentTutorUid = String(student.data()?.tutorUid ?? "").trim();
      if (tutorUid && currentTutorUid && currentTutorUid !== tutorUid) {
        errorCode = "tutor-locked";
        throw new Error("tutor-locked");
      }
      if (tutorUid) {
        const tutor = await transaction.get(db.collection("profiles").doc(tutorUid));
        if (!tutor.exists || tutor.data()?.role !== "tutor" || tutor.data()?.approvalStatus !== "approved") throw new Error("tutor is not approved");
      }
      transaction.update(studentRef, {
        tutorUid: tutorUid || null,
        tutorAssignedAt: tutorUid ? FieldValue.serverTimestamp() : null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(db.collection("auditLogs").doc(), {
        actorUid: identity.uid,
        action: tutorUid ? "student_tutor.assignment_changed" : "student_tutor.assignment_removed",
        targetId: studentUid,
        tutorUid: tutorUid || null,
        previousTutorUid: currentTutorUid || null,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    revalidatePath("/portal/manager");
    revalidatePath("/portal/teaching");
    revalidatePath("/portal");
    if (tutorUid) {
      await Promise.all([
        createNotification({ recipientUid: studentUid, category: "assignment", title: "Tutor assigned", body: "A Masjid Academy tutor has been assigned to your learning profile.", link: "/portal" }),
        createNotification({ recipientUid: tutorUid, category: "assignment", title: "New student assigned", body: "A student was assigned to you in your Tutor workspace.", link: "/portal/teaching" }),
      ]);
    }
  } catch {
    redirect(`/portal/manager?tab=enrollments&error=${errorCode}`);
  }
  redirect(`/portal/manager?tab=enrollments&saved=${outcome}`);
}

function sanitizeSocialUrl(raw: FormDataEntryValue | null): string {
  const val = String(raw ?? "").trim().slice(0, 260);
  if (!val) return "";
  const candidate = /^https?:\/\//i.test(val) ? val : `https://${val}`;
  const parsed = new URL(candidate);
  if (!["https:", "http:"].includes(parsed.protocol)) throw new Error("invalid");
  return parsed.toString();
}

export async function saveAcademyContactAction(formData: FormData) {
  try {
    const identity = await requireWorkspaceAccess("enrollments.manage");
    const normalized = formatStoredWhatsappNumber(String(formData.get("whatsappNumber") ?? ""));
    const digits = normalizeWhatsappDigits(normalized);
    if (digits.length < 7 || digits.length > 16) throw new Error("invalid");
    const instagramUrl = sanitizeSocialUrl(formData.get("instagramUrl"));
    const facebookUrl = sanitizeSocialUrl(formData.get("facebookUrl"));
    const { db } = getFirebaseAdmin();
    await db.collection("academySettings").doc("public").set({
      whatsappNumber: normalized,
      instagramUrl,
      facebookUrl,
      updatedBy: identity.uid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    invalidateAcademyCatalogCache();
    revalidatePath("/");
    revalidatePath("/about");
    revalidatePath("/contact");
    revalidatePath("/courses");
    revalidatePath("/courses/[slug]", "page");
    revalidatePath("/portal/manager");
  } catch {
    redirect("/portal/manager?tab=enrollments&error=whatsapp");
  }
  redirect("/portal/manager?tab=enrollments&saved=whatsapp");
}
