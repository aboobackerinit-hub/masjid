import { NextResponse, type NextRequest } from "next/server";
import { getCloudinarySignedDownloadUrl } from "@/lib/cloudinary";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const canView = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "applications.manage"));
  if (!canView) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const uid = String(request.nextUrl.searchParams.get("uid") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    return NextResponse.json({ error: "Invalid applicant ID" }, { status: 400 });
  }

  const { db } = getFirebaseAdmin();
  const snap = await db.collection("profiles").doc(uid).get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Applicant not found" }, { status: 404 });
  }

  const data = snap.data() ?? {};
  const cvUrl = data.cvUrl ? String(data.cvUrl) : "";
  if (!cvUrl || !/^https:\/\/res\.cloudinary\.com\//i.test(cvUrl)) {
    return NextResponse.json({ error: "No temporary CV available (may have already been deleted after review)." }, { status: 404 });
  }

  const fileName = String(data.cvFileName ?? "applicant-cv.pdf").replace(/[^\w.\- ]+/g, "_");
  const signedUrl = getCloudinarySignedDownloadUrl(cvUrl) ?? cvUrl;
  const upstream = await fetch(signedUrl);
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: "CV file could not be retrieved." }, { status: 502 });
  }

  const isPdf = /\.pdf$/i.test(fileName) || upstream.headers.get("content-type")?.includes("pdf");
  const contentType = isPdf
    ? "application/pdf"
    : /\.docx$/i.test(fileName)
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : /\.doc$/i.test(fileName)
        ? "application/msword"
        : "application/octet-stream";

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
