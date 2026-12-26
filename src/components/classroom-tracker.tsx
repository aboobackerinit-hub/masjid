"use client";

import { useEffect, useState } from "react";

export function ClassroomTracker({ liveClassId }: { liveClassId: string }) {
  const [status, setStatus] = useState<{
    tutorJoined: boolean;
    studentJoined: boolean;
    tutorPresent?: boolean;
    studentPresent?: boolean;
    bothActive?: boolean;
    paused?: boolean;
    elapsedMinutes: number;
    requiredMinutes?: number;
    recorded: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const ping = async () => {
      try {
        const res = await fetch("/api/classroom/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ liveClassId, event: "heartbeat" }),
        });
        if (res.ok && active) {
          setStatus(await res.json());
        }
      } catch {
        // ignore transient network errors
      }
    };
    void ping();
    const timer = setInterval(ping, 25000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void ping();
    };
    const onPageHide = () => {
      void fetch("/api/classroom/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liveClassId, event: "leave" }),
        keepalive: true,
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [liveClassId]);

  if (!status) return null;
  const reqMins = status.requiredMinutes ?? 22;

  return (
    <div className="tutor-info-banner" style={{ marginBottom: 12 }}>
      {status.recorded
        ? `Class attendance qualified (${reqMins}+ mins verified presence) — recorded in Mukafa'ah.`
        : status.bothActive
          ? `Tutor & Student present · Timer active (${status.elapsedMinutes}/${reqMins} mins accumulated).`
          : status.paused
            ? `Timer paused at ${status.elapsedMinutes}/${reqMins} mins — resumes automatically when both Tutor and Student are present.`
            : `Waiting for both Tutor and Student to join before the ${reqMins}-minute attendance timer starts.`}
    </div>
  );
}
