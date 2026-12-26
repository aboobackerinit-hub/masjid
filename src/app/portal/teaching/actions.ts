"use server";

import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import type { AuthState } from "@/lib/auth-state";

async function requireApprovedTutor() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login?role=tutor&next=%2Fportal%2Fteaching");
  if (!["tutor", "super_admin"].includes(identity.role) || identity.approvalStatus !== "approved") redirect("/portal");
  return identity;
}

function slugify(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
}

export async function createCourseAction(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const title = String(formData.get("title") ?? "").trim();
  const summary = String(formData.get("summary") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "").trim();
  const level = String(formData.get("level") ?? "All levels").slice(0, 40);
  const language = String(formData.get("language") ?? "English").slice(0, 60);
  const price = Number(formData.get("priceInr") ?? "0");
  const rawDuration = String(formData.get("durationDays") ?? "").trim();
  const durationDays = rawDuration ? Number(rawDuration) : null;
  const baseSlug = slugify(title);
  if (title.length < 3 || title.length > 120) return { error: "Use a course title with 3 to 120 characters." };
  if (summary.length > 280 || description.length > 8000) return { error: "Shorten the course description and try again." };
  if (!Number.isFinite(price) || price < 0 || price > 1000000 || Math.round(price * 100) !== price * 100) return { error: "Enter a valid price in Indian rupees, or use 0 for a free course." };
  if (durationDays !== null && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650)) return { error: "Access duration must be between 1 and 3,650 days." };
  if (!baseSlug) return { error: "The course title needs at least one letter or number." };

  const identity = await requireApprovedTutor();
  const { db } = getFirebaseAdmin();
  let categoryName = "";
  if (categoryId) {
    const category = await db.collection("categories").doc(categoryId).get();
    if (!category.exists) return { error: "Choose a valid course category." };
    categoryName = String(category.data()?.name ?? "");
  }
  try {
    await db.collection("courses").add({
      tutorUid: identity.uid, categoryId: categoryId || null, categoryName,
      title, slug: baseSlug + "-" + randomUUID().slice(0, 8), summary, description,
      level, language, priceInr: price, accessDurationDays: durationDays,
      subtitle: "", instructorName: identity.displayName, scheduleAccess: "", thumbnailUrl: null,
      couponBadge: null, showOnHomepage: false, state: "draft", publishedAt: null,
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
  } catch {
    return { error: "The course draft could not be saved. Check the course details and try again." };
  }
  revalidatePath("/portal/teaching");
  return { message: "Course draft created. Add a module and lesson before submitting it for approval." };
}

export async function addLessonAction(formData: FormData) {
  const courseId = String(formData.get("courseId") ?? "");
  const moduleId = String(formData.get("moduleId") ?? "");
  const moduleTitle = String(formData.get("moduleTitle") ?? "").trim();
  const lessonTitle = String(formData.get("lessonTitle") ?? "").trim();
  const lessonSummary = String(formData.get("lessonSummary") ?? "").trim();
  const videoUrl = String(formData.get("videoUrl") ?? "").trim();
  const pdfUrl = String(formData.get("pdfUrl") ?? "").trim();
  const preview = formData.get("isPreview") === "on";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId) || lessonTitle.length < 2 || lessonTitle.length > 150 || lessonSummary.length > 2000) redirect("/portal/teaching?error=lesson-details");
  if ((videoUrl && !/^https:\/\//i.test(videoUrl)) || (pdfUrl && !/^https:\/\//i.test(pdfUrl))) redirect("/portal/teaching?error=lesson-details");
  if (!moduleId && moduleTitle.length < 2) redirect("/portal/teaching?error=module-title");
  const identity = await requireApprovedTutor();
  const { db } = getFirebaseAdmin();
  const courseRef = db.collection("courses").doc(courseId);
  const course = await courseRef.get();
  if (!course.exists || (identity.role !== "super_admin" && course.data()?.tutorUid !== identity.uid) || (identity.role !== "super_admin" && !["draft", "rejected"].includes(String(course.data()?.state)))) redirect("/portal/teaching?error=course");

  let moduleRef;
  if (moduleId) {
    moduleRef = courseRef.collection("modules").doc(moduleId);
    if (!(await moduleRef.get()).exists) redirect("/portal/teaching?error=module");
  } else {
    const existing = await courseRef.collection("modules").get();
    moduleRef = courseRef.collection("modules").doc();
    await moduleRef.create({ title: moduleTitle, description: "", sortOrder: existing.size, createdAt: FieldValue.serverTimestamp() });
  }
  const lessons = await moduleRef.collection("lessons").get();
  await moduleRef.collection("lessons").add({
    title: lessonTitle, summary: lessonSummary, videoUrl: videoUrl || null, pdfUrl: pdfUrl || null,
    isPreview: preview, sortOrder: lessons.size, createdAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal/teaching");
  redirect("/portal/teaching?lesson=added");
}

export async function submitCourseAction(formData: FormData) {
  const courseId = String(formData.get("courseId") ?? "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId)) redirect("/portal/teaching?error=submit");
  const identity = await requireApprovedTutor();
  const { db } = getFirebaseAdmin();
  const courseRef = db.collection("courses").doc(courseId);
  const course = await courseRef.get();
  if (!course.exists || course.data()?.tutorUid !== identity.uid || !["draft", "rejected"].includes(String(course.data()?.state))) redirect("/portal/teaching?error=course");
  const modules = await courseRef.collection("modules").get();
  let lessonCount = 0;
  for (const module of modules.docs) lessonCount += (await module.ref.collection("lessons").limit(1).get()).size;
  if (String(course.data()?.title ?? "").trim().length < 3 || String(course.data()?.summary ?? "").trim().length < 12 || lessonCount < 1) redirect("/portal/teaching?error=submit");
  await courseRef.update({ state: "pending_approval", updatedAt: FieldValue.serverTimestamp() });
  await db.collection("auditLogs").add({ actorUid: identity.uid, action: "course.submitted", targetId: courseId, createdAt: FieldValue.serverTimestamp() });
  revalidatePath("/portal/teaching");
  revalidatePath("/portal/review-courses");
  redirect("/portal/teaching?submitted=1");
}

export async function startLiveClassAction(formData: FormData) {
  const identity = await requireApprovedTutor();
  const courseId = String(formData.get("courseId") ?? "").trim();
  const customTitle = String(formData.get("title") ?? "").trim().slice(0, 140);
  const customUrl = String(formData.get("meetingUrl") ?? "").trim();
  if (customUrl && !/^https:\/\//i.test(customUrl)) redirect("/portal/teaching?error=live-url");
  if (courseId && !/^[A-Za-z0-9_-]{1,128}$/.test(courseId)) redirect("/portal/teaching?error=live");

  const { db } = getFirebaseAdmin();
  let courseTitle = "Live Class Session";
  let tutorUid = identity.uid;
  let tutorName = identity.displayName;
  let mentorUid: string | null = null;
  let roomBase = "session";

  if (courseId) {
    const courseDoc = await db.collection("courses").doc(courseId).get();
    if (!courseDoc.exists) redirect("/portal/teaching?error=live");
    const data = courseDoc.data() ?? {};
    let authorized = identity.role === "super_admin" || data.tutorUid === identity.uid;
    if (!authorized) {
      const assignedSnap = await db.collection("profiles").where("tutorUid", "==", identity.uid).limit(200).get();
      const sIds = assignedSnap.docs.filter((d) => d.data().role === "student").map((d) => d.id);
      const enrollmentSnaps = await Promise.all(sIds.map((sId) => db.collection("enrollments").doc(`${sId}_${courseId}`).get()));
      authorized = enrollmentSnaps.some((snap) => snap.exists && snap.data()?.state === "active");
    }
    if (!authorized) redirect("/portal/teaching?error=live");
    courseTitle = String(data.title ?? courseTitle);
    tutorUid = identity.role === "tutor" ? identity.uid : String(data.tutorUid ?? identity.uid);
    tutorName = identity.role === "tutor" ? identity.displayName : String(data.instructorName || identity.displayName);
    mentorUid = identity.role === "tutor" ? null : (data.mentorUid ? String(data.mentorUid) : null);
    roomBase = slugify(courseTitle) || courseId.slice(0, 12);
  }

  if (!mentorUid) {
    const tutorProfile = await db.collection("profiles").doc(tutorUid).get();
    if (tutorProfile.exists && tutorProfile.data()?.mentorUid) {
      mentorUid = String(tutorProfile.data()?.mentorUid);
    }
  }

  const jitsiDomain = (process.env.JITSI_DOMAIN || "meet.ffmuc.net").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  const meetingUrl = customUrl || `https://${jitsiDomain}/masjid-academy-${roomBase}-${randomUUID().slice(0, 8)}`;
  const title = customTitle || `${courseTitle} — Live Class`;

  await db.collection("liveClasses").add({
    courseId: courseId || null,
    courseTitle,
    tutorUid,
    tutorName,
    mentorUid,
    title,
    meetingUrl,
    status: "live",
    mentorNote: null,
    startedByUid: identity.uid,
    startedAt: FieldValue.serverTimestamp(),
    endedAt: null,
    updatedAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/teaching");
  revalidatePath("/portal/mentoring");
  revalidatePath("/portal");
  revalidatePath("/courses");
  redirect("/portal/teaching?live=started");
}

export async function endLiveClassAction(formData: FormData) {
  const identity = await requireApprovedTutor();
  const liveClassId = String(formData.get("liveClassId") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(liveClassId)) redirect("/portal/teaching?error=live");
  const { db } = getFirebaseAdmin();
  const ref = db.collection("liveClasses").doc(liveClassId);
  const doc = await ref.get();
  if (!doc.exists) redirect("/portal/teaching?error=live");
  const data = doc.data() ?? {};
  if (identity.role !== "super_admin" && data.tutorUid !== identity.uid) redirect("/portal/teaching?error=live");
  await ref.update({ status: "ended", endedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  revalidatePath("/portal/teaching");
  revalidatePath("/portal/mentoring");
  revalidatePath("/portal");
  redirect("/portal/teaching?live=ended");
}

export async function saveTutorBankDetailsAction(formData: FormData) {
  const identity = await requireApprovedTutor();
  const accountHolder = String(formData.get("accountHolder") ?? "").trim().slice(0, 120);
  const accountNumber = String(formData.get("accountNumber") ?? "").trim().slice(0, 40);
  const bankName = String(formData.get("bankName") ?? "").trim().slice(0, 120);
  const ifscCode = String(formData.get("ifscCode") ?? "").trim().toUpperCase().slice(0, 20);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 20);
  if (accountHolder.length < 2 || accountNumber.length < 6 || bankName.length < 2 || ifscCode.length < 4) {
    redirect("/portal/teaching?error=bank#profile");
  }
  const { db } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(identity.uid);
  const existing = await profileRef.get();
  if (existing.data()?.bankDetailsSubmitted && identity.role !== "super_admin") {
    redirect("/portal/teaching?error=bank-locked#profile");
  }
  await profileRef.set({
    phone: phone || existing.data()?.phone || null,
    bankDetails: { accountHolder, accountNumber, bankName, ifscCode },
    bankDetailsSubmitted: true,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  revalidatePath("/portal/teaching");
  redirect("/portal/teaching?saved=bank#profile");
}

export async function submitTaqreerReportAction(formData: FormData) {
  const identity = await requireApprovedTutor();
  const studentUid = String(formData.get("studentUid") ?? "").trim();
  const studentName = String(formData.get("studentName") ?? "").trim().slice(0, 120);
  const courseId = String(formData.get("courseId") ?? "").trim();
  const courseTitle = String(formData.get("courseTitle") ?? "").trim().slice(0, 140);
  const attendance = String(formData.get("attendance") ?? "Present").trim().slice(0, 40);
  const portionsCovered = String(formData.get("portionsCovered") ?? "").trim().slice(0, 300);
  const remarks = String(formData.get("remarks") ?? "").trim().slice(0, 500);
  if (!studentUid || !courseId || portionsCovered.length < 2) {
    redirect("/portal/teaching?error=taqreer#taqreer");
  }
  const { db } = getFirebaseAdmin();
  await db.collection("taqreerReports").add({
    tutorUid: identity.uid,
    tutorName: identity.displayName,
    studentUid,
    studentName,
    courseId,
    courseTitle,
    attendance,
    portionsCovered,
    remarks,
    createdAt: FieldValue.serverTimestamp(),
  });
  revalidatePath("/portal/teaching");
  redirect("/portal/teaching?saved=taqreer#taqreer");
}

export async function acceptTutorAgreementAction(formData: FormData) {
  const identity = await requireApprovedTutor();
  const acceptedVersion = String(formData.get("agreementVersion") ?? "").trim().slice(0, 32);
  const confirmed = formData.get("acceptAgreement") === "on";
  if (!acceptedVersion || !confirmed) {
    redirect("/portal/teaching?error=agreement");
  }

  const { db } = getFirebaseAdmin();
  const [agreementDoc, tutorProfile] = await Promise.all([
    db.collection("academySettings").doc("tutorAgreement").get(),
    db.collection("profiles").doc(identity.uid).get(),
  ]);
  const activeVersion = agreementDoc.exists ? String(agreementDoc.data()?.version ?? "") : acceptedVersion;
  const safeVersion = (activeVersion || acceptedVersion).replace(/[^A-Za-z0-9_.-]/g, "_");
  const matId = String(tutorProfile.data()?.matId ?? "");

  await db.collection("tutorAgreements").doc(`${identity.uid}_${safeVersion}`).set({
    tutorUid: identity.uid,
    matId: matId || null,
    tutorName: identity.displayName,
    agreementVersion: activeVersion || acceptedVersion,
    status: "accepted",
    acceptedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "tutor_agreement.accepted",
    targetId: `${identity.uid}_${safeVersion}`,
    agreementVersion: activeVersion || acceptedVersion,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/teaching");
  revalidatePath("/portal/admin/legal");
  redirect("/portal/teaching?saved=agreement");
}
