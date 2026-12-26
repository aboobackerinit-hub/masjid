"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteCloudinaryImage } from "@/lib/cloudinary";
import { invalidateAcademyCatalogCache } from "@/lib/courses";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

async function requireSuperAdmin() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");
  return identity;
}

function cleanUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed) || (trimmed.startsWith("/") && !trimmed.startsWith("//"))) {
    return trimmed.slice(0, 1000);
  }
  throw new Error("invalid-url");
}

function parseDateValue(raw: string, endOfDay = false) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) throw new Error("invalid-date");
  const date = new Date(`${trimmed}T${endOfDay ? "23:59:59" : "00:00:00"}+05:30`);
  if (Number.isNaN(date.getTime())) throw new Error("invalid-date");
  return Timestamp.fromDate(date);
}

function revalidateBannerViews() {
  invalidateAcademyCatalogCache();
  revalidatePath("/");
  revalidatePath("/portal/admin");
  revalidatePath("/portal/admin/banners");
}

export async function createBannerAction(formData: FormData) {
  try {
    const identity = await requireSuperAdmin();
    const title = String(formData.get("title") ?? "").trim().slice(0, 140);
    const description = String(formData.get("description") ?? "").trim().slice(0, 500);
    const buttonText = String(formData.get("buttonText") ?? "").trim().slice(0, 60) || null;
    const destinationUrl = cleanUrl(String(formData.get("destinationUrl") ?? ""));
    const startsAt = parseDateValue(String(formData.get("startsAt") ?? ""), false);
    const endsAt = parseDateValue(String(formData.get("endsAt") ?? ""), true);
    const baseOrder = Number(formData.get("displayOrder") ?? "1");
    const isActive = formData.get("isActive") === "on";

    if (startsAt && endsAt && endsAt.toMillis() < startsAt.toMillis()) {
      throw new Error("date-range");
    }

    const rawImages = formData.getAll("imageUrls").map((item) => String(item).trim()).filter(Boolean);
    const rawPaths = formData.getAll("storagePaths").map((item) => String(item).trim());
    const singleImage = String(formData.get("imageUrl") ?? "").trim();
    const images = rawImages.length ? rawImages : singleImage ? [singleImage] : [];
    if (!images.length || title.length < 2) throw new Error("invalid");

    const { db } = getFirebaseAdmin();
    for (let i = 0; i < images.length; i++) {
      const imageUrl = cleanUrl(images[i]);
      if (!imageUrl) throw new Error("invalid-url");
      const storagePath = rawPaths[i] || null;
      await db.collection("banners").add({
        title,
        description,
        imageUrl,
        storagePath,
        buttonText,
        destinationUrl,
        startsAt,
        endsAt,
        displayOrder: Number.isFinite(baseOrder) ? baseOrder + i : i + 1,
        isActive,
        createdBy: identity.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    revalidateBannerViews();
  } catch {
    redirect("/portal/admin/banners?error=save");
  }
  redirect("/portal/admin/banners?saved=created");
}

export async function updateBannerAction(formData: FormData) {
  try {
    await requireSuperAdmin();
    const bannerId = String(formData.get("bannerId") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(bannerId)) throw new Error("invalid");
    const title = String(formData.get("title") ?? "").trim().slice(0, 140);
    const description = String(formData.get("description") ?? "").trim().slice(0, 500);
    const imageUrl = cleanUrl(String(formData.get("imageUrl") ?? ""));
    const buttonText = String(formData.get("buttonText") ?? "").trim().slice(0, 60) || null;
    const destinationUrl = cleanUrl(String(formData.get("destinationUrl") ?? ""));
    const startsAt = parseDateValue(String(formData.get("startsAt") ?? ""), false);
    const endsAt = parseDateValue(String(formData.get("endsAt") ?? ""), true);
    const displayOrder = Number(formData.get("displayOrder") ?? "1");
    const isActive = formData.get("isActive") === "on";

    if (!imageUrl || title.length < 2) throw new Error("invalid");
    if (startsAt && endsAt && endsAt.toMillis() < startsAt.toMillis()) throw new Error("date-range");

    const { db } = getFirebaseAdmin();
    await db.collection("banners").doc(bannerId).update({
      title,
      description,
      imageUrl,
      buttonText,
      destinationUrl,
      startsAt,
      endsAt,
      displayOrder: Number.isFinite(displayOrder) ? displayOrder : 1,
      isActive,
      updatedAt: FieldValue.serverTimestamp(),
    });
    revalidateBannerViews();
  } catch {
    redirect("/portal/admin/banners?error=update");
  }
  redirect("/portal/admin/banners?saved=updated");
}

export async function toggleBannerActiveAction(formData: FormData) {
  try {
    await requireSuperAdmin();
    const bannerId = String(formData.get("bannerId") ?? "").trim();
    const isActive = formData.get("isActive") === "true";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(bannerId)) throw new Error("invalid");
    const { db } = getFirebaseAdmin();
    await db.collection("banners").doc(bannerId).update({
      isActive,
      updatedAt: FieldValue.serverTimestamp(),
    });
    revalidateBannerViews();
  } catch {
    redirect("/portal/admin/banners?error=update");
  }
  redirect("/portal/admin/banners?saved=updated");
}

export async function deleteBannerAction(formData: FormData) {
  try {
    await requireSuperAdmin();
    const bannerId = String(formData.get("bannerId") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(bannerId)) throw new Error("invalid");
    const { app, db } = getFirebaseAdmin();
    const ref = db.collection("banners").doc(bannerId);
    const snap = await ref.get();
    const storagePath = snap.data()?.storagePath ? String(snap.data()?.storagePath) : null;
    await ref.delete();
    if (storagePath) {
      if (storagePath.startsWith("masjid-academy/")) {
        await deleteCloudinaryImage(storagePath);
      } else if (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) {
        await getStorage(app).bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET).file(storagePath).delete().catch(() => {});
      }
    }
    revalidateBannerViews();
  } catch {
    redirect("/portal/admin/banners?error=delete");
  }
  redirect("/portal/admin/banners?saved=deleted");
}
