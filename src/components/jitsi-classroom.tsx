"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => {
      addListener?: (event: string, cb: () => void) => void;
      dispose: () => void;
    };
  }
}

export function JitsiClassroom({
  liveClassId,
  domain,
  roomName,
  displayName,
  email,
  title,
  backHref = "/portal",
}: {
  liveClassId?: string;
  domain: string;
  roomName: string;
  displayName: string;
  email: string;
  title: string;
  backHref?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    let api: { addListener?: (event: string, cb: () => void) => void; dispose: () => void } | null = null;
    let cancelled = false;

    const sendEvent = (event: "join" | "leave") => {
      if (!liveClassId) return;
      void fetch("/api/classroom/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liveClassId, event }),
        keepalive: true,
      }).catch(() => {});
    };

    const init = () => {
      if (cancelled || !containerRef.current || !window.JitsiMeetExternalAPI) return;
      api = new window.JitsiMeetExternalAPI(domain, {
        roomName,
        parentNode: containerRef.current,
        width: "100%",
        height: "100%",
        userInfo: { displayName, email },
        configOverwrite: {
          prejoinPageEnabled: false,
          requireDisplayName: false,
          enableWelcomePage: false,
          enableClosePage: false,
          disableDeepLinking: true,
          startWithAudioMuted: false,
          startWithVideoMuted: false,
        },
        interfaceConfigOverwrite: {
          SHOW_JITSI_WATERMARK: false,
          SHOW_WATERMARK_FOR_GUESTS: false,
          SHOW_BRAND_WATERMARK: false,
          SHOW_POWERED_BY: false,
          TOOLBAR_BUTTONS: [
            "microphone", "camera", "desktop", "fullscreen",
            "fodeviceselection", "hangup", "chat", "raisehand",
            "videoquality", "tileview", "settings",
          ],
        },
      });
      const handleLeave = () => {
        sendEvent("leave");
        try {
          api?.dispose();
        } catch {
          // ignore
        }
        if (!cancelled) {
          setEnded(true);
          window.location.replace(backHref);
        }
      };
      api.addListener?.("videoConferenceJoined", () => sendEvent("join"));
      api.addListener?.("videoConferenceLeft", handleLeave);
      api.addListener?.("readyToClose", handleLeave);
    };

    if (window.JitsiMeetExternalAPI) {
      init();
    } else {
      const script = document.createElement("script");
      script.src = `https://${domain}/external_api.js`;
      script.async = true;
      script.onload = init;
      script.onerror = () => setError("Could not load the live classroom. Use the direct room link below.");
      document.body.appendChild(script);
    }

    return () => {
      cancelled = true;
      api?.dispose();
    };
  }, [domain, roomName, displayName, email, backHref, liveClassId]);

  if (ended) {
    return (
      <div className="empty-catalog">
        <div className="empty-symbol" aria-hidden="true">✓</div>
        <div><h3>Class Session Ended</h3><p>Returning you to your MASJID Academy workspace.</p></div>
        <a className="button button-primary" href={backHref}>Return to Portal →</a>
      </div>
    );
  }

  return (
    <div className="classroom-frame-wrap">
      {error ? (
        <div className="empty-catalog">
          <div className="empty-symbol" aria-hidden="true">◉</div>
          <div><h3>{title}</h3><p>{error}</p></div>
          <a className="button button-primary" href={`https://${domain}/${roomName}`} target="_blank" rel="noreferrer">Open in new tab ↗</a>
        </div>
      ) : (
        <div ref={containerRef} className="classroom-jitsi-mount" aria-label={title} />
      )}
    </div>
  );
}
