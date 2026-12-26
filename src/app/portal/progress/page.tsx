import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { toMillis } from "@/lib/finance";
import { toggleProgressItemAction } from "@/app/portal/progress/actions";

export const dynamic = "force-dynamic";

export default async function LearningProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ studentUid?: string; saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const params = await searchParams;
  const { db } = getFirebaseAdmin();
  const isStaff = ["super_admin", "manager", "mentor", "tutor"].includes(identity.role);
  const canViewAll = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"));

  const [profilesSnap, coursesSnap, enrollmentsSnap, progressSnap, examsSnap, liveClassesSnap, schedulesSnap, taqreerSnap, materialsSnap] = await Promise.all([
    db.collection("profiles").limit(2000).get(),
    db.collection("courses").limit(500).get(),
    db.collection("enrollments").limit(2500).get(),
    db.collection("learningProgress").limit(3000).get(),
    db.collection("examAttempts").limit(1000).get(),
    db.collection("liveClasses").limit(1000).get(),
    db.collection("classSchedules").limit(1000).get(),
    db.collection("taqreerReports").limit(1000).get(),
    db.collection("studyMaterials").where("isPublished", "==", true).limit(500).get(),
  ]);

  const studentProfiles = profilesSnap.docs.filter((d) => d.data().role === "student");
  const tutorCourseIds = new Set(
    coursesSnap.docs.filter((c) => String(c.data().tutorUid ?? "") === identity.uid).map((c) => c.id),
  );

  const visibleStudents = studentProfiles.filter((sDoc) => {
    if (canViewAll) return true;
    if (identity.role === "student") return sDoc.id === identity.uid;
    const d = sDoc.data();
    if (identity.role === "mentor") return String(d.mentorUid ?? "") === identity.uid;
    if (identity.role === "tutor") {
      if (String(d.tutorUid ?? "") === identity.uid) return true;
      return enrollmentsSnap.docs.some((e) => String(e.data().studentUid ?? "") === sDoc.id && tutorCourseIds.has(String(e.data().courseId ?? "")));
    }
    return false;
  });

  const targetStudentDoc = (params.studentUid
    ? visibleStudents.find((s) => s.id === params.studentUid)
    : null) ?? (identity.role === "student" ? visibleStudents.find((s) => s.id === identity.uid) : visibleStudents[0]) ?? null;

  const courseDetailsMap = new Map<string, { title: string; items: { id: string; kind: "lesson" | "material"; title: string }[] }>();
  await Promise.all(coursesSnap.docs.map(async (cDoc) => {
    const cData = cDoc.data();
    const items: { id: string; kind: "lesson" | "material"; title: string }[] = [];
    if (cData.syllabusPdfUrl) {
      items.push({ id: "book_syllabus", kind: "material", title: `${String(cData.title ?? "Course")} · Primary Kithaab` });
    }
    const kithaabs = Array.isArray(cData.kithaabBooks) ? cData.kithaabBooks : [];
    kithaabs.forEach((kb: { id?: string; title?: string }, idx: number) => {
      items.push({ id: `book_${kb.id ?? idx}`, kind: "material", title: String(kb.title ?? `Kithaab ${idx + 1}`) });
    });
    materialsSnap.docs
      .filter((m) => String(m.data().courseId ?? "") === cDoc.id)
      .forEach((m) => {
        items.push({ id: `mat_${m.id}`, kind: "material", title: String(m.data().title ?? "Study Material") });
      });

    const modsSnap = await cDoc.ref.collection("modules").get();
    for (const mDoc of modsSnap.docs) {
      const lessonsSnap = await mDoc.ref.collection("lessons").get();
      lessonsSnap.docs.forEach((lDoc) => {
        items.push({ id: `lesson_${mDoc.id}_${lDoc.id}`, kind: "lesson", title: `${String(mDoc.data().title ?? "Module")} · ${String(lDoc.data().title ?? "Lesson")}` });
      });
    }
    courseDetailsMap.set(cDoc.id, { title: String(cData.title ?? "Course"), items });
  }));

  const targetUid = targetStudentDoc?.id ?? "";
  const targetEnrollments = targetUid
    ? enrollmentsSnap.docs.filter((e) => String(e.data().studentUid ?? "") === targetUid && e.data().state !== "expired")
    : [];
  const completedKeys = new Set(
    progressSnap.docs
      .filter((p) => String(p.data().studentUid ?? "") === targetUid && p.data().completed === true)
      .map((p) => `${String(p.data().courseId ?? "")}::${String(p.data().itemId ?? "")}`),
  );

  const attendedClassesCount = targetUid
    ? liveClassesSnap.docs.filter((d) => {
      const data = d.data();
      return (String(data.firstStudentUid ?? "") === targetUid || String(data.studentUid ?? "") === targetUid)
        && Boolean(data.attendanceQualified || data.remunerationRecorded);
    }).length + taqreerSnap.docs.filter((d) => String(d.data().studentUid ?? "") === targetUid && String(d.data().attendance ?? "") === "Present").length
    : 0;

  const missedClassesCount = targetUid
    ? schedulesSnap.docs.filter((d) => {
      const data = d.data();
      const ms = toMillis(data.scheduledAt);
      return String(data.studentUid ?? "") === targetUid && (data.status === "cancelled" || (data.status === "scheduled" && ms !== null && ms < Date.now() - 3600000));
    }).length + taqreerSnap.docs.filter((d) => String(d.data().studentUid ?? "") === targetUid && String(d.data().attendance ?? "") === "Absent").length
    : 0;

  const studentExams = targetUid ? examsSnap.docs.filter((d) => String(d.data().studentUid ?? "") === targetUid) : [];
  const avgExamScore = studentExams.length
    ? Math.round(studentExams.reduce((s, d) => s + Number(d.data().percentage ?? 0), 0) / studentExams.length)
    : 0;

  let totalAssigned = 0;
  let totalCompleted = 0;
  const courseProgressCards = targetEnrollments.map((eDoc) => {
    const cId = String(eDoc.data().courseId ?? "");
    const cInfo = courseDetailsMap.get(cId) ?? { title: "Course", items: [] };
    const done = cInfo.items.filter((i) => completedKeys.has(`${cId}::${i.id}`)).length;
    totalAssigned += cInfo.items.length;
    totalCompleted += done;
    const pct = cInfo.items.length > 0 ? Math.round((done / cInfo.items.length) * 100) : (eDoc.data().state === "completed" ? 100 : 0);
    return { courseId: cId, title: cInfo.title, state: String(eDoc.data().state ?? "active"), items: cInfo.items, done, pct };
  });
  const overallPct = totalAssigned > 0 ? Math.round((totalCompleted / totalAssigned) * 100) : 0;

  const backHref = identity.role === "super_admin"
    ? "/portal/admin"
    : identity.role === "manager"
      ? "/portal/manager"
      : identity.role === "mentor"
        ? "/portal/mentoring"
        : identity.role === "tutor"
          ? "/portal/teaching"
          : "/portal";

  const canToggle = identity.role === "student" || canViewAll;

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Learning Progress Tracker</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">Lessons, Classes &amp; Exams</span>
            <h1>Learning Progress</h1>
            <p className="portal-subtle-copy">Track assigned lessons, completed Kithaabs, attended/missed sessions, and exam scores.</p>
          </div>
        </div>

        {isStaff && visibleStudents.length > 0 && (
          <form method="GET" action="/portal/progress" className="manager-announcement-form" style={{ marginBottom: 18 }}>
            <div className="manager-form-grid">
              <label>Viewing Assigned Learner
                <select name="studentUid" defaultValue={targetUid}>
                  {visibleStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.data().studentId ? `${String(s.data().studentId)} · ` : ""}{String(s.data().displayName ?? "Student")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button className="button button-primary" type="submit" style={{ marginTop: 10 }}>Load Student Progress →</button>
          </form>
        )}

        {targetStudentDoc ? (
          <>
            <div className="portal-stats">
              <article><span>Overall completion</span><strong>{overallPct}%</strong></article>
              <article><span>Completed lessons &amp; books</span><strong>{totalCompleted} / {totalAssigned}</strong></article>
              <article><span>Attended classes</span><strong>{attendedClassesCount}</strong></article>
              <article><span>Missed / absent</span><strong>{missedClassesCount}</strong></article>
              <article><span>Exams taken</span><strong>{studentExams.length} ({avgExamScore}%)</strong></article>
            </div>

            <div className="manager-course-list" style={{ marginTop: 22 }}>
              {courseProgressCards.length ? courseProgressCards.map((card) => (
                <article className="manager-refund-card" key={card.courseId}>
                  <div className="manager-refund-head">
                    <div>
                      <span className="state-pill state-active">{card.pct}% Complete · {card.state}</span>
                      <h3>{card.title}</h3>
                      <p>{card.done} of {card.items.length} lessons &amp; study materials completed</p>
                    </div>
                  </div>
                  <div style={{ width: "100%", height: 10, borderRadius: 99, background: "#e8f3eb", overflow: "hidden", margin: "8px 0 14px" }}>
                    <div style={{ width: `${card.pct}%`, height: "100%", background: "#16834a", transition: "width .3s ease" }} />
                  </div>
                  {card.items.length ? (
                    <div className="manager-data-list">
                      {card.items.map((item) => {
                        const isDone = completedKeys.has(`${card.courseId}::${item.id}`);
                        return (
                          <div className="manager-data-row" key={item.id}>
                            <div>
                              <strong>{item.title}</strong>
                              <small>{item.kind === "lesson" ? "Curriculum lesson" : "Kithaab / study material"}</small>
                            </div>
                            <div className="manager-inline-action">
                              <span className={"state-pill " + (isDone ? "state-active" : "state-pending")}>{isDone ? "Completed" : "Pending"}</span>
                              {canToggle && (
                                <form action={toggleProgressItemAction}>
                                  <input type="hidden" name="studentUid" value={targetUid} />
                                  <input type="hidden" name="courseId" value={card.courseId} />
                                  <input type="hidden" name="itemId" value={item.id} />
                                  <input type="hidden" name="itemKind" value={item.kind} />
                                  <input type="hidden" name="itemTitle" value={item.title} />
                                  <input type="hidden" name="completed" value={String(!isDone)} />
                                  <input type="hidden" name="returnTo" value={`/portal/progress${targetUid && isStaff ? `?studentUid=${targetUid}` : ""}`} />
                                  <button className="button button-outline" type="submit">{isDone ? "Undo" : "Mark Complete"}</button>
                                </form>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : <p className="portal-subtle-copy">No modules, lessons, or Kithaab PDFs attached to this course yet.</p>}
                </article>
              )) : (
                <div className="empty-catalog"><div className="empty-symbol">✳</div><div><h3>No courses enrolled</h3><p>Progress tracking activates automatically once enrolled in a course.</p></div></div>
              )}
            </div>
          </>
        ) : (
          <div className="empty-catalog"><div className="empty-symbol">◎</div><div><h3>No learners visible in scope</h3><p>Only assigned learners or your own account are visible here.</p></div></div>
        )}
      </div>
    </section>
  );
}
