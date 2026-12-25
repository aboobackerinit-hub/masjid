import Image from "next/image";
import Link from "next/link";
import { MobileNavMenu } from "@/components/mobile-nav-menu";
import {
  buildTelHref,
  buildWhatsappChatUrl,
  formatDisplayWhatsappNumber,
} from "@/lib/whatsapp";

export function SiteHeader({ whatsappNumber }: { whatsappNumber?: string }) {
  const displayPhone = formatDisplayWhatsappNumber(whatsappNumber);
  const telHref = buildTelHref(whatsappNumber);
  const whatsappUrl = buildWhatsappChatUrl(
    whatsappNumber,
    "Assalamu Alaikum Masjid Academy, I would like to know more about admissions and courses.",
  );

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link className="brand" href="/" aria-label="Masjid Academy home">
          <Image className="brand-logo" src="/icons/logo.png" alt="Masjid Academy logo" width={52} height={52} priority />
          <span className="brand-copy"><strong>MASJID</strong><span className="brand-academy">ACADEMY</span><small>Teach · Touch · Transform</small></span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <Link href="/">Home</Link>
          <Link href="/about">About</Link>
          <Link href="/courses">Courses</Link>
          <Link href="/contact">Contact</Link>
        </nav>
        <div className="header-actions">
          <Link className="header-profile" href="/portal" aria-label="Account and portal">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.4" /><path d="M5.5 20c.5-3.2 3-5.1 6.5-5.1s6 1.9 6.5 5.1" /></svg>
          </Link>
          <Link className="button button-primary header-join" href="/register">Join Now <span aria-hidden="true">↗</span></Link>
        </div>
        <MobileNavMenu
          variant="site"
          displayPhone={displayPhone}
          telHref={telHref}
          whatsappUrl={whatsappUrl}
        />
      </div>
    </header>
  );
}
