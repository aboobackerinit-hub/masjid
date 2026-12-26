import { NextResponse, type NextRequest } from "next/server";
import { getCloudinarySignedDownloadUrl } from "@/lib/cloudinary";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost"
      || host.endsWith(".local")
      || host.endsWith(".internal")
      || host === "0.0.0.0"
      || host.startsWith("127.")
      || host.startsWith("10.")
      || host.startsWith("192.168.")
      || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      || host.startsWith("169.254.")
      || host === "[::1]"
      || host.startsWith("[fe80:")
      || host.startsWith("[fc")
      || host.startsWith("[fd")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeDriveOrExternalUrl(rawUrl: string): string {
  const driveMatch = rawUrl.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i)
    || rawUrl.match(/^https:\/\/drive\.google\.com\/open\?id=([A-Za-z0-9_-]+)/i);
  if (driveMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return rawUrl;
}

async function isTutorAssignedToCourse(db: FirebaseFirestore.Firestore, tutorUid: string, courseId: string, courseTutorUid: string) {
  if (courseTutorUid === tutorUid) return true;
  const students = await db.collection("profiles").where("tutorUid", "==", tutorUid).limit(200).get();
  const sIds = students.docs.filter((d) => d.data().role === "student").map((d) => d.id);
  const snaps = await Promise.all(sIds.map((sId) => db.collection("enrollments").doc(`${sId}_${courseId}`).get()));
  return snaps.some((s) => s.exists && s.data()?.state !== "expired");
}

export async function GET(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const courseId = String(request.nextUrl.searchParams.get("courseId") ?? "").trim();
  const bookId = String(request.nextUrl.searchParams.get("bookId") ?? "").trim();
  const materialId = String(request.nextUrl.searchParams.get("materialId") ?? "").trim();
  const { db } = getFirebaseAdmin();
  const isStaff = ["super_admin", "manager", "mentor"].includes(identity.role);

  let resolvedPdfUrl = "";
  let fileTitle = "kithaab";
  let allowDownload = true;

  if (materialId && /^[A-Za-z0-9_-]{1,128}$/.test(materialId)) {
    const matDoc = await db.collection("studyMaterials").doc(materialId).get();
    if (!matDoc.exists) return NextResponse.json({ error: "Material not found" }, { status: 404 });
    const mat = matDoc.data() ?? {};
    const linkedCourseId = mat.courseId ? String(mat.courseId) : "";
    if (!isStaff && !mat.isPublished) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!isStaff && linkedCourseId) {
      if (identity.role === "tutor") {
        const courseDoc = await db.collection("courses").doc(linkedCourseId).get();
        const ok = await isTutorAssignedToCourse(db, identity.uid, linkedCourseId, String(courseDoc.data()?.tutorUid ?? ""));
        if (!ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      } else if (identity.role === "student") {
        const enrollment = await db.collection("enrollments").doc(`${identity.uid}_${linkedCourseId}`).get();
        if (!enrollment.exists || enrollment.data()?.state !== "active") {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }
    resolvedPdfUrl = mat.pdfUrl ? String(mat.pdfUrl) : "";
    fileTitle = String(mat.title ?? "kithaab");
    allowDownload = mat.allowDownload !== false;
  } else if (/^[A-Za-z0-9_-]{1,128}$/.test(courseId) && bookId) {
    const courseDoc = await db.collection("courses").doc(courseId).get();
    if (!courseDoc.exists) return NextResponse.json({ error: "Course not found" }, { status: 404 });
    const cData = courseDoc.data() ?? {};

    let authorized = isStaff;
    let previewOnly = false;
    if (!authorized && identity.role === "tutor") {
      authorized = await isTutorAssignedToCourse(db, identity.uid, courseId, String(cData.tutorUid ?? ""));
    } else if (!authorized && identity.role === "student") {
      const enrollment = await db.collection("enrollments").doc(`${identity.uid}_${courseId}`).get();
      if (enrollment.exists && enrollment.data()?.state === "active") {
        authorized = true;
      } else {
        previewOnly = true;
      }
    }

    if (bookId === "syllabus") {
      if (!authorized) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      resolvedPdfUrl = cData.syllabusPdfUrl ? String(cData.syllabusPdfUrl) : "";
      fileTitle = `${String(cData.title ?? "course")}-kithaab`;
    } else if (bookId.startsWith("coursebook:")) {
      if (!authorized) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const targetId = bookId.slice("coursebook:".length);
      const list = Array.isArray(cData.kithaabBooks) ? cData.kithaabBooks : [];
      const found = list.find((item) => item && typeof item === "object" && String(item.id ?? "") === targetId) as { title?: unknown; pdfUrl?: unknown } | undefined;
      if (!found) return NextResponse.json({ error: "Book not found" }, { status: 404 });
      resolvedPdfUrl = found.pdfUrl ? String(found.pdfUrl) : "";
      fileTitle = found.title ? String(found.title) : `${String(cData.title ?? "course")}-kithaab`;
    } else if (bookId.startsWith("lesson:")) {
      const parts = bookId.split(":");
      const moduleId = parts[1] ?? "";
      const lessonId = parts[2] ?? "";
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(moduleId) || !/^[A-Za-z0-9_-]{1,128}$/.test(lessonId)) {
        return NextResponse.json({ error: "Invalid lesson ID" }, { status: 400 });
      }
      const lessonDoc = await db.collection("courses").doc(courseId).collection("modules").doc(moduleId).collection("lessons").doc(lessonId).get();
      if (!lessonDoc.exists) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
      const lData = lessonDoc.data() ?? {};
      if (!authorized && !(previewOnly && Boolean(lData.isPreview))) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      resolvedPdfUrl = lData.pdfUrl ? String(lData.pdfUrl) : "";
      fileTitle = String(lData.title ?? "lesson-kithaab");
    } else if (bookId.startsWith("material:")) {
      const mId = bookId.slice("material:".length);
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(mId)) {
        return NextResponse.json({ error: "Invalid material ID" }, { status: 400 });
      }
      const matDoc = await db.collection("studyMaterials").doc(mId).get();
      if (!matDoc.exists) return NextResponse.json({ error: "Material not found" }, { status: 404 });
      const mat = matDoc.data() ?? {};
      if (String(mat.courseId ?? "") !== courseId || (!isStaff && !mat.isPublished) || !authorized) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      resolvedPdfUrl = mat.pdfUrl ? String(mat.pdfUrl) : "";
      fileTitle = String(mat.title ?? "kithaab");
    } else {
      return NextResponse.json({ error: "Invalid book ID" }, { status: 400 });
    }
  } else {
    return NextResponse.json({ error: "Missing document parameters" }, { status: 400 });
  }

  if (!resolvedPdfUrl || !isSafeExternalHttpsUrl(resolvedPdfUrl)) {
    return NextResponse.json({ error: "PDF URL not found or invalid" }, { status: 404 });
  }

  const fetchTarget = getCloudinarySignedDownloadUrl(resolvedPdfUrl) ?? normalizeDriveOrExternalUrl(resolvedPdfUrl);
  if (!isSafeExternalHttpsUrl(fetchTarget)) {
    return NextResponse.json({ error: "Blocked target URL" }, { status: 400 });
  }

  try {
    const upstream = await fetch(fetchTarget, { redirect: "follow" });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json({ error: `Could not retrieve PDF (${upstream.status}).` }, { status: 502 });
    }
    const safeFilename = `${fileTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "kithaab"}.pdf`;
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFilename}"`,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "X-Download-Policy": allowDownload ? "allowed" : "view-only",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load PDF stream." }, { status: 502 });
  }
}
