import { NextResponse, type NextRequest } from "next/server";
import { isCloudinaryConfigured, uploadImageToCloudinary } from "@/lib/cloudinary";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved" || !["super_admin", "manager"].includes(identity.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  if (identity.role === "manager" && !hasWorkspacePermission(identity, "courses.manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isCloudinaryConfigured()) {
    return NextResponse.json({ error: "Cloudinary credentials are not configured on the server." }, { status: 503 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload payload." }, { status: 400 });
  }

  const file = formData.get("file");
  const folderRaw = String(formData.get("folder") ?? "courses");
  const folder = folderRaw === "banners"
    ? "masjid-academy/banners"
    : folderRaw === "assets"
      ? "masjid-academy/assets"
      : "masjid-academy/courses";

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Please select an image file." }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "Use JPG, PNG, or WebP images." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image must be 5 MB or smaller." }, { status: 400 });
  }

  try {
    const result = await uploadImageToCloudinary(file, folder);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({
      error: err instanceof Error ? err.message : "Image upload failed.",
    }, { status: 500 });
  }
}
