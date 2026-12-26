import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/register-form";
import { getActiveTutorAgreement } from "@/lib/legal";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const params = await searchParams;
  const initialRole = params.role === "tutor" || params.role === "mentor" ? params.role : "student";
  const isStaffApplication = initialRole === "tutor" || initialRole === "mentor";
  const tutorAgreement = initialRole === "tutor" ? await getActiveTutorAgreement() : null;

  return (
    <section className="auth-page section"><div className="auth-shell">
      <div className="auth-aside"><span className="eyebrow">{isStaffApplication ? "Educator & mentor onboarding" : "A thoughtful place to learn"}</span><h1>Make space<br />for <em>new knowledge.</em></h1><p>{isStaffApplication ? `Submit your ${initialRole} application for academy manager review.` : "Join the academy and build a learning path that fits your life."}</p><div className="auth-aside-mark" aria-hidden="true">م</div></div>
      <div className="auth-card"><span className="eyebrow">{isStaffApplication ? `${initialRole} application` : "Start learning"}</span><h2>{isStaffApplication ? `Apply as a ${initialRole}` : "Create your student account"}</h2><p className="auth-card-intro">{isStaffApplication ? "Your application will be reviewed by an academy manager." : "A free account keeps your courses and progress together."}</p>
        <RegisterForm
          initialRole={initialRole}
          tutorAgreement={tutorAgreement ? { version: tutorAgreement.version, title: tutorAgreement.title, body: tutorAgreement.body } : null}
        />
        <p className="auth-switch">Already have an account? <Link href="/login">Log in</Link></p>
        <p className="auth-role-note">{isStaffApplication ? "Tutor and mentor applications require email verification and manager approval before staff access opens." : "New accounts are created as student accounts. Teaching and staff access is granted through academy approval."}</p>
      </div>
    </div></section>
  );
}
