import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/reset-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ oobCode?: string }> }) {
  const params = await searchParams;
  return <section className="auth-page section"><div className="auth-shell auth-shell-single"><div className="auth-card"><span className="eyebrow">Account recovery</span><h1>Choose a new password</h1><p className="auth-card-intro">Use at least 10 characters. Your new password will replace the old one.</p><ResetPasswordForm code={params.oobCode ?? ""} /><p className="auth-switch"><Link href="/login">← Back to log in</Link></p></div></div></section>;
}
