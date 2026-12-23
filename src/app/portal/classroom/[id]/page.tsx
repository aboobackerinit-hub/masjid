import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClassroomTracker } from "@/components/classroom-tracker";
import { JitsiClassroom } from "@/components/jitsi-classroom";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const dynamic = "force-dynamic";

export default async function ClassroomPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();

  const { db } = getFirebaseAdmin();
  const liveDoc = await db.collection("liveClasses").doc(id).get();
  if (!liveDoc.exists) notFound();
  const data = liveDoc.data() ?? {};

  const courseId = data.courseId ? String(data.courseId) : null;
  const roomTutorUid = data.tutorUid ? String(data.tutorUid) : "";
  const isStaff = ["super_admin", "manager", "mentor", "tutor"].includes(identity.role);
  if (identity.role === "tutor" && roomTutorUid && roomTutorUid !== identity.uid) {
    redirect("/portal/teaching");
  }
  if (!isStaff) {
    let courseDefaultTutorUid = "";
    if (courseId) {
      const [enrollment, courseSnap] = await Promise.all([
        db.collection("enrollments").doc(`${identity.uid}_${courseId}`).get(),
        db.collection("courses").doc(courseId).get(),
      ]);
      if (!enrollment.exists || enrollment.data()?.state !== "active") {
        redirect("/portal");
      }
      courseDefaultTutorUid = String(courseSnap.data()?.tutorUid ?? "");
    }
    if (data.studentUid && String(data.studentUid) !== identity.uid) {
      redirect("/portal");
    }
    const studentProfile = await db.collection("profiles").doc(identity.uid).get();
    const effectiveTutorUid = String(studentProfile.data()?.tutorUid ?? "") || courseDefaultTutorUid;
    if (effectiveTutorUid && roomTutorUid && effectiveTutorUid !== roomTutorUid) {
      redirect("/portal");
    }
  }

  const meetingUrl = String(data.meetingUrl ?? "");
  let domain = process.env.JITSI_DOMAIN || "meet.ffmuc.net";
  let roomName = `masjid-academy-${id}`;
  let isCustomExternal = false;

  if (meetingUrl) {
    try {
      const parsed = new URL(meetingUrl);
      if (parsed.hostname === "meet.jit.si") {
        domain = process.env.JITSI_DOMAIN || "meet.ffmuc.net";
        roomName = parsed.pathname.replace(/^\//, "") || roomName;
      } else if (parsed.hostname === domain || parsed.hostname.includes("jitsi") || parsed.hostname === "meet.ffmuc.net") {
        domain = parsed.hostname;
        roomName = parsed.pathname.replace(/^\//, "") || roomName;
      } else {
        isCustomExternal = true;
      }
    } catch {
      isCustomExternal = false;
    }
  }

  const backHref = identity.role === "tutor"
    ? "/portal/teaching"
    : identity.role === "mentor"
      ? "/portal/mentoring"
      : ["manager", "super_admin"].includes(identity.role)
        ? "/portal/manager"
        : "/portal";

  return (
    <section className="section portal-page">
      <div className="shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">{String(data.courseTitle ?? "Live Class")}</span>
        </div>
        <div className="section-heading portal-section-heading" style={{ marginBottom: 16 }}>
          <div>
            <span className="state-pill state-live">LIVE CLASSROOM</span>
            <h1 style={{ marginTop: 8 }}>{String(data.title ?? "Live Class")}</h1>
            <p>Signed in as <strong>{identity.displayName}</strong> ({identity.role.replaceAll("_", " ")})</p>
          </div>
        </div>
        <ClassroomTracker liveClassId={id} />
        {isCustomExternal ? (
          <div className="empty-catalog">
            <div className="empty-symbol" aria-hidden="true">◉</div>
            <div><h3>External Meeting Link</h3><p>This class uses a custom meeting link.</p></div>
            <a className="button button-primary" href={meetingUrl} target="_blank" rel="noreferrer">Join External Classroom ↗</a>
          </div>
        ) : (
          <JitsiClassroom
            liveClassId={id}
            domain={domain}
            roomName={roomName}
            displayName={identity.displayName}
            email={identity.email ?? ""}
            title={String(data.title ?? "Live Class")}
            backHref={backHref}
          />
        )}
      </div>
    </section>
  );
}
