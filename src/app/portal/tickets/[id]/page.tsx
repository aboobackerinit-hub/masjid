import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { replySupportTicketAction } from "@/app/portal/tickets/actions";

export const dynamic = "force-dynamic";

export default async function SupportTicketThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();

  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const snap = await db.collection("supportTickets").doc(id).get();
  if (!snap.exists) notFound();
  const ticket = snap.data() ?? {};

  const isStaff = identity.role === "super_admin"
    || (identity.role === "manager" && (hasWorkspacePermission(identity, "enrollments.read") || hasWorkspacePermission(identity, "applications.manage")));
  if (!isStaff && String(ticket.studentUid ?? "") !== identity.uid) {
    redirect("/portal/tickets");
  }

  const staffSnap = isStaff ? await db.collection("profiles").where("role", "in", ["super_admin", "manager"]).limit(30).get() : null;
  const responses = Array.isArray(ticket.responses) ? ticket.responses : [];

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href="/portal/tickets">← All Tickets</Link>
          <span className="eyebrow">{String(ticket.ticketNumber ?? id)} · {String(ticket.status ?? "Open")}</span>
        </div>

        <div className="manager-refund-card">
          <span className="state-pill state-active">{String(ticket.category ?? "Support")} · {String(ticket.status ?? "Open")}</span>
          <h1 style={{ marginTop: 8 }}>{String(ticket.subject ?? "Ticket")}</h1>
          <p className="portal-subtle-copy">
            Opened by {String(ticket.studentName ?? "User")} {ticket.studentId ? `(${String(ticket.studentId)})` : ""}
            {ticket.assignedAdminName ? ` · Assigned Admin: ${String(ticket.assignedAdminName)}` : ""}
          </p>
          <p className="manager-refund-reason" style={{ marginTop: 12 }}>{String(ticket.description ?? "")}</p>
          {ticket.resolutionNotes && <p className="form-notice form-success">Resolution: {String(ticket.resolutionNotes)}</p>}
        </div>

        {query.saved && <p className="form-notice form-success" role="status" style={{ marginTop: 12 }}>Ticket updated.</p>}

        <div className="manager-data-list" style={{ marginTop: 18 }}>
          {responses.map((r: { id?: string; senderName?: string; senderRole?: string; message?: string; createdAt?: string }) => (
            <article className="manager-data-row" key={r.id ?? r.createdAt}>
              <div>
                <strong>{r.senderName ?? "Participant"} ({String(r.senderRole ?? "user").replaceAll("_", " ")})</strong>
                <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{r.message ?? ""}</p>
                <small>{r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN") : ""}</small>
              </div>
            </article>
          ))}
        </div>

        <form action={replySupportTicketAction} className="manager-announcement-form" style={{ marginTop: 18 }}>
          <input type="hidden" name="ticketId" value={id} />
          <div className="manager-form-grid">
            <label className="manager-form-wide">Add Reply<textarea name="message" rows={3} maxLength={2000} placeholder="Write a response…" required={!isStaff} /></label>
            {isStaff && (
              <>
                <label>Status
                  <select name="status" defaultValue={String(ticket.status ?? "Open")}>
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Waiting for User">Waiting for User</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                  </select>
                </label>
                <label>Assign Admin
                  <select name="assignedAdminUid" defaultValue={String(ticket.assignedAdminUid ?? "")}>
                    <option value="">Unassigned</option>
                    {(staffSnap?.docs ?? []).map((s) => (
                      <option key={s.id} value={s.id}>{String(s.data().displayName ?? "Staff")}</option>
                    ))}
                  </select>
                </label>
                <label className="manager-form-wide">Resolution Notes<input name="resolutionNotes" defaultValue={String(ticket.resolutionNotes ?? "")} maxLength={800} /></label>
              </>
            )}
          </div>
          <button className="button button-primary" type="submit" style={{ marginTop: 12 }}>Send / Update Ticket →</button>
        </form>
      </div>
    </section>
  );
}
