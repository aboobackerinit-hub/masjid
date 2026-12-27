import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseAdmin } from "@/lib/firebase/admin";

export const STUDENT_ID_REGEX = /^MA\d{2,}$/i;

export function formatStudentId(seq: number): string {
  const n = Math.max(1, Math.floor(seq));
  return `MA${n < 100 ? String(n).padStart(2, "0") : String(n)}`;
}

export function parseStudentIdNumber(studentId: unknown): number {
  const match = String(studentId ?? "").trim().match(/^MA(\d{1,10})$/i);
  return match ? Number(match[1]) : 0;
}

/**
 * Ensures an approved/registered student profile holds a unique permanent Student ID
 * (e.g. MA01, MA11, MA100). Never overwrites an existing Student ID.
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
  if (data.studentId && STUDENT_ID_REGEX.test(String(data.studentId))) {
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
    if (existingId && STUDENT_ID_REGEX.test(String(existingId))) {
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

export const TUTOR_MAT_ID_REGEX = /^MAT-\d{2,}$/i;

export function formatTutorMatId(seq: number): string {
  const n = Math.max(1, Math.floor(seq));
  return `MAT-${n < 100 ? String(n).padStart(2, "0") : String(n)}`;
}

export function parseTutorMatIdNumber(matId: unknown): number {
  const match = String(matId ?? "").trim().match(/^MAT-?(\d{1,10})$/i);
  return match ? Number(match[1]) : 0;
}

/**
 * Ensures a tutor profile holds a unique permanent MAT ID (e.g. MAT-01, MAT-11, MAT-100).
 * Uses transactional counters with fallback scan to avoid duplicate IDs under concurrency.
 */
export async function ensureTutorMatId(uid: string): Promise<string | null> {
  if (!uid) return null;
  const { db } = getFirebaseAdmin();
  const profileRef = db.collection("profiles").doc(uid);
  const counterRef = db.collection("academySettings").doc("counters");

  const snap = await profileRef.get();
  if (!snap.exists) return null;
  const data = snap.data() ?? {};
  if (String(data.role ?? "") !== "tutor") return null;
  if (data.matId && TUTOR_MAT_ID_REGEX.test(String(data.matId))) {
    return String(data.matId);
  }

  let fallbackMax = 0;
  const existingCounter = await counterRef.get();
  if (!existingCounter.exists || typeof existingCounter.data()?.tutorSeq !== "number") {
    const existingTutors = await db.collection("profiles").where("role", "==", "tutor").limit(1000).get();
    for (const doc of existingTutors.docs) {
      const seq = parseTutorMatIdNumber(doc.data().matId);
      if (seq > fallbackMax) fallbackMax = seq;
    }
  }

  return db.runTransaction(async (tx) => {
    const [freshProfile, freshCounter] = await Promise.all([tx.get(profileRef), tx.get(counterRef)]);
    if (!freshProfile.exists || String(freshProfile.data()?.role ?? "") !== "tutor") {
      return null;
    }
    const existingId = freshProfile.data()?.matId;
    if (existingId && TUTOR_MAT_ID_REGEX.test(String(existingId))) {
      return String(existingId);
    }
    const currentSeq = typeof freshCounter.data()?.tutorSeq === "number"
      ? Number(freshCounter.data()?.tutorSeq)
      : fallbackMax;
    const nextSeq = Math.max(currentSeq, fallbackMax) + 1;
    const nextId = formatTutorMatId(nextSeq);
    tx.set(counterRef, { tutorSeq: nextSeq, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(profileRef, { matId: nextId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return nextId;
  });
}
