"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buildWhatsappChatUrl, formatDisplayWhatsappNumber } from "@/lib/whatsapp";

type ChatLink = {
  label: string;
  href: string;
  external?: boolean;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  links?: ChatLink[];
};

const QUICK_PROMPTS = [
  "ഏതൊക്കെ കോഴ്സുകൾ ഉണ്ട്?",
  "അഡ്മിഷൻ & ഫീസ് എങ്ങനെ?",
  "1:1 & Group class ratios?",
  "Live class / Kithaab help",
];

function createWelcomeMessage(): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    text:
      "Assalamu Alaikum! ഞാൻ Usthad.\nMasjid Academy കോഴ്സുകൾ, അഡ്മിഷൻ, ക്ലാസ് റേഷ്യോ (1:1–1:5), കിതാബുകൾ, ലൈവ് ക്ലാസ് എന്നിവയുമായി ബന്ധപ്പെട്ട ഏത് സംശയവും ഇവിടെ ചോദിക്കാം.",
  };
}

export function UsthadChatbot({ whatsappNumber }: { whatsappNumber?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const displayPhone = formatDisplayWhatsappNumber(whatsappNumber);
  const whatsappUrl = buildWhatsappChatUrl(
    whatsappNumber,
    "Assalamu Alaikum Masjid Academy, I would like help from Usthad.",
  );

  // Hide inside logged-in portal workspaces (student, tutor, classroom, staff)
  const hiddenRoute = Boolean(pathname?.startsWith("/portal"));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [open, messages, loading]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }
  }, [open]);

  if (hiddenRoute) return null;

  async function sendQuestion(rawQuestion: string) {
    const text = rawQuestion.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => m.id !== "welcome")
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch("/api/usthad-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history: historyPayload }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        links?: ChatLink[];
      };

      const replyText =
        data.reply ||
        data.error ||
        `ക്ഷമിക്കണം, ഇപ്പോൾ മറുപടി ലഭിക്കാൻ ചെറിയ താമസമുണ്ട്. നേരിട്ട് WhatsApp (${displayPhone}) വഴി ബന്ധപ്പെടാം.`;

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: replyText,
          links: Array.isArray(data.links) ? data.links : undefined,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "assistant",
          text: `നെറ്റ്‌വർക്ക് പ്രശ്നം കാരണം മറുപടി ലഭിച്ചില്ല. ദയവായി വീണ്ടും ശ്രമിക്കുക അല്ലെങ്കിൽ WhatsApp (${displayPhone}) വഴി ചോദിക്കുക.`,
          links: [{ label: `WhatsApp · ${displayPhone}`, href: whatsappUrl, external: true }],
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="usthad-widget-root no-print" aria-live="polite">
      {open && (
        <section
          className="usthad-panel"
          role="dialog"
          aria-label="Usthad AI Assistant"
        >
          <header className="usthad-panel-head">
            <div className="usthad-agent-meta">
              <span className="usthad-avatar" aria-hidden="true">
                <img src="/images/usthad-avatar.jpg" alt="" className="usthad-avatar-img" />
              </span>
              <div>
                <strong>Usthad</strong>
                <small>Masjid Academy Doubt &amp; Help Desk</small>
              </div>
            </div>
            <div className="usthad-head-actions">
              <button
                type="button"
                className="usthad-icon-btn"
                title="Clear chat"
                aria-label="Clear chat conversation"
                onClick={() => setMessages([createWelcomeMessage()])}
              >
                ↺
              </button>
              <button
                type="button"
                className="usthad-icon-btn"
                aria-label="Close Usthad assistant"
                onClick={() => setOpen(false)}
              >
                ✕
              </button>
            </div>
          </header>

          <div className="usthad-messages" ref={bodyRef}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`usthad-msg usthad-msg-${msg.role}`}
              >
                <div className="usthad-bubble">
                  {msg.text.split("\n").map((line, i) => (
                    <p key={i}>{line || "\u00A0"}</p>
                  ))}
                  {msg.links && msg.links.length > 0 && (
                    <div className="usthad-msg-links">
                      {msg.links.map((link) =>
                        link.external ? (
                          <a
                            key={link.href + link.label}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="usthad-link-chip"
                          >
                            {link.label} ↗
                          </a>
                        ) : (
                          <Link
                            key={link.href + link.label}
                            href={link.href}
                            className="usthad-link-chip"
                            onClick={() => setOpen(false)}
                          >
                            {link.label} →
                          </Link>
                        ),
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="usthad-msg usthad-msg-assistant">
                <div className="usthad-bubble usthad-typing">
                  <span>Usthad മറുപടി തയ്യാറാക്കുന്നു…</span>
                </div>
              </div>
            )}
          </div>

          <div className="usthad-quick-row" aria-label="Quick questions">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="usthad-quick-chip"
                onClick={() => void sendQuestion(prompt)}
                disabled={loading}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            className="usthad-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="സംശയം ചോദിക്കുക / Ask Usthad..."
              maxLength={1200}
              disabled={loading}
              aria-label="Ask Usthad a question"
            />
            <button
              type="submit"
              className="usthad-send-btn"
              disabled={loading || !input.trim()}
              aria-label="Send message"
            >
              Send
            </button>
          </form>

          <div className="usthad-panel-foot">
            <span>Direct scholar support:</span>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
              WhatsApp {displayPhone} ↗
            </a>
          </div>
        </section>
      )}

      <button
        type="button"
        className={`usthad-fab${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-label={open ? "Close Usthad chat" : "Ask Usthad — Masjid Academy assistant"}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="usthad-fab-badge" aria-hidden="true">
          <span className="usthad-avatar-frame">
            <img src="/images/usthad-avatar.jpg" alt="" className="usthad-avatar-img" />
          </span>
          <span className="usthad-online-dot" />
        </span>
        <span className="usthad-fab-copy">
          <strong>Usthad</strong>
          <small>Ask doubts</small>
        </span>
      </button>
    </div>
  );
}
