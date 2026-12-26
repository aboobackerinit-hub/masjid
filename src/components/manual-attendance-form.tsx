import { addManualAttendanceAction } from "@/app/portal/schedules/actions";

export type ManualAttendanceCourseOption = { id: string; title: string };
export type ManualAttendanceTutorOption = { id: string; name: string; matId?: string };
export type ManualAttendanceStudentOption = { id: string; name: string; studentId?: string };

/** Shared manager/admin form for recording off-app manual class attendance (e.g., network outage fallback). */
export function ManualAttendanceForm({
  courses,
  tutors,
  students,
  defaultRemunerationInr = 250,
  returnTo,
  defaultDate,
}: {
  courses: ManualAttendanceCourseOption[];
  tutors: ManualAttendanceTutorOption[];
  students: ManualAttendanceStudentOption[];
  defaultRemunerationInr?: number;
  returnTo: string;
  defaultDate?: string;
}) {
  const todayIso = defaultDate ?? new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

  return (
    <form action={addManualAttendanceAction} className="manager-announcement-form">
      <input type="hidden" name="returnTo" value={returnTo} />
      <div className="manager-form-grid">
        <label>
          Course *
          <select name="courseId" required defaultValue="">
            <option value="" disabled>Select course</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
        </label>

        <label>
          Tutor *
          <select name="tutorUid" required defaultValue="">
            <option value="" disabled>Select tutor</option>
            {tutors.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}{t.matId ? ` (${t.matId})` : ""}
              </option>
            ))}
          </select>
        </label>

        <label>
          Student (optional for Group class)
          <select name="studentUid" defaultValue="">
            <option value="">Group / Batch Session</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}{s.studentId ? ` (${s.studentId})` : ""}
              </option>
            ))}
          </select>
        </label>

        <label>
          Class Date *
          <input type="date" name="classDate" required defaultValue={todayIso} />
        </label>

        <label>
          Start Time (IST)
          <input type="time" name="startTime" defaultValue="09:00" />
        </label>

        <label>
          Duration (Minutes) *
          <input type="number" name="durationMinutes" required min={1} max={240} defaultValue={45} />
        </label>

        <label>
          Session Title (optional)
          <input name="title" maxLength={140} placeholder="e.g. Offline Backup Class · Surah Al-Baqarah" />
        </label>

        <label>
          Mukafa&apos;ah Amount (INR ₹)
          <input type="number" name="remunerationInr" min={0} max={50000} defaultValue={defaultRemunerationInr} />
        </label>

        <label className="manager-form-wide">
          Reason / Mentor Verification Note *
          <input
            name="reason"
            required
            minLength={3}
            maxLength={400}
            placeholder="e.g. Network issue prevented in-app Jitsi; conducted via backup call — confirmed by Mentor"
          />
        </label>
      </div>

      <div className="manager-form-options">
        <label>
          <input type="checkbox" name="markQualified" defaultChecked /> Mark attendance as Qualified
        </label>
        <label>
          <input type="checkbox" name="createPayout" defaultChecked /> Queue Pending Tutor Mukafa&apos;ah payout
        </label>
      </div>

      <button className="button button-primary" type="submit">
        Record Manual Attendance <span aria-hidden="true">→</span>
      </button>
    </form>
  );
}
