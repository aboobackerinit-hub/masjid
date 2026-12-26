"use client";

import { useEffect, useRef, useState } from "react";
import { submitExamAttemptAction } from "@/app/portal/exams/actions";

export type SafeExamQuestion = {
  id: string;
  prompt: string;
  options: string[];
  category?: string;
  difficulty?: string;
};

export function ExamRunner({
  examId,
  durationMinutes,
  questions,
}: {
  examId: string;
  durationMinutes: number;
  questions: SafeExamQuestion[];
}) {
  const [secondsLeft, setSecondsLeft] = useState(durationMinutes * 60);
  const [autoSubmitted, setAutoSubmitted] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (secondsLeft === 0 && !autoSubmitted && formRef.current) {
      setAutoSubmitted(true);
      formRef.current.requestSubmit();
    }
  }, [secondsLeft, autoSubmitted]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <form ref={formRef} action={submitExamAttemptAction} className="manager-announcement-form">
      <input type="hidden" name="examId" value={examId} />
      <input type="hidden" name="autoSubmitted" value={String(autoSubmitted)} />

      <div className="tutor-info-banner" style={{ marginBottom: 18, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <strong>Time Remaining: {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}</strong>
        <span>{questions.length} Multiple-Choice Questions · Auto-submits when timer ends</span>
      </div>

      <div className="manager-data-list" style={{ gap: 16 }}>
        {questions.map((q, qIdx) => (
          <fieldset
            key={q.id}
            style={{
              border: "1px solid #d9e9dd",
              borderRadius: 12,
              padding: 16,
              background: "#ffffff",
            }}
          >
            <legend style={{ fontWeight: 750, color: "#123b28", paddingInline: 6 }}>
              Question {qIdx + 1} {q.difficulty ? `· ${q.difficulty}` : ""}
            </legend>
            <p style={{ margin: "6px 0 12px", fontSize: 15, fontWeight: 650, color: "#173b2b", whiteSpace: "pre-wrap" }} dir="auto">
              {q.prompt}
            </p>
            <div style={{ display: "grid", gap: 8 }}>
              {q.options.map((opt, oIdx) => (
                <label
                  key={oIdx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 12px",
                    border: "1px solid #e1efe5",
                    borderRadius: 8,
                    background: "#f8fcf9",
                    cursor: "pointer",
                  }}
                >
                  <input type="radio" name={`q_${q.id}`} value={String(oIdx)} />
                  <span dir="auto">{opt}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <button className="button button-primary" type="submit" style={{ marginTop: 18 }}>
        Submit Examination →
      </button>
    </form>
  );
}
