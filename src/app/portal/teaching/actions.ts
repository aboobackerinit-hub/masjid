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
  if (!identity) redirect("/login");
  if (identity.role !== "tutor" || identity.approvalStatus !== "approved") redirect("/portal");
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
  const preview = formData.get("isPreview") === "on";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId) || lessonTitle.length < 2 || lessonTitle.length > 150 || lessonSummary.length > 2000) redirect("/portal/teaching?error=lesson-details");
  if (!moduleId && moduleTitle.length < 2) redirect("/portal/teaching?error=module-title");
  const identity = await requireApprovedTutor();
  const { db } = getFirebaseAdmin();
  const courseRef = db.collection("courses").doc(courseId);
  const course = await courseRef.get();
  if (!course.exists || course.data()?.tutorUid !== identity.uid || !["draft", "rejected"].includes(String(course.data()?.state))) redirect("/portal/teaching?error=course");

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
    title: lessonTitle, summary: lessonSummary, isPreview: preview, sortOrder: lessons.size,
    createdAt: FieldValue.serverTimestamp(),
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
