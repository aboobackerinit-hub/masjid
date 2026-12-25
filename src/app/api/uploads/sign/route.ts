import { NextResponse, type NextRequest } from "next/server";
import { createCloudinaryUploadSignature, isCloudinaryConfigured } from "@/lib/cloudinary";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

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

  let body: { kind?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const kind = body.kind === "audio" ? "audio" : body.kind === "image" ? "image" : "pdf";
  return NextResponse.json(createCloudinaryUploadSignature(kind));
}
