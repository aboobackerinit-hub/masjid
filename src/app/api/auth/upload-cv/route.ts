import { NextResponse, type NextRequest } from "next/server";
import { isCloudinaryConfigured, uploadRawAssetToCloudinary } from "@/lib/cloudinary";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

export const runtime = "nodejs";

const MAX_CV_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = /\.(pdf|doc|docx)$/i;

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return !origin || origin === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  if (!isFirebaseAdminConfigured() || !isCloudinaryConfigured()) {
    return NextResponse.json({ error: "Server file upload is not configured." }, { status: 503 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart upload." }, { status: 400 });
  }

  const idToken = String(formData.get("idToken") ?? "").trim();
  const file = formData.get("file");

  if (!idToken || idToken.length > 20000) {
    return NextResponse.json({ error: "Authentication token required." }, { status: 401 });
  }
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Select a valid CV file." }, { status: 400 });
  }
  if (file.size > MAX_CV_BYTES) {
    return NextResponse.json({ error: "CV file must be 5 MB or smaller." }, { status: 400 });
  }

  const fileName = file.name.trim().slice(0, 140) || "cv.pdf";
  const mimeAllowed = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
    "",
  ].includes(file.type);
  if (!ALLOWED_EXTENSIONS.test(fileName) || !mimeAllowed) {
    return NextResponse.json({ error: "Only PDF, DOC, or DOCX CV files are accepted." }, { status: 400 });
  }

  try {
    const { auth } = getFirebaseAdmin();
    await auth.verifyIdToken(idToken, true);
  } catch {
    return NextResponse.json({ error: "Invalid or expired verification session." }, { status: 401 });
  }

  try {
    const uploaded = await uploadRawAssetToCloudinary(file, "masjid-academy/cv-pending");
    return NextResponse.json({
      cvUrl: uploaded.assetUrl,
      cvPublicId: uploaded.publicId,
      cvResourceType: "raw",
      cvFileName: fileName,
    });
  } catch (cause) {
    return NextResponse.json(
      { error: cause instanceof Error ? cause.message : "Could not upload CV." },
      { status: 502 },
    );
  }
}
