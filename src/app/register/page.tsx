import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/register-form";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const params = await searchParams;
  const initialRole = params.role === "tutor" || params.role === "mentor" ? params.role : "student";
  return (
    <section className="auth-page section"><div className="auth-shell">
      <div className="auth-aside"><span className="eyebrow">A thoughtful place to learn &amp; teach</span><h1>Make space<br />for <em>new knowledge.</em></h1><p>Join as a student or submit a tutor or mentor application for academy approval.</p><div className="auth-aside-mark" aria-hidden="true">م</div></div>
      <div className="auth-card"><span className="eyebrow">Join Masjid Academy</span><h2>Create your account</h2><p className="auth-card-intro">Students join immediately. Tutor and mentor applications are reviewed by an academy manager.</p><RegisterForm initialRole={initialRole} />
        <p className="auth-switch">Already have an account? <Link href="/login">Log in</Link></p>
        <p className="auth-role-note">Tutor and mentor applications require email verification and manager approval before staff access opens.</p>
      </div>
    </div></section>
  );
}
