"use client";

import { useState, type FormEvent } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getFirebaseClient } from "@/lib/firebase/client";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    try {
      const { auth } = getFirebaseClient();
      const credential = await signInWithEmailAndPassword(auth, String(form.get("email") ?? "").trim(), String(form.get("password") ?? ""));
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: await credential.user.getIdToken(), next }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Sign-in could not be completed.");
      router.replace(result.destination);
      router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(message.includes("Firebase is not configured")
        ? "Firebase sign-in needs the project settings in .env.local."
        : message.includes("Firebase server authentication is not configured")
          ? "Sign-in is blocked until the Firebase Admin service account is configured on the server."
          : message.includes("Verify the email address")
            ? "Verify this email address before signing in to an academy staff workspace."
        : "We couldn’t sign you in with those details. Check them and try again.");
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="auth-form">
    <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
    <label>Password<input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required /></label>
    <div className="form-between">
      <label className="checkbox-label"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} /> Show password</label>
      <Link href="/forgot-password">Forgot password?</Link>
    </div>
    {error && <p className="form-notice form-error" role="alert">{error}</p>}
    <button className="button button-primary button-full" type="submit" disabled={pending}>{pending ? "Signing in…" : "Log in"}<span aria-hidden="true">→</span></button>
  </form>;
}
