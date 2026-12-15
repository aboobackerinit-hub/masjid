import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") ?? "";
  const code = url.searchParams.get("oobCode") ?? "";
  if (mode === "resetPassword" && code) {
    return NextResponse.redirect(new URL("/reset-password?oobCode=" + encodeURIComponent(code), url.origin));
  }
  if (mode === "verifyEmail" && code) {
    return NextResponse.redirect(new URL("/auth/verify-email?oobCode=" + encodeURIComponent(code), url.origin));
  }
  const rawNext = url.searchParams.get("next") ?? "/portal";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/portal";
  return NextResponse.redirect(new URL(next, url.origin));
}
