import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { createAcademyUserAction, editAcademyUserAction, saveManagerPermissionsAction } from "@/app/portal/admin/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const dynamic = "force-dynamic";

type AdminProfileRow = {
  id: string;
  displayName?: string;
  email?: string;
  role?: string;
  approvalStatus?: string;
  permissions?: unknown;
};

const permissionOptions = [
  ["courses.read", "Read all courses"],
  ["courses.approve", "Approve tutor courses"],
  ["courses.manage", "Manage homepage courses"],
  ["enrollments.read", "Read enrollments"],
  ["enrollments.manage", "Manage enrollments"],
  ["applications.manage", "Approve tutors and mentors"],
  ["payments.read", "Read payment records"],
  ["payments.refund", "Review and issue refunds"],
  ["announcements.manage", "Post updates and live classes"],
];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string; updated?: string; permissions?: string; created?: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");
  const { db } = getFirebaseAdmin();
  const [profilesSnapshot, coursesSnapshot, enrollmentsSnapshot, paymentsSnapshot] = await Promise.all([
    db.collection("profiles").limit(250).get(),
    db.collection("courses").limit(500).get(),
    db.collection("enrollments").limit(1000).get(),
    db.collection("payments").limit(1000).get(),
  ]);
  const profiles = profilesSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as AdminProfileRow[];
  const managers = profiles.filter((profile) => profile.role === "manager");
  const counts = [
    ["Students", profiles.filter((profile) => profile.role === "student").length],
    ["Tutors", profiles.filter((profile) => profile.role === "tutor").length],
    ["Mentors", profiles.filter((profile) => profile.role === "mentor").length],
    ["Managers", managers.length],
    ["Courses", coursesSnapshot.size],
    ["Enrollments", enrollmentsSnapshot.size],
    ["Paid transactions", paymentsSnapshot.docs.filter((doc) => doc.data().state === "paid").length],
  ];
  const permissionsByManager = new Map<string, Set<string>>();
  for (const profile of managers) permissionsByManager.set(profile.id, new Set(Array.isArray(profile.permissions) ? profile.permissions : []));

  return <section className="section portal-page"><div className="shell"><div className="portal-subnav"><Link className="back-link" href="/portal">← Portal home</Link><span className="eyebrow">Super administrator</span></div><div className="portal-topline"><div className="page-intro admin-intro"><span className="eyebrow">Academy overview</span><h1>Manage with <em>care.</em></h1><p>Full super-administrator control across Manager, Tutor, Mentor, and Student workspaces.</p></div><LogoutButton /></div>
    {params.updated && <p className="form-notice form-success" role="status">User access updated. That account must sign in again.</p>}{params.permissions && <p className="form-notice form-success" role="status">Manager permissions saved. That account must sign in again.</p>}{params.created && <p className="form-notice form-success" role="status">Account created and approved in Firebase.</p>}{params.error && <p className="form-notice form-error" role="alert">{params.error === "last-admin" ? "The platform must retain at least one active super administrator." : params.error === "create-user" ? "Could not create that account. Check name, valid email, and password (6+ chars)." : "The change was not applied. Check the account and access rules."}</p>}
    <div className="admin-stat-grid">{counts.map(([label, count]) => <article key={String(label)}><span>{label}</span><strong>{count}</strong></article>)}</div>
    <div className="admin-section-head"><div><span className="eyebrow">Site-wide controls</span><h2>All academy workspaces</h2></div><p>Open any role workspace directly: Manager media &amp; academics, Tutor live classes, Mentor oversight, or student catalog.</p></div>
    <div className="admin-control-grid">
      <Link href="/portal/admin/banners"><span aria-hidden="true">▤</span><div><strong>Homepage Banner Management</strong><small>Upload promotional banners, schedule dates, reorder &amp; preview.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=courses"><span aria-hidden="true">✳</span><div><strong>Manager · Courses &amp; lessons</strong><small>Create courses, assign tutors/mentors, add video &amp; PDF lessons.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=materials"><span aria-hidden="true">▤</span><div><strong>Manager · Videos &amp; PDF library</strong><small>Publish standalone videos, PDFs, and study materials.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=enrollments"><span aria-hidden="true">◎</span><div><strong>Manager · Academic &amp; students</strong><small>Enroll students, assign mentors to tutors and students.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/teaching"><span aria-hidden="true">▶</span><div><strong>Tutor workspace · Live classes</strong><small>Inspect assigned student courses and start or end live classes.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/mentoring"><span aria-hidden="true">◈</span><div><strong>Mentor workspace · Class control</strong><small>Join and control tutor live classes and student mentoring.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=applications"><span aria-hidden="true">♙</span><div><strong>Tutor &amp; mentor approvals</strong><small>Approve or reject staff applications.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=payments"><span aria-hidden="true">₹</span><div><strong>Payments &amp; refunds</strong><small>Review paid transactions and refund requests.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=announcements"><span aria-hidden="true">◉</span><div><strong>Announcements &amp; live notices</strong><small>Publish updates and schedule student notices.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=reports"><span aria-hidden="true">◷</span><div><strong>Reports (Day / Week / Month)</strong><small>Filter all, class, student, tutor &amp; date reports.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=payouts"><span aria-hidden="true">◈</span><div><strong>Tutor Bank &amp; Mukafa&apos;ah</strong><small>View tutor bank details and send salary payouts.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/review-courses"><span aria-hidden="true">✓</span><div><strong>Tutor course review</strong><small>Review draft courses submitted by tutors.</small></div><b aria-hidden="true">→</b></Link>
    </div>
    <div className="admin-section-head"><div><span className="eyebrow">Direct provisioning</span><h2>Create or update an account</h2></div><p>Create verified Student, Tutor, Mentor, Manager, or Super Admin accounts directly in Firebase.</p></div>
    <form action={createAcademyUserAction} className="manager-announcement-form">
      <div className="manager-form-grid">
        <label>Full name<input name="displayName" required minLength={2} maxLength={100} placeholder="Full name" /></label>
        <label>Email address<input name="email" type="email" required maxLength={254} placeholder="user@example.com" /></label>
        <label>Password (6+ chars, for new accounts)<input name="password" type="password" required minLength={6} placeholder="Temporary password" /></label>
        <label>Role<select name="role" defaultValue="student"><option value="student">Student</option><option value="tutor">Tutor (Teacher)</option><option value="mentor">Mentor</option><option value="manager">Manager</option><option value="super_admin">Super admin</option></select></label>
      </div>
      <button className="button button-primary" type="submit">Create &amp; approve account <span aria-hidden="true">→</span></button>
    </form>
    <div className="admin-section-head"><div><span className="eyebrow">Account governance</span><h2>User access</h2></div><p>Roles are stored as trusted Firebase custom claims. Public registration cannot grant staff access.</p></div>
    <div className="admin-user-list">{profiles.map((row) => <article className="admin-user-row" key={row.id}><div className="admin-user-identity"><span className="portal-avatar">{String(row.displayName ?? "?").charAt(0).toUpperCase()}</span><div><strong>{String(row.displayName ?? "Unnamed account")}</strong><small>{String(row.email ?? "—")} · {String(row.role ?? "student").replaceAll("_", " ")} · {String(row.approvalStatus ?? "approved")}</small></div></div><form action={editAcademyUserAction} className="access-form"><input type="hidden" name="targetUser" value={row.id} /><input name="displayName" defaultValue={String(row.displayName ?? "")} required minLength={2} maxLength={100} aria-label={"Name for " + String(row.email ?? "user")} /><input name="newPassword" type="password" minLength={6} placeholder="New password (optional)" aria-label={"New password for " + String(row.email ?? "user")} /><select name="role" defaultValue={String(row.role ?? "student")} aria-label={"Role for " + String(row.displayName ?? "user")}><option value="student">Student</option><option value="tutor">Tutor</option><option value="mentor">Mentor</option><option value="manager">Manager</option><option value="super_admin">Super admin</option></select><select name="status" defaultValue={String(row.approvalStatus ?? "approved")} aria-label={"Approval status for " + String(row.displayName ?? "user")}><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option></select><button className="button button-outline" type="submit" disabled={row.id === identity.uid}>Save</button></form></article>)}</div>
    <div className="admin-section-head"><div><span className="eyebrow">Permission boundaries</span><h2>Manager permissions</h2></div><p>Each manager receives only the capabilities selected here.</p></div>
    {managers.length ? <div className="manager-permission-list">{managers.map((manager) => <form action={saveManagerPermissionsAction} className="manager-permission-card" key={manager.id}><input type="hidden" name="targetUser" value={manager.id} /><div><h3>{String(manager.displayName ?? "Unnamed manager")}</h3><p>{String(manager.email ?? "")} · Choose the areas this manager can access.</p></div><div className="permission-grid">{permissionOptions.map(([permission, label]) => <label key={permission}><input type="checkbox" name="permission" value={permission} defaultChecked={permissionsByManager.get(manager.id)?.has(permission)} />{label}</label>)}</div><button className="button button-outline" type="submit" disabled={manager.id === identity.uid}>Save permissions</button></form>)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>No managers to configure</h2><p>Assign a manager role to an approved account first.</p></div></div>}
    <div className="admin-section-head"><div><span className="eyebrow">Operational review</span><h2>Course approvals</h2></div><Link className="text-link" href="/portal/review-courses">Open review queue <span aria-hidden="true">→</span></Link></div>
  </div></section>;
}
