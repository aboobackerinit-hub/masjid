"use client";

import { useEffect, useState } from "react";

export function ClassroomTracker({ liveClassId }: { liveClassId: string }) {
  const [status, setStatus] = useState<{
    tutorJoined: boolean;
    studentJoined: boolean;
    elapsedMinutes: number;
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
    const timer = setInterval(ping, 30000);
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

  return (
    <div className="tutor-info-banner" style={{ marginBottom: 12 }}>
      {status.recorded
        ? "Class attendance qualified (20+ mins tutor presence) — recorded in Mukafa'ah."
        : status.tutorJoined && status.studentJoined
          ? `Tutor & student joined · ${status.elapsedMinutes}/20 mins tutor presence accumulated.`
          : "Waiting for both Tutor and Student to join before the 20-minute attendance timer starts."}
    </div>
  );
}
