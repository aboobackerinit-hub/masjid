import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/forgot-password-form";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return <section className="auth-page section"><div className="auth-shell auth-shell-single"><div className="auth-card"><span className="eyebrow">Account recovery</span><h1>Reset your password</h1><p className="auth-card-intro">We’ll send a secure link if an account matches your email.</p><ForgotPasswordForm /><p className="auth-switch"><Link href="/login">← Back to log in</Link></p></div></div></section>;
}
