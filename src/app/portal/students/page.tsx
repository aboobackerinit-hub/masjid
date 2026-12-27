import Link from "next/link";
import { redirect } from "next/navigation";
import { PaginationBar } from "@/components/pagination-bar";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { backfillMissingStudentIds, parseStudentIdNumber, STUDENT_ID_REGEX } from "@/lib/student-ids";

export const dynamic = "force-dynamic";

export default async function StudentsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; courseId?: string; page?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const isStaffReader = identity.role === "super_admin" || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"));
  if (!isStaffReader) redirect("/portal");

  const params = await searchParams;
  const q = String(params.q ?? "").trim().toLowerCase();
  const statusFilter = ["all", "active", "inactive"].includes(String(params.status ?? "")) ? String(params.status) : "all";
  const courseFilter = String(params.courseId ?? "").trim();

  const { db } = getFirebaseAdmin();
  const [studentsSnap, tutorsSnap, coursesSnap, enrollmentsSnap, progressSnap] = await Promise.all([
    db.collection("profiles").where("role", "==", "student").limit(2000).get(),
    db.collection("profiles").where("role", "==", "tutor").limit(500).get(),
    db.collection("courses").limit(500).get(),
    db.collection("enrollments").limit(2500).get(),
    db.collection("learningProgress").limit(2500).get(),
  ]);

  const missingIds = studentsSnap.docs
    .filter((doc) => !STUDENT_ID_REGEX.test(String(doc.data().studentId ?? "")))
    .map((doc) => doc.id);
  const backfilled = missingIds.length ? await backfillMissingStudentIds(missingIds) : new Map<string, string>();

  const tutorMap = new Map(tutorsSnap.docs.map((d) => [d.id, String(d.data().displayName ?? "Tutor")]));
  const courseMap = new Map(coursesSnap.docs.map((d) => [d.id, String(d.data().title ?? "Course")]));

  const enrollmentsByStudent = new Map<string, { courseId: string; courseTitle: string; state: string }[]>();
  enrollmentsSnap.docs.forEach((doc) => {
    const d = doc.data();
    const sUid = String(d.studentUid ?? "");
    const cId = String(d.courseId ?? "");
    if (!sUid || !cId) return;
    const list = enrollmentsByStudent.get(sUid) ?? [];
    list.push({ courseId: cId, courseTitle: courseMap.get(cId) ?? "Course", state: String(d.state ?? "active") });
    enrollmentsByStudent.set(sUid, list);
  });

  const progressByStudent = new Map<string, number>();
  progressSnap.docs.forEach((doc) => {
    if (doc.data().completed === true) {
      const sUid = String(doc.data().studentUid ?? "");
      progressByStudent.set(sUid, (progressByStudent.get(sUid) ?? 0) + 1);
    }
  });

  const students = studentsSnap.docs.map((doc) => {
    const d = doc.data();
    const studentId = backfilled.get(doc.id) ?? String(d.studentId ?? "Pending");
    const studentStatus = String(d.studentStatus ?? "active");
    const list = enrollmentsByStudent.get(doc.id) ?? [];
    const activeCourses = list.filter((e) => e.state === "active");
    const completedCourses = list.filter((e) => e.state === "completed");
    return {
      uid: doc.id,
      studentId,
      name: String(d.displayName ?? "Student"),
      email: String(d.email ?? ""),
      phone: String(d.phone ?? ""),
      guardianName: String(d.guardianName ?? ""),
      tutorName: d.tutorUid ? (tutorMap.get(String(d.tutorUid)) ?? "Assigned") : "Unassigned",
      status: studentStatus,
      enrollments: list,
      activeCount: activeCourses.length,
      completedCount: completedCourses.length,
      progressCount: progressByStudent.get(doc.id) ?? 0,
    };
  })
    .filter((s) => statusFilter === "all" || s.status === statusFilter)
    .filter((s) => !courseFilter || s.enrollments.some((e) => e.courseId === courseFilter))
    .filter((s) => {
      if (!q) return true;
      return `${s.studentId} ${s.name} ${s.email} ${s.phone} ${s.guardianName} ${s.tutorName}`.toLowerCase().includes(q);
    })
    .sort((a, b) => (parseStudentIdNumber(a.studentId) - parseStudentIdNumber(b.studentId)) || a.studentId.localeCompare(b.studentId));

  const STUDENT_PAGE_SIZE = 50;
  const studentTotalPages = Math.max(1, Math.ceil(students.length / STUDENT_PAGE_SIZE));
  const studentPage = Math.max(1, Math.min(studentTotalPages, Math.floor(Number(params.page ?? "1") || 1)));
  const pagedStudents = students.slice((studentPage - 1) * STUDENT_PAGE_SIZE, studentPage * STUDENT_PAGE_SIZE);

  const exportUrl = `/api/exports/students?q=${encodeURIComponent(q)}&status=${encodeURIComponent(statusFilter)}&courseId=${encodeURIComponent(courseFilter)}`;

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={identity.role === "super_admin" ? "/portal/admin" : "/portal/manager"}>← Workspace</Link>
          <span className="eyebrow">Student Management System</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Permanent Student IDs · MA01+</span>
            <h1>Student Directory</h1>
            <p className="portal-subtle-copy">Search students by Student ID, name, guardian, or tutor; manage profiles and export reports.</p>
          </div>
          <a className="button button-primary" href={exportUrl}>Export CSV ↗</a>
        </div>

        <form method="GET" action="/portal/students" className="manager-announcement-form" style={{ marginBottom: 20 }}>
          <div className="manager-form-grid">
            <label>Search (ID, Name, Email, Guardian, Phone)
              <input name="q" defaultValue={params.q ?? ""} placeholder="MA01 or student name" />
            </label>
            <label>Student Status
              <select name="status" defaultValue={statusFilter}>
                <option value="all">All Students</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </label>
            <label>Enrolled Course
              <select name="courseId" defaultValue={courseFilter}>
                <option value="">All Courses</option>
                {coursesSnap.docs.map((c) => <option key={c.id} value={c.id}>{String(c.data().title ?? "Course")}</option>)}
              </select>
            </label>
          </div>
          <div className="manager-inline-action" style={{ marginTop: 12 }}>
            <button className="button button-primary" type="submit">Apply Filters →</button>
            <Link className="button button-outline" href="/portal/students">Reset</Link>
          </div>
        </form>

        <div className="portal-stats">
          <article><span>Matching students</span><strong>{students.length}</strong></article>
          <article><span>Active students</span><strong>{students.filter((s) => s.status === "active").length}</strong></article>
          <article><span>Inactive students</span><strong>{students.filter((s) => s.status === "inactive").length}</strong></article>
        </div>

        <div className="manager-data-list" style={{ marginTop: 16 }}>
          {pagedStudents.length ? pagedStudents.map((s) => (
            <article className="manager-data-row" key={s.uid}>
              <div>
                <strong>{s.studentId} · {s.name}</strong>
                <small>
                  {s.email || "—"}
                  {s.guardianName ? ` · Guardian: ${s.guardianName}` : ""}
                  {` · Tutor: ${s.tutorName}`}
                  {` · Active Courses: ${s.activeCount} · Completed: ${s.completedCount} · Progress Items: ${s.progressCount}`}
                </small>
              </div>
              <div className="manager-inline-action">
                <span className={"state-pill " + (s.status === "active" ? "state-active" : "state-pending")}>{s.status}</span>
                <Link className="button button-outline" href={`/portal/students/${s.uid}`}>Open Record →</Link>
              </div>
            </article>
          )) : (
            <div className="empty-catalog"><div className="empty-symbol">◎</div><div><h3>No matching students found</h3><p>Adjust your search query or filters.</p></div></div>
          )}
        </div>
        <PaginationBar page={studentPage} totalItems={students.length} pageSize={STUDENT_PAGE_SIZE} basePath="/portal/students" query={{ q: params.q, status: statusFilter, courseId: courseFilter }} />
      </div>
    </section>
  );
}
