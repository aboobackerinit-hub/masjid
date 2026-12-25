"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PRIMARY_LINKS = [
  { href: "/", label: "Home", icon: "⌂" },
  { href: "/courses", label: "Courses", icon: "۞" },
  { href: "/about", label: "About", icon: "✳" },
  { href: "/study-materials", label: "Study Materials", icon: "▤" },
  { href: "/contact", label: "Contact", icon: "✉" },
];

const PORTAL_LINKS = [
  { href: "/portal", label: "My Portal & Profile", icon: "◎" },
  { href: "/tutor/login", label: "Tutor Portal / Login", icon: "◈" },
  { href: "/login", label: "Log in", icon: "→" },
];

export function MobileNavMenu({
  variant = "site",
  displayPhone = "+91 85939 17372",
  telHref = "tel:+918593917372",
  whatsappUrl = "https://wa.me/918593917372?text=Assalamu%20Alaikum%20Masjid%20Academy%2C%20I%20would%20like%20to%20know%20more%20about%20admissions%20and%20courses.",
}: {
  variant?: "site" | "home";
  displayPhone?: string;
  telHref?: string;
  whatsappUrl?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const closeAfterNav = () => {
    window.setTimeout(() => setOpen(false), 120);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const wrapperClass = variant === "home" ? "home-mobile-menu" : "mobile-menu";

  return (
    <div className={wrapperClass}>
      <button
        type="button"
        className={`mobile-nav-trigger${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span />
        <span />
        <span />
      </button>

      {mounted && open && createPortal(
        <div className="mobile-nav-portal">
          <div
            className="mobile-nav-backdrop"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <aside className="mobile-nav-drawer" role="dialog" aria-modal="true" aria-label="Mobile navigation">
            <div className="mobile-nav-drawer-head">
              <div>
                <strong>MASJID ACADEMY</strong>
                <small>TEACH · TOUCH · TRANSFORM</small>
              </div>
              <button
                type="button"
                className="mobile-nav-close"
                aria-label="Close navigation menu"
                onClick={() => setOpen(false)}
              >
                ✕
              </button>
            </div>

            <nav className="mobile-nav-list" aria-label="Mobile pages">
              {PRIMARY_LINKS.map((item) => {
                const isActive = item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`mobile-nav-item${isActive ? " active" : ""}`}
                    onClick={closeAfterNav}
                  >
                    <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="mobile-nav-divider" />

            <nav className="mobile-nav-list" aria-label="Account and portal links">
              {PORTAL_LINKS.map((item) => {
                const isActive = pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`mobile-nav-item${isActive ? " active" : ""}`}
                    onClick={closeAfterNav}
                  >
                    <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <Link
              href="/register"
              className="button button-primary button-full mobile-nav-cta"
              onClick={closeAfterNav}
            >
              Join Now <span aria-hidden="true">↗</span>
            </Link>

            <div className="mobile-nav-contact" aria-label="Direct academy contact">
              <span className="mobile-nav-contact-label">Admissions Helpline</span>
              <div className="mobile-nav-contact-row">
                <a className="mobile-nav-phone" href={telHref} onClick={closeAfterNav}>
                  <span aria-hidden="true">✆</span> {displayPhone}
                </a>
                <a
                  className="mobile-nav-wa"
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closeAfterNav}
                >
                  WhatsApp <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </aside>
        </div>,
        document.body,
      )}
    </div>
  );
}
