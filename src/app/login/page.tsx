import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; verification?: string; role?: string }> }) {
  const params = await searchParams;
  const role = params.role === "tutor" || params.role === "mentor" ? params.role : "student";
  const roleLabel = role === "tutor" ? "Tutor" : role === "mentor" ? "Mentor" : "Student";
  const next = params.next ?? (role === "tutor" ? "/portal/teaching" : role === "mentor" ? "/portal/mentoring" : "");
  return (
    <section className="auth-page section"><div className="auth-shell">
      <div className="auth-aside"><span className="eyebrow">Welcome back</span><h1>{role === "tutor" ? <>Teach with<br /><em>purpose.</em></> : role === "mentor" ? <>Guide with<br /><em>care.</em></> : <>Your learning<br /><em>continues here.</em></>}</h1><p>{role === "tutor" ? "Return to your teaching workspace, course drafts, and lesson plans." : role === "mentor" ? "Open your learner list and plan meaningful mentoring sessions." : "Pick up where you left off and keep growing, one lesson at a time."}</p><div className="auth-aside-mark" aria-hidden="true">م</div></div>
      <div className="auth-card">
        <div className="login-brand-head">
          <Image src="/icons/logo.png" alt="Masjid Academy" width={68} height={68} priority className="login-card-logo" />
          <div className="login-brand-text"><strong>MASJID</strong><span>ACADEMY</span></div>
        </div>
        <span className="eyebrow">{roleLabel} portal</span><h2>Log in to your account</h2><p className="auth-card-intro">{role === "student" ? "Enter the details you used when you joined." : `Sign in with your academy-approved ${role} account. Your workspace opens automatically.`}</p>
        {params.verification === "failed" && <div className="form-notice form-error" role="status">That verification link could not be used. Try requesting a fresh one.</div>}
        <LoginForm next={next} />
        {role === "student" ? (
          <p className="auth-switch">New to the academy? <Link href="/register">Create an account</Link></p>
        ) : (
          <p className="auth-switch">
            Want to join as a {role}?{" "}
            <Link href={`/register?role=${role}`}>Apply as a {roleLabel} →</Link>{" "}
            · <Link href="/contact">Contact</Link>
          </p>
        )}
      </div>
    </div></section>
  );
}
