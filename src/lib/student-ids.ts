import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseAdmin } from "@/lib/firebase/admin";

export function formatStudentId(seq: number): string {
  return `MA${String(Math.max(1, Math.floor(seq))).padStart(6, "0")}`;
}

export function parseStudentIdNumber(studentId: unknown): number {
  const match = String(studentId ?? "").trim().match(/^MA(\d{1,10})$/i);
  return match ? Number(match[1]) : 0;
}

/**
 * Ensures an approved/registered student profile holds a unique permanent Student ID
 * (e.g. MA000001). Never overwrites an existing Student ID.
 */
export async function ensureStudentId(uid: string): Promise<string | null> {
  if (!uid) return null;
  const { db } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(uid);
  const counterRef = db.collection("academySettings").doc("counters");

  const snap = await profileRef.get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  if (String(data.role ?? "student") !== "student") return null;
  if (data.studentId && /^MA\d{6,}$/i.test(String(data.studentId))) {
    return String(data.studentId);
  }

  let fallbackMax = 0;
  const existingCounter = await counterRef.get();
  if (!existingCounter.exists || typeof existingCounter.data()?.studentSeq !== "number") {
    const existingStudents = await db.collection("profiles").where("role", "==", "student").limit(2500).get();
    for (const doc of existingStudents.docs) {
      const seq = parseStudentIdNumber(doc.data().studentId);
      if (seq > fallbackMax) fallbackMax = seq;
    }
  }

  return db.runTransaction(async (tx) => {
    const [freshProfile, freshCounter] = await Promise.all([tx.get(profileRef), tx.get(counterRef)]);
    if (!freshProfile.exists || String(freshProfile.data()?.role ?? "student") !== "student") {
      return null;
    }
    const existingId = freshProfile.data()?.studentId;
    if (existingId && /^MA\d{6,}$/i.test(String(existingId))) {
      return String(existingId);
    }
    const currentSeq = typeof freshCounter.data()?.studentSeq === "number"
      ? Number(freshCounter.data()?.studentSeq)
      : fallbackMax;
    const nextSeq = Math.max(currentSeq, fallbackMax) + 1;
    const nextId = formatStudentId(nextSeq);
    tx.set(counterRef, { studentSeq: nextSeq, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(profileRef, { studentId: nextId, studentStatus: String(freshProfile.data()?.studentStatus ?? "active"), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return nextId;
  });
}

/**
 * Safely assigns missing permanent Student IDs for existing students without mutating
 * any student who already has a Student ID.
 */
export async function backfillMissingStudentIds(studentUids: string[]): Promise<Map<string, string>> {
  const assigned = new Map<string, string>();
  for (const uid of studentUids) {
    const id = await ensureStudentId(uid);
    if (id) assigned.set(uid, id);
  }
  return assigned;
}
