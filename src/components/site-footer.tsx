import Image from "next/image";
import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        <div className="footer-brand">
          <Link className="brand brand-light" href="/">
            <Image className="brand-logo footer-brand-logo" src="/icons/logo.png" alt="Masjid Academy logo" width={46} height={46} />
            <span className="brand-copy"><strong>Masjid Academy</strong><small>Teach · Touch · Transform</small></span>
          </Link>
          <p>A thoughtful place to learn, teach, and grow together.</p>
        </div>
        <div><h3>Discover</h3><Link href="/courses">Courses</Link><Link href="/free-classes">Free classes</Link><Link href="/study-materials">Study materials</Link></div>
        <div><h3>Academy</h3><Link href="/about">About us</Link><Link href="/tutors">Tutors</Link><Link href="/mentors">Mentors</Link><Link href="/faq">FAQs</Link></div>
        <div><h3>Information</h3><Link href="/contact">Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/refund-policy">Refund policy</Link></div>
      </div>
      <div className="shell footer-bottom"><span>© {new Date().getFullYear()} Masjid Academy</span><span>Knowledge with purpose.</span></div>
    </footer>
  );
}
