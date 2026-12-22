import { NextResponse, type NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

const REQUIRED_MS = 20 * 60 * 1000;
const STALE_HEARTBEAT_MS = 5 * 60 * 1000;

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
      const tutorLastHeartbeatMs: number | null = data.tutorLastHeartbeatAt?.toMillis?.() ?? null;
      let recorded = Boolean(data.remunerationRecorded);

      if (identity.role === "student" && event !== "leave") {
        if (!studentJoinedAtMs) {
          studentJoinedAtMs = nowMs;
          updates.studentJoinedAt = now;
          updates.firstStudentUid = identity.uid;
          updates.firstStudentName = identity.displayName;
        }
      }

      if (identity.role === "tutor") {
        if (event !== "leave" && !tutorJoinedAtMs) {
          tutorJoinedAtMs = nowMs;
          updates.tutorJoinedAt = now;
        }

        if (tutorActiveSegmentStartMs !== null) {
          const lastSeen = tutorLastHeartbeatMs ?? tutorActiveSegmentStartMs;
          if (event === "leave") {
            const effectiveEnd = Math.min(nowMs, lastSeen + STALE_HEARTBEAT_MS);
            if (effectiveEnd > tutorActiveSegmentStartMs) {
              tutorAccumulatedMs += effectiveEnd - tutorActiveSegmentStartMs;
            }
            tutorActiveSegmentStartMs = null;
            updates.tutorActiveSegmentStart = null;
            updates.tutorAccumulatedMs = tutorAccumulatedMs;
          } else if (nowMs - lastSeen > STALE_HEARTBEAT_MS) {
            const effectiveEnd = lastSeen + 120_000;
            if (effectiveEnd > tutorActiveSegmentStartMs) {
              tutorAccumulatedMs += effectiveEnd - tutorActiveSegmentStartMs;
            }
            tutorActiveSegmentStartMs = nowMs;
            updates.tutorActiveSegmentStart = now;
            updates.tutorAccumulatedMs = tutorAccumulatedMs;
          } else if (sessionStartedAtMs !== null) {
            const delta = nowMs - tutorActiveSegmentStartMs;
            if (delta > 0) {
              tutorAccumulatedMs += delta;
              tutorActiveSegmentStartMs = nowMs;
              updates.tutorActiveSegmentStart = now;
              updates.tutorAccumulatedMs = tutorAccumulatedMs;
            }
          }
          updates.tutorLastHeartbeatAt = now;
        } else if (event === "join" || event === "heartbeat") {
          if (sessionStartedAtMs !== null) {
            tutorActiveSegmentStartMs = nowMs;
            updates.tutorActiveSegmentStart = now;
          }
          updates.tutorLastHeartbeatAt = now;
        }
      }

      if (sessionStartedAtMs === null && tutorJoinedAtMs !== null && studentJoinedAtMs !== null) {
        sessionStartedAtMs = Math.max(tutorJoinedAtMs, studentJoinedAtMs);
        updates.sessionStartedAt = Timestamp.fromMillis(sessionStartedAtMs);
        if (identity.role === "tutor" || (tutorLastHeartbeatMs !== null && nowMs - tutorLastHeartbeatMs <= STALE_HEARTBEAT_MS)) {
          tutorActiveSegmentStartMs = nowMs;
          updates.tutorActiveSegmentStart = now;
        }
      }

      if (tutorAccumulatedMs >= REQUIRED_MS && !recorded && data.tutorUid) {
        recorded = true;
        updates.remunerationRecorded = true;
        updates.attendanceQualified = true;
        const remRef = db.collection("tutorRemunerations").doc(`att_${liveClassId}`);
        tx.set(remRef, {
          tutorUid: String(data.tutorUid),
          tutorName: String(data.tutorName ?? "Tutor"),
          courseId: data.courseId ? String(data.courseId) : null,
          courseTitle: String(data.courseTitle ?? "Academy Class"),
          studentUid: data.firstStudentUid ? String(data.firstStudentUid) : null,
          studentName: String(data.firstStudentName ?? "Student"),
          liveClassId,
          amountInr: Number(data.remunerationInr ?? 250),
          status: "pending",
          date: now,
          createdAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }

      tx.update(ref, updates);

      return {
        tutorJoined: tutorJoinedAtMs !== null,
        studentJoined: studentJoinedAtMs !== null,
        elapsedMinutes: Math.floor(tutorAccumulatedMs / 60000),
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
