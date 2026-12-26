import { NextResponse, type NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

function docKey(uid: string, bookKey: string) {
  const safeBook = bookKey.replace(/[^A-Za-z0-9_:-]/g, "_").slice(0, 140);
  return `${uid}_${safeBook}`;
}

export async function GET(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const listMode = request.nextUrl.searchParams.get("list") === "1";
  const { db } = getFirebaseAdmin();

  if (listMode) {
    const snap = await db.collection("kithaabProgress").where("uid", "==", identity.uid).limit(20).get();
    const items = snap.docs
      .map((d) => ({
        bookKey: String(d.data().bookKey ?? ""),
        title: String(d.data().title ?? "Kithaab"),
        lastPage: Number(d.data().lastPage ?? 1),
        totalPages: Number(d.data().totalPages ?? 0),
        bookmarks: Array.isArray(d.data().bookmarks) ? d.data().bookmarks : [],
        updatedAtMs: d.data().updatedAt?.toMillis?.() ?? 0,
      }))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 8);
    return NextResponse.json({ items });
  }

  const bookKey = String(request.nextUrl.searchParams.get("bookKey") ?? "").trim();
  if (!bookKey) return NextResponse.json({ lastPage: 1, bookmarks: [] });
  const snap = await db.collection("kithaabProgress").doc(docKey(identity.uid, bookKey)).get();
  if (!snap.exists) return NextResponse.json({ lastPage: 1, bookmarks: [] });
  const data = snap.data() ?? {};
  return NextResponse.json({
    lastPage: Number(data.lastPage ?? 1),
    totalPages: Number(data.totalPages ?? 0),
    bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks.filter((n): n is number => typeof n === "number") : [],
  });
}

export async function POST(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { bookKey?: string; title?: string; lastPage?: number; totalPages?: number; bookmarks?: number[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const bookKey = String(body.bookKey ?? "").trim().slice(0, 140);
  if (!bookKey) return NextResponse.json({ error: "Missing bookKey" }, { status: 400 });

  const lastPage = Math.max(1, Math.min(5000, Math.floor(Number(body.lastPage ?? 1) || 1)));
  const totalPages = Math.max(0, Math.min(5000, Math.floor(Number(body.totalPages ?? 0) || 0)));
  const bookmarks = Array.isArray(body.bookmarks)
    ? Array.from(new Set(body.bookmarks.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 1 && n <= 5000))).sort((a, b) => a - b).slice(0, 100)
    : [];

  const { db } = getFirebaseAdmin();
  await db.collection("kithaabProgress").doc(docKey(identity.uid, bookKey)).set({
    uid: identity.uid,
    bookKey,
    title: String(body.title ?? "Kithaab").slice(0, 140),
    lastPage,
    totalPages,
    bookmarks,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  return NextResponse.json({ ok: true, lastPage, bookmarks });
}
