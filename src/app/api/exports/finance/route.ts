import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { buildCsvDocument, isWithinRange, toMillis } from "@/lib/finance";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (identity.role !== "super_admin" && !(identity.role === "manager" && hasWorkspacePermission(identity, "payments.read"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const fromIso = String(request.nextUrl.searchParams.get("from") ?? "").trim();
  const toIso = String(request.nextUrl.searchParams.get("to") ?? "").trim();

  const { db } = getFirebaseAdmin();
  const [paymentsSnap, feesSnap, expensesSnap, payoutsSnap, qardSnap] = await Promise.all([
    db.collection("payments").limit(2000).get(),
    db.collection("feeCollections").limit(2000).get(),
    db.collection("expenses").limit(2000).get(),
    db.collection("tutorRemunerations").limit(2000).get(),
    db.collection("qardLoans").limit(500).get(),
  ]);

  const rows: Array<Array<unknown>> = [];
  paymentsSnap.docs.forEach((doc) => {
    const d = doc.data();
    const ms = toMillis(d.paidAt ?? d.createdAt);
    if (!isWithinRange(ms, fromIso, toIso)) return;
    rows.push(["Online Payment", ms ? new Date(ms).toISOString().slice(0, 10) : "", String(d.courseId ?? ""), Number(d.amountInr ?? 0), String(d.state ?? ""), String(d.providerPaymentId ?? doc.id), "Revenue (if paid)"]);
  });
  feesSnap.docs.forEach((doc) => {
    const d = doc.data();
    const ms = toMillis(d.collectedAt ?? d.createdAt);
    if (!isWithinRange(ms, fromIso, toIso)) return;
    rows.push(["Fee Collection", ms ? new Date(ms).toISOString().slice(0, 10) : "", `${String(d.studentName ?? "")} · ${String(d.courseTitle ?? "")}`, Number(d.amountInr ?? 0), String(d.status ?? ""), String(d.reference ?? doc.id), "Revenue (if paid)"]);
  });
  expensesSnap.docs.forEach((doc) => {
    const d = doc.data();
    const ms = toMillis(d.expenseDate ?? d.createdAt);
    if (!isWithinRange(ms, fromIso, toIso)) return;
    rows.push(["Expense", ms ? new Date(ms).toISOString().slice(0, 10) : "", `${String(d.category ?? "")}: ${String(d.title ?? "")}`, -Math.abs(Number(d.amountInr ?? 0)), "paid", String(d.reference ?? doc.id), "Operating Expense"]);
  });
  payoutsSnap.docs.forEach((doc) => {
    const d = doc.data();
    const ms = toMillis(d.date ?? d.createdAt);
    if (!isWithinRange(ms, fromIso, toIso)) return;
    rows.push(["Tutor Mukafa'ah", ms ? new Date(ms).toISOString().slice(0, 10) : "", `${String(d.tutorName ?? "")} · ${String(d.courseTitle ?? "")}`, -Math.abs(Number(d.amountInr ?? 0)), String(d.status ?? "pending"), doc.id, "Instructor Payout"]);
  });
  qardSnap.docs.forEach((doc) => {
    const d = doc.data();
    const ms = toMillis(d.dateReceived ?? d.createdAt);
    if (!isWithinRange(ms, fromIso, toIso)) return;
    rows.push(["Qard Hasan Loan (Separate Liability)", ms ? new Date(ms).toISOString().slice(0, 10) : "", `Lender: ${String(d.lenderName ?? "")} (Repaid ₹${Number(d.repaidInr ?? 0)})`, Number(d.principalInr ?? 0), String(d.status ?? "active"), String(d.reference ?? doc.id), "NON-REVENUE LOAN"]);
  });

  const csv = buildCsvDocument(
    ["Ledger Type", "Date", "Description", "Amount (INR)", "Status", "Reference", "Accounting Classification"],
    rows,
  );

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="masjid-academy-finance.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
