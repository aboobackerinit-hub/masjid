import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { DEFAULT_OFFICIAL_WHATSAPP } from "@/lib/whatsapp";

export type CoursePricingTier = {
  label: string;
  priceAed?: string;
  priceUsd?: string;
  priceInr?: string;
};

export type CourseKithaabBook = {
  id: string;
  title: string;
  pdfUrl: string;
  audioUrl?: string | null;
};

export type Course = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  level: string;
  language: string;
  price_inr: number;
  pricing_tiers?: CoursePricingTier[];
  access_duration_days: number | null;
  thumbnail_url: string | null;
  category_id: string | null;
  tutor_id: string;
  mentor_id?: string | null;
  intro_video_url?: string | null;
  syllabus_pdf_url?: string | null;
  syllabus_audio_url?: string | null;
  kithaab_books?: CourseKithaabBook[];
  created_at: string;
  subtitle?: string;
  instructor_name?: string;
  schedule_access?: string;
  coupon_badge?: string | null;
  show_on_homepage?: boolean;
  category?: { name: string } | null;
  state?: string;
};

export type StudyMaterial = {
  id: string;
  title: string;
  description: string;
  kind: "pdf" | "video" | "notes";
  category_id: string | null;
  category_name: string;
  course_id: string | null;
  course_title: string;
  pdf_url: string | null;
  video_url: string | null;
  audio_url?: string | null;
  is_published: boolean;
  created_at: string;
};

export type Banner = {
  id: string;
  title: string;
  description: string;
  image_url: string;
  button_text: string | null;
  destination_url: string | null;
  display_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
};

function toCourse(id: string, raw: FirebaseFirestore.DocumentData): Course {
  return {
    id, title: String(raw.title ?? ""), slug: String(raw.slug ?? id),
    summary: String(raw.summary ?? ""), description: String(raw.description ?? ""),
    level: String(raw.level ?? "All levels"), language: String(raw.language ?? "English"),
    price_inr: Number(raw.priceInr ?? raw.price_inr ?? 0),
    pricing_tiers: Array.isArray(raw.pricingTiers)
      ? raw.pricingTiers
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item) => ({
            label: String(item.label ?? ""),
            priceAed: item.priceAed ? String(item.priceAed) : undefined,
            priceUsd: item.priceUsd ? String(item.priceUsd) : undefined,
            priceInr: item.priceInr ? String(item.priceInr) : undefined,
          }))
          .filter((item) => item.label)
      : [],
    access_duration_days: raw.accessDurationDays ?? raw.access_duration_days ?? null,
    thumbnail_url: raw.thumbnailUrl ?? raw.thumbnail_url ?? null,
    category_id: raw.categoryId ?? raw.category_id ?? null,
    tutor_id: String(raw.tutorUid ?? raw.tutor_id ?? ""),
    mentor_id: raw.mentorUid ? String(raw.mentorUid) : null,
    intro_video_url: raw.introVideoUrl ? String(raw.introVideoUrl) : null,
    syllabus_pdf_url: raw.syllabusPdfUrl ? String(raw.syllabusPdfUrl) : null,
    syllabus_audio_url: raw.syllabusAudioUrl ? String(raw.syllabusAudioUrl) : null,
    kithaab_books: Array.isArray(raw.kithaabBooks)
      ? raw.kithaabBooks
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && item.pdfUrl))
          .map((item, idx) => ({
            id: item.id ? String(item.id) : `kb_${idx}`,
            title: String(item.title ?? `Kithaab ${idx + 1}`),
            pdfUrl: String(item.pdfUrl ?? ""),
            audioUrl: item.audioUrl ? String(item.audioUrl) : null,
          }))
          .filter((item) => /^https:\/\//i.test(item.pdfUrl))
      : [],
    created_at: raw.createdAt?.toDate?.()?.toISOString?.() ?? raw.createdAt ?? raw.created_at ?? "",
    subtitle: String(raw.subtitle ?? ""), instructor_name: String(raw.instructorName ?? raw.instructor_name ?? ""),
    schedule_access: String(raw.scheduleAccess ?? raw.schedule_access ?? ""),
    coupon_badge: raw.couponBadge ?? raw.coupon_badge ?? null,
    show_on_homepage: Boolean(raw.showOnHomepage ?? raw.show_on_homepage),
    category: raw.categoryName ? { name: String(raw.categoryName) } : null,
    state: String(raw.state ?? "draft"),
  };
}

export async function getPublishedCourses(options?: { query?: string; category?: string; homepageOnly?: boolean }) {
  if (!isFirebaseAdminConfigured()) return { courses: [] as Course[], configured: false };
  try {
    const { db } = getFirebaseAdmin();
    const snapshot = await db.collection("courses").where("state", "==", "published").get();
    let courses = snapshot.docs.map((doc) => toCourse(doc.id, doc.data()));
    if (options?.homepageOnly) courses = courses.filter((course) => course.show_on_homepage);
    if (options?.category) courses = courses.filter((course) => course.category_id === options.category);
    if (options?.query) {
      const query = options.query.toLowerCase();
      courses = courses.filter((course) => course.title.toLowerCase().includes(query));
    }
    courses.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { courses, configured: true };
  } catch {
    return { courses: [] as Course[], configured: true };
  }
}

export async function getCategories() {
  if (!isFirebaseAdminConfigured()) return [] as { id: string; name: string; slug: string }[];
  try {
    const { db } = getFirebaseAdmin();
    const snapshot = await db.collection("categories").get();
    return snapshot.docs.map((doc) => ({ id: doc.id, name: String(doc.data().name ?? ""), slug: String(doc.data().slug ?? doc.id) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [] as { id: string; name: string; slug: string }[];
  }
}

export async function getPublishedAnnouncements(limit = 3) {
  if (!isFirebaseAdminConfigured()) return [] as { id: string; title: string; body: string; kind: string; starts_at: string | null; meeting_url: string | null }[];
  try {
    const { db } = getFirebaseAdmin();
    const snapshot = await db.collection("announcements").where("isPublished", "==", true).get();
    return snapshot.docs.map((doc) => {
      const row = doc.data();
      return {
        id: doc.id, title: String(row.title ?? ""), body: String(row.body ?? ""),
        kind: String(row.kind ?? "announcement"),
        starts_at: row.startsAt?.toDate?.()?.toISOString?.() ?? null,
        meeting_url: row.meetingUrl ?? null,
        created_at: row.createdAt?.toDate?.()?.toISOString?.() ?? "",
      };
    }).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, limit);
  } catch {
    return [];
  }
}

export async function getActiveBanners(limit = 12): Promise<Banner[]> {
  if (!isFirebaseAdminConfigured()) return [];
  try {
    const { db } = getFirebaseAdmin();
    const snapshot = await db.collection("banners").where("isActive", "==", true).get();
    const now = Date.now();
    return snapshot.docs
      .map((doc) => {
        const row = doc.data();
        const startsAtMs = row.startsAt?.toMillis?.() ?? null;
        const endsAtMs = row.endsAt?.toMillis?.() ?? null;
        return {
          banner: {
            id: doc.id,
            title: String(row.title ?? ""),
            description: String(row.description ?? ""),
            image_url: String(row.imageUrl ?? ""),
            button_text: row.buttonText ? String(row.buttonText) : null,
            destination_url: row.destinationUrl ? String(row.destinationUrl) : null,
            display_order: Number(row.displayOrder ?? 0),
            is_active: Boolean(row.isActive),
            starts_at: row.startsAt?.toDate?.()?.toISOString?.() ?? null,
            ends_at: row.endsAt?.toDate?.()?.toISOString?.() ?? null,
          },
          startsAtMs,
          endsAtMs,
        };
      })
      .filter(({ banner, startsAtMs, endsAtMs }) => {
        if (!banner.image_url) return false;
        if (startsAtMs !== null && now < startsAtMs) return false;
        if (endsAtMs !== null && now > endsAtMs) return false;
        return true;
      })
      .sort((a, b) => a.banner.display_order - b.banner.display_order)
      .map((entry) => entry.banner)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function getPublishedStudyMaterials(limit = 60) {
  if (!isFirebaseAdminConfigured()) return { materials: [] as StudyMaterial[], configured: false };
  try {
    const { db } = getFirebaseAdmin();
    const snapshot = await db.collection("studyMaterials").where("isPublished", "==", true).get();
    const materials: StudyMaterial[] = snapshot.docs.map((doc) => {
      const row = doc.data();
      const kind = row.kind === "video" || row.kind === "notes" ? row.kind : "pdf";
      return {
        id: doc.id,
        title: String(row.title ?? ""),
        description: String(row.description ?? ""),
        kind,
        category_id: row.categoryId ? String(row.categoryId) : null,
        category_name: String(row.categoryName ?? ""),
        course_id: row.courseId ? String(row.courseId) : null,
        course_title: String(row.courseTitle ?? ""),
        pdf_url: row.pdfUrl ? String(row.pdfUrl) : null,
        video_url: row.videoUrl ? String(row.videoUrl) : null,
        audio_url: row.audioUrl ? String(row.audioUrl) : null,
        is_published: Boolean(row.isPublished),
        created_at: row.createdAt?.toDate?.()?.toISOString?.() ?? "",
      };
    }).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
    return { materials, configured: true };
  } catch {
    return { materials: [] as StudyMaterial[], configured: true };
  }
}

export function getVideoEmbedUrl(rawUrl: string | null | undefined): { type: "iframe" | "video" | "link"; src: string } | null {
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) return null;
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    if (host === "youtu.be") {
      const id = url.pathname.replace(/^\//, "").split("/")[0];
      if (id) return { type: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(id)}` };
    }
    if (host.endsWith("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v) return { type: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(v)}` };
      if (url.pathname.startsWith("/embed/")) return { type: "iframe", src: rawUrl };
      if (url.pathname.startsWith("/live/")) {
        const id = url.pathname.split("/")[2];
        if (id) return { type: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(id)}` };
      }
    }
    if (host === "vimeo.com" || host === "www.vimeo.com") {
      const id = url.pathname.replace(/^\//, "").split("/")[0];
      if (/^\d+$/.test(id)) return { type: "iframe", src: `https://player.vimeo.com/video/${id}` };
    }
    if (/\.(mp4|webm|ogg)(\?|$)/i.test(url.pathname)) {
      return { type: "video", src: rawUrl };
    }
    return { type: "link", src: rawUrl };
  } catch {
    return null;
  }
}

export function formatPrice(price: number) {
  if (price === 0) return "Free";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(price);
}

export type AcademyContactSettings = {
  whatsappNumber: string;
  instagramUrl: string;
  facebookUrl: string;
};

export async function getAcademyContactSettings(): Promise<AcademyContactSettings> {
  const envNum = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.trim() ?? "";
  const envIg = process.env.NEXT_PUBLIC_INSTAGRAM_URL?.trim() ?? "";
  const envFb = process.env.NEXT_PUBLIC_FACEBOOK_URL?.trim() ?? "";
  const fallback: AcademyContactSettings = {
    whatsappNumber: envNum || DEFAULT_OFFICIAL_WHATSAPP,
    instagramUrl: envIg,
    facebookUrl: envFb,
  };
  if (!isFirebaseAdminConfigured()) return fallback;
  try {
    const { db } = getFirebaseAdmin();
    const doc = await db.collection("academySettings").doc("public").get();
    if (!doc.exists) return fallback;
    const data = doc.data() ?? {};
    return {
      whatsappNumber: String(data.whatsappNumber ?? "").trim() || fallback.whatsappNumber,
      instagramUrl: String(data.instagramUrl ?? "").trim() || fallback.instagramUrl,
      facebookUrl: String(data.facebookUrl ?? "").trim() || fallback.facebookUrl,
    };
  } catch {
    return fallback;
  }
}

export async function getOfficialWhatsappNumber(): Promise<string> {
  const settings = await getAcademyContactSettings();
  return settings.whatsappNumber;
}

export { toCourse as mapFirebaseCourse };
