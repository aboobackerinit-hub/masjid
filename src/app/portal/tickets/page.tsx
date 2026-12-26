import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { docRow, toMillis } from "@/lib/finance";
import { createSupportTicketAction } from "@/app/portal/tickets/actions";

export const dynamic = "force-dynamic";

const TICKET_CATEGORIES = ["Technical issue", "Payment issue", "Course question", "Tutor concern", "Account problem"];

export default async function SupportTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const isStaff = identity.role === "super_admin"
    || (identity.role === "manager" && (hasWorkspacePermission(identity, "enrollments.read") || hasWorkspacePermission(identity, "applications.manage")));

  const { db } = getFirebaseAdmin();
  const snap = isStaff
    ? await db.collection("supportTickets").limit(1000).get()
    : await db.collection("supportTickets").where("studentUid", "==", identity.uid).limit(200).get();

  const tickets = snap.docs
    .map(docRow)
    .sort((a, b) => (toMillis(b.updatedAt ?? b.createdAt) ?? 0) - (toMillis(a.updatedAt ?? a.createdAt) ?? 0));

  const backHref = identity.role === "super_admin" ? "/portal/admin" : identity.role === "manager" ? "/portal/manager" : identity.role === "tutor" ? "/portal/teaching" : identity.role === "mentor" ? "/portal/mentoring" : "/portal";

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Help &amp; Support Ticket System</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Support Desk</span>
            <h1>Help &amp; Support Tickets</h1>
            <p className="portal-subtle-copy">Private support tickets for technical, payment, course, tutor, or account assistance.</p>
          </div>
        </div>

        {params.error && <p className="form-notice form-error" role="alert">Please provide a valid subject and description.</p>}

        {!isStaff && (
          <section className="manager-section" style={{ marginBottom: 24 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Need help?</span><h2>Open a Support Ticket</h2></div></div>
            <form action={createSupportTicketAction} className="manager-announcement-form">
              <div className="manager-form-grid">
                <label>Category
                  <select name="category" defaultValue="Course question">
                    {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>Subject<input name="subject" required minLength={3} maxLength={140} placeholder="Brief summary of the issue" /></label>
                <label className="manager-form-wide">Description<textarea name="description" rows={3} required minLength={5} maxLength={3000} placeholder="Explain the details so our team can resolve it quickly." /></label>
              </div>
              <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Submit Ticket →</button>
            </form>
          </section>
        )}

        <div className="manager-data-list">
          {tickets.length ? tickets.map((t) => (
            <article className="manager-data-row" key={t.id}>
              <div>
                <strong>{String(t.ticketNumber ?? t.id)} · {String(t.subject ?? "Support Ticket")}</strong>
                <small>
                  {String(t.category ?? "Support")}
                  {isStaff ? ` · ${String(t.studentId ?? "")} ${String(t.studentName ?? "User")}` : ""}
                  {t.assignedAdminName ? ` · Assigned: ${String(t.assignedAdminName)}` : ""}
                </small>
              </div>
              <div className="manager-inline-action">
                <span className={"state-pill " + (["Resolved", "Closed"].includes(String(t.status)) ? "state-active" : "state-pending")}>
                  {String(t.status ?? "Open")}
                </span>
                <Link className="button button-outline" href={`/portal/tickets/${t.id}`}>Open Thread →</Link>
              </div>
            </article>
          )) : <div className="empty-catalog"><div className="empty-symbol">✉</div><div><h3>No support tickets</h3><p>Submit a help ticket above if you need assistance.</p></div></div>}
        </div>
      </div>
    </section>
  );
}
