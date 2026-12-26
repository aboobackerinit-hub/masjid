import { NextResponse, type NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

const DEFAULT_REQUIRED_MINUTES = 22;
const STALE_HEARTBEAT_MS = 180 * 1000;

export async function POST(request: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { liveClassId?: string; event?: "join" | "leave" | "heartbeat" };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const liveClassId = String(body.liveClassId ?? "").trim();
  const event = body.event ?? "heartbeat";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(liveClassId) || !["join", "leave", "heartbeat"].includes(event)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { db } = getFirebaseAdmin();
  const [settingsSnap, liveInitialSnap] = await Promise.all([
    db.collection("academySettings").doc("public").get(),
    db.collection("liveClasses").doc(liveClassId).get(),
  ]);
  if (!liveInitialSnap.exists) {
    return NextResponse.json({ error: "Class not found" }, { status: 404 });
  }

  const initialData = liveInitialSnap.data() ?? {};
  const isStaffMonitor = ["super_admin", "manager", "mentor"].includes(identity.role);
  if (identity.role === "tutor" && initialData.tutorUid && String(initialData.tutorUid) !== identity.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (identity.role === "student") {
    if (initialData.studentUid && String(initialData.studentUid) !== identity.uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (initialData.courseId) {
      const enrollment = await db.collection("enrollments").doc(`${identity.uid}_${String(initialData.courseId)}`).get();
      if (!enrollment.exists || enrollment.data()?.state !== "active") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
  } else if (identity.role !== "tutor" && !isStaffMonitor) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = settingsSnap.exists ? settingsSnap.data() ?? {} : {};
  const requiredMinutes = [20, 22].includes(Number(settings.attendanceRequiredMinutes))
    ? Number(settings.attendanceRequiredMinutes)
    : DEFAULT_REQUIRED_MINUTES;
  const requireOverlapping = settings.requireOverlappingPresence !== false;
  const requiredMs = requiredMinutes * 60 * 1000;
  const defaultRemunerationInr = Number(settings.defaultClassRemunerationInr ?? 250);

  const ref = db.collection("liveClasses").doc(liveClassId);

  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;

      const data = snap.data() ?? {};
      const nowMs = Date.now();
      const now = Timestamp.fromMillis(nowMs);
      const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };

      let tutorJoinedAtMs: number | null = data.tutorJoinedAt?.toMillis?.() ?? null;
      let studentJoinedAtMs: number | null = data.studentJoinedAt?.toMillis?.() ?? null;
      let sessionStartedAtMs: number | null = data.sessionStartedAt?.toMillis?.() ?? null;
      let tutorAccumulatedMs: number = Number(data.tutorAccumulatedMs ?? 0);
      let tutorActiveSegmentStartMs: number | null = data.tutorActiveSegmentStart?.toMillis?.() ?? null;
      let tutorLastHeartbeatMs: number | null = data.tutorLastHeartbeatAt?.toMillis?.() ?? null;
      let studentLastHeartbeatMs: number | null = data.studentLastHeartbeatAt?.toMillis?.() ?? null;
      let tutorPresent = Boolean(data.tutorPresent) && tutorLastHeartbeatMs !== null && nowMs - tutorLastHeartbeatMs <= STALE_HEARTBEAT_MS;
      let studentPresent = Boolean(data.studentPresent) && studentLastHeartbeatMs !== null && nowMs - studentLastHeartbeatMs <= STALE_HEARTBEAT_MS;
      let recorded = Boolean(data.remunerationRecorded);

      // Finalize any valid elapsed presence before applying current transition
      if (tutorActiveSegmentStartMs !== null) {
        if (requireOverlapping) {
          const tutorValidEnd = tutorPresent
            ? (tutorLastHeartbeatMs !== null ? Math.min(nowMs, tutorLastHeartbeatMs + STALE_HEARTBEAT_MS) : nowMs)
            : (tutorLastHeartbeatMs !== null ? tutorLastHeartbeatMs : tutorActiveSegmentStartMs);
          const studentValidEnd = studentPresent
            ? (studentLastHeartbeatMs !== null ? Math.min(nowMs, studentLastHeartbeatMs + STALE_HEARTBEAT_MS) : nowMs)
            : (studentLastHeartbeatMs !== null ? studentLastHeartbeatMs : tutorActiveSegmentStartMs);
          const overlapEnd = Math.min(nowMs, tutorValidEnd, studentValidEnd);
          if (overlapEnd > tutorActiveSegmentStartMs) {
            tutorAccumulatedMs += overlapEnd - tutorActiveSegmentStartMs;
            updates.tutorAccumulatedMs = tutorAccumulatedMs;
          }
          tutorActiveSegmentStartMs = overlapEnd;
        } else {
          const lastSeen = tutorLastHeartbeatMs ?? tutorActiveSegmentStartMs;
          const validEnd = Math.min(nowMs, lastSeen + STALE_HEARTBEAT_MS);
          if (validEnd > tutorActiveSegmentStartMs) {
            tutorAccumulatedMs += validEnd - tutorActiveSegmentStartMs;
            updates.tutorAccumulatedMs = tutorAccumulatedMs;
          }
          tutorActiveSegmentStartMs = validEnd;
        }
      }

      if (identity.role === "student") {
        if (event === "leave") {
          studentPresent = false;
          updates.studentPresent = false;
          updates.studentLastHeartbeatAt = now;
        } else {
          studentPresent = true;
          studentLastHeartbeatMs = nowMs;
          updates.studentPresent = true;
          updates.studentLastHeartbeatAt = now;
          if (!studentJoinedAtMs) {
            studentJoinedAtMs = nowMs;
            updates.studentJoinedAt = now;
            updates.firstStudentUid = identity.uid;
            updates.firstStudentName = identity.displayName;
          }
        }
      }

      if (identity.role === "tutor") {
        if (event === "leave") {
          tutorPresent = false;
          updates.tutorPresent = false;
          updates.tutorLastHeartbeatAt = now;
        } else {
          tutorPresent = true;
          tutorLastHeartbeatMs = nowMs;
          updates.tutorPresent = true;
          updates.tutorLastHeartbeatAt = now;
          if (!tutorJoinedAtMs) {
            tutorJoinedAtMs = nowMs;
            updates.tutorJoinedAt = now;
          }
        }
      }

      if (sessionStartedAtMs === null && tutorJoinedAtMs !== null && studentJoinedAtMs !== null) {
        sessionStartedAtMs = Math.max(tutorJoinedAtMs, studentJoinedAtMs);
        updates.sessionStartedAt = Timestamp.fromMillis(sessionStartedAtMs);
      }

      const canAccumulateNow = requireOverlapping
        ? (tutorPresent && studentPresent)
        : (sessionStartedAtMs !== null && tutorPresent);

      if (canAccumulateNow) {
        updates.tutorActiveSegmentStart = now;
      } else {
        updates.tutorActiveSegmentStart = null;
      }

      if (tutorAccumulatedMs >= requiredMs && !recorded && data.tutorUid) {
        recorded = true;
        updates.remunerationRecorded = true;
        updates.attendanceQualified = true;
        updates.qualifiedAt = now;
        updates.requiredMinutesApplied = requiredMinutes;
        const remRef = db.collection("tutorRemunerations").doc(`att_${liveClassId}`);
        tx.set(remRef, {
          tutorUid: String(data.tutorUid),
          tutorName: String(data.tutorName ?? "Tutor"),
          courseId: data.courseId ? String(data.courseId) : null,
          courseTitle: String(data.courseTitle ?? "Academy Class"),
          studentUid: data.firstStudentUid ? String(data.firstStudentUid) : null,
          studentName: String(data.firstStudentName ?? "Student"),
          liveClassId,
          amountInr: Number(data.remunerationInr ?? defaultRemunerationInr),
          status: "pending",
          date: now,
          createdAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }

      tx.update(ref, updates);

      return {
        tutorJoined: tutorJoinedAtMs !== null,
        studentJoined: studentJoinedAtMs !== null,
        tutorPresent,
        studentPresent,
        bothActive: canAccumulateNow,
        paused: sessionStartedAtMs !== null && !canAccumulateNow && !recorded,
        elapsedMinutes: Math.floor(tutorAccumulatedMs / 60000),
        requiredMinutes,
        recorded,
      };
    });

    if (!result) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Could not update attendance" }, { status: 500 });
  }
}
