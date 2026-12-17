import Image from "next/image";
import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link className="brand" href="/" aria-label="Masjid Academy home">
          <Image className="brand-logo" src="/icons/logo.png" alt="Masjid Academy logo" width={52} height={52} priority />
          <span className="brand-copy"><strong>MASJID</strong><span className="brand-academy">ACADEMY</span><small>Teach · Touch · Transform</small></span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <Link href="/#home">Home</Link>
          <Link href="/about">About</Link>
          <Link href="/#why-choose">Why choose us</Link>
          <Link href="/#faculties">Faculties</Link>
          <Link href="/#courses">Courses</Link>
          <Link href="/contact">Contact</Link>
        </nav>
        <div className="header-actions">
          <Link className="header-profile" href="/login" aria-label="Log in to your account">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.4" /><path d="M5.5 20c.5-3.2 3-5.1 6.5-5.1s6 1.9 6.5 5.1" /></svg>
          </Link>
          <Link className="button button-primary header-join" href="/register">Join Now <span aria-hidden="true">↗</span></Link>
        </div>
        <details className="mobile-menu">
          <summary aria-label="Open navigation"><span /><span /></summary>
          <nav aria-label="Mobile navigation">
            <Link href="/#home">Home</Link>
            <Link href="/about">About</Link>
            <Link href="/#why-choose">Why choose us</Link>
            <Link href="/#faculties">Faculties</Link>
            <Link href="/#courses">Courses</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/login">Log in</Link>
            <Link href="/register">Join Now</Link>
            <Link href="/study-materials">Study materials</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
