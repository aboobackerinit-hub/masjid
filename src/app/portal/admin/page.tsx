import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { PaginationBar } from "@/components/pagination-bar";
import {
  createAcademyUserAction,
  editAcademyUserAction,
  saveManagerPermissionsAction,
  savePlatformSettingsAction,
} from "@/app/portal/admin/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { formatPrice } from "@/lib/courses";
import { currentIstMonthRange, isWithinRange, istTodayRange, toMillis } from "@/lib/finance";

export const dynamic = "force-dynamic";

type AdminProfileRow = {
  id: string;
  displayName?: string;
  email?: string;
  role?: string;
  approvalStatus?: string;
  studentStatus?: string;
  studentId?: string;
  tutorUid?: string;
  bankDetailsSubmitted?: boolean;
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

function dateLabel(value: unknown) {
  const ms = toMillis(value);
  if (ms === null) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; updated?: string; permissions?: string; created?: string; settings?: string; range?: string; from?: string; to?: string; userQ?: string; userRole?: string; page?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");

  const range = ["month", "7d", "today", "custom", "all"].includes(String(params.range ?? "")) ? String(params.range) : "month";
  const today = istTodayRange();
  const month = currentIstMonthRange();
  let fromIso = "";
  let toIso = "";
  if (range === "today") {
    fromIso = today.dateStr;
    toIso = today.dateStr;
  } else if (range === "7d") {
    const start = new Date(Date.now() - 7 * 86400000 + 5.5 * 3600000);
    fromIso = start.toISOString().slice(0, 10);
    toIso = today.dateStr;
  } else if (range === "month") {
    fromIso = `${month.monthKey}-01`;
    toIso = today.dateStr;
  } else if (range === "custom") {
    fromIso = /^\d{4}-\d{2}-\d{2}$/.test(String(params.from ?? "")) ? String(params.from) : "";
    toIso = /^\d{4}-\d{2}-\d{2}$/.test(String(params.to ?? "")) ? String(params.to) : "";
  }

  const { db } = getFirebaseAdmin();
  const [
    profilesSnapshot,
    coursesSnapshot,
    enrollmentsSnapshot,
    paymentsSnapshot,
    feeCollectionsSnap,
    expensesSnap,
    remunerationsSnap,
    refundsSnap,
    liveClassesSnap,
    schedulesSnap,
    taqreerSnap,
    ticketsSnap,
    auditSnap,
    publicSettingsDoc,
  ] = await Promise.all([
    db.collection("profiles").limit(2000).get(),
    db.collection("courses").limit(500).get(),
    db.collection("enrollments").limit(2500).get(),
    db.collection("payments").limit(1500).get(),
    db.collection("feeCollections").limit(1500).get(),
    db.collection("expenses").limit(1500).get(),
    db.collection("tutorRemunerations").limit(1500).get(),
    db.collection("refundRequests").limit(500).get(),
    db.collection("liveClasses").limit(1000).get(),
    db.collection("classSchedules").limit(1000).get(),
    db.collection("taqreerReports").limit(1000).get(),
    db.collection("supportTickets").limit(500).get(),
    db.collection("auditLogs").limit(200).get(),
    db.collection("academySettings").doc("public").get(),
  ]);

  const profiles = profilesSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as AdminProfileRow[];
  const students = profiles.filter((p) => p.role === "student");
  const activeStudents = students.filter((s) => String(s.studentStatus ?? "active") === "active");
  const tutors = profiles.filter((p) => p.role === "tutor");
  const managers = profiles.filter((p) => p.role === "manager");
  const activeCoursesCount = coursesSnapshot.docs.filter((d) => d.data().state === "published").length;

  const pendingStaffApps = profiles.filter((p) => ["tutor", "mentor"].includes(String(p.role)) && p.approvalStatus === "pending");
  const pendingCourses = coursesSnapshot.docs.filter((d) => d.data().state === "pending_approval");
  const pendingRefunds = refundsSnap.docs.filter((d) => ["pending", "reviewing"].includes(String(d.data().status ?? "")));
  const pendingReschedules = schedulesSnap.docs.filter((d) => d.data().rescheduleStatus === "requested");
  const pendingEnrollments = enrollmentsSnapshot.docs.filter((d) => d.data().state === "pending").length;
  const pendingAdmissionsCount = pendingStaffApps.length + pendingEnrollments;
  const totalPendingApprovals = pendingStaffApps.length + pendingCourses.length + pendingRefunds.length + pendingReschedules.length;

  const todaysSchedules = schedulesSnap.docs.filter((d) => {
    const ms = toMillis(d.data().scheduledAt);
    return ms !== null && ms >= today.startMs && ms <= today.endMs && d.data().status !== "cancelled";
  });
  const todaysLiveClasses = liveClassesSnap.docs.filter((d) => {
    const ms = toMillis(d.data().startedAt);
    return ms !== null && ms >= today.startMs && ms <= today.endMs;
  });
  const todaysClassesCount = Math.max(todaysLiveClasses.length, todaysSchedules.length);

  const todaysQualifiedAttendance = liveClassesSnap.docs.filter((d) => {
    const data = d.data();
    const ms = toMillis(data.startedAt ?? data.updatedAt);
    return ms !== null && ms >= today.startMs && ms <= today.endMs && Boolean(data.attendanceQualified || data.remunerationRecorded);
  }).length;
  const todaysTaqreerAttendance = taqreerSnap.docs.filter((d) => {
    const ms = toMillis(d.data().createdAt);
    return ms !== null && ms >= today.startMs && ms <= today.endMs && String(d.data().attendance ?? "") === "Present";
  }).length;
  const todaysAttendanceCount = todaysQualifiedAttendance + todaysTaqreerAttendance;

  const rangedOnlinePaid = paymentsSnapshot.docs
    .filter((d) => d.data().state === "paid" && isWithinRange(toMillis(d.data().paidAt ?? d.data().createdAt), fromIso, toIso))
    .reduce((sum, d) => sum + Number(d.data().amountInr ?? 0), 0);
  const rangedDirectPaid = feeCollectionsSnap.docs
    .filter((d) => d.data().status === "paid" && isWithinRange(toMillis(d.data().collectedAt ?? d.data().createdAt), fromIso, toIso))
    .reduce((sum, d) => sum + Number(d.data().amountInr ?? 0), 0);
  const periodRevenue = rangedOnlinePaid + rangedDirectPaid;

  const pendingPaymentsTotal = paymentsSnapshot.docs
    .filter((d) => d.data().state === "pending")
    .reduce((sum, d) => sum + Number(d.data().amountInr ?? 0), 0)
    + feeCollectionsSnap.docs
      .filter((d) => d.data().status === "pending")
      .reduce((sum, d) => sum + Number(d.data().amountInr ?? 0), 0);

  const rangedOperationalExpenses = expensesSnap.docs
    .filter((d) => isWithinRange(toMillis(d.data().expenseDate ?? d.data().createdAt), fromIso, toIso))
    .reduce((sum, d) => sum + Number(d.data().amountInr ?? 0), 0);
  const rangedTutorPaid = remunerationsSnap.docs
    .filter((d) => d.data().status === "received" && isWithinRange(toMillis(d.data().date ?? d.data().createdAt), fromIso, toIso))
    .reduce((sum, d) => sum + Number(d.data().amountInr ?? 0), 0);
  const periodExpenses = rangedOperationalExpenses + rangedTutorPaid;
  const netBalance = periodRevenue - periodExpenses;

  const unassignedStudents = activeStudents.filter((s) => !s.tutorUid).length;
  const tutorsWithoutBank = tutors.filter((t) => t.approvalStatus === "approved" && !t.bankDetailsSubmitted).length;
  const openTicketsCount = ticketsSnap.docs.filter((d) => ["Open", "In Progress", "Waiting for User"].includes(String(d.data().status ?? "Open"))).length;
  const missedSchedules = schedulesSnap.docs.filter((d) => {
    const ms = toMillis(d.data().scheduledAt);
    return String(d.data().status ?? "scheduled") === "scheduled" && ms !== null && ms < Date.now() - 3600000;
  }).length;
  const alerts: string[] = [
    ...(unassignedStudents > 0 ? [`${unassignedStudents} active student(s) waiting for tutor assignment`] : []),
    ...(tutorsWithoutBank > 0 ? [`${tutorsWithoutBank} approved tutor(s) have not submitted bank details`] : []),
    ...(openTicketsCount > 0 ? [`${openTicketsCount} open support ticket(s) require admin response`] : []),
    ...(missedSchedules > 0 ? [`${missedSchedules} scheduled class(es) past time without completion`] : []),
    ...(pendingReschedules.length > 0 ? [`${pendingReschedules.length} rescheduling request(s) awaiting decision`] : []),
  ];

  const recentActivities = auditSnap.docs
    .map((d) => ({ id: d.id, action: String(d.data().action ?? "activity"), targetId: String(d.data().targetId ?? ""), createdAt: d.data().createdAt }))
    .sort((a, b) => (toMillis(b.createdAt) ?? 0) - (toMillis(a.createdAt) ?? 0))
    .slice(0, 8);

  const permissionsByManager = new Map<string, Set<string>>();
  for (const profile of managers) permissionsByManager.set(profile.id, new Set(Array.isArray(profile.permissions) ? profile.permissions : []));

  const userQ = String(params.userQ ?? "").trim().toLowerCase();
  const userRoleFilter = ["all", "student", "tutor", "mentor", "manager", "super_admin"].includes(String(params.userRole ?? ""))
    ? String(params.userRole)
    : "all";
  const filteredProfiles = profiles
    .filter((p) => userRoleFilter === "all" || String(p.role ?? "student") === userRoleFilter)
    .filter((p) => {
      if (!userQ) return true;
      return `${String(p.studentId ?? "")} ${String(p.displayName ?? "")} ${String(p.email ?? "")} ${String(p.role ?? "")}`
        .toLowerCase()
        .includes(userQ);
    });
  const ADMIN_USER_PAGE_SIZE = 50;
  const userTotalPages = Math.max(1, Math.ceil(filteredProfiles.length / ADMIN_USER_PAGE_SIZE));
  const userPage = Math.max(1, Math.min(userTotalPages, Math.floor(Number(params.page ?? "1") || 1)));
  const pagedProfiles = filteredProfiles.slice((userPage - 1) * ADMIN_USER_PAGE_SIZE, userPage * ADMIN_USER_PAGE_SIZE);

  const publicSettings = publicSettingsDoc.exists ? publicSettingsDoc.data() ?? {} : {};
  const attendanceMinutes = Number(publicSettings.attendanceRequiredMinutes ?? 22);
  const requireOverlapping = Boolean(publicSettings.requireOverlappingPresence ?? true);
  const defaultRemuneration = Number(publicSettings.defaultClassRemunerationInr ?? 250);

  const maxFinanceBar = Math.max(periodRevenue, periodExpenses, pendingPaymentsTotal, 1);
  const counts = [
    ["Total students", students.length],
    ["Active students", activeStudents.length],
    ["Total tutors", tutors.length],
    ["Active courses", activeCoursesCount],
    ["Pending admissions", pendingAdmissionsCount],
    ["Today's classes", todaysClassesCount],
    ["Today's attendance", todaysAttendanceCount],
    ["Pending payments", formatPrice(pendingPaymentsTotal)],
    ["Period revenue", formatPrice(periodRevenue)],
    ["Period expenses", formatPrice(periodExpenses)],
    ["Net balance", formatPrice(netBalance)],
    ["Pending approvals", totalPendingApprovals],
    ["Open alerts", alerts.length],
    ["Total enrollments", enrollmentsSnapshot.size],
  ];

  return <section className="section portal-page"><div className="shell"><div className="portal-subnav"><Link className="back-link" href="/portal">← Portal home</Link><span className="eyebrow">Super administrator</span></div><div className="portal-topline"><div className="page-intro admin-intro"><span className="eyebrow">Academy overview</span><h1>Manage with <em>care.</em></h1><p>Full super-administrator control, live analytics, student records, finance &amp; approvals across Masjid Academy.</p></div><LogoutButton /></div>
    {params.updated && <p className="form-notice form-success" role="status">User access updated. That account must sign in again.</p>}{params.permissions && <p className="form-notice form-success" role="status">Manager permissions saved. That account must sign in again.</p>}{params.created && <p className="form-notice form-success" role="status">Account created and approved in Firebase.</p>}{params.settings && <p className="form-notice form-success" role="status">Platform attendance &amp; remuneration settings saved.</p>}{params.error && <p className="form-notice form-error" role="alert">{params.error === "last-admin" ? "The platform must retain at least one active super administrator." : params.error === "create-user" ? "Could not create that account. Check name, valid email, and password (6+ chars)." : "The change was not applied. Check the account and access rules."}</p>}

    <form method="GET" action="/portal/admin" className="manager-announcement-form" style={{ marginBottom: 18 }}>
      <div className="manager-form-grid">
        <label>Analytics Date Range
          <select name="range" defaultValue={range}>
            <option value="month">This Month</option>
            <option value="7d">Last 7 Days</option>
            <option value="today">Today</option>
            <option value="custom">Custom Range</option>
            <option value="all">All Time</option>
          </select>
        </label>
        <label>From (Custom)<input type="date" name="from" defaultValue={fromIso} /></label>
        <label>To (Custom)<input type="date" name="to" defaultValue={toIso} /></label>
      </div>
      <div className="manager-inline-action" style={{ marginTop: 10 }}>
        <button className="button button-primary" type="submit">Apply Date Filter →</button>
        <Link className="button button-outline" href="/portal/admin">Reset</Link>
      </div>
    </form>

    <div className="admin-stat-grid">{counts.map(([label, count]) => <article key={String(label)}><span>{label}</span><strong>{count}</strong></article>)}</div>

    <div className="admin-analytics-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 18, marginTop: 22 }}>
      <div className="manager-permission-card">
        <span className="eyebrow">Financial visual summary</span>
        <h3>Income vs Expenses &amp; Pending</h3>
        <svg viewBox="0 0 360 155" width="100%" height="155" role="img" aria-label="Revenue vs expenses bar summary">
          {[
            { label: "Revenue", val: periodRevenue, color: "#16834a", y: 20 },
            { label: "Expenses", val: periodExpenses, color: "#0b5135", y: 65 },
            { label: "Pending", val: pendingPaymentsTotal, color: "#80ad8e", y: 110 },
          ].map((bar) => {
            const width = Math.max(8, Math.round((bar.val / maxFinanceBar) * 210));
            return (
              <g key={bar.label} transform={`translate(0, ${bar.y})`}>
                <text x="4" y="16" fontSize="11" fontWeight="700" fill="#173b2b">{bar.label}</text>
                <rect x="74" y="2" width="210" height="20" rx="6" fill="#edf6ef" />
                <rect x="74" y="2" width={width} height="20" rx="6" fill={bar.color} />
                <text x="292" y="16" fontSize="11" fontWeight="700" fill="#0b5135">{formatPrice(bar.val)}</text>
              </g>
            );
          })}
        </svg>
        <p className="portal-subtle-copy">Qard Hasan loans are tracked separately under Finance Ledger and excluded from revenue.</p>
      </div>

      <div className="manager-permission-card">
        <span className="eyebrow">Alerts &amp; approvals</span>
        <h3>Action Items ({alerts.length})</h3>
        {alerts.length ? (
          <ul style={{ margin: "10px 0 0", paddingLeft: 18, color: "#173b2b", fontSize: 13 }}>
            {alerts.map((a) => <li key={a} style={{ marginBottom: 6 }}>{a}</li>)}
          </ul>
        ) : (
          <p className="portal-subtle-copy" style={{ marginTop: 10 }}>All operational checks look healthy today.</p>
        )}
        <div className="manager-inline-action" style={{ marginTop: 12 }}>
          <Link className="button button-outline" href="/portal/finance">Open Finance Ledger →</Link>
          <Link className="button button-outline" href="/portal/students">Student Directory →</Link>
        </div>
      </div>

      <div className="manager-permission-card">
        <span className="eyebrow">Recent activity</span>
        <h3>Platform Audit Trail</h3>
        {recentActivities.length ? (
          <ul style={{ margin: "10px 0 0", paddingLeft: 16, fontSize: 12, color: "#4c6657" }}>
            {recentActivities.map((act) => (
              <li key={act.id} style={{ marginBottom: 5 }}>
                <strong>{act.action}</strong> · {dateLabel(act.createdAt)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="portal-subtle-copy" style={{ marginTop: 10 }}>No audit events recorded yet.</p>
        )}
      </div>
    </div>

    <div className="admin-section-head"><div><span className="eyebrow">Site-wide controls</span><h2>All academy workspaces</h2></div><p>Open any role workspace directly: Manager media &amp; academics, Student 360°, Finance, Smart Classes, Exams, Certificates, Tickets, Legal &amp; Policies.</p></div>
    <div className="admin-control-grid">
      <Link href="/portal/students"><span aria-hidden="true">◎</span><div><strong>Student Directory &amp; 360° Records</strong><small>Permanent IDs (MA000001+), guardian profiles, transfers &amp; CSV export.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/finance"><span aria-hidden="true">₹</span><div><strong>Finance &amp; Qard Hasan Ledger</strong><small>Fee collections, expenses, net balance, interest-free loans &amp; CSV.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/schedules"><span aria-hidden="true">◷</span><div><strong>Smart Class Calendar &amp; Attendance Audit</strong><small>Scheduled classes, reschedule approvals, cancellations &amp; log corrections.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/exams"><span aria-hidden="true">✓</span><div><strong>Online Exams &amp; Question Bank</strong><small>MCQ tests across Arabic Grammar, Aqeedah, Hadith &amp; course quizzes.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/certificates"><span aria-hidden="true">۞</span><div><strong>Certificates &amp; Verification</strong><small>Issue QR-verified PDF certificates &amp; manage public verification.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/feedback"><span aria-hidden="true">✧</span><div><strong>Student Feedback &amp; Reviews</strong><small>Review ratings and comments for courses, tutors &amp; materials.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/tickets"><span aria-hidden="true">✉</span><div><strong>Help &amp; Support Tickets</strong><small>Respond to technical, payment, and academic support requests.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/notifications"><span aria-hidden="true">◉</span><div><strong>Notification Centre</strong><small>View announcements, approvals, schedule &amp; system alerts.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/admin/legal"><span aria-hidden="true">◈</span><div><strong>Policies &amp; Tutor Agreement</strong><small>Publish advocate-approved policies &amp; versioned tutor agreements.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/admin/banners"><span aria-hidden="true">▤</span><div><strong>Homepage Banner Management</strong><small>Upload promotional banners, schedule dates, reorder &amp; preview.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=courses"><span aria-hidden="true">✳</span><div><strong>Manager · Courses &amp; lessons</strong><small>Create courses, assign tutors/mentors, add video &amp; PDF lessons.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=materials"><span aria-hidden="true">▤</span><div><strong>Manager · Videos &amp; PDF library</strong><small>Publish standalone videos, PDFs, and study materials.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=enrollments"><span aria-hidden="true">◎</span><div><strong>Manager · Academic &amp; students</strong><small>Enroll students, assign mentors to tutors and students.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/teaching"><span aria-hidden="true">▶</span><div><strong>Tutor workspace · Live classes</strong><small>Inspect assigned student courses and start or end live classes.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/mentoring"><span aria-hidden="true">◈</span><div><strong>Mentor workspace · Class control</strong><small>Join and control tutor live classes and student mentoring.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=applications"><span aria-hidden="true">♙</span><div><strong>Tutor &amp; mentor approvals</strong><small>Approve or reject staff applications ({pendingStaffApps.length} pending).</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=payments"><span aria-hidden="true">₹</span><div><strong>Payments &amp; refunds</strong><small>Review paid transactions and refund requests.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=announcements"><span aria-hidden="true">◉</span><div><strong>Announcements &amp; live notices</strong><small>Publish updates and schedule student notices.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=reports"><span aria-hidden="true">◷</span><div><strong>Reports (Day / Week / Month)</strong><small>Filter all, class, student, tutor &amp; date reports.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/manager?tab=payouts"><span aria-hidden="true">◈</span><div><strong>Tutor Bank &amp; Mukafa&apos;ah</strong><small>View tutor bank details and send salary payouts.</small></div><b aria-hidden="true">→</b></Link>
      <Link href="/portal/review-courses"><span aria-hidden="true">✓</span><div><strong>Tutor course review</strong><small>Review draft courses submitted by tutors ({pendingCourses.length} pending).</small></div><b aria-hidden="true">→</b></Link>
    </div>

    <div className="admin-section-head"><div><span className="eyebrow">Global settings (Super Admin only)</span><h2>Attendance &amp; Class Rules</h2></div><p>Control verified attendance threshold (22 min default per institutional specification, switchable to 20 min) and disconnect pause policy.</p></div>
    <form action={savePlatformSettingsAction} className="manager-announcement-form">
      <div className="manager-form-grid">
        <label>Required Qualified Presence (Minutes)
          <select name="attendanceRequiredMinutes" defaultValue={String(attendanceMinutes)}>
            <option value="22">22 Minutes (Standard Rule)</option>
            <option value="20">20 Minutes (Fast Track)</option>
          </select>
        </label>
        <label>Default Tutor Class Mukafa&apos;ah (INR ₹)<input name="defaultClassRemunerationInr" type="number" min="0" max="50000" defaultValue={defaultRemuneration} /></label>
      </div>
      <div className="manager-form-options">
        <label><input type="checkbox" name="requireOverlappingPresence" defaultChecked={requireOverlapping} /> Pause attendance timer whenever either Tutor or Student disconnects (require overlapping presence)</label>
      </div>
      <button className="button button-primary" type="submit">Save Global Settings →</button>
    </form>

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
    <div className="admin-section-head" id="users"><div><span className="eyebrow">Account directory ({profiles.length} total accounts)</span><h2>Manage Existing Accounts</h2></div><p>Search by Student ID, name, email, or role; browse 50 accounts per page.</p></div>
    <form method="GET" action="/portal/admin#users" className="manager-announcement-form" style={{ marginBottom: 16 }}>
      {params.range && <input type="hidden" name="range" value={params.range} />}
      {params.from && <input type="hidden" name="from" value={params.from} />}
      {params.to && <input type="hidden" name="to" value={params.to} />}
      <div className="manager-form-grid">
        <label>Search Users (Name, Email, Student ID)
          <input name="userQ" defaultValue={params.userQ ?? ""} placeholder="MA000001, name, or email" />
        </label>
        <label>Filter by Role
          <select name="userRole" defaultValue={userRoleFilter}>
            <option value="all">All Roles ({profiles.length})</option>
            <option value="student">Students ({students.length})</option>
            <option value="tutor">Tutors ({tutors.length})</option>
            <option value="mentor">Mentors ({profiles.filter((p) => p.role === "mentor").length})</option>
            <option value="manager">Managers ({managers.length})</option>
            <option value="super_admin">Super Admins ({profiles.filter((p) => p.role === "super_admin").length})</option>
          </select>
        </label>
      </div>
      <div className="manager-inline-action" style={{ marginTop: 10 }}>
        <button className="button button-primary" type="submit">Filter Accounts →</button>
        <Link className="button button-outline" href="/portal/admin#users">Reset</Link>
      </div>
    </form>
    <div className="admin-user-list">{pagedProfiles.map((row) => <article className="admin-user-row" key={row.id}><div className="admin-user-identity"><span className="portal-avatar">{String(row.displayName ?? "?").charAt(0).toUpperCase()}</span><div><strong>{String(row.displayName ?? "Unnamed account")}{row.studentId ? ` · ${row.studentId}` : ""}</strong><small>{String(row.email ?? "—")} · {String(row.role ?? "student").replaceAll("_", " ")} · {String(row.approvalStatus ?? "approved")}</small></div></div><form action={editAcademyUserAction} className="access-form"><input type="hidden" name="targetUser" value={row.id} /><input name="displayName" defaultValue={String(row.displayName ?? "")} required minLength={2} maxLength={100} aria-label={"Name for " + String(row.email ?? "user")} /><input name="newPassword" type="password" minLength={6} placeholder="New password (optional)" aria-label={"New password for " + String(row.email ?? "user")} /><select name="role" defaultValue={String(row.role ?? "student")} aria-label={"Role for " + String(row.displayName ?? "user")}><option value="student">Student</option><option value="tutor">Tutor</option><option value="mentor">Mentor</option><option value="manager">Manager</option><option value="super_admin">Super admin</option></select><select name="status" defaultValue={String(row.approvalStatus ?? "approved")} aria-label={"Approval status for " + String(row.displayName ?? "user")}><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option></select><button className="button button-outline" type="submit" disabled={row.id === identity.uid}>Save</button></form></article>)}</div>
    <PaginationBar page={userPage} totalItems={filteredProfiles.length} pageSize={ADMIN_USER_PAGE_SIZE} basePath="/portal/admin" query={{ range: params.range, from: params.from, to: params.to, userQ: params.userQ, userRole: params.userRole }} anchor="users" />
    <div className="admin-section-head"><div><span className="eyebrow">Permission boundaries</span><h2>Manager permissions</h2></div><p>Each manager receives only the capabilities selected here.</p></div>
    {managers.length ? <div className="manager-permission-list">{managers.map((manager) => <form action={saveManagerPermissionsAction} className="manager-permission-card" key={manager.id}><input type="hidden" name="targetUser" value={manager.id} /><div><h3>{String(manager.displayName ?? "Unnamed manager")}</h3><p>{String(manager.email ?? "")} · Choose the areas this manager can access.</p></div><div className="permission-grid">{permissionOptions.map(([permission, label]) => <label key={permission}><input type="checkbox" name="permission" value={permission} defaultChecked={permissionsByManager.get(manager.id)?.has(permission)} />{label}</label>)}</div><button className="button button-outline" type="submit" disabled={manager.id === identity.uid}>Save permissions</button></form>)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>No managers to configure</h2><p>Assign a manager role to an approved account first.</p></div></div>}
    <div className="admin-section-head"><div><span className="eyebrow">Operational review</span><h2>Course approvals</h2></div><Link className="text-link" href="/portal/review-courses">Open review queue <span aria-hidden="true">→</span></Link></div>
  </div></section>;
}
