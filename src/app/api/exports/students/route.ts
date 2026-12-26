import { NextResponse, type NextRequest } from "next/server";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { buildCsvDocument } from "@/lib/finance";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const allowed = identity.role === "super_admin" || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"));
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const q = String(request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  const statusFilter = String(request.nextUrl.searchParams.get("status") ?? "all");
  const courseFilter = String(request.nextUrl.searchParams.get("courseId") ?? "").trim();

  const { db } = getFirebaseAdmin();
  const [studentsSnap, tutorsSnap, enrollmentsSnap] = await Promise.all([
    db.collection("profiles").where("role", "==", "student").limit(2000).get(),
    db.collection("profiles").where("role", "==", "tutor").limit(500).get(),
    db.collection("enrollments").limit(2500).get(),
  ]);

  const tutorMap = new Map(tutorsSnap.docs.map((d) => [d.id, String(d.data().displayName ?? "Tutor")]));
  const enrollmentsByStudent = new Map<string, string[]>();
  enrollmentsSnap.docs.forEach((doc) => {
    const d = doc.data();
    const sUid = String(d.studentUid ?? "");
    const cId = String(d.courseId ?? "");
    if (sUid && cId) {
      const list = enrollmentsByStudent.get(sUid) ?? [];
      list.push(cId);
      enrollmentsByStudent.set(sUid, list);
    }
  });

  const rows = studentsSnap.docs
    .map((doc) => {
      const d = doc.data();
      return {
        studentId: String(d.studentId ?? ""),
        name: String(d.displayName ?? "Student"),
        email: String(d.email ?? ""),
        phone: String(d.phone ?? ""),
        guardianName: String(d.guardianName ?? ""),
        guardianPhone: String(d.guardianPhone ?? ""),
        tutor: d.tutorUid ? (tutorMap.get(String(d.tutorUid)) ?? "Assigned") : "Unassigned",
        status: String(d.studentStatus ?? "active"),
        courseIds: enrollmentsByStudent.get(doc.id) ?? [],
      };
    })
    .filter((s) => statusFilter === "all" || s.status === statusFilter)
    .filter((s) => !courseFilter || s.courseIds.includes(courseFilter))
    .filter((s) => !q || `${s.studentId} ${s.name} ${s.email} ${s.phone} ${s.guardianName} ${s.tutor}`.toLowerCase().includes(q));

  const csv = buildCsvDocument(
    ["Student ID", "Full Name", "Email", "Phone", "Guardian Name", "Guardian Phone", "Assigned Tutor", "Status", "Enrolled Courses Count"],
    rows.map((s) => [s.studentId || "Pending", s.name, s.email, s.phone, s.guardianName, s.guardianPhone, s.tutor, s.status, s.courseIds.length]),
  );

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="masjid-academy-students.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
