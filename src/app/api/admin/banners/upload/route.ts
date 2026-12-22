import { NextResponse, type NextRequest } from "next/server";
import { isCloudinaryConfigured, uploadImageToCloudinary } from "@/lib/cloudinary";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.role !== "super_admin" || identity.approvalStatus !== "approved") {
    return NextResponse.json({ error: "Only approved Super Admins can upload banners." }, { status: 403 });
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

  const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File && entry.size > 0);
  if (!files.length) {
    return NextResponse.json({ error: "Select at least one image file." }, { status: 400 });
  }

  try {
    const uploaded: { imageUrl: string; storagePath: string; name: string }[] = [];
    for (const file of files) {
      if (!ALLOWED_TYPES.has(file.type)) {
        return NextResponse.json({ error: `Unsupported format (${file.name}). Use JPG, PNG, or WebP.` }, { status: 400 });
      }
      if (file.size > MAX_BYTES) {
        return NextResponse.json({ error: `${file.name} exceeds the 5 MB size limit.` }, { status: 400 });
      }
      const { imageUrl, publicId } = await uploadImageToCloudinary(file, "masjid-academy/banners");
      uploaded.push({ imageUrl, storagePath: publicId, name: file.name });
    }
    return NextResponse.json({ uploaded });
  } catch (err) {
    return NextResponse.json({
      error: err instanceof Error ? err.message : "Banner image upload failed.",
    }, { status: 500 });
  }
}
