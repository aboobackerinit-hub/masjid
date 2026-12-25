"use client";

import { useState, type ReactNode } from "react";
import {
  CallLineIcon,
  FacebookLineIcon,
  InstagramLineIcon,
  MailLineIcon,
  WhatsappLineIcon,
} from "@/components/social-icons";

type ContactChannelIconsProps = {
  telHref: string;
  displayPhone: string;
  supportEmail: string;
  whatsappUrl: string;
  instagramUrl?: string;
  facebookUrl?: string;
};

function SocialChannelTile({
  label,
  href,
  onUnlinked,
  children,
}: {
  label: string;
  href?: string;
  onUnlinked: (name: string) => void;
  children: ReactNode;
}) {
  if (href) {
    return (
      <a
        role="listitem"
        className="contact-support-icon"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={label}
        aria-label={`Masjid Academy on ${label}`}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      role="listitem"
      type="button"
      className="contact-support-icon"
      onClick={() => onUnlinked(label)}
      title={label}
      aria-label={`Masjid Academy on ${label}`}
    >
      {children}
    </button>
  );
}

export function ContactChannelIcons({
  telHref,
  displayPhone,
  supportEmail,
  whatsappUrl,
  instagramUrl,
  facebookUrl,
}: ContactChannelIconsProps) {
  const [notice, setNotice] = useState("");

  function handleUnlinked(label: string) {
    setNotice(`${label} profile link is being updated — connect with us via call, WhatsApp, or email below.`);
  }

  return (
    <div className="contact-channel-wrap">
      <div className="contact-icon-strip" role="list" aria-label="Academy contact channels">
        <a
          role="listitem"
          className="contact-support-icon"
          href={telHref}
          title={`Call ${displayPhone}`}
          aria-label={`Call Masjid Academy at ${displayPhone}`}
        >
          <CallLineIcon />
        </a>

        <a
          role="listitem"
          className="contact-support-icon"
          href={`mailto:${supportEmail}`}
          title={`Email ${supportEmail}`}
          aria-label={`Email Masjid Academy at ${supportEmail}`}
        >
          <MailLineIcon />
        </a>

        <a
          role="listitem"
          className="contact-support-icon"
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="WhatsApp Admissions"
          aria-label="Message Masjid Academy on WhatsApp"
        >
          <WhatsappLineIcon />
        </a>

        <SocialChannelTile label="Instagram" href={instagramUrl} onUnlinked={handleUnlinked}>
          <InstagramLineIcon />
        </SocialChannelTile>

        <SocialChannelTile label="Facebook" href={facebookUrl} onUnlinked={handleUnlinked}>
          <FacebookLineIcon />
        </SocialChannelTile>
      </div>
      {notice && <p className="contact-icon-note" role="status">{notice}</p>}
    </div>
  );
}
