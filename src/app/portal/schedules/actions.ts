"use server";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";
import { createNotification } from "@/lib/notifications";

async function requireScheduler() {
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");
  const ok = identity.role === "super_admin"
    || identity.role === "mentor"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "announcements.manage"));
  if (!ok) redirect("/portal/schedules?error=forbidden");
  return identity;
}

export async function createClassScheduleAction(formData: FormData) {
  const identity = await requireScheduler();
  const courseId = String(formData.get("courseId") ?? "").trim();
  const tutorUid = String(formData.get("tutorUid") ?? "").trim();
  const studentUid = String(formData.get("studentUid") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim().slice(0, 140);
  const scheduledAtRaw = String(formData.get("scheduledAt") ?? "").trim();
  const durationMinutes = Math.max(15, Math.min(240, Number(formData.get("durationMinutes") ?? "45") || 45));
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(courseId) || !/^[A-Za-z0-9_-]{1,128}$/.test(tutorUid) || !scheduledAtRaw) {
    redirect("/portal/schedules?error=create");
  }

  const parsed = new Date(`${scheduledAtRaw}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) redirect("/portal/schedules?error=create");

  const { db } = getFirebaseAdmin();
  const [courseDoc, tutorDoc, studentDoc] = await Promise.all([
    db.collection("courses").doc(courseId).get(),
    db.collection("profiles").doc(tutorUid).get(),
    studentUid && /^[A-Za-z0-9_-]{1,128}$/.test(studentUid) ? db.collection("profiles").doc(studentUid).get() : Promise.resolve(null),
  ]);
  if (!courseDoc.exists || !tutorDoc.exists) redirect("/portal/schedules?error=create");

  const courseTitle = String(courseDoc.data()?.title ?? "Course");
  const tutorName = String(tutorDoc.data()?.displayName ?? "Tutor");
  const studentName = studentDoc?.exists ? String(studentDoc.data()?.displayName ?? "Student") : "";

  const ref = await db.collection("classSchedules").add({
    courseId,
    courseTitle,
    tutorUid,
    tutorName,
    studentUid: studentDoc?.exists ? studentUid : null,
    studentName: studentName || null,
    title: title || (studentName ? `${courseTitle} — ${studentName}` : `${courseTitle} Session`),
    scheduledAt: Timestamp.fromDate(parsed),
    durationMinutes,
    notes: notes || null,
    status: "scheduled",
    rescheduleStatus: null,
    createdBy: identity.uid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "schedule.created",
    targetId: ref.id,
    courseId,
    tutorUid,
    studentUid: studentUid || null,
    createdAt: FieldValue.serverTimestamp(),
  });

  const whenStr = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(parsed);
  await Promise.all([
    createNotification({
      recipientUid: tutorUid,
      category: "schedule",
      title: "New scheduled class",
      body: `${courseTitle}${studentName ? ` (${studentName})` : ""} scheduled for ${whenStr} IST.`,
      link: "/portal/schedules",
    }),
    ...(studentDoc?.exists ? [
      createNotification({
        recipientUid: studentUid,
        category: "schedule",
        title: "Class scheduled",
        body: `Your ${courseTitle} class with ${tutorName} is scheduled for ${whenStr} IST.`,
        link: "/portal/schedules",
      }),
    ] : []),
  ]);

  revalidatePath("/portal/schedules");
  revalidatePath("/portal/admin");
  redirect("/portal/schedules?saved=created");
}

export async function requestRescheduleAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");
  const scheduleId = String(formData.get("scheduleId") ?? "").trim();
  const proposedAtRaw = String(formData.get("proposedAt") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(scheduleId) || !proposedAtRaw || reason.length < 3) {
    redirect("/portal/schedules?error=reschedule");
  }
  const proposedDate = new Date(`${proposedAtRaw}:00+05:30`);
  if (Number.isNaN(proposedDate.getTime())) redirect("/portal/schedules?error=reschedule");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("classSchedules").doc(scheduleId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/schedules?error=reschedule");
  const data = snap.data() ?? {};

  const isStaff = ["super_admin", "manager", "mentor"].includes(identity.role);
  const isOwner = (identity.role === "tutor" && String(data.tutorUid ?? "") === identity.uid)
    || (identity.role === "student" && String(data.studentUid ?? "") === identity.uid);
  if (!isStaff && !isOwner) redirect("/portal/schedules?error=forbidden");

  await ref.update({
    rescheduleStatus: "requested",
    proposedScheduledAt: Timestamp.fromDate(proposedDate),
    rescheduleReason: reason,
    rescheduleRequestedBy: identity.uid,
    rescheduleRequestedByName: identity.displayName,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "schedule.reschedule_requested",
    targetId: scheduleId,
    reason,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/schedules");
  revalidatePath("/portal/admin");
  redirect("/portal/schedules?saved=reschedule-requested");
}

export async function reviewRescheduleAction(formData: FormData) {
  const identity = await requireScheduler();
  const scheduleId = String(formData.get("scheduleId") ?? "").trim();
  const decision = String(formData.get("decision") ?? "") === "approve" ? "approve" : "reject";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(scheduleId)) redirect("/portal/schedules?error=reschedule");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("classSchedules").doc(scheduleId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/schedules?error=reschedule");
  const data = snap.data() ?? {};

  if (decision === "approve" && data.proposedScheduledAt) {
    await ref.update({
      scheduledAt: data.proposedScheduledAt,
      rescheduleStatus: "approved",
      reviewedBy: identity.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  } else {
    await ref.update({
      rescheduleStatus: "rejected",
      reviewedBy: identity.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: `schedule.reschedule_${decision}`,
    targetId: scheduleId,
    createdAt: FieldValue.serverTimestamp(),
  });

  for (const recipientUid of [data.tutorUid, data.studentUid].filter(Boolean)) {
    await createNotification({
      recipientUid: String(recipientUid),
      category: "schedule",
      title: decision === "approve" ? "Schedule change approved" : "Schedule change declined",
      body: `Reschedule request for ${String(data.title ?? "Class")} was ${decision === "approve" ? "approved" : "declined"}.`,
      link: "/portal/schedules",
    });
  }

  revalidatePath("/portal/schedules");
  revalidatePath("/portal/admin");
  redirect("/portal/schedules?saved=reschedule-reviewed");
}

export async function cancelScheduleAction(formData: FormData) {
  const identity = await requireScheduler();
  const scheduleId = String(formData.get("scheduleId") ?? "").trim();
  const cancelReason = String(formData.get("cancelReason") ?? "").trim().slice(0, 300);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(scheduleId)) redirect("/portal/schedules?error=cancel");

  const { db } = getFirebaseAdmin();
  const ref = db.collection("classSchedules").doc(scheduleId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/schedules?error=cancel");
  const data = snap.data() ?? {};

  await ref.update({
    status: "cancelled",
    cancelReason: cancelReason || "Cancelled by academy staff",
    cancelledBy: identity.uid,
    cancelledAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "schedule.cancelled",
    targetId: scheduleId,
    cancelReason: cancelReason || "Cancelled",
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/schedules");
  redirect("/portal/schedules?saved=cancelled");
}

export async function correctLiveAttendanceAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");
  const allowed = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"));
  if (!allowed) redirect("/portal/schedules?error=forbidden");

  const liveClassId = String(formData.get("liveClassId") ?? "").trim();
  const adjustedMinutes = Math.max(0, Math.min(240, Number(formData.get("adjustedMinutes") ?? "0")));
  const decision = String(formData.get("decision") ?? "qualify");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(liveClassId) || reason.length < 3) {
    redirect("/portal/schedules?error=attendance-audit");
  }

  const { db } = getFirebaseAdmin();
  const ref = db.collection("liveClasses").doc(liveClassId);
  const snap = await ref.get();
  if (!snap.exists) redirect("/portal/schedules?error=attendance-audit");
  const data = snap.data() ?? {};

  const qualified = decision === "qualify";
  const priorMinutes = Math.floor(Number(data.tutorAccumulatedMs ?? 0) / 60000);

  await ref.update({
    tutorAccumulatedMs: adjustedMinutes * 60 * 1000,
    attendanceQualified: qualified,
    remunerationRecorded: qualified,
    attendanceReviewedBy: identity.uid,
    attendanceCorrectionNote: reason,
    attendanceReviewedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  if (qualified && data.tutorUid) {
    await db.collection("tutorRemunerations").doc(`att_${liveClassId}`).set({
      tutorUid: String(data.tutorUid),
      tutorName: String(data.tutorName ?? "Tutor"),
      courseId: data.courseId ? String(data.courseId) : null,
      courseTitle: String(data.courseTitle ?? "Academy Class"),
      studentUid: data.firstStudentUid ? String(data.firstStudentUid) : null,
      studentName: String(data.firstStudentName ?? "Student"),
      liveClassId,
      amountInr: Number(data.remunerationInr ?? 250),
      status: "pending",
      date: data.startedAt ?? FieldValue.serverTimestamp(),
      reviewedBy: identity.uid,
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    action: "attendance.manager_corrected",
    targetId: liveClassId,
    priorMinutes,
    adjustedMinutes,
    qualified,
    reason,
    createdAt: FieldValue.serverTimestamp(),
  });

  revalidatePath("/portal/schedules");
  revalidatePath("/portal/manager");
  redirect("/portal/schedules?saved=attendance-corrected");
}

function appendQueryParam(pathWithOptionalHash: string, key: string, value: string) {
  const [beforeHash, hash] = pathWithOptionalHash.split("#");
  const sep = beforeHash.includes("?") ? "&" : "?";
  const next = `${beforeHash}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
  return hash ? `${next}#${hash}` : next;
}

export async function addManualAttendanceAction(formData: FormData) {
  const identity = await getFirebaseIdentity();
  if (!identity || identity.approvalStatus !== "approved") redirect("/login");

  const rawReturn = String(formData.get("returnTo") ?? "").trim();
  const returnBase = rawReturn.startsWith("/portal") && !rawReturn.startsWith("//")
    ? rawReturn
    : "/portal/schedules";

  const allowed = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.manage"));
  if (!allowed) redirect(appendQueryParam(returnBase, "error", "forbidden"));

  const courseId = String(formData.get("courseId") ?? "").trim();
  const tutorUid = String(formData.get("tutorUid") ?? "").trim();
  const studentUid = String(formData.get("studentUid") ?? "").trim();
  const classDate = String(formData.get("classDate") ?? "").trim();
  const startTimeRaw = String(formData.get("startTime") ?? "09:00").trim();
  const durationMinutes = Math.max(1, Math.min(240, Math.round(Number(formData.get("durationMinutes") ?? "45") || 45)));
  const title = String(formData.get("title") ?? "").trim().slice(0, 140);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 400);
  const markQualified = formData.get("markQualified") === "on";
  const createPayout = formData.get("createPayout") === "on";
  const remunerationRaw = String(formData.get("remunerationInr") ?? "").trim();

  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(courseId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(tutorUid)
    || (studentUid && !/^[A-Za-z0-9_-]{1,128}$/.test(studentUid))
    || !/^\d{4}-\d{2}-\d{2}$/.test(classDate)
    || reason.length < 3
  ) {
    redirect(appendQueryParam(returnBase, "error", "manual-attendance"));
  }

  const safeTime = /^\d{2}:\d{2}$/.test(startTimeRaw) ? startTimeRaw : "09:00";
  const startedAtDate = new Date(`${classDate}T${safeTime}:00+05:30`);
  if (Number.isNaN(startedAtDate.getTime())) {
    redirect(appendQueryParam(returnBase, "error", "manual-attendance"));
  }
  const endedAtDate = new Date(startedAtDate.getTime() + durationMinutes * 60 * 1000);

  const { db } = getFirebaseAdmin();
  const [courseSnap, tutorSnap, studentSnap, settingsSnap] = await Promise.all([
    db.collection("courses").doc(courseId).get(),
    db.collection("profiles").doc(tutorUid).get(),
    studentUid ? db.collection("profiles").doc(studentUid).get() : Promise.resolve(null),
    db.collection("academySettings").doc("public").get(),
  ]);

  if (!courseSnap.exists || !tutorSnap.exists || tutorSnap.data()?.role !== "tutor") {
    redirect(appendQueryParam(returnBase, "error", "manual-attendance"));
  }
  if (studentUid && (!studentSnap?.exists || studentSnap.data()?.role !== "student")) {
    redirect(appendQueryParam(returnBase, "error", "manual-attendance"));
  }

  const courseTitle = String(courseSnap.data()?.title ?? "Academy Course");
  const tutorName = String(tutorSnap.data()?.displayName ?? tutorSnap.data()?.fullName ?? "Tutor");
  const firstStudentName = studentSnap?.exists
    ? String(studentSnap.data()?.displayName ?? studentSnap.data()?.fullName ?? "Student")
    : "Group / Batch Session";
  const defaultRate = Number(settingsSnap.exists ? settingsSnap.data()?.defaultClassRemunerationInr ?? 250 : 250);
  const parsedRemun = remunerationRaw === "" ? defaultRate : Number(remunerationRaw);
  const remunerationInr = Number.isFinite(parsedRemun) && parsedRemun >= 0 && parsedRemun <= 50000
    ? Math.round(parsedRemun)
    : defaultRate;

  const qualified = markQualified;
  const shouldRecordPayout = qualified && createPayout && remunerationInr > 0;
  const liveClassRef = db.collection("liveClasses").doc();
  const liveClassId = liveClassRef.id;
  const sessionTitle = title || `${courseTitle} · Manual Attendance`;

  await liveClassRef.set({
    courseId,
    courseTitle,
    tutorUid,
    tutorName,
    studentUid: studentUid || null,
    firstStudentUid: studentUid || null,
    firstStudentName,
    title: sessionTitle,
    status: "ended",
    manualEntry: true,
    source: "manual_manager",
    startedAt: Timestamp.fromDate(startedAtDate),
    endedAt: Timestamp.fromDate(endedAtDate),
    sessionStartedAt: Timestamp.fromDate(startedAtDate),
    tutorJoinedAt: Timestamp.fromDate(startedAtDate),
    studentJoinedAt: Timestamp.fromDate(startedAtDate),
    tutorAccumulatedMs: durationMinutes * 60 * 1000,
    attendanceQualified: qualified,
    remunerationRecorded: shouldRecordPayout,
    remunerationInr,
    attendanceCorrectionNote: reason,
    attendanceReviewedBy: identity.uid,
    attendanceReviewedByName: identity.displayName || identity.email || "Manager",
    attendanceReviewedAt: FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  if (shouldRecordPayout) {
    await db.collection("tutorRemunerations").doc(`att_${liveClassId}`).set({
      tutorUid,
      tutorName,
      courseId,
      courseTitle,
      studentUid: studentUid || null,
      studentName: firstStudentName,
      liveClassId,
      amountInr: remunerationInr,
      status: "pending",
      manualEntry: true,
      notes: reason,
      date: Timestamp.fromDate(startedAtDate),
      reviewedBy: identity.uid,
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  await db.collection("auditLogs").add({
    actorUid: identity.uid,
    actorName: identity.displayName || identity.email || "Manager",
    action: "attendance.manual_recorded",
    targetId: liveClassId,
    courseId,
    tutorUid,
    studentUid: studentUid || null,
    classDate,
    durationMinutes,
    qualified,
    remunerationInr: shouldRecordPayout ? remunerationInr : 0,
    reason,
    createdAt: FieldValue.serverTimestamp(),
  });

  await Promise.all([
    createNotification({
      recipientUid: tutorUid,
      category: "attendance",
      title: `Manual attendance recorded: ${courseTitle}`,
      body: `${classDate} (${durationMinutes} min) verified by academy manager${shouldRecordPayout ? ` · Mukafa'ah ₹${remunerationInr} queued` : ""}.`,
      link: "/portal/teaching",
    }),
    studentUid
      ? createNotification({
          recipientUid: studentUid,
          category: "attendance",
          title: `Class attendance updated: ${courseTitle}`,
          body: `Your ${classDate} session (${durationMinutes} min) has been recorded by academy management.`,
          link: "/portal/progress",
        })
      : Promise.resolve(),
  ]);

  revalidatePath("/portal/schedules");
  revalidatePath("/portal/manager");
  revalidatePath("/portal/finance");
  revalidatePath("/portal/teaching");
  revalidatePath("/portal/progress");
  revalidatePath("/portal/admin");
  if (studentUid) revalidatePath(`/portal/students/${studentUid}`);
  redirect(appendQueryParam(returnBase, "saved", "manual-attendance"));
}
