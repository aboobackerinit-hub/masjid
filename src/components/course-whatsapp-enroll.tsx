"use client";

import { useState, type FormEvent } from "react";
import { DEFAULT_OFFICIAL_WHATSAPP, normalizeWhatsappDigits } from "@/lib/whatsapp";

const RATIOS = ["1:1", "1:2", "1:3", "1:5", "Other"] as const;
const DURATIONS = ["30 Minutes", "45 Minutes", "1 Hour", "90 Minutes", "Custom"] as const;
const TIME_HINTS = ["Morning", "Afternoon", "Evening", "Night", "Mon–Fri", "Weekends"];

export function CourseWhatsappEnroll({
  courseTitle,
  courseCategory,
  whatsappNumber,
  scheduleHint,
}: {
  courseTitle: string;
  courseCategory?: string;
  whatsappNumber?: string;
  scheduleHint?: string;
}) {
  const [studentName, setStudentName] = useState("");
  const [studentAge, setStudentAge] = useState("");
  const [ratio, setRatio] = useState<string>("1:1");
  const [customRatio, setCustomRatio] = useState("");
  const [duration, setDuration] = useState<string>("45 Minutes");
  const [customDuration, setCustomDuration] = useState("");
  const [preferredTime, setPreferredTime] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [sentNote, setSentNote] = useState("");

  const digits = normalizeWhatsappDigits(whatsappNumber?.trim() || DEFAULT_OFFICIAL_WHATSAPP);

  function appendTimeHint(hint: string) {
    setPreferredTime((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return hint;
      if (trimmed.toLowerCase().includes(hint.toLowerCase())) return trimmed;
      return `${trimmed} · ${hint}`;
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSentNote("");

    const finalRatio = ratio === "Other" ? customRatio.trim() : ratio;
    const finalDuration = duration === "Custom" ? customDuration.trim() : duration;

    if (!studentName.trim()) {
      setError("Please enter the student or parent name.");
      return;
    }
    if (!finalRatio) {
      setError("Please select or enter the preferred class ratio (1:1, 1:2, 1:3, or 1:5).");
      return;
    }
    if (!finalDuration) {
      setError("Please choose or enter the class duration.");
      return;
    }
    if (!preferredTime.trim()) {
      setError("Please type your preferred class time and days.");
      return;
    }

    const lines = [
      "Assalamu Alaikum Masjid Academy,",
      `I would like to enroll in *${courseTitle}*${courseCategory ? ` (${courseCategory})` : ""}.`,
      "",
      `• Student / Parent Name: ${studentName.trim()}`,
      ...(studentAge.trim() ? [`• Student Age / Level: ${studentAge.trim()}`] : []),
      `• Preferred Ratio: ${finalRatio}`,
      `• Class Duration: ${finalDuration}`,
      `• Preferred Time & Days: ${preferredTime.trim()}`,
      ...(notes.trim() ? [`• Notes: ${notes.trim()}`] : []),
      "",
      "Please share the fee details and confirm available tutor slots.",
    ];

    const encodedText = encodeURIComponent(lines.join("\n"));
    const waUrl = digits
      ? `https://wa.me/${digits}?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`;

    window.open(waUrl, "_blank", "noopener,noreferrer");
    setSentNote("WhatsApp opened with your course & timing details.");
  }

  return (
    <form className="wa-enroll-form" onSubmit={handleSubmit} id="enroll-whatsapp">
      <div className="wa-enroll-head">
        <span className="eyebrow">Direct admission</span>
        <h3>Choose ratio &amp; preferred time</h3>
        <p>
          Select your class ratio and enter your convenient timing. Our team will contact you on WhatsApp with fee details and tutor availability.
        </p>
      </div>

      {scheduleHint && <p className="wa-schedule-hint">{scheduleHint}</p>}

      <label className="wa-field">
        <span>Student / Parent Name *</span>
        <input
          type="text"
          required
          maxLength={100}
          value={studentName}
          onChange={(e) => setStudentName(e.target.value)}
          placeholder="Enter student or parent name"
        />
      </label>

      <label className="wa-field">
        <span>Age / Current Level (optional)</span>
        <input
          type="text"
          maxLength={60}
          value={studentAge}
          onChange={(e) => setStudentAge(e.target.value)}
          placeholder="e.g. 9 years · Beginner"
        />
      </label>

      <div className="wa-field">
        <span>Class Ratio *</span>
        <div className="wa-chip-grid">
          {RATIOS.map((opt) => (
            <button
              key={opt}
              type="button"
              className={`wa-choice-chip${ratio === opt ? " active" : ""}`}
              onClick={() => setRatio(opt)}
            >
              {opt}
            </button>
          ))}
        </div>
        {ratio === "Other" && (
          <input
            type="text"
            maxLength={40}
            value={customRatio}
            onChange={(e) => setCustomRatio(e.target.value)}
            placeholder="Type ratio (e.g. 1:4 or Family Batch)"
            style={{ marginTop: 6 }}
          />
        )}
      </div>

      <div className="wa-field">
        <span>Class Duration *</span>
        <div className="wa-chip-grid">
          {DURATIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              className={`wa-choice-chip${duration === opt ? " active" : ""}`}
              onClick={() => setDuration(opt)}
            >
              {opt}
            </button>
          ))}
        </div>
        {duration === "Custom" && (
          <input
            type="text"
            maxLength={40}
            value={customDuration}
            onChange={(e) => setCustomDuration(e.target.value)}
            placeholder="Type duration (e.g. 40 Minutes)"
            style={{ marginTop: 6 }}
          />
        )}
      </div>

      <div className="wa-field">
        <label htmlFor="wa-preferred-time">Preferred Class Time &amp; Days *</label>
        <input
          id="wa-preferred-time"
          type="text"
          required
          maxLength={140}
          value={preferredTime}
          onChange={(e) => setPreferredTime(e.target.value)}
          placeholder="e.g. 6:30 PM IST / UAE · Mon–Fri"
        />
        <div className="wa-hint-row">
          {TIME_HINTS.map((hint) => (
            <button
              key={hint}
              type="button"
              className="wa-hint-pill"
              onClick={() => appendTimeHint(hint)}
            >
              + {hint}
            </button>
          ))}
        </div>
      </div>

      <label className="wa-field">
        <span>Language / Notes (optional)</span>
        <textarea
          rows={2}
          maxLength={250}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Preferred language (Malayalam/English/Arabic) or any request"
        />
      </label>

      {error && <p className="form-notice form-error" role="alert" style={{ margin: 0 }}>{error}</p>}
      {sentNote && <p className="form-notice form-success" role="status" style={{ margin: 0 }}>{sentNote}</p>}

      <button type="submit" className="button button-primary button-full wa-submit-btn">
        Enroll via WhatsApp <span aria-hidden="true">↗</span>
      </button>
    </form>
  );
}
