"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => {
      dispose: () => void;
    };
  }
}

export function JitsiClassroom({
  domain,
  roomName,
  displayName,
  email,
  title,
}: {
  domain: string;
  roomName: string;
  displayName: string;
  email: string;
  title: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let api: { dispose: () => void } | null = null;
    let cancelled = false;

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
          disableDeepLinking: true,
          startWithAudioMuted: false,
          startWithVideoMuted: false,
        },
        interfaceConfigOverwrite: {
          SHOW_JITSI_WATERMARK: false,
          SHOW_WATERMARK_FOR_GUESTS: false,
          TOOLBAR_BUTTONS: [
            "microphone", "camera", "desktop", "fullscreen",
            "fodeviceselection", "hangup", "chat", "raisehand",
            "videoquality", "tileview", "settings",
          ],
        },
      });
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
  }, [domain, roomName, displayName, email]);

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
