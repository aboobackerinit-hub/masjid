import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/register-form";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage() {
  return (
    <section className="auth-page section"><div className="auth-shell">
      <div className="auth-aside"><span className="eyebrow">A thoughtful place to learn</span><h1>Make space<br />for <em>new knowledge.</em></h1><p>Join the academy and build a learning path that fits your life.</p><div className="auth-aside-mark" aria-hidden="true">م</div></div>
      <div className="auth-card"><span className="eyebrow">Start learning</span><h2>Create your student account</h2><p className="auth-card-intro">A free account keeps your courses and progress together.</p><RegisterForm />
        <p className="auth-switch">Already have an account? <Link href="/login">Log in</Link></p>
        <p className="auth-role-note">New accounts are created as student accounts. Teaching and staff access is granted through academy approval.</p>
      </div>
    </div></section>
  );
}
