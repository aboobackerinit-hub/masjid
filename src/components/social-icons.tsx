export function CallLineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" strokeOpacity="0.45" />
      <path d="M9.4 8.3c.3-.2.7-.1.9.2l.8 1.2c.2.3.1.7-.1.9l-.6.5c.5 1.1 1.4 2 2.5 2.5l.5-.6c.2-.2.6-.3.9-.1l1.2.8c.3.2.4.6.2.9l-.4.7c-.4.5-1 .8-1.7.7-2.8-.5-5-2.7-5.5-5.5-.1-.7.2-1.3.7-1.7l.7-.5Z" />
    </svg>
  );
}

export function MailLineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="3" />
      <path d="m4.5 7.2 7.5 5.2 7.5-5.2" />
    </svg>
  );
}

/** Custom rounded-pill chat & signal outline — intentionally distinct from WhatsApp's trademark logo. */
export function WhatsappLineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 7A2.8 2.8 0 0 1 7.8 4.2h8.4A2.8 2.8 0 0 1 19 7v5.8a2.8 2.8 0 0 1-2.8 2.8h-5.4L7.8 18.6v-3A2.8 2.8 0 0 1 5 12.8Z" />
      <path d="M9.1 8.5c.2 2.1 1.9 3.8 4 4" />
      <path d="M12.9 8.1a2.3 2.3 0 0 1 2.2 2.2" />
    </svg>
  );
}

export function InstagramLineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4.5" />
      <circle cx="12" cy="12" r="3.4" />
      <circle cx="16.4" cy="7.6" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function FacebookLineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4.5" />
      <path d="M13.3 20v-6.4h2.1l.35-2.3H13.3V9.8c0-.7.25-1.15 1.25-1.15h1.25V6.6h-1.7c-1.95 0-2.95 1.1-2.95 3.1v1.6H9.1v2.3h2.05V20" />
    </svg>
  );
}
