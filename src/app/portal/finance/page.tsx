import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { formatPrice } from "@/lib/courses";
import { docRow, isWithinRange, toMillis } from "@/lib/finance";
import {
  createQardLoanAction,
  recordExpenseAction,
  recordFeeCollectionAction,
  recordQardRepaymentAction,
  saveGoogleSheetsWebhookAction,
  toggleFeeCollectionStatusAction,
} from "@/app/portal/finance/actions";

export const dynamic = "force-dynamic";

function dateText(value: unknown) {
  const ms = toMillis(value);
  if (ms === null) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(ms));
}

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; month?: string; year?: string; from?: string; to?: string; saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved" || !["super_admin", "manager"].includes(identity.role)) {
    redirect("/portal");
  }
  if (identity.role !== "super_admin" && !hasWorkspacePermission(identity, "payments.read")) {
    redirect("/portal/manager?access=restricted");
  }

  const params = await searchParams;
  const nowIst = new Date(Date.now() + 5.5 * 3600000);
  const currentMonth = nowIst.toISOString().slice(0, 7);
  const currentYear = nowIst.toISOString().slice(0, 4);
  const period = ["month", "year", "custom", "all"].includes(String(params.period ?? "")) ? String(params.period) : "month";
  const selectedMonth = /^\d{4}-\d{2}$/.test(String(params.month ?? "")) ? String(params.month) : currentMonth;
  const selectedYear = /^\d{4}$/.test(String(params.year ?? "")) ? String(params.year) : currentYear;

  let fromIso = "";
  let toIso = "";
  if (period === "month") {
    const [y, m] = selectedMonth.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    fromIso = `${selectedMonth}-01`;
    toIso = `${selectedMonth}-${String(lastDay).padStart(2, "0")}`;
  } else if (period === "year") {
    fromIso = `${selectedYear}-01-01`;
    toIso = `${selectedYear}-12-31`;
  } else if (period === "custom") {
    fromIso = /^\d{4}-\d{2}-\d{2}$/.test(String(params.from ?? "")) ? String(params.from) : "";
    toIso = /^\d{4}-\d{2}-\d{2}$/.test(String(params.to ?? "")) ? String(params.to) : "";
  }

  const { db } = getFirebaseAdmin();
  const [
    paymentsSnap,
    feeCollectionsSnap,
    expensesSnap,
    remunerationsSnap,
    refundsSnap,
    qardSnap,
    studentsSnap,
    tutorsSnap,
    coursesSnap,
    financeSettingsDoc,
  ] = await Promise.all([
    db.collection("payments").limit(2000).get(),
    db.collection("feeCollections").limit(2000).get(),
    db.collection("expenses").limit(2000).get(),
    db.collection("tutorRemunerations").limit(2000).get(),
    db.collection("refundRequests").limit(500).get(),
    db.collection("qardLoans").limit(500).get(),
    db.collection("profiles").where("role", "==", "student").limit(2000).get(),
    db.collection("profiles").where("role", "==", "tutor").limit(500).get(),
    db.collection("courses").limit(500).get(),
    db.collection("academySettings").doc("finance").get(),
  ]);

  const studentMap = new Map(studentsSnap.docs.map((d) => [d.id, d.data()]));
  const courseMap = new Map(coursesSnap.docs.map((d) => [d.id, d.data()]));

  const razorpayPayments = paymentsSnap.docs
    .map(docRow)
    .filter((p) => isWithinRange(toMillis(p.paidAt ?? p.createdAt), fromIso, toIso));

  const feeCollections = feeCollectionsSnap.docs
    .map(docRow)
    .filter((f) => isWithinRange(toMillis(f.collectedAt ?? f.createdAt), fromIso, toIso));

  const expenses = expensesSnap.docs
    .map(docRow)
    .filter((e) => isWithinRange(toMillis(e.expenseDate ?? e.createdAt), fromIso, toIso));

  const tutorPayouts = remunerationsSnap.docs
    .map(docRow)
    .filter((r) => isWithinRange(toMillis(r.date ?? r.createdAt), fromIso, toIso));

  const refunds = refundsSnap.docs
    .map(docRow)
    .filter((r) => isWithinRange(toMillis(r.createdAt), fromIso, toIso));

  const onlinePaidTotal = razorpayPayments.filter((p) => p.state === "paid").reduce((s, p) => s + Number(p.amountInr ?? 0), 0);
  const directPaidTotal = feeCollections.filter((f) => f.status === "paid").reduce((s, f) => s + Number(f.amountInr ?? 0), 0);
  const operatingRevenue = onlinePaidTotal + directPaidTotal;

  const onlinePending = razorpayPayments.filter((p) => p.state === "pending").reduce((s, p) => s + Number(p.amountInr ?? 0), 0);
  const directPending = feeCollections.filter((f) => f.status === "pending").reduce((s, f) => s + Number(f.amountInr ?? 0), 0);
  const pendingFeesTotal = onlinePending + directPending;

  const expensesTotal = expenses.reduce((s, e) => s + Number(e.amountInr ?? 0), 0);
  const tutorPaidTotal = tutorPayouts.filter((r) => r.status === "received").reduce((s, r) => s + Number(r.amountInr ?? 0), 0);
  const tutorPendingTotal = tutorPayouts.filter((r) => r.status !== "received").reduce((s, r) => s + Number(r.amountInr ?? 0), 0);

  const paymentById = new Map(paymentsSnap.docs.map((d) => [d.id, d.data()]));
  const refundedTotal = refunds
    .filter((r) => r.status === "refunded" || r.status === "approved")
    .reduce((s, r) => s + Number(paymentById.get(String(r.paymentId ?? ""))?.amountInr ?? 0), 0);

  const totalOutflow = expensesTotal + tutorPaidTotal + refundedTotal;
  const netOperatingBalance = operatingRevenue - totalOutflow;

  const tutorPendingByUid = new Map<string, { pendingAmount: number; pendingCount: number; paidAmount: number }>();
  remunerationsSnap.docs.forEach((doc) => {
    const r = doc.data();
    const uid = String(r.tutorUid ?? "");
    if (!uid) return;
    const prev = tutorPendingByUid.get(uid) ?? { pendingAmount: 0, pendingCount: 0, paidAmount: 0 };
    const amt = Number(r.amountInr ?? 0);
    if (r.status === "received") {
      prev.paidAmount += amt;
    } else {
      prev.pendingAmount += amt;
      prev.pendingCount += 1;
    }
    tutorPendingByUid.set(uid, prev);
  });
  const tutorDuesRows = tutorsSnap.docs
    .filter((d) => d.data().approvalStatus === "approved")
    .map((d) => {
      const stats = tutorPendingByUid.get(d.id) ?? { pendingAmount: 0, pendingCount: 0, paidAmount: 0 };
      const bank = (d.data().bankDetails ?? {}) as { accountNumber?: string; bankName?: string };
      return {
        uid: d.id,
        name: String(d.data().displayName ?? "Tutor"),
        matId: String(d.data().matId ?? ""),
        hasBank: Boolean(bank.accountNumber),
        bankSummary: bank.accountNumber ? `${bank.bankName ?? "Bank"} · ${bank.accountNumber}` : "Bank pending",
        ...stats,
      };
    })
    .sort((a, b) => b.pendingAmount - a.pendingAmount || a.name.localeCompare(b.name));

  // Separate Qard Hasan Ledger (strictly excluded from revenue/profit!)
  const qardLoans = qardSnap.docs.map((d) => {
    const data = d.data();
    const principal = Number(data.principalInr ?? 0);
    const repaid = Number(data.repaidInr ?? 0);
    const outstanding = Math.max(0, principal - repaid);
    return {
      id: d.id,
      lenderName: String(data.lenderName ?? "Lender"),
      lenderContact: String(data.lenderContact ?? ""),
      principalInr: principal,
      repaidInr: repaid,
      outstandingInr: outstanding,
      dateReceived: data.dateReceived,
      lastRepaymentDate: data.lastRepaymentDate,
      reference: String(data.reference ?? ""),
      notes: String(data.notes ?? ""),
      status: outstanding <= 0 ? "repaid" : String(data.status ?? "active"),
      repayments: Array.isArray(data.repayments) ? data.repayments : [],
    };
  });
  const totalQardPrincipal = qardLoans.reduce((s, l) => s + l.principalInr, 0);
  const totalQardRepaid = qardLoans.reduce((s, l) => s + l.repaidInr, 0);
  const totalQardOutstanding = qardLoans.reduce((s, l) => s + l.outstandingInr, 0);

  const sheetsUrl = financeSettingsDoc.exists ? String(financeSettingsDoc.data()?.sheetsWebhookUrl ?? "") : "";
  const canManageQard = identity.role === "super_admin" || hasWorkspacePermission(identity, "payments.refund");
  const exportUrl = `/api/exports/finance?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`;

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={identity.role === "super_admin" ? "/portal/admin" : "/portal/manager"}>← Workspace</Link>
          <span className="eyebrow">Finance, Accounting &amp; Qard Hasan Ledger</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Masjid Academy Treasury</span>
            <h1>Financial Accounting</h1>
            <p className="portal-subtle-copy">Course collections, pending dues, tutor payouts, expenses, net balance &amp; strictly separate interest-free Qard Hasan loan ledger.</p>
          </div>
          <a className="button button-primary" href={exportUrl}>Export CSV Report ↗</a>
        </div>

        {params.saved && <p className="form-notice form-success" role="status">Financial record saved safely with audit log.</p>}
        {params.error && <p className="form-notice form-error" role="alert">Could not save financial entry. Check required amounts and permissions.</p>}

        <form method="GET" action="/portal/finance" className="manager-announcement-form" style={{ marginBottom: 20 }}>
          <div className="manager-form-grid">
            <label>Report Period
              <select name="period" defaultValue={period}>
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
                <option value="custom">Custom Date Range</option>
                <option value="all">All Time</option>
              </select>
            </label>
            <label>Month (Monthly view)<input type="month" name="month" defaultValue={selectedMonth} /></label>
            <label>Year (Yearly view)<input type="number" name="year" min="2020" max="2100" defaultValue={selectedYear} /></label>
            <label>From Date (Custom)<input type="date" name="from" defaultValue={fromIso} /></label>
            <label>To Date (Custom)<input type="date" name="to" defaultValue={toIso} /></label>
          </div>
          <div className="manager-inline-action" style={{ marginTop: 12 }}>
            <button className="button button-primary" type="submit">Update Financial View →</button>
            <Link className="button button-outline" href="/portal/finance?period=all">All Time</Link>
          </div>
        </form>

        <div className="portal-stats">
          <article><span>Course Income (Revenue)</span><strong>{formatPrice(operatingRevenue)}</strong></article>
          <article><span>Pending Student Fees</span><strong>{formatPrice(pendingFeesTotal)}</strong></article>
          <article><span>Tutor Mukafa&apos;ah Paid</span><strong>{formatPrice(tutorPaidTotal)}</strong></article>
          <article><span>Operational Expenses</span><strong>{formatPrice(expensesTotal)}</strong></article>
          <article><span>Tutor Pending Dues</span><strong>{formatPrice(tutorPendingTotal)}</strong></article>
          <article><span>Net Operating Balance</span><strong>{formatPrice(netOperatingBalance)}</strong></article>
        </div>

        <section className="manager-section" id="tutor-dues" style={{ marginTop: 26 }}>
          <div className="manager-section-heading">
            <div><span className="eyebrow">Per-tutor Mukafa&apos;ah dues</span><h2>Tutor Pending Salary Breakdown</h2></div>
            <p>See exact unpaid Mukafa&apos;ah balance owed to each tutor across all recorded classes.</p>
          </div>
          <div className="manager-data-list">
            {tutorDuesRows.length ? tutorDuesRows.map((t) => (
              <article className="manager-data-row" key={t.uid}>
                <div>
                  <strong>{t.name}{t.matId ? ` · ${t.matId}` : ""}</strong>
                  <small>
                    Pending Balance: <strong>{formatPrice(t.pendingAmount)}</strong> ({t.pendingCount} unpaid {t.pendingCount === 1 ? "entry" : "entries"}) · Total Paid: {formatPrice(t.paidAmount)} · {t.bankSummary}
                  </small>
                </div>
                <div className="manager-inline-action">
                  <span className={"state-pill " + (t.pendingAmount > 0 ? "state-pending" : "state-active")}>
                    {t.pendingAmount > 0 ? `Pay ${formatPrice(t.pendingAmount)}` : "Settled ₹0"}
                  </span>
                  <Link className="button button-outline" href={`/portal/manager?tab=payouts&tutorUid=${encodeURIComponent(t.uid)}`}>
                    Pay / Slip →
                  </Link>
                </div>
              </article>
            )) : <p className="portal-subtle-copy">No approved tutors found.</p>}
          </div>
        </section>

        <section className="manager-section" style={{ marginTop: 26 }}>
          <div className="manager-section-heading"><div><span className="eyebrow">Student fees</span><h2>Record Course Fee Collection</h2></div><p>Log fee receipts collected via WhatsApp admissions, UPI, bank transfer, or cash.</p></div>
          <form action={recordFeeCollectionAction} className="manager-announcement-form">
            <div className="manager-form-grid">
              <label>Student
                <select name="studentUid" required defaultValue="">
                  <option value="" disabled>Select student</option>
                  {studentsSnap.docs.map((s) => (
                    <option key={s.id} value={s.id}>{String(s.data().studentId ?? "")} {String(s.data().displayName ?? "Student")} ({String(s.data().email ?? "")})</option>
                  ))}
                </select>
              </label>
              <label>Course (optional)
                <select name="courseId" defaultValue="">
                  <option value="">General Tuition</option>
                  {coursesSnap.docs.map((c) => <option key={c.id} value={c.id}>{String(c.data().title ?? "Course")}</option>)}
                </select>
              </label>
              <label>Amount (INR ₹)<input name="amountInr" type="number" min="1" step="0.01" required placeholder="1500" /></label>
              <label>Billing Month<input type="month" name="billingMonth" defaultValue={currentMonth} /></label>
              <label>Payment Method<input name="method" defaultValue="UPI / Bank Transfer" maxLength={60} /></label>
              <label>Status
                <select name="status" defaultValue="paid">
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                </select>
              </label>
              <label>Date<input type="date" name="collectedDate" defaultValue={nowIst.toISOString().slice(0, 10)} /></label>
              <label>Reference / Receipt No<input name="reference" maxLength={120} placeholder="UTR / Receipt #" /></label>
            </div>
            <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Save Fee Entry →</button>
          </form>

          <div className="manager-data-list" style={{ marginTop: 14 }}>
            {feeCollections.length ? feeCollections.map((f) => {
              const sData = studentMap.get(String(f.studentUid ?? ""));
              return (
                <article className="manager-data-row" key={f.id}>
                  <div>
                    <strong>{String(f.studentId || sData?.studentId || "")} {String(f.studentName ?? sData?.displayName ?? "Student")} · {formatPrice(Number(f.amountInr ?? 0))}</strong>
                    <small>{String(f.courseTitle ?? "Tuition")} · {String(f.billingMonth ?? "—")} · {String(f.method ?? "Direct")} {f.reference ? `· Ref: ${String(f.reference)}` : ""} · {dateText(f.collectedAt ?? f.createdAt)}</small>
                  </div>
                  <div className="manager-inline-action">
                    <span className={"state-pill " + (f.status === "paid" ? "state-active" : "state-pending")}>{String(f.status)}</span>
                    <form action={toggleFeeCollectionStatusAction}>
                      <input type="hidden" name="entryId" value={f.id} />
                      <input type="hidden" name="nextStatus" value={f.status === "paid" ? "pending" : "paid"} />
                      <button className="button button-outline" type="submit">{f.status === "paid" ? "Mark Pending" : "Mark Paid"}</button>
                    </form>
                  </div>
                </article>
              );
            }) : <p className="portal-subtle-copy">No direct fee collection entries in this period.</p>}
          </div>
        </section>

        <section className="manager-section" style={{ marginTop: 26 }}>
          <div className="manager-section-heading"><div><span className="eyebrow">Operational spending</span><h2>Record Academy Expense</h2></div></div>
          <form action={recordExpenseAction} className="manager-announcement-form">
            <div className="manager-form-grid">
              <label>Expense Title<input name="title" required minLength={2} maxLength={140} placeholder="Zoom/Jitsi server, Hosting, Office" /></label>
              <label>Category
                <select name="category" defaultValue="Operations">
                  <option value="Operations">Operations</option>
                  <option value="Infrastructure & IT">Infrastructure &amp; IT</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Administration">Administration</option>
                  <option value="Study Materials & Printing">Study Materials &amp; Printing</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label>Amount (INR ₹)<input name="amountInr" type="number" min="1" step="0.01" required placeholder="2500" /></label>
              <label>Date<input type="date" name="expenseDate" defaultValue={nowIst.toISOString().slice(0, 10)} /></label>
              <label>Vendor / Payee<input name="vendor" maxLength={100} placeholder="Vendor name" /></label>
              <label>Reference / Bill No<input name="reference" maxLength={120} placeholder="Invoice #" /></label>
              <label className="manager-form-wide">Notes<input name="notes" maxLength={500} placeholder="Details" /></label>
            </div>
            <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Save Expense →</button>
          </form>

          <div className="manager-data-list" style={{ marginTop: 14 }}>
            {expenses.length ? expenses.map((e) => (
              <article className="manager-data-row" key={e.id}>
                <div>
                  <strong>{String(e.title ?? "Expense")} · {formatPrice(Number(e.amountInr ?? 0))}</strong>
                  <small>{String(e.category ?? "Operations")}{e.vendor ? ` · ${String(e.vendor)}` : ""}{e.reference ? ` · Ref: ${String(e.reference)}` : ""} · {dateText(e.expenseDate ?? e.createdAt)}</small>
                </div>
                <span className="state-pill state-pending">Expense</span>
              </article>
            )) : <p className="portal-subtle-copy">No operational expenses in this period.</p>}
          </div>
        </section>

        <section className="manager-section" id="qard-hasan" style={{ marginTop: 32 }}>
          <div className="manager-section-heading">
            <div><span className="eyebrow">Interest-free liability ledger</span><h2>Qard Hasan (Benevolent Loan) Ledger</h2></div>
            <p>Strictly excluded from course revenue &amp; operating profit. Zero interest calculated or promised.</p>
          </div>
          <div className="portal-stats" style={{ marginBottom: 16 }}>
            <article><span>Qard Principal Received</span><strong>{formatPrice(totalQardPrincipal)}</strong></article>
            <article><span>Total Repaid</span><strong>{formatPrice(totalQardRepaid)}</strong></article>
            <article><span>Outstanding Loan Balance</span><strong>{formatPrice(totalQardOutstanding)}</strong></article>
          </div>

          {canManageQard && (
            <form action={createQardLoanAction} className="manager-announcement-form" style={{ marginBottom: 18 }}>
              <div className="manager-form-grid">
                <label>Lender Name<input name="lenderName" required minLength={2} maxLength={120} placeholder="Full name" /></label>
                <label>Lender Contact<input name="lenderContact" maxLength={80} placeholder="Phone or email" /></label>
                <label>Principal Amount Received (INR ₹)<input name="principalInr" type="number" min="1" step="0.01" required placeholder="50000" /></label>
                <label>Date Received<input type="date" name="dateReceived" defaultValue={nowIst.toISOString().slice(0, 10)} /></label>
                <label>Transaction Reference<input name="reference" maxLength={120} placeholder="Bank UTR / Receipt #" /></label>
                <label>Notes<input name="notes" maxLength={500} placeholder="Interest-free Qard Hasan terms" /></label>
              </div>
              <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Record Qard Hasan Loan →</button>
            </form>
          )}

          <div className="manager-data-list">
            {(() => {
              const activeQard = qardLoans.filter((l) => l.status !== "repaid" && l.outstandingInr > 0);
              const settledQard = qardLoans.filter((l) => l.status === "repaid" || l.outstandingInr <= 0);
              return (
                <>
                  {activeQard.length ? activeQard.map((loan) => (
                    <article className="manager-refund-card" key={loan.id}>
                      <div className="manager-refund-head">
                        <div>
                          <span className="state-pill state-pending">Active Qard</span>
                          <h3>{loan.lenderName} · Principal {formatPrice(loan.principalInr)}</h3>
                          <p>Received: {dateText(loan.dateReceived)} · Repaid: <strong>{formatPrice(loan.repaidInr)}</strong> · Outstanding: <strong>{formatPrice(loan.outstandingInr)}</strong>{loan.reference ? ` · Ref: ${loan.reference}` : ""}</p>
                        </div>
                        <small>{loan.lastRepaymentDate ? `Last repaid ${dateText(loan.lastRepaymentDate)}` : "No repayments yet"}</small>
                      </div>
                      {loan.notes && <p className="portal-subtle-copy">{loan.notes}</p>}
                      {loan.repayments.length > 0 && (
                        <p className="portal-subtle-copy">
                          Repayments: {loan.repayments.map((r: { date?: string; amountInr?: number; reference?: string | null }) => `${r.date ?? "—"}: ₹${Number(r.amountInr ?? 0)}${r.reference ? ` (${r.reference})` : ""}`).join(" · ")}
                        </p>
                      )}
                      {canManageQard && (
                        <div className="manager-inline-action" style={{ marginTop: 10, flexWrap: "wrap", gap: 10 }}>
                          <form action={recordQardRepaymentAction} className="manager-inline-action">
                            <input type="hidden" name="loanId" value={loan.id} />
                            <input name="amountInr" type="number" min="1" max={loan.outstandingInr} step="0.01" required defaultValue={loan.outstandingInr} placeholder="Repay ₹" aria-label="Repayment amount" style={{ width: 120 }} />
                            <input name="repaymentDate" type="date" defaultValue={nowIst.toISOString().slice(0, 10)} aria-label="Repayment date" />
                            <input name="reference" maxLength={120} placeholder="Ref #" aria-label="Reference" style={{ width: 120 }} />
                            <button className="button button-primary" type="submit">Record Repayment →</button>
                          </form>
                        </div>
                      )}
                    </article>
                  )) : <p className="portal-subtle-copy">No active outstanding Qard Hasan loans.</p>}

                  {settledQard.length > 0 && (
                    <details className="manager-course-details" style={{ marginTop: 12 }}>
                      <summary>
                        <div>
                          <span className="state-pill state-active">Settled</span>
                          <h3>Cleared Qard Hasan History ({settledQard.length})</h3>
                          <p>Paid-off loans are cleared from active balance and archived here for audit records.</p>
                        </div>
                        <span className="manager-disclosure">View history ⌄</span>
                      </summary>
                      <div className="manager-data-list" style={{ marginTop: 12 }}>
                        {settledQard.map((loan) => (
                          <article className="manager-data-row" key={loan.id}>
                            <div>
                              <strong>{loan.lenderName} · Principal {formatPrice(loan.principalInr)}</strong>
                              <small>
                                Received: {dateText(loan.dateReceived)} · Repaid in full ({formatPrice(loan.repaidInr)})
                                {loan.lastRepaymentDate ? ` · Closed ${dateText(loan.lastRepaymentDate)}` : ""}
                              </small>
                            </div>
                            <span className="state-pill state-active">Cleared ₹0</span>
                          </article>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              );
            })()}
          </div>
        </section>

        {identity.role === "super_admin" && (
          <section className="manager-section" style={{ marginTop: 28 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Optional free sync</span><h2>Google Sheets Webhook Integration</h2></div><p>Optional free Google Apps Script URL (`https://script.google.com/...`) if you want automated sheet sync alongside CSV export.</p></div>
            <form action={saveGoogleSheetsWebhookAction} className="manager-announcement-form">
              <div className="manager-form-grid">
                <label className="manager-form-wide">Google Apps Script Web App URL (optional)<input name="sheetsWebhookUrl" type="url" maxLength={400} defaultValue={sheetsUrl} placeholder="https://script.google.com/macros/s/.../exec" /></label>
              </div>
              <button className="button button-outline" type="submit" style={{ marginTop: 10 }}>Save Webhook Setting</button>
            </form>
          </section>
        )}

        <div className="portal-subtle-copy" style={{ marginTop: 20 }}>
          Course references indexed: {courseMap.size} · Razorpay transactions in period: {razorpayPayments.length} · Refunds in period: {refunds.length} ({formatPrice(refundedTotal)}).
        </div>
      </div>
    </section>
  );
}
